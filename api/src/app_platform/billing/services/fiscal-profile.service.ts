import { inject, singleton } from "tsyringe";
import type { Repository } from "typeorm";
import { AUDIT_ACTIONS, AuditLogService } from "../../../core/audit/services/audit-log.service.js";
import { hashPayload } from "../../../core/database/run-idempotent.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { BillingAccountDao } from "../daos/billing-account.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import { TenantFiscalProfileDao } from "../daos/tenant-fiscal-profile.dao.js";
import {
  FISCAL_PROFILE_INPUTS,
  type CoFiscalProfileDto,
  type FiscalProfileInput,
  type FiscalProfileInputType,
  type MxFiscalProfileDto,
} from "../dtos/fiscal-profile.dto.js";
import type { TenantFiscalProfile } from "../entities/tenant-fiscal-profile.entity.js";
import { FiscalCountryUnsupportedError } from "../errors/fiscal-country-unsupported.error.js";
import { FiscalProfileRequiredError } from "../errors/fiscal-profile-required.error.js";
import {
  FISCAL_PROFILE_SAVED_HOOK,
  type FiscalProfileSavedHook,
} from "./fiscal-profile-saved.hook.js";

const VISIBLE_IDENTIFICATION_CHARS = 4;

/** Deja a la vista los últimos 4 caracteres como máximo, y nunca más de la mitad. */
const mask = (identification: string): string => {
  const visible = Math.min(VISIBLE_IDENTIFICATION_CHARS, Math.floor(identification.length / 2));
  return identification.slice(identification.length - visible).padStart(identification.length, "*");
};

/** Datos del taller como receptor de sus facturas, y su alta como cliente en pagos. */
@singleton()
export class FiscalProfileService {
  constructor(
    private profiles: TenantFiscalProfileDao,
    private accounts: BillingAccountDao,
    private outbox: BillingOutboxDao,
    @inject(repositoryToken(Tenant)) private tenants: Repository<Tenant>,
    private auditLog: AuditLogService,
    @inject(FISCAL_PROFILE_SAVED_HOOK) private savedHook: FiscalProfileSavedHook,
  ) {}

  async find(): Promise<TenantFiscalProfile | null> {
    return this.profiles.findOne({});
  }

  /** @throws {FiscalProfileRequiredError} Si el taller activo aún no guardó su perfil. */
  async require(): Promise<TenantFiscalProfile> {
    const profile = await this.find();
    if (!profile) throw new FiscalProfileRequiredError();
    return profile;
  }

  /**
   * Reglas con las que se valida la entrada del taller activo, según su país.
   *
   * @throws {FiscalCountryUnsupportedError}
   */
  async inputType(): Promise<FiscalProfileInputType> {
    return this.inputTypeFor((await this.currentTenant()).country);
  }

  /**
   * Guarda el perfil del taller activo, que la entrada ya cumple según {@link inputType}. En la
   * misma transacción, mientras el taller no tenga cliente en pagos, deja encolado un único
   * `customer.create`; si aún no se envió o había fallado, pasa a llevar los datos nuevos.
   *
   * @throws {FiscalCountryUnsupportedError}
   */
  async save(input: FiscalProfileInput): Promise<TenantFiscalProfile> {
    const tenant = await this.currentTenant();
    this.inputTypeFor(tenant.country);
    const fields: Partial<CoFiscalProfileDto & MxFiscalProfileDto> = input;

    const saved = await runInTransaction(async () => {
      const profile = await this.profiles.upsert({
        country: tenant.country,
        personType: input.personType,
        identificationType: fields.identificationType ?? null,
        identification: input.identification,
        legalName: input.legalName,
        municipalityCode: fields.municipalityCode ?? null,
        taxRegime: fields.taxRegime ?? null,
        postalCode: fields.postalCode ?? null,
        email: input.email,
      });
      await this.registerCustomer(profile, tenant.publicId);
      await this.savedHook.onSaved(profile);
      return profile;
    });

    await this.auditLog.recordForCurrentActor({
      action: AUDIT_ACTIONS.BILLING_FISCAL_PROFILE_SAVED,
      entity: "fiscal_profile",
      entityId: tenant.publicId,
      details: {
        country: saved.country,
        personType: saved.personType,
        identificationType: saved.identificationType,
        identification: mask(saved.identification),
      },
    });
    return saved;
  }

  private currentTenant(): Promise<Tenant> {
    return this.tenants.findOneByOrFail({ id: getCurrentTenantId() });
  }

  private inputTypeFor(country: string): FiscalProfileInputType {
    const type = FISCAL_PROFILE_INPUTS[country];
    if (!type) throw new FiscalCountryUnsupportedError();
    return type;
  }

  /**
   * Deja encolado el `customer.create` del taller activo si todavía no tiene cliente en pagos;
   * si ya estaba sin enviar o había fallado, pasa a llevar los datos del perfil. La huella
   * cubre solo de quién es el alta: corregir el perfil no choca con el mensaje ya encolado.
   */
  async registerCustomer(
    profile: TenantFiscalProfile,
    tenantPublicId: string,
  ): Promise<void> {
    if ((await this.accounts.findOne({}))?.customerId) return;
    const payload = {
      productReference: tenantPublicId,
      name: profile.legalName,
      email: profile.email,
      country: profile.country,
      taxIdentification: profile.identification,
    };
    const idempotencyKey = `customer:${tenantPublicId}`;
    await this.outbox.enqueue({
      target: "payments",
      type: "customer.create",
      idempotencyKey,
      payload,
      requestHash: hashPayload({ productReference: tenantPublicId }),
    });
    await this.outbox.replaceUnsent("payments", idempotencyKey, payload);
  }
}
