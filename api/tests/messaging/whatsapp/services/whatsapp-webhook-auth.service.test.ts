import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { WhatsappWebhookAuthService } from "../../../../src/messaging/whatsapp/services/whatsapp-webhook-auth.service.js";
import { hashVerifyToken } from "../../../../src/messaging/whatsapp/utils/verify-signature.js";
import type { WhatsappAccountDao } from "../../../../src/messaging/whatsapp/daos/whatsapp-account.dao.js";
import type { WhatsappPlatformAccountService } from "../../../../src/messaging/whatsapp/services/whatsapp-platform-account.service.js";

const platform = {
  wabaId: "waba-plataforma",
  appSecret: "secreto-plataforma",
  webhookVerifyTokenHash: hashVerifyToken("verify-plataforma"),
};

function makeService(ownAccounts: Array<{ appSecret: string | null }> = [], verifyTokenExists = false) {
  const dao = {
    findOwnByWabaIdAcrossTenants: vi.fn().mockResolvedValue(ownAccounts),
    existsWithVerifyTokenHashAcrossTenants: vi.fn().mockResolvedValue(verifyTokenExists),
  } as unknown as WhatsappAccountDao;
  const platformService = {
    find: vi.fn().mockResolvedValue(platform),
  } as unknown as WhatsappPlatformAccountService;
  return { service: new WhatsappWebhookAuthService(dao, platformService), dao };
}

const payload = (wabaIds: string[]) =>
  Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: wabaIds.map((id) => ({ id })) }));

const sign = (body: Buffer, secret: string) =>
  `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

describe("WhatsappWebhookAuthService.isValidSignature", () => {
  it("valida eventos de la WABA de plataforma con el secreto de plataforma", async () => {
    const { service, dao } = makeService();
    const body = payload([platform.wabaId]);

    expect(await service.isValidSignature(body, sign(body, platform.appSecret))).toBe(true);
    expect(dao.findOwnByWabaIdAcrossTenants).not.toHaveBeenCalled();
  });

  it("valida eventos de una cuenta propia con su propio secreto", async () => {
    const { service, dao } = makeService([{ appSecret: "secreto-taller" }]);
    const body = payload(["waba-taller"]);

    expect(await service.isValidSignature(body, sign(body, "secreto-taller"))).toBe(true);
    expect(dao.findOwnByWabaIdAcrossTenants).toHaveBeenCalledWith("waba-taller");
  });

  it("rechaza una cuenta propia firmada con el secreto de plataforma", async () => {
    const { service } = makeService([{ appSecret: "secreto-taller" }]);
    const body = payload(["waba-taller"]);

    expect(await service.isValidSignature(body, sign(body, platform.appSecret))).toBe(false);
  });

  it("rechaza una WABA desconocida", async () => {
    const { service } = makeService([]);
    const body = payload(["waba-ajena"]);

    expect(await service.isValidSignature(body, sign(body, "cualquiera"))).toBe(false);
  });

  it("rechaza un payload con varias WABA o sin JSON válido", async () => {
    const { service } = makeService();
    const mixed = payload([platform.wabaId, "waba-taller"]);
    const broken = Buffer.from("no es json");

    expect(await service.isValidSignature(mixed, sign(mixed, platform.appSecret))).toBe(false);
    expect(await service.isValidSignature(broken, sign(broken, platform.appSecret))).toBe(false);
  });

  it("rechaza sin encabezado de firma", async () => {
    const { service } = makeService();
    expect(await service.isValidSignature(payload([platform.wabaId]), undefined)).toBe(false);
  });
});

describe("WhatsappWebhookAuthService.isValidVerifyToken", () => {
  it("acepta el token de la plataforma sin consultar cuentas propias", async () => {
    const { service, dao } = makeService();
    expect(await service.isValidVerifyToken("verify-plataforma")).toBe(true);
    expect(dao.existsWithVerifyTokenHashAcrossTenants).not.toHaveBeenCalled();
  });

  it("acepta el token de una cuenta propia buscando por su hash", async () => {
    const { service, dao } = makeService([], true);
    expect(await service.isValidVerifyToken("verify-taller")).toBe(true);
    expect(dao.existsWithVerifyTokenHashAcrossTenants).toHaveBeenCalledWith(hashVerifyToken("verify-taller"));
  });

  it("rechaza un token que no es de nadie", async () => {
    const { service } = makeService([], false);
    expect(await service.isValidVerifyToken("otro")).toBe(false);
  });
});
