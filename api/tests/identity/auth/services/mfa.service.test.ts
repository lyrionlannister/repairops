import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hash } from "bcryptjs";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { isMfaEnrollmentBlocked } from "../../../../src/core/tenancy/tenant.middleware.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { User } from "../../../../src/identity/auth/entities/user.entity.js";
import { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import { AuthService } from "../../../../src/identity/auth/services/auth.service.js";
import { TenantRegistrationService } from "../../../../src/identity/auth/services/tenant-registration.service.js";
import { EmployeeService } from "../../../../src/identity/auth/services/employee.service.js";
import { SessionService } from "../../../../src/identity/auth/services/session.service.js";
import { EmailVerificationService } from "../../../../src/identity/auth/services/email-verification.service.js";
import { MfaService } from "../../../../src/identity/auth/services/mfa.service.js";
import { authMiddleware } from "../../../../src/identity/auth/middlewares/auth.middleware.js";
import { UserMfa } from "../../../../src/identity/auth/entities/user-mfa.entity.js";
import { UserMfaDao } from "../../../../src/identity/auth/daos/user-mfa.dao.js";
import { UserMfaRecoveryCode } from "../../../../src/identity/auth/entities/user-mfa-recovery-code.entity.js";
import { UserMfaRecoveryCodeDao } from "../../../../src/identity/auth/daos/user-mfa-recovery-code.dao.js";
import { RefreshToken } from "../../../../src/identity/auth/entities/refresh-token.entity.js";
import { RefreshTokenDao } from "../../../../src/identity/auth/daos/refresh-token.dao.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { UserBranch } from "../../../../src/identity/branches/entities/user-branch.entity.js";
import { UserBranchDao } from "../../../../src/identity/branches/daos/user-branch.dao.js";
import { UserBranchService } from "../../../../src/identity/branches/services/user-branch.service.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import type { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import type { ServiceTypeService } from "../../../../src/commerce/service-types/services/service-type.service.js";
import type { BranchService } from "../../../../src/identity/branches/services/branch.service.js";
import type { TenantInvitationDao } from "../../../../src/identity/auth/daos/tenant-invitation.dao.js";
import type { EmailVerificationTokenDao } from "../../../../src/identity/auth/daos/email-verification-token.dao.js";
import { Role } from "../../../../src/identity/authz/entities/role.entity.js";
import { RoleDao } from "../../../../src/identity/authz/daos/role.dao.js";
import { RoleService } from "../../../../src/identity/authz/services/role.service.js";
import { AuditLog } from "../../../../src/core/audit/entities/audit-log.entity.js";
import { AuditLogDao } from "../../../../src/core/audit/daos/audit-log.dao.js";
import { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { hotpCode, totpCounterAt } from "../../../../src/identity/auth/helpers/totp.js";
import { makeUserRoleDao } from "../../../support/authz-deps.js";
import { setupStaff } from "../../../support/staff.js";

vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

// Integración contra Postgres real (OWASP A4): enrolamiento, segundo paso
// del login, códigos de recuperación, bloqueo, resets y auditoría.
describe("MFA TOTP", () => {
  const tenantId = `${Date.now()}41`;
  const PASSWORD = "correct-password";
  let authService: AuthService;
  let mfaService: MfaService;
  let ownerId = "";
  let ownerEmail = "";
  let cashierId = "";
  let roleIds: Record<string, string> = {};
  let seq = 0;

  const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
  const currentCode = (secret: string, offset = 0) =>
    hotpCode(secret, totpCounterAt(Date.now()) + offset);

  async function createUser(roleKey: string, isPlatformAdmin = false) {
    seq += 1;
    const email = `mfa${seq}.${tenantId}@test.local`;
    const [{ id, publicId }] = await AppDataSource.query(
      `INSERT INTO usuarios (tenant_id, nombre, apellido, email, contrasena, email_verificado_en, es_platform_admin)
       VALUES ($1, 'Mfa', $2, $3, $4, CURRENT_TIMESTAMP, $5)
       RETURNING id::text AS id, public_id::text AS "publicId"`,
      [tenantId, roleKey, email, await hash(PASSWORD, 10), isPlatformAdmin],
    );
    await AppDataSource.query(
      `INSERT INTO user_roles (tenant_id, user_id, role_id) VALUES ($1, $2, $3)`,
      [tenantId, id, roleIds[roleKey]],
    );
    return { id: id as string, publicId: publicId as string, email };
  }

  // Enrola con el código del contador actual; devuelve secreto y códigos de
  // recuperación. Ojo: ese contador queda quemado (anti-replay), el login
  // de los tests usa el contador siguiente, dentro de la ventana ±1.
  async function enroll(userId: string) {
    return inTenant(async () => {
      const { secret, otpauthUri } = await mfaService.beginEnrollment(userId);
      expect(otpauthUri).toContain("otpauth://totp/");
      const { recoveryCodes } = await mfaService.confirmEnrollment(userId, currentCode(secret));
      return { secret, recoveryCodes };
    });
  }

  beforeAll(async () => {
    await AppDataSource.initialize();
    const staff = await setupStaff(AppDataSource, tenantId, ["owner", "cashier"]);
    ownerId = staff.userIds["owner"];
    cashierId = staff.userIds["cashier"];
    roleIds = Object.fromEntries(
      Object.entries(staff.rolePublicIds).map(([key, publicId]) => [key, publicId]),
    );
    // setupStaff devuelve publicIds de rol; para insertar user_roles hacen
    // falta los ids internos.
    const roleRows = await AppDataSource.query(
      `SELECT id::text AS id, clave_sistema AS key FROM roles WHERE tenant_id = $1`,
      [tenantId],
    );
    roleIds = Object.fromEntries(roleRows.map((row: any) => [row.key, row.id]));
    await AppDataSource.query(
      `INSERT INTO subscriptions (tenant_id, plan_id) SELECT $1, id FROM plans WHERE key = 'platform'`,
      [tenantId],
    );
    const hashed = await hash(PASSWORD, 10);
    await AppDataSource.query(`UPDATE usuarios SET contrasena = $2 WHERE tenant_id = $1`, [
      tenantId,
      hashed,
    ]);
    const [{ email }] = await AppDataSource.query(`SELECT email FROM usuarios WHERE id = $1`, [
      ownerId,
    ]);
    ownerEmail = email;

    const userDao = new UserDao(AppDataSource.getRepository(User));
    const roleDao = makeUserRoleDao();
    const auditLogService = new AuditLogService(
      new AuditLogDao(AppDataSource.getRepository(AuditLog)),
    );
    const userMfaDao = new UserMfaDao(AppDataSource.getRepository(UserMfa));
    mfaService = new MfaService(
      userDao,
      roleDao,
      userMfaDao,
      new UserMfaRecoveryCodeDao(AppDataSource.getRepository(UserMfaRecoveryCode)),
      new RefreshTokenDao(AppDataSource.getRepository(RefreshToken)),
      auditLogService,
    );
    const subscriptionDao = new SubscriptionDao(
      AppDataSource.getRepository(
        (await import("../../../../src/app_platform/billing/entities/subscription.entity.js"))
          .Subscription,
      ),
    );
    const refreshTokenDao = new RefreshTokenDao(AppDataSource.getRepository(RefreshToken));
    const roleService = new RoleService(
      new RoleDao(AppDataSource.getRepository(Role)),
      roleDao,
      subscriptionDao,
      auditLogService,
    );
    const sessionService = new SessionService(
      userDao,
      AppDataSource.getRepository(Tenant),
      subscriptionDao,
      roleDao,
      refreshTokenDao,
      auditLogService,
      mfaService,
    );
    const emailVerificationService = new EmailVerificationService(
      userDao,
      {} as EmailVerificationTokenDao,
      auditLogService,
      sessionService,
    );
    authService = new AuthService(
      new TenantRegistrationService(
        userDao,
        AppDataSource.getRepository(Tenant),
        {} as ServiceTypeService,
        {} as BranchService,
        {} as BillingService,
        roleDao,
        roleService,
        {} as TenantInvitationDao,
        auditLogService,
        sessionService,
        emailVerificationService,
      ),
      new EmployeeService(
        userDao,
        new UserBranchService(
          new UserBranchDao(AppDataSource.getRepository(UserBranch)),
          new BranchDao(AppDataSource.getRepository(Branch)),
        ),
        new PlanLimitService(subscriptionDao, userDao, new BranchDao(AppDataSource.getRepository(Branch))),
        roleDao,
        roleService,
        refreshTokenDao,
        auditLogService,
        userMfaDao,
      ),
      sessionService,
      emailVerificationService,
    );
  });

  afterAll(async () => {
    delete process.env.MFA_REQUIRED_FOR_PRIVILEGED;
    process.env.MFA_REQUIRED_FOR_PRIVILEGED = "false";
    await AppDataSource.destroy();
  });

  it("enrola: confirma con código, guarda el secreto cifrado y da 10 códigos de recuperación", async () => {
    const user = await createUser("cashier");
    await inTenant(async () => {
      const { secret } = await mfaService.beginEnrollment(user.id);
      await expect(mfaService.confirmEnrollment(user.id, "000000")).rejects.toThrow(
        "El código no es válido",
      );
      const { recoveryCodes } = await mfaService.confirmEnrollment(user.id, currentCode(secret));
      expect(recoveryCodes).toHaveLength(10);
      const status = await mfaService.getStatus(user.id);
      expect(status.enrolled).toBe(true);
      expect(status.recoveryCodesRemaining).toBe(10);
      const [row] = await AppDataSource.query(
        `SELECT secret_encrypted AS secret, pending_secret_encrypted AS pending FROM user_mfa WHERE user_id = $1`,
        [user.id],
      );
      expect(row.secret).not.toContain(secret);
      expect(row.secret.startsWith("v1:")).toBe(true);
      expect(row.secret.split(":")).toHaveLength(4);
      expect(row.pending).toBeNull();
      const [codes] = await AppDataSource.query(
        `SELECT count(*)::int AS n FROM user_mfa_recovery_codes WHERE user_id = $1 AND code_hash ~ '^[0-9a-f]{64}$'`,
        [user.id],
      );
      expect(codes.n).toBe(10);
    });
  });

  it("login con MFA: sin código no hay sesión; código válido entra; reusado no", async () => {
    const user = await createUser("cashier");
    const { secret } = await enroll(user.id);

    const first = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in first)) throw new Error("debió pedir MFA");
    expect(first).not.toHaveProperty("token");
    expect(first).not.toHaveProperty("user");

    await expect(authService.verifyMfaLogin(first.challengeToken, "000000")).rejects.toThrow(
      "El código no es válido",
    );
    const code = currentCode(secret, 1);
    const session = await authService.verifyMfaLogin(first.challengeToken, code);
    expect(session.token).toEqual(expect.any(String));
    expect(session.user.mfaEnrolled).toBe(true);

    // Mismo código otra vez (anti-replay) y token intermedio reusado con
    // código de recuperación ya quemado: ninguno entra.
    const second = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in second)) throw new Error("debió pedir MFA");
    await expect(authService.verifyMfaLogin(second.challengeToken, code)).rejects.toThrow(
      "El código no es válido",
    );
  });

  it("código de recuperación: entra una vez y el reuso no", async () => {
    const user = await createUser("cashier");
    const { recoveryCodes } = await enroll(user.id);
    const first = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in first)) throw new Error("debió pedir MFA");
    const session = await authService.verifyMfaLogin(first.challengeToken, recoveryCodes[0]);
    expect(session.user.email).toBe(user.email);
    const second = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in second)) throw new Error("debió pedir MFA");
    await expect(
      authService.verifyMfaLogin(second.challengeToken, recoveryCodes[0]),
    ).rejects.toThrow("El código no es válido");
    const status = await inTenant(() => mfaService.getStatus(user.id));
    expect(status.recoveryCodesRemaining).toBe(9);
  });

  it("el token intermedio no sirve como access token en rutas normales", async () => {
    const user = await createUser("cashier");
    await enroll(user.id);
    const result = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in result)) throw new Error("debió pedir MFA");
    const req = { headers: { authorization: `Bearer ${result.challengeToken}` } } as any;
    let status = 0;
    const res = {
      status(code: number) {
        status = code;
        return this;
      },
      json() {
        return this;
      },
    } as any;
    const next = vi.fn();
    authMiddleware(req, res, next);
    expect(status).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("owner sin enrolar: con la bandera activa va a enrolar; apagada, entra", async () => {
    process.env.MFA_REQUIRED_FOR_PRIVILEGED = "true";
    try {
      const result = await authService.login({ email: ownerEmail, password: PASSWORD });
      if ("mfaRequired" in result) throw new Error("sin enrolar no debe pedir código");
      expect(result.user.mfaEnrolled).toBe(false);
      expect(result.user.mfaEnrollmentRequired).toBe(true);
      const access = { isOwner: true, isPlatformAdmin: false, mfaEnrolled: false };
      expect(isMfaEnrollmentBlocked(access, "/api/v1/repair-notes", "")).toBe(true);
      expect(isMfaEnrollmentBlocked(access, "/api/v1/auth", "/employees")).toBe(true);
      expect(isMfaEnrollmentBlocked(access, "/api/v1/auth", "/users/me")).toBe(false);
      expect(isMfaEnrollmentBlocked(access, "/api/v1/auth", "/mfa/enroll/start")).toBe(false);
      expect(
        isMfaEnrollmentBlocked({ ...access, mfaEnrolled: true }, "/api/v1/repair-notes", ""),
      ).toBe(false);
      expect(
        isMfaEnrollmentBlocked(
          { isOwner: false, isPlatformAdmin: false, mfaEnrolled: false },
          "/api/v1/repair-notes",
          "",
        ),
      ).toBe(false);
    } finally {
      process.env.MFA_REQUIRED_FOR_PRIVILEGED = "false";
    }
    const result = await authService.login({ email: ownerEmail, password: PASSWORD });
    if ("mfaRequired" in result) throw new Error("sin enrolar no debe pedir código");
    expect(result.user.mfaEnrollmentRequired).toBe(false);
    expect(
      isMfaEnrollmentBlocked(
        { isOwner: true, isPlatformAdmin: false, mfaEnrolled: false },
        "/api/v1/repair-notes",
        "",
      ),
    ).toBe(false);
  });

  it("bloqueo temporal tras 5 códigos fallidos: ni el correcto entra", async () => {
    const user = await createUser("cashier");
    const { secret } = await enroll(user.id);
    for (let i = 0; i < 5; i++) {
      const attempt = await authService.login({ email: user.email, password: PASSWORD });
      if (!("mfaRequired" in attempt)) throw new Error("debió pedir MFA");
      await expect(authService.verifyMfaLogin(attempt.challengeToken, "000000")).rejects.toThrow(
        "El código no es válido",
      );
    }
    const attempt = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in attempt)) throw new Error("debió pedir MFA");
    await expect(
      authService.verifyMfaLogin(attempt.challengeToken, currentCode(secret, 1)),
    ).rejects.toThrow("Demasiados códigos incorrectos");
  });

  it("desactivar exige contraseña + código; privilegiado con obligatoriedad no puede", async () => {
    const employee = await createUser("cashier");
    const { secret } = await enroll(employee.id);
    await inTenant(async () => {
      await expect(
        mfaService.disable(employee.id, "wrong-password", currentCode(secret, 1)),
      ).rejects.toThrow("La contraseña no es correcta");
      await mfaService.disable(employee.id, PASSWORD, currentCode(secret, 1));
      expect((await mfaService.getStatus(employee.id)).enrolled).toBe(false);
    });

    const owner = await createUser("owner");
    const enrolled = await enroll(owner.id);
    process.env.MFA_REQUIRED_FOR_PRIVILEGED = "true";
    try {
      await inTenant(async () => {
        await expect(
          mfaService.disable(owner.id, PASSWORD, currentCode(enrolled.secret, 1)),
        ).rejects.toThrow("debe mantener la verificación en dos pasos");
      });
    } finally {
      process.env.MFA_REQUIRED_FOR_PRIVILEGED = "false";
    }
  });

  it("regenerar códigos invalida los anteriores", async () => {
    const user = await createUser("cashier");
    const { secret, recoveryCodes } = await enroll(user.id);
    const regenerated = await inTenant(() =>
      mfaService.regenerateRecoveryCodes(user.id, PASSWORD, currentCode(secret, 1)),
    );
    expect(regenerated.recoveryCodes).toHaveLength(10);
    const attempt = await authService.login({ email: user.email, password: PASSWORD });
    if (!("mfaRequired" in attempt)) throw new Error("debió pedir MFA");
    await expect(
      authService.verifyMfaLogin(attempt.challengeToken, recoveryCodes[0]),
    ).rejects.toThrow("El código no es válido");
    const session = await authService.verifyMfaLogin(
      attempt.challengeToken,
      regenerated.recoveryCodes[0],
    );
    expect(session.user.email).toBe(user.email);
  });

  it("reset: owner a empleado sí; a sí mismo, a otro owner o por empleado no; plataforma a owner sí", async () => {
    const employee = await createUser("cashier");
    await enroll(employee.id);
    await inTenant(async () => {
      await expect(mfaService.resetForTenantUser(ownerId, ownerId)).rejects.toThrow(
        "tu propia verificación",
      );
      await expect(mfaService.resetForTenantUser(cashierId, employee.id)).rejects.toThrow(
        "Solo el Administrador",
      );
      await mfaService.resetForTenantUser(ownerId, employee.id);
      expect((await mfaService.getStatus(employee.id)).enrolled).toBe(false);
    });

    const otherOwner = await createUser("owner");
    await enroll(otherOwner.id);
    await inTenant(async () => {
      await expect(mfaService.resetForTenantUser(ownerId, otherOwner.id)).rejects.toThrow(
        "admin de plataforma",
      );
    });
    const platformAdmin = await createUser("cashier", true);
    await expect(
      mfaService.resetByPlatformAdmin(
        { id: platformAdmin.id, email: platformAdmin.email },
        platformAdmin.publicId,
      ),
    ).rejects.toThrow("tu propia verificación");
    const { email } = await mfaService.resetByPlatformAdmin(
      { id: platformAdmin.id, email: platformAdmin.email },
      otherOwner.publicId,
    );
    expect(email).toBe(otherOwner.email);
    const status = await inTenant(() => mfaService.getStatus(otherOwner.id));
    expect(status.enrolled).toBe(false);
  });

  it("auditoría: enrolamiento, login MFA fallido/exitoso y reset quedan registrados", async () => {
    const rows = await AppDataSource.query(
      `SELECT action, count(*)::int AS n FROM audit_logs WHERE tenant_id = $1 GROUP BY action`,
      [tenantId],
    );
    const byAction = Object.fromEntries(rows.map((row: any) => [row.action, row.n]));
    expect(byAction["auth.mfa_enrolled"]).toBeGreaterThan(0);
    expect(byAction["auth.mfa_login_failed"]).toBeGreaterThan(0);
    expect(byAction["auth.mfa_login_succeeded"]).toBeGreaterThan(0);
    expect(byAction["auth.mfa_reset"]).toBeGreaterThan(0);
    expect(byAction["auth.mfa_disabled"]).toBeGreaterThan(0);
    expect(byAction["auth.mfa_recovery_codes_regenerated"]).toBeGreaterThan(0);
  });
});
