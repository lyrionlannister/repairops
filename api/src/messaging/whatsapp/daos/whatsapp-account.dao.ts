import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { WhatsappAccount } from "../entities/whatsapp-account.entity.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { BusinessError } from "../../../core/http/business-error.js";

@singleton()
export class WhatsappAccountDao extends TenantScopedDao<WhatsappAccount> {
  constructor(@inject(repositoryToken(WhatsappAccount)) repository: Repository<WhatsappAccount>) {
    super(repository);
  }

  async findByTenant(): Promise<WhatsappAccount | null> {
    return this.findOne({});
  }

  // Webhook: llega sin tenant. Cuentas propias con ese número (normalmente
  // una sola).
  async findOwnByPhoneNumberIdAcrossTenants(phoneNumberId: string): Promise<WhatsappAccount[]> {
    return this.repository.findBy({ phoneNumberId, ownedByPlatform: false });
  }

  async findAllOnPlatformAcrossTenants(): Promise<WhatsappAccount[]> {
    return this.repository.findBy({ ownedByPlatform: true });
  }

  async findOwnByWabaIdAcrossTenants(wabaId: string): Promise<WhatsappAccount[]> {
    return this.repository.findBy({ wabaId, ownedByPlatform: false });
  }

  async existsWithVerifyTokenHashAcrossTenants(hash: string): Promise<boolean> {
    return this.repository.exists({ where: { webhookVerifyTokenHash: hash, ownedByPlatform: false } });
  }

  async connectOwnAccount(
    credentials: Pick<
      WhatsappAccount,
      | "wabaId"
      | "phoneNumberId"
      | "accessToken"
      | "appId"
      | "appSecret"
      | "webhookVerifyTokenHash"
      | "displayPhoneNumber"
    >,
  ): Promise<WhatsappAccount> {
    // Reemplaza las credenciales de la fila existente del tenant -- nunca
    // inserta una segunda, tenant_id es unique (ver plan Fase 4, Checkpoint 6).
    const existing = await this.findByTenant();
    if (!existing) {
      throw new BusinessError("No existe cuenta de WhatsApp para este tenant todavía");
    }
    const updated = await this.update(existing.id, {
      ...credentials,
      ownedByPlatform: false,
      status: "connected",
    });
    if (!updated) {
      throw new BusinessError("No se pudo actualizar la cuenta de WhatsApp");
    }
    return updated;
  }

  async getOrCreateForTenant(): Promise<WhatsappAccount> {
    const existing = await this.findByTenant();
    if (existing) return existing;
    try {
      return await this.create({ ownedByPlatform: true, status: "connected" });
    } catch {
      // Race: otra llamada concurrente ya insertó para este tenant (tenant_id
      // es unique) -- mismo criterio que LocalDao.findOrCreate.
      const existingAfterRace = await this.findByTenant();
      if (existingAfterRace) return existingAfterRace;
      throw new BusinessError("No se pudo crear ni encontrar WhatsappAccount para el tenant");
    }
  }
}
