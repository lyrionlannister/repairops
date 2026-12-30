import { inject, singleton } from "tsyringe";
import type { Repository } from "typeorm";
import { hashPayload } from "../../../core/database/run-idempotent.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { UUID } from "../../../core/http/public-id/public-id-metadata.js";
import { logger } from "../../../core/logging/logger.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { rememberTenantPublicId } from "../../../core/tenancy/tenant-public-ids.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import { SubscriptionDao } from "../daos/subscription.dao.js";
import type { BillingOutbox } from "../entities/billing-outbox.entity.js";
import type { Subscription } from "../entities/subscription.entity.js";
import { PAYMENTS_CODE } from "../utils/payments-code.js";
import { FiscalProfileService } from "./fiscal-profile.service.js";

const ALREADY_REQUESTED =
  "La suscripción ya está creada o pedida en el servicio de pagos: no se cambia nada.";

const CANCEL_PREVIOUS_GATEWAY =
  "AVISO: cancela en la pasarela anterior el cobro recurrente de este taller; si sigue vivo, " +
  "se le cobrará dos veces.";

/** La suscripción que hay que pedir a pagos, con el periodo ya pagado como prueba. */
interface Terms {
  planCode: string;
  trialEndsAt: Date;
}

/**
 * Los términos con que se lleva a pagos la suscripción local, o el motivo por el que no hay
 * nada que llevar: solo se traslada un periodo vigente que se iba a renovar.
 */
function termsOf(subscription: Subscription | null, now = new Date()): Terms | string {
  if (!subscription?.plan || subscription.plan.key === "platform") {
    return "el taller no tiene un plan de pago";
  }
  const { plan, billingInterval, status, currentPeriodEnd, cancelAtPeriodEnd } = subscription;
  if (!billingInterval) return "la suscripción no tiene intervalo de cobro";
  if (status !== "active" && status !== "trialing") return `la suscripción está en ${status}`;
  if (cancelAtPeriodEnd) return "el taller canceló la renovación";
  if (!currentPeriodEnd) return "la suscripción no tiene fecha de vencimiento";
  if (currentPeriodEnd <= now) {
    return `el periodo ya venció (${currentPeriodEnd.toISOString()}); el dueño elige plan en la pantalla`;
  }
  return { planCode: `${plan.key}-${billingInterval}`, trialEndsAt: currentPeriodEnd };
}

/**
 * Si la suscripción guarda un identificador de cobro recurrente, del plan o de los extras, en
 * la pasarela anterior. Desde aquí no se puede cancelar.
 */
function billedByPreviousGateway(subscription: Subscription | null): boolean {
  return Boolean(subscription?.stripeSubscriptionId || subscription?.stripeExtrasSubscriptionId);
}

/** `lastError` puede ser el texto de un fallo del broker; solo se muestran los códigos. */
function describeMessage({ type, status, resolvedAt, lastError }: BillingOutbox): string {
  const error = !lastError
    ? "-"
    : PAYMENTS_CODE.test(lastError)
      ? lastError
      : "fallo de publicación";
  return `  ${type}: ${status}, resuelto ${resolvedAt?.toISOString() ?? "no"}, error ${error}`;
}

/**
 * Traslada a pagos la suscripción que un taller tiene en la base local, como una prueba que
 * termina cuando vence el periodo que ya pagó. Solo escribe filas: la API en marcha publica
 * los mensajes. Repetirlo no encola nada dos veces ni borra nada.
 */
@singleton()
export class TenantPaymentsMigrationService {
  constructor(
    private profiles: FiscalProfileService,
    private subscriptions: SubscriptionDao,
    private accounts: BillingAccountDao,
    private outbox: BillingOutboxDao,
    @inject(repositoryToken(Tenant)) private tenants: Repository<Tenant>,
  ) {}

  /**
   * @param tenantPublicId Id público del taller.
   * @param apply Sin él no se escribe nada.
   * @returns El informe, línea por línea; con `apply`, seguido de lo hecho y del estado final.
   * @throws {Error} Si el taller no existe.
   */
  async run(tenantPublicId: string, apply: boolean): Promise<string[]> {
    const tenant = UUID.test(tenantPublicId)
      ? await this.tenants.findOneBy({ publicId: tenantPublicId })
      : null;
    if (!tenant) throw new Error(`No existe el taller ${tenantPublicId}`);
    rememberTenantPublicId(tenant.id, tenant.publicId);
    return runWithTenant(tenant.id, async () => {
      const before = await this.report();
      if (!apply) return [...before, "Solo lectura: agrega --apply para escribir."];
      const warning = billedByPreviousGateway(await this.subscriptions.findCurrent())
        ? [CANCEL_PREVIOUS_GATEWAY]
        : [];
      const result = await this.migrate(tenant.publicId);
      logger.info("[cobro] Traslado del taller a pagos", { result });
      return [...before, result, ...(await this.report()), ...warning];
    });
  }

