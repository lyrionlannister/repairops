import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { WhatsappAccountDao } from "../daos/whatsapp-account.dao.js";
import { WhatsappAccount } from "../entities/whatsapp-account.entity.js";
import {
  getDisplayPhoneNumber,
  subscribeAppToWaba,
  verifyAccountCredentials,
} from "../clients/graph-account.client.js";
import { hashVerifyToken } from "../utils/verify-signature.js";
import { WhatsappPlatformAccountService } from "./whatsapp-platform-account.service.js";
import type { ConnectWhatsappAccountDto } from "../dtos/connect-whatsapp-account.dto.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";

@singleton()
export class WhatsappAccountService {
  constructor(
    private whatsappAccountDao: WhatsappAccountDao,
    private whatsappPlatformAccountService: WhatsappPlatformAccountService,
    // Opcional: bitácora best-effort (OWASP B4).
    private auditLog?: AuditLogService,
  ) {}

  // Valida contra Meta ANTES de guardar: si Meta rechaza las credenciales,
  // el taller sigue en la cuenta que tenía.
  async connectOwnAccount(dto: ConnectWhatsappAccountDto): Promise<WhatsappAccount> {
    await verifyAccountCredentials(dto.wabaId, dto.phoneNumberId, dto.accessToken);
    await subscribeAppToWaba(dto.wabaId, dto.accessToken);
    const displayPhoneNumber = await getDisplayPhoneNumber(
      dto.phoneNumberId,
      dto.accessToken,
    ).catch(() => null);
    await this.whatsappAccountDao.getOrCreateForTenant();
    const account = await this.whatsappAccountDao.connectOwnAccount({
      wabaId: dto.wabaId,
      phoneNumberId: dto.phoneNumberId,
      accessToken: dto.accessToken,
      appId: dto.appId,
      appSecret: dto.appSecret,
      webhookVerifyTokenHash: hashVerifyToken(dto.webhookVerifyToken),
      displayPhoneNumber,
    });
    // Sin el access token en la bitácora, solo qué número quedó conectado.
    await this.auditLog?.recordForCurrentActor({
      action: AUDIT_ACTIONS.WHATSAPP_ACCOUNT_CONNECTED,
      entity: "whatsapp_account",
      entityId: account.publicId,
      details: { wabaId: dto.wabaId, phoneNumberId: dto.phoneNumberId },
    });
    return account;
  }

  // Número al que escribe el cliente, para el QR de la nota. Crea la fila del
  // taller si nunca abrió WhatsApp: el mensaje entrante solo se le atribuye si
  // la tiene (ver WhatsappTenantResolver). Sin número devuelve null y la nota
  // sale sin QR, nunca con uno roto.
  async getDisplayPhoneNumber(): Promise<string | null> {
    let account: WhatsappAccount;
    try {
      account = await this.getOrCreateForTenant();
    } catch (error) {
      logger.warn("No se pudo preparar la cuenta de WhatsApp del taller", error);
      return null;
    }
    if (account.ownedByPlatform) return this.whatsappPlatformAccountService.getDisplayPhoneNumber();
    if (account.displayPhoneNumber) return account.displayPhoneNumber;
    if (!account.phoneNumberId || !account.accessToken) return null;
    try {
      const displayPhoneNumber = await getDisplayPhoneNumber(account.phoneNumberId, account.accessToken);
      await this.whatsappAccountDao.update(account.id, { displayPhoneNumber });
      return displayPhoneNumber;
    } catch {
      logger.warn("No se pudo obtener el número de WhatsApp de la cuenta", {
        tenantId: account.tenantId,
      });
      return null;
    }
  }

  async getOrCreateForTenant(): Promise<WhatsappAccount> {
    return this.whatsappAccountDao.getOrCreateForTenant();
  }
}
