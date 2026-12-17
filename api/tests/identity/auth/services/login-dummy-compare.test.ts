import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// OWASP B3: el login con correo inexistente debe hacer el compare de
// bcrypt contra un hash señuelo del mismo coste, para que el tiempo de
// respuesta no delate qué correos existen. Se espía el compare real (no
// se finge el resultado) sobre el objeto que expone helpers/password.
// Mismos mocks compartidos que auth.service.test.ts (pool vmThreads).
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);
vi.mock("../../../../src/core/database/transaction-context.js", () => ({
  runInTransaction: async (fn: () => Promise<unknown>) => fn(),
  getTransactionManager: () => undefined,
}));

import { AuthService } from "../../../../src/identity/auth/services/auth.service.js";
import { SessionService } from "../../../../src/identity/auth/services/session.service.js";
import type { TenantRegistrationService } from "../../../../src/identity/auth/services/tenant-registration.service.js";
import type { EmployeeService } from "../../../../src/identity/auth/services/employee.service.js";
import type { EmailVerificationService } from "../../../../src/identity/auth/services/email-verification.service.js";
import { passwordCompare } from "../../../../src/identity/auth/helpers/password.js";
import type { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";

function makeService(userDao: Partial<UserDao>): AuthService {
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  // Solo se ejercita login: el resto de servicios de la fachada va vacío.
  const sessionService = new (SessionService as new (...args: unknown[]) => SessionService)(
    userDao,
    {},
    {},
    {},
    {},
    audit,
    {},
  );
  return new AuthService(
    {} as TenantRegistrationService,
    {} as EmployeeService,
    sessionService,
    {} as EmailVerificationService,
  );
}

describe("login: compare señuelo (OWASP B3)", () => {
  let compareSpy: ReturnType<typeof vi.spyOn<typeof passwordCompare, "compare">>;
  beforeEach(() => {
    compareSpy = vi.spyOn(passwordCompare, "compare");
  });
  afterEach(() => compareSpy.mockRestore());

  it("correo inexistente: compara contra un hash bcrypt coste 10 y responde genérico", async () => {
    const service = makeService({
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
    });

    await expect(
      service.login({ email: "nadie@example.com", password: "lo-que-sea-123" }),
    ).rejects.toThrow("Correo o contraseña inválidos");

    expect(compareSpy).toHaveBeenCalledTimes(1);
    const [password, hash] = compareSpy.mock.calls[0] as [string, string];
    expect(password).toBe("lo-que-sea-123");
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
  });

  it("correo existente con clave mala: compara contra su hash real", async () => {
    const { hash } = await import("bcryptjs");
    const realHash = await hash("clave-real-123", 10);
    const service = makeService({
      findByEmailAcrossTenants: vi.fn().mockResolvedValue({
        id: "1",
        publicId: "u1",
        tenantId: "1",
        email: "ana@example.com",
        password: realHash,
        isActive: true,
      }),
    });

    await expect(
      service.login({ email: "ana@example.com", password: "clave-mala-123" }),
    ).rejects.toThrow("Correo o contraseña inválidos");

    expect(compareSpy).toHaveBeenCalledTimes(1);
    expect(compareSpy.mock.calls[0][1]).toBe(realHash);
  });
});
