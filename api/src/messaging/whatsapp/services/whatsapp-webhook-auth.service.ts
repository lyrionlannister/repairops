import { singleton } from "tsyringe";
import { WhatsappAccountDao } from "../daos/whatsapp-account.dao.js";
import { WhatsappPlatformAccountService } from "./whatsapp-platform-account.service.js";
import { hashVerifyToken, safeEqual, verifyMetaSignature } from "../utils/verify-signature.js";

// Cada cuenta (la de plataforma o una propia) puede venir de una app de Meta
// distinta, con su propio app secret: la firma se valida con el secreto de
// la cuenta dueña de la WABA que manda el evento.
@singleton()
export class WhatsappWebhookAuthService {
  constructor(
    private whatsappAccountDao: WhatsappAccountDao,
    private whatsappPlatformAccountService: WhatsappPlatformAccountService,
  ) {}

  async isValidSignature(rawBody: Buffer, signatureHeader: string | undefined): Promise<boolean> {
    if (!signatureHeader) return false;
    const wabaIds = extractWabaIds(rawBody);
    if (wabaIds.length !== 1) return false;
    const secrets = await this.appSecretsFor(wabaIds[0]);
    return secrets.some((secret) => verifyMetaSignature(rawBody, signatureHeader, secret));
  }

  async isValidVerifyToken(token: string): Promise<boolean> {
    const hash = hashVerifyToken(token);
    const platform = await this.whatsappPlatformAccountService.find();
    if (platform?.webhookVerifyTokenHash && safeEqual(hash, platform.webhookVerifyTokenHash)) {
      return true;
    }
    return this.whatsappAccountDao.existsWithVerifyTokenHashAcrossTenants(hash);
  }

  private async appSecretsFor(wabaId: string): Promise<string[]> {
    const platform = await this.whatsappPlatformAccountService.find();
    if (platform?.wabaId === wabaId) return platform.appSecret ? [platform.appSecret] : [];
    const own = await this.whatsappAccountDao.findOwnByWabaIdAcrossTenants(wabaId);
    return [...new Set(own.map((account) => account.appSecret).filter((secret) => secret !== null))];
  }
}

// Solo se lee entry[].id (la WABA) para elegir el secreto; nada del body se
// usa antes de validar la firma.
function extractWabaIds(rawBody: Buffer): string[] {
  try {
    const payload = JSON.parse(rawBody.toString("utf8")) as { entry?: Array<{ id?: unknown }> };
    const ids = (payload.entry ?? [])
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === "string");
    return [...new Set(ids)];
  } catch {
    return [];
  }
}
