import { Decimal } from "decimal.js";
import { inject, singleton } from "tsyringe";
import type { Repository } from "typeorm";
import { toMoney } from "../../../core/common/utils/money.js";
import { hashPayload } from "../../../core/database/run-idempotent.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { logger } from "../../../core/logging/logger.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { BillingChargeDao } from "../daos/billing-charge.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import { CatalogDao } from "../daos/catalog.dao.js";
import { TenantFiscalProfileDao } from "../daos/tenant-fiscal-profile.dao.js";
import type { BillingCharge, BillingChargeLine } from "../entities/billing-charge.entity.js";
import type { TenantFiscalProfile } from "../entities/tenant-fiscal-profile.entity.js";
import type { ChargeAppliedHook } from "./charge-applied.hook.js";
import type { FiscalProfileSavedHook } from "./fiscal-profile-saved.hook.js";

/** Código del medio de pago de las facturas: tarjeta de crédito. */
const PAYMENT_METHOD_CODE = "48";
const MAX_ITEM_NAME = 300;

/**
 * Pide al servicio de facturación la factura de cada cobro aprobado, a través del outbox.
 * `invoice_status` queda en `not_requested` cuando el cobro no se puede facturar.
 */
@singleton()
export class InvoiceRequestService implements ChargeAppliedHook, FiscalProfileSavedHook {
  constructor(
    private charges: BillingChargeDao,
    private outbox: BillingOutboxDao,
    private profiles: TenantFiscalProfileDao,
    private catalog: CatalogDao,
    @inject(repositoryToken(Tenant)) private tenants: Repository<Tenant>,
  ) {}

  async onApplied(charge: BillingCharge): Promise<void> {
    await this.request(charge);
  }

  async onSaved({ tenantId }: TenantFiscalProfile): Promise<void> {
    await this.retryRejected(tenantId);
  }

  /**
   * Encola `invoice.requested` de un cobro del taller activo, dentro de la transacción en
   * curso, y lo marca `requested`. La clave es el `chargeId`, con el sufijo `:n` desde el
   * segundo intento.
   *
   * No lanza por datos que faltan, para no deshacer el cobro aplicado: en un país sin
   * facturación queda `pending_country`; sin perfil fiscal, `rejected` hasta que se guarde.
   */
  async request(charge: BillingCharge): Promise<void> {
    const { chargeId } = charge;
    const { country } = await this.tenants.findOneByOrFail({ id: charge.tenantId });
    const application = await this.catalog.application();
    if (application?.countriesWithoutInvoicing.includes(country)) {
      await this.charges.update(charge.id, { invoiceStatus: "pending_country" });
      return;
    }
    if (charge.lines.some((line) => line.totalIncludesTax)) {
      logger.error("Cobro con el impuesto incluido en el precio, no se factura", { chargeId });
      return;
    }
    if (!application) {
      logger.error("Catálogo sin copia, no se factura", { chargeId });
      return;
    }
    const issuerId = application.issuerByCountry[country];
    if (!issuerId) {
      logger.error("El país no tiene emisor en el catálogo, no se factura", { chargeId, country });
      return;
    }
    const profile = await this.profiles.findOne({});
    if (!profile) {
      logger.warn("Sin perfil fiscal, la factura queda rechazada", { chargeId });
      await this.charges.update(charge.id, { invoiceStatus: "rejected" });
      return;
    }
    const payload = this.payloadOf(charge, issuerId, profile);
    await this.outbox.enqueue({
      target: "invoicing",
      type: "invoice.requested",
      idempotencyKey: charge.invoiceAttempt > 1 ? `${chargeId}:${charge.invoiceAttempt}` : chargeId,
      payload,
      requestHash: hashPayload(payload),
    });
    await this.charges.update(charge.id, { invoiceStatus: "requested" });
  }

  /**
   * Vuelve a pedir, con una clave nueva, la factura de cada cobro `rejected` del taller: la
   * clave de un intento rechazado no se reutiliza.
   */
  async retryRejected(tenantId: string): Promise<void> {
    await runWithTenant(tenantId, () =>
      runInTransaction(async () => {
        for (const charge of await this.charges.lockRejectedInvoices()) {
          const retried = await this.charges.update(charge.id, {
            invoiceAttempt: charge.invoiceAttempt + 1,
          });
          await this.request(retried!);
        }
      }),
    );
  }

  private payloadOf(
    { currency, lines, amount }: BillingCharge,
    issuerId: string,
    profile: TenantFiscalProfile,
  ): Record<string, unknown> {
    const { identificationType, municipalityCode } = profile;
    return {
      issuerId,
      currency,
      recipient: {
        identification: profile.identification,
        personType: profile.personType === "legal" ? "legal" : "individual",
        name: profile.legalName,
        ...(identificationType && municipalityCode
          ? { fiscal: { identificationType, municipalityCode } }
          : {}),
      },
      items: lines.map((line) => this.itemOf(line)),
      payments: [{ form: "cash", methodCode: PAYMENT_METHOD_CODE, amount: toMoney(amount) }],
    };
  }

  private itemOf(line: BillingChargeLine): Record<string, unknown> {
    return {
      referenceCode: line.itemCode,
      name: line.description.slice(0, MAX_ITEM_NAME),
      quantity: new Decimal(line.quantity).toFixed(2),
      unitPrice: toMoney(line.unitPrice),
      ...(line.unitMeasureCode ? { fiscal: { unitMeasureCode: line.unitMeasureCode } } : {}),
      taxes: line.taxCode
        ? [{ type: "rate", code: line.taxCode, rate: toMoney(line.taxRate) }]
        : [],
    };
  }
}