  private async report(): Promise<string[]> {
    const subscription = await this.subscriptions.findCurrentWithPreviousPendingPlan();
    const profile = await this.profiles.find();
    const account = await this.accounts.findOne({});
    const messages = (await this.outbox.findAll()).sort((a, b) => Number(a.id) - Number(b.id));
    return [
      `Estado: ${subscription?.status ?? "sin suscripción"}`,
      `Plan: ${subscription?.plan?.key ?? "-"}`,
      `Intervalo: ${subscription?.billingInterval ?? "-"}`,
      `Vence: ${subscription?.currentPeriodEnd?.toISOString() ?? "-"}`,
      ...(subscription?.pendingPlan
        ? [`Cambio programado sin trasladar: ${subscription.pendingPlan.key}`]
        : []),
      `Cobro recurrente en la pasarela anterior: ${billedByPreviousGateway(subscription) ? "sí" : "no"}`,
      `Perfil fiscal: ${profile ? "sí" : "no"}`,
      `Cuenta de cobro: ${account ? "sí" : "no"}`,
      `  cliente en pagos: ${account?.customerId ? "sí" : "no"}`,
      `  suscripción en pagos: ${account?.subscriptionId ? "sí" : "no"}`,
      `  plan esperando: ${account?.pendingPlanCode ?? "-"}`,
      `Mensajes: ${messages.length}`,
      ...messages.map(describeMessage),
    ];
  }

  /**
   * Con la cuenta bloqueada, igual que las peticiones del dueño y los resultados de pagos.
   * Sin cliente en pagos deja el plan esperando, que se pide al registrarse el cliente; un plan
   * que el dueño ya dejó esperando se respeta.
   */
  private async migrate(tenantPublicId: string): Promise<string> {
    if (await this.alreadyRequested()) return ALREADY_REQUESTED;
    const terms = termsOf(await this.subscriptions.findCurrent());
    if (typeof terms === "string") return `No se encola nada: ${terms}.`;

    return runInTransaction(async () => {
      const account = await this.accounts.lockOrCreate();
      if (await this.alreadyRequested()) return ALREADY_REQUESTED;
      const profile = await this.profiles.find();
      if (!profile) {
        return (
          "Cuenta de cobro creada, sin encolar nada: el dueño debe guardar el perfil fiscal en " +
          "la pantalla; después vuelve a ejecutar con --apply."
        );
      }
      await this.profiles.registerCustomer(profile, tenantPublicId);
      if (account.customerId) {
        await this.requestSubscription(tenantPublicId, account.customerId, terms);
        await this.accounts.update(account.id, { subscriptionId: null });
        return "Encolado subscription.create.";
      }
      if (!account.pendingPlanCode) {
        await this.accounts.update(account.id, {
          pendingPlanCode: terms.planCode,
          pendingTrialEndsAt: terms.trialEndsAt,
        });
      }
      return (
        "Encolado customer.create; la suscripción se pide cuando pagos registre el cliente. " +
        "Verifica con el modo de solo lectura."
      );
    });
  }

  /** Hay suscripción en pagos, o un alta que no ha fallado: pedir otra la duplicaría. */
  private async alreadyRequested(): Promise<boolean> {
    if ((await this.accounts.findOne({}))?.subscriptionId) return true;
    const messages = await this.outbox.findAll();
    return messages.some(
      ({ type, status }) => type === "subscription.create" && status !== "failed",
    );
  }

  /**
   * La clave es fija por taller, y la huella cubre solo de quién es el alta: un mensaje que
   * pagos rechazó vuelve a quedar pendiente con los términos actuales.
   */
  private async requestSubscription(
    tenantPublicId: string,
    customerId: string,
    { planCode, trialEndsAt }: Terms,
  ): Promise<void> {
    const idempotencyKey = `subscription:${tenantPublicId}:migration`;
    const payload = { customerId, planCode, trialEndsAt: trialEndsAt.toISOString() };
    await this.outbox.enqueue({
      target: "payments",
      type: "subscription.create",
      idempotencyKey,
      payload,
      requestHash: hashPayload({ productReference: tenantPublicId }),
    });
    await this.outbox.replaceUnsent("payments", idempotencyKey, payload);
  }
}
