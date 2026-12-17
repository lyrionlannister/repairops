import "reflect-metadata";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Mismo motivo que en billing.service.test.ts: mocks compartidos de Stripe y
// Resend para que ningún import transitivo cargue el cliente real.
vi.mock(
  "../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock(
  "../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../support/resend-client.mock.js")).resendClientMock,
);

import { BillingController } from "../../../src/app_platform/billing/controllers/billing.controller.js";
import type { BillingService } from "../../../src/app_platform/billing/services/billing.service.js";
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
  it.each(HOSTS)("checkout de plan con Host %s", async (host, spoofed) => {
    const service = {
      selectPlan: vi.fn().mockResolvedValue("https://checkout.stripe.com/test"),
    } as unknown as BillingService;
    const controller = new BillingController(service, {} as BillingDashboardService);
    const app = makeApp((a) => a.post("/select-plan", controller.selectPlan));

    await request(app)
      .post("/select-plan")
      .set("Host", host)
      .set("X-Forwarded-Host", spoofed)
      .send({ planKey: "basico", billingInterval: "month" })
      .expect(200);

    expect(service.selectPlan).toHaveBeenCalledWith("basico", "month", host);
  });

  it.each(HOSTS)("paquete de WhatsApp y portal con Host %s", async (host, spoofed) => {
    const service = {
      createWhatsappPackageCheckout: vi.fn().mockResolvedValue("https://checkout.stripe.com/test"),
      createCustomerPortalSession: vi.fn().mockResolvedValue("https://billing.stripe.com/p"),
    } as unknown as BillingService;
    const controller = new BillingController(service, {} as BillingDashboardService);
    const app = makeApp((a) => {
      a.post("/packages/:size", controller.buyWhatsappPackage);
      a.post("/portal", controller.createPortalSession);
    });

    await request(app)
      .post("/packages/500")
      .set("Host", host)
      .set("X-Forwarded-Host", spoofed)
      .expect(200);
    await request(app)
      .post("/portal")
      .set("Host", host)
      .set("X-Forwarded-Host", spoofed)
      .expect(200);

    expect(service.createWhatsappPackageCheckout).toHaveBeenCalledWith(500, host);
    expect(service.createCustomerPortalSession).toHaveBeenCalledWith(host);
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
