import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { env } from "../../../core/config/env.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { WhatsappPlatformAccountDao } from "../daos/whatsapp-platform-account.dao.js";
import { WhatsappPlatformAccount } from "../entities/whatsapp-platform-account.entity.js";
import {
  getDisplayPhoneNumber,
  verifyAccountCredentials,
} from "../clients/graph-account.client.js";
import { hashVerifyToken } from "../utils/verify-signature.js";
import type { WhatsappCredentials } from "../types/whatsapp-credentials.types.js";
import type { UpdateWhatsappPlatformAccountDto } from "../dtos/update-whatsapp-platform-account.dto.js";

export class WhatsappPlatformAccountMissingError extends BusinessError {
  constructor() {
    super("La cuenta de WhatsApp de la plataforma no está configurada", 503);
  }
}

export interface WhatsappPlatformAccountView {
  wabaId: string;
  phoneNumberId: string;
  appId: string | null;
  displayPhoneNumber: string | null;
  secretKeys: string[];
}

@singleton()
export class WhatsappPlatformAccountService {
  constructor(private whatsappPlatformAccountDao: WhatsappPlatformAccountDao) {}

  async find(): Promise<WhatsappPlatformAccount | null> {
    return (await this.whatsappPlatformAccountDao.find()) ?? this.bootstrapFromEnv();
  }

  async getCredentials(): Promise<WhatsappCredentials> {
    const account = await this.find();
    if (!account) throw new WhatsappPlatformAccountMissingError();
    return {
      wabaId: account.wabaId,
      phoneNumberId: account.phoneNumberId,
      accessToken: account.accessToken,
      appId: account.appId,
    };
  }

  // Sin cuenta o si Meta falla devuelve null: la nota se imprime sin QR,
  // nunca con uno roto.
  async getDisplayPhoneNumber(): Promise<string | null> {
    const account = await this.find();
    if (!account) return null;
    if (account.displayPhoneNumber) return account.displayPhoneNumber;
    try {
      const displayPhoneNumber = await getDisplayPhoneNumber(
        account.phoneNumberId,
        account.accessToken,
      );
      await this.whatsappPlatformAccountDao.save({ displayPhoneNumber });
      return displayPhoneNumber;
    } catch {
      logger.warn("No se pudo obtener el número de WhatsApp de la plataforma");
      return null;
    }
  }

  async view(): Promise<WhatsappPlatformAccountView | null> {
    const account = await this.find();
    return account ? toView(account) : null;
  }

  // Los secretos omitidos o vacíos se conservan; los enviados rotan. Si cambia
  // algo con lo que se habla con Meta, se valida antes de guardar.
  async update(dto: UpdateWhatsappPlatformAccountDto): Promise<WhatsappPlatformAccountView> {
    const current = await this.whatsappPlatformAccountDao.find();
    const wabaId = dto.wabaId ?? current?.wabaId;
    const phoneNumberId = dto.phoneNumberId ?? current?.phoneNumberId;
    const accessToken = dto.accessToken || current?.accessToken;
    if (!wabaId || !phoneNumberId || !accessToken) {
      throw new BusinessError("Cuenta, número y token son obligatorios la primera vez", 400);
    }

    const credentialsChanged =
      !current ||
      wabaId !== current.wabaId ||
      phoneNumberId !== current.phoneNumberId ||
      accessToken !== current.accessToken;
    if (credentialsChanged) {
      await verifyAccountCredentials(wabaId, phoneNumberId, accessToken);
    }

    const saved = await this.whatsappPlatformAccountDao.save({
      wabaId,
      phoneNumberId,
      accessToken,
      appId: dto.appId === undefined ? (current?.appId ?? null) : dto.appId || null,
      ...(dto.appSecret ? { appSecret: dto.appSecret } : {}),
      ...(dto.webhookVerifyToken
        ? { webhookVerifyTokenHash: hashVerifyToken(dto.webhookVerifyToken) }
        : {}),
      ...(credentialsChanged ? { displayPhoneNumber: null } : {}),
    });
    return toView(saved);
  }

  // Arranque sobre una base sin cuenta de plataforma: se crea una sola vez
  // desde las variables WHATSAPP_PILOT_*; desde ahí la base manda.
  private async bootstrapFromEnv(): Promise<WhatsappPlatformAccount | null> {
    const wabaId = env("WHATSAPP_PILOT_WABA_ID");
    const phoneNumberId = env("WHATSAPP_PILOT_PHONE_NUMBER_ID");
    const accessToken = env("WHATSAPP_PILOT_ACCESS_TOKEN");
    if (!wabaId || !phoneNumberId || !accessToken) return null;
    return this.whatsappPlatformAccountDao.save({
      wabaId,
      phoneNumberId,
      accessToken,
      ...this.envSecrets(),
    });
  }

  // Las filas migradas desde la cuenta piloto no traían app secret ni verify
  // token: se completan desde env sin pisar lo que ya se capturó en la UI.
  async fillMissingSecretsFromEnv(): Promise<void> {
    const account = await this.whatsappPlatformAccountDao.find();
    if (!account) {
      await this.bootstrapFromEnv();
      return;
    }
    const secrets = this.envSecrets();
    const patch: Partial<WhatsappPlatformAccount> = {
      ...(!account.appSecret && secrets.appSecret ? { appSecret: secrets.appSecret } : {}),
      ...(!account.webhookVerifyTokenHash && secrets.webhookVerifyTokenHash
        ? { webhookVerifyTokenHash: secrets.webhookVerifyTokenHash }
        : {}),
    };
    if (Object.keys(patch).length > 0) await this.whatsappPlatformAccountDao.save(patch);
  }

  private envSecrets(): Pick<WhatsappPlatformAccount, "appSecret" | "webhookVerifyTokenHash"> {
    const verifyToken = env("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
    return {
      appSecret: env("WHATSAPP_APP_SECRET") ?? null,
      webhookVerifyTokenHash: verifyToken ? hashVerifyToken(verifyToken) : null,
    };
  }
}

function toView(account: WhatsappPlatformAccount): WhatsappPlatformAccountView {
  return {
    wabaId: account.wabaId,
    phoneNumberId: account.phoneNumberId,
    appId: account.appId,
    displayPhoneNumber: account.displayPhoneNumber,
    secretKeys: [
      "accessToken",
      ...(account.appSecret ? ["appSecret"] : []),
      ...(account.webhookVerifyTokenHash ? ["webhookVerifyToken"] : []),
    ],
  };
}
