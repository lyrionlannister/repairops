import "reflect-metadata";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Mismo motivo que en billing.service.test.ts: mock compartido de
// Resend para que ningún import transitivo cargue el cliente real.
vi.mock(
  "../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../support/resend-client.mock.js")).resendClientMock,
);

import { BillingController } from "../../../src/app_platform/billing/controllers/billing.controller.js";
import type { BillingService } from "../../../src/app_platform/billing/services/billing.service.js";
import type { BillingCommandsService } from "../../../src/app_platform/billing/services/billing-commands.service.js";
import type { BillingCatalogService } from "../../../src/app_platform/billing/services/billing-catalog.service.js";
import type { BillingDashboardService } from "../../../src/app_platform/billing/services/billing-dashboard.service.js";
import { PasswordResetController } from "../../../src/identity/auth/controllers/password-reset.controller.js";
import type { PasswordResetService } from "../../../src/identity/auth/services/password-reset.service.js";
import { AuthController } from "../../../src/identity/auth/controllers/auth.controller.js";
import type { AuthService } from "../../../src/identity/auth/services/auth.service.js";
import type { PresenceService } from "../../../src/identity/auth/services/presence.service.js";

// Igual que index.ts: con trust proxy, req.hostname leería X-Forwarded-Host,
// que nginx no reescribe. Las pruebas mandan ese header con el otro país para
// demostrar que los controladores pasan el Host real.
function makeApp(mount: (app: Express) => void): Express {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  mount(app);
  return app;
}

const HOSTS = [
  ["app.repairops.com.co", "app.repairops.com.mx"],
  ["app.repairops.com.mx", "app.repairops.com.co"],
] as const;

describe("Los controladores pasan el Host de la petición al resolvedor de URL", () => {
  it.each(HOSTS)("cobros con Host %s", async (host, spoofed) => {
    const commands = {
      buyWhatsappPackage: vi.fn().mockResolvedValue(undefined),
      payPending: vi.fn().mockResolvedValue(undefined),
    };
    const controller = new BillingController(
      {} as BillingService,
      {} as BillingDashboardService,
      commands as unknown as BillingCommandsService,
      {} as BillingCatalogService,
    );
    const app = makeApp((a) => {
      a.post("/packages/:size", controller.buyWhatsappPackage);
      a.post("/pending-payment", controller.payPending);
    });
    const key = "7e2f4a52-1d8b-4a6e-b1f0-8a5c1d4e9f01";

    for (const path of ["/packages/500", "/pending-payment"]) {
      await request(app)
        .post(path)
        .set("Host", host)
        .set("X-Forwarded-Host", spoofed)
        .set("Idempotency-Key", key)
        .expect(202);
    }

    expect(commands.buyWhatsappPackage).toHaveBeenCalledWith(500, key, host);
    expect(commands.payPending).toHaveBeenCalledWith(key, host);
  });

  it.each(HOSTS)("restablecer contraseña con Host %s", async (host, spoofed) => {
    const service = {
      requestReset: vi.fn().mockResolvedValue(undefined),
    } as unknown as PasswordResetService;
    const controller = new PasswordResetController(service);
    const app = makeApp((a) => a.post("/password/forgot", controller.requestReset));

    await request(app)
      .post("/password/forgot")
      .set("Host", host)
      .set("X-Forwarded-Host", spoofed)
      .send({ email: "ana@taller.mx" })
      .expect(200);

    expect(service.requestReset).toHaveBeenCalledWith("ana@taller.mx", host);
  });

  it.each(HOSTS)("reenviar verificación de correo con Host %s", async (host, spoofed) => {
    const service = {
      resendVerificationEmail: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuthService;
    const controller = new AuthController(service, {} as PresenceService);
    const app = makeApp((a) =>
      a.post(
        "/resend-verification",
        (req: Request, _res: Response, next: NextFunction) => {
          (req as Request & { user: { id: string } }).user = { id: "1" };
          next();
        },
        controller.resendVerificationEmail,
      ),
    );

    await request(app)
      .post("/resend-verification")
      .set("Host", host)
      .set("X-Forwarded-Host", spoofed)
      .expect(200);

    expect(service.resendVerificationEmail).toHaveBeenCalledWith("1", host);
  });
});
