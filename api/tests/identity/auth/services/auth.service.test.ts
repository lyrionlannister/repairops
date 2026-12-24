import { hash } from "bcryptjs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthService } from "../../../../src/identity/auth/services/auth.service.js";
import { TenantRegistrationService } from "../../../../src/identity/auth/services/tenant-registration.service.js";
import { EmployeeService } from "../../../../src/identity/auth/services/employee.service.js";
import { SessionService } from "../../../../src/identity/auth/services/session.service.js";
import { EmailVerificationService } from "../../../../src/identity/auth/services/email-verification.service.js";
import type { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import type { User } from "../../../../src/identity/auth/entities/user.entity.js";
import type { Repository } from "typeorm";
import type { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import type { ServiceTypeService } from "../../../../src/commerce/service-types/services/service-type.service.js";
import type { BranchService } from "../../../../src/identity/branches/services/branch.service.js";
import type { UserBranchService } from "../../../../src/identity/branches/services/user-branch.service.js";
import type { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import type { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import type { UserRoleDao } from "../../../../src/identity/auth/daos/user-role.dao.js";
import type { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import type { RefreshTokenDao } from "../../../../src/identity/auth/daos/refresh-token.dao.js";
import type { TenantInvitationDao } from "../../../../src/identity/auth/daos/tenant-invitation.dao.js";
import type { EmailVerificationTokenDao } from "../../../../src/identity/auth/daos/email-verification-token.dao.js";
import type { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import type { RoleService } from "../../../../src/identity/authz/services/role.service.js";
import type { MfaService } from "../../../../src/identity/auth/services/mfa.service.js";
import type { UserMfaDao } from "../../../../src/identity/auth/daos/user-mfa.dao.js";
import { BusinessError } from "../../../../src/core/http/business-error.js";
import { ROLE_PERMISSIONS } from "../../../../src/identity/authz/permissions.js";

// Mock compartido de Stripe (tests/support/stripe-client.mock.ts): con
// pool vmThreads el servicio queda ligado a la instancia del primer
// archivo que lo importa; si cada archivo usa su propia factoría, los
// demás afirman sobre otra instancia (0 llamadas) o sobre el cliente
// real ("Falta STRIPE_PRIVATE_KEY") solo en la suite completa.
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock("../../../../src/app_platform/billing/clients/wompi.client.js", async (importOriginal) =>
  (await import("../../../support/wompi-client.mock.js")).wompiClientModuleMock(importOriginal),
);

// Mismo motivo, para Resend (tests/support/resend-client.mock.ts).
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);
import { resendClientMock } from "../../../support/resend-client.mock.js";

// updateEmployee/toggleUserStatus corren en transacción: en unitario se
// ejecuta directo sin AppDataSource (mismo criterio que billing.service.test).
vi.mock("../../../../src/core/database/transaction-context.js", () => ({
  runInTransaction: async (fn: () => Promise<unknown>) => fn(),
  getTransactionManager: () => undefined,
}));

function makeUserRoleDao(rolesByUser: Record<string, string[]> = {}): UserRoleDao {
  return {
    findRolesOf: vi.fn((id: string) =>
      Promise.resolve(
        (rolesByUser[id] ?? ["owner"]).map((key) => ({
          id: key,
          publicId: key,
          systemKey: key,
          rolePermissions: (ROLE_PERMISSIONS[key as keyof typeof ROLE_PERMISSIONS] ?? []).map(
            (permission) => ({ permission }),
          ),
        })),
      ),
    ),
    findAllOfTenant: vi.fn().mockResolvedValue(new Map(Object.entries(rolesByUser))),
    findSystemRoleKeysOfTenant: vi.fn().mockResolvedValue(new Map(Object.entries(rolesByUser))),
    replaceForUser: vi.fn().mockResolvedValue(undefined),
    findRolePublicIdsOf: vi.fn((id: string) => Promise.resolve(rolesByUser[id] ?? ["owner"])),
    countActiveOwners: vi.fn().mockResolvedValue(1),
  } as unknown as UserRoleDao;
}

// Roles del sistema como entidades mínimas: id y publicId son la clave, para
// que las aserciones viejas sobre ["employee", "cashier"] sigan legibles.
function makeRoleService(): RoleService {
  const systemRole = (key: string) => ({ id: key, publicId: key, systemKey: key });
  return {
    seedSystemRoles: vi.fn().mockResolvedValue({
      owner: systemRole("owner"),
      cashier: systemRole("cashier"),
      technician: systemRole("technician"),
      employee: systemRole("employee"),
    }),
    resolveRoles: vi.fn((publicIds: readonly string[] | undefined) => {
      const unique = [...new Set(publicIds ?? [])];
      if (unique.length === 0) return Promise.reject(new BusinessError("Elige al menos un rol"));
      if (unique.includes("owner") && unique.length > 1) {
        return Promise.reject(new BusinessError("El administrador no se combina con otros roles"));
      }
      return Promise.resolve(unique.map(systemRole));
    }),
    listRoles: vi.fn().mockResolvedValue([]),
  } as unknown as RoleService;
}

function makeBillingService(): BillingService {
  return {
    createCustomerForTenant: vi.fn().mockResolvedValue("cus_test123"),
    startSubscription: vi.fn().mockResolvedValue({}),
    startSubscriptionWithoutPlan: vi.fn().mockResolvedValue({}),
  } as unknown as BillingService;
}

function makePlanLimitService(): PlanLimitService {
  return {
    withCapacity: vi.fn((_resource: string, fn: () => Promise<unknown>) => fn()),
  } as unknown as PlanLimitService;
}

// findCurrent() -> null: ningún test de login ejercita el gate de 'incomplete'
// a propósito, así se comporta igual que antes de agregarlo.
function makeSubscriptionDao(): SubscriptionDao {
  return { findCurrent: vi.fn().mockResolvedValue(null) } as unknown as SubscriptionDao;
}

function makeServiceTypeService(): ServiceTypeService {
  return { seed: vi.fn() } as unknown as ServiceTypeService;
}

function makeBranchService(): BranchService {
  return { seed: vi.fn() } as unknown as BranchService;
}

function makeUserBranchService(): UserBranchService {
  return {
    normalize: vi.fn().mockResolvedValue({ branchIds: ["1"], primaryBranchId: "1" }),
    assign: vi.fn().mockResolvedValue(undefined),
    getAssignments: vi.fn().mockResolvedValue(new Map()),
  } as unknown as UserBranchService;
}

function makeRefreshTokenDao(): RefreshTokenDao {
  return {
    create: vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve({ id: "1", ...(data as object) })),
    update: vi.fn().mockResolvedValue(undefined),
    findByTokenHash: vi.fn().mockResolvedValue(null),
    revokeAllForUser: vi.fn().mockResolvedValue(undefined),
  } as unknown as RefreshTokenDao;
}

function makeTenantInvitationDao(): TenantInvitationDao {
  return {
    findByTokenHash: vi.fn().mockResolvedValue(null),
    consume: vi.fn().mockResolvedValue(true),
    create: vi.fn().mockResolvedValue({}),
    listPending: vi.fn().mockResolvedValue([]),
  } as unknown as TenantInvitationDao;
}

function makeEmailVerificationTokenDao(): EmailVerificationTokenDao {
  return {
    findPendingForUser: vi.fn().mockResolvedValue(null),
    consume: vi.fn().mockResolvedValue(true),
    registerFailedAttempt: vi.fn().mockResolvedValue(1),
    create: vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve({ id: "1", ...(data as object) })),
    invalidatePendingForUser: vi.fn().mockResolvedValue(undefined),
  } as unknown as EmailVerificationTokenDao;
}

// MFA sin enrolar por defecto: el login sigue el camino de siempre (la
// bandera obligatoria además va apagada en tests/setup.ts).
function makeMfaService(): MfaService {
  return {
    isEnrolled: vi.fn().mockResolvedValue(false),
    verifyLoginCode: vi.fn().mockResolvedValue(null),
  } as unknown as MfaService;
}

function makeUserMfaDao(): UserMfaDao {
  return {
    findByUserId: vi.fn().mockResolvedValue(null),
    findEnrolledUserIds: vi.fn().mockResolvedValue(new Set()),
  } as unknown as UserMfaDao;
}

function makeAuditLogService(): AuditLogService {
  return {
    record: vi.fn().mockResolvedValue(undefined),
    recordForCurrentActor: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogService;
}

// Composición completa de la fachada: los tests pasan solo lo que varían y
// el resto sale de las factorías de arriba. Las dependencias compartidas
// (userDao, bitácora, refresh, roles) son la misma instancia en los 4
// servicios, igual que las resuelve tsyringe en producción.
function makeAuthService(deps: {
  userDao: UserDao;
  tenantRepository?: Repository<Tenant>;
  billingService?: BillingService;
  userRoleDao?: UserRoleDao;
  refreshTokenDao?: RefreshTokenDao;
  tenantInvitationDao?: TenantInvitationDao;
  emailVerificationTokenDao?: EmailVerificationTokenDao;
  auditLogService?: AuditLogService;
  mfaService?: MfaService;
  userMfaDao?: UserMfaDao;
}): AuthService {
  const tenantRepository = deps.tenantRepository ?? makeTenantRepository();
  const userRoleDao = deps.userRoleDao ?? makeUserRoleDao();
  const refreshTokenDao = deps.refreshTokenDao ?? makeRefreshTokenDao();
  const auditLogService = deps.auditLogService ?? makeAuditLogService();
  const roleService = makeRoleService();
  const sessionService = new SessionService(
    deps.userDao,
    tenantRepository,
    makeSubscriptionDao(),
    userRoleDao,
    refreshTokenDao,
    auditLogService,
    deps.mfaService ?? makeMfaService(),
  );
  const emailVerificationService = new EmailVerificationService(
    deps.userDao,
    deps.emailVerificationTokenDao ?? makeEmailVerificationTokenDao(),
    auditLogService,
    sessionService,
  );
  return new AuthService(
    new TenantRegistrationService(
      deps.userDao,
      tenantRepository,
      makeServiceTypeService(),
      makeBranchService(),
      deps.billingService ?? makeBillingService(),
      userRoleDao,
      roleService,
      deps.tenantInvitationDao ?? makeTenantInvitationDao(),
      auditLogService,
      sessionService,
      emailVerificationService,
    ),
    new EmployeeService(
      deps.userDao,
      makeUserBranchService(),
      makePlanLimitService(),
      userRoleDao,
      roleService,
      refreshTokenDao,
      auditLogService,
      deps.userMfaDao ?? makeUserMfaDao(),
    ),
    sessionService,
    emailVerificationService,
  );
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "1",
    publicId: "01a205b6-ac88-71bd-9308-81a096468dfb",
    tenantId: "11111111-1111-1111-1111-111111111111",
    firstName: "Admin",
    lastName: "User",
    email: "admin@example.com",
    password: "",
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as User;
}

const MX_HOST = "app.kaltrafix.mx";

function makeTenantRepository(): Repository<Tenant> {
  return {
    create: vi.fn((data: any) => data),
    findOneByOrFail: vi.fn().mockResolvedValue({
      id: "11111111-1111-1111-1111-111111111111",
      publicId: "01a205b6-0000-7000-8000-00000000aaaa",
    }),
    save: vi.fn((tenant: any) =>
      Promise.resolve({ id: "11111111-1111-1111-1111-111111111111", ...tenant }),
    ),
  } as unknown as Repository<Tenant>;
}

describe("AuthService.login", () => {
  it("rejects an email that isn't registered", async () => {
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    await expect(
      service.login({ email: "nobody@example.com", password: "whatever" }),
    ).rejects.toThrow("Correo o contraseña inválidos");
  });

  it("rejects an incorrect password", async () => {
    const hashed = await hash("correct-password", 10);
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser({ password: hashed })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    await expect(
      service.login({ email: "admin@example.com", password: "wrong-password" }),
    ).rejects.toThrow("Correo o contraseña inválidos");
  });

  it("rejects an inactive user even with the correct password", async () => {
    const hashed = await hash("correct-password", 10);
    const userDao = {
      findByEmailAcrossTenants: vi
        .fn()
        .mockResolvedValue(makeUser({ password: hashed, isActive: false })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    await expect(
      service.login({ email: "admin@example.com", password: "correct-password" }),
    ).rejects.toThrow("Correo o contraseña inválidos");
  });

  it("returns a token and strips the password on a correct login", async () => {
    const hashed = await hash("correct-password", 10);
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser({ password: hashed })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    const result = await service.login({
      email: "admin@example.com",
      password: "correct-password",
    });

    if ("mfaRequired" in result) throw new Error("login no debió pedir MFA");
    expect(result.token).toEqual(expect.any(String));
    expect(result.user).not.toHaveProperty("password");
    expect(result.user.email).toBe("admin@example.com");
    expect(result.user.roles).toEqual(["owner"]);
    expect(result.user.isOwner).toBe(true);
    expect(result.user.permissions).toContain("cash.authorize-variance");
    expect(result.user.permissions).not.toContain("platform.templates.manage");
  });

  it("la sesión marca isOwner solo si tiene el rol owner del tenant", async () => {
    const hashed = await hash("correct-password", 10);
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser({ password: hashed })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao,
      userRoleDao: makeUserRoleDao({ "1": ["cashier"] }),
    });

    const result = await service.login({
      email: "admin@example.com",
      password: "correct-password",
    });

    if ("mfaRequired" in result) throw new Error("login no debió pedir MFA");
    expect(result.user.roles).toEqual(["cashier"]);
    expect(result.user.isOwner).toBe(false);
  });

  it("el JWT solo lleva identidad: ni roles ni flag de plataforma", async () => {
    const hashed = await hash("correct-password", 10);
    const userDao = {
      findByEmailAcrossTenants: vi
        .fn()
        .mockResolvedValue(makeUser({ password: hashed, isPlatformAdmin: true })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    const { token } = await service.login({
      email: "admin@example.com",
      password: "correct-password",
    });
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());

    // iss/aud fijados (OWASP B3); sigue sin roles ni flag de plataforma.
    expect(Object.keys(payload).sort()).toEqual([
      "aud",
      "email",
      "exp",
      "iat",
      "id",
      "iss",
      "tenantId",
    ]);
    expect(payload.iss).toBe("repairops-api");
    expect(payload.aud).toBe("repairops-client");
    expect(payload.id).toBe("01a205b6-ac88-71bd-9308-81a096468dfb");
    expect(payload.tenantId).toBe("01a205b6-0000-7000-8000-00000000aaaa");
  });
});

describe("AuthService.register", () => {
  beforeEach(() => {
    process.env.REGISTRATION_MODE = "open";
  });
  afterEach(() => {
    delete process.env.REGISTRATION_MODE;
  });
  it("creates a new tenant and makes the registering user its owner", async () => {
    const create = vi.fn().mockImplementation((data) => Promise.resolve(makeUser(data)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const tenantRepository = makeTenantRepository();
    const billingService = makeBillingService();
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    resendClientMock.sendVerificationEmail.mockClear();
    const service = makeAuthService({
      userDao: userDao,
      tenantRepository: tenantRepository,
      billingService: billingService,
      emailVerificationTokenDao,
    });

    const result = await service.register({
      firstName: "New",
      lastName: "User",
      email: "new@example.com",
      password: "plain-text-password",
    }, undefined, MX_HOST);

    expect(tenantRepository.save).toHaveBeenCalledOnce();
    const persisted = create.mock.calls[0][0];
    expect(persisted).not.toHaveProperty("role");
    expect(persisted.isPlatformAdmin).toBe(false);
    // El owner público nace sin verificar: solo lo levanta el enlace que
    // manda issueEmailVerification (ver AuthService.register).
    expect(persisted.emailVerifiedAt).toBeNull();
    expect(tenantRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ country: "MX", billingProvider: "stripe", currency: "MXN" }),
    );
    expect(billingService.createCustomerForTenant).toHaveBeenCalledWith(
      "stripe",
      expect.objectContaining({ email: "new@example.com" }),
    );
    expect(billingService.startSubscriptionWithoutPlan).toHaveBeenCalledWith("cus_test123");
    expect(persisted.password).not.toBe("plain-text-password");
    expect(result.token).toBeTruthy();
    expect(emailVerificationTokenDao.create).toHaveBeenCalledOnce();
    expect(resendClientMock.sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "new@example.com" }),
    );
  });

  it("un registro desde un host que no es .mx crea el taller en Colombia con Wompi", async () => {
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation((data) => Promise.resolve(makeUser(data))),
    } as unknown as UserDao;
    const tenantRepository = makeTenantRepository();
    const billingService = makeBillingService();
    vi.mocked(billingService.createCustomerForTenant).mockResolvedValueOnce(null);
    const service = makeAuthService({ userDao, tenantRepository, billingService });

    await service.register(
      {
        firstName: "Taller",
        lastName: "Bogotá",
        email: "co@example.com",
        password: "plain-text-password",
      },
      undefined,
      "app.kaltrafix.com.co",
    );

    expect(tenantRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ country: "CO", billingProvider: "wompi", currency: "COP" }),
    );
    expect(billingService.createCustomerForTenant).toHaveBeenCalledWith(
      "wompi",
      expect.objectContaining({ email: "co@example.com" }),
    );
    expect(billingService.startSubscriptionWithoutPlan).toHaveBeenCalledWith(null);
  });

  it("registerPlatformAdmin creates its own tenant with an owner flagged as platform admin", async () => {
    const create = vi.fn().mockImplementation((data) => Promise.resolve(makeUser(data)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const tenantRepository = makeTenantRepository();
    const billingService = makeBillingService();
    resendClientMock.sendVerificationEmail.mockClear();
    const service = makeAuthService({
      userDao: userDao,
      tenantRepository: tenantRepository,
      billingService: billingService,
    });

    await service.registerPlatformAdmin({
      firstName: "Admin",
      lastName: "Plataforma",
      email: "root@example.com",
      password: "plain-text-password",
    });

    expect(tenantRepository.save).toHaveBeenCalledOnce();
    expect(create.mock.calls[0][0]).toMatchObject({ isPlatformAdmin: true });
    // Un admin de plataforma no pasa por el gate: nace ya verificado.
    expect(create.mock.calls[0][0].emailVerifiedAt).toEqual(expect.any(Date));
    expect(billingService.startSubscription).toHaveBeenCalledWith("platform", "active");
    expect(resendClientMock.sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("rejects a duplicate email without creating an orphan tenant", async () => {
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser()),
      create: vi.fn(),
    } as unknown as UserDao;
    const tenantRepository = makeTenantRepository();
    const service = makeAuthService({
      userDao: userDao,
      tenantRepository: tenantRepository,
    });

    await expect(
      service.register({
        firstName: "Another",
        lastName: "User",
        email: "admin@example.com",
        password: "whatever123",
      }, undefined, MX_HOST),
    ).rejects.toThrow("No pudimos completar el registro con ese correo");
    expect(tenantRepository.save).not.toHaveBeenCalled();
  });
});

describe("AuthService.createEmployee", () => {
  it("creates an employee under the current tenant, never a new one", async () => {
    const create = vi.fn().mockImplementation((data) => Promise.resolve(makeUser(data)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const userRoleDao = makeUserRoleDao();
    const service = makeAuthService({
      userDao: userDao,
      userRoleDao: userRoleDao,
    });

    await service.createEmployee({
      firstName: "Tech",
      lastName: "One",
      email: "tech@example.com",
      password: "plain-text-password",
      roles: ["employee", "cashier"],
      salaryAmount: 4500,
      payCycle: "weekly",
    });

    const persisted = create.mock.calls[0][0];
    expect(userRoleDao.replaceForUser).toHaveBeenCalledWith(expect.anything(), [
      "employee",
      "cashier",
    ]);
    expect(persisted.salaryAmount).toBe("4500.00");
    expect(persisted.payCycle).toBe("weekly");
    expect(persisted.password).not.toBe("plain-text-password");
  });

  it("rejects a duplicate email within the tenant", async () => {
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser()),
      create: vi.fn(),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    await expect(
      service.createEmployee({
        firstName: "Dup",
        lastName: "User",
        email: "admin@example.com",
        password: "whatever123",
        roles: ["cashier"],
      }),
    ).rejects.toThrow("Correo electrónico ya registrado");
  });

  it.each([
    [["owner", "cashier"], "El administrador no se combina con otros roles"],
    [[], "Elige al menos un rol"],
  ])("rechaza roles %j", async (roles, message) => {
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
    });

    await expect(
      service.createEmployee({
        firstName: "X",
        lastName: "Y",
        email: "x@example.com",
        password: "whatever123",
        roles,
      }),
    ).rejects.toThrow(message);
    expect(userDao.create).not.toHaveBeenCalled();
  });
});

describe("AuthService.listEmployees", () => {
  it("only returns the fields a <Select> needs", async () => {
    const userDao = {
      findAll: vi
        .fn()
        .mockResolvedValue([
          makeUser({ id: "1", publicId: "p-1" }),
          makeUser({ id: "2", publicId: "p-2" }),
        ]),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao: userDao,
      userRoleDao: makeUserRoleDao({ "1": ["owner"], "2": ["employee", "cashier"] }),
    });

    const employees = await service.listEmployees();

    expect(employees).toEqual([
      {
        id: "1",
        publicId: "p-1",
        firstName: "Admin",
        lastName: "User",
        isActive: true,
        roles: ["owner"],
        systemRoleKeys: ["owner"],
      },
      {
        id: "2",
        publicId: "p-2",
        firstName: "Admin",
        lastName: "User",
        isActive: true,
        roles: ["employee", "cashier"],
        systemRoleKeys: ["employee", "cashier"],
      },
    ]);
  });
});

describe("AuthService.register modes", () => {
  afterEach(() => {
    delete process.env.REGISTRATION_MODE;
  });

  const basePayload = {
    firstName: "New",
    lastName: "User",
    email: "new@example.com",
    password: "plain-text-password",
  };

  it("rejects public registration when the mode is closed", async () => {
    process.env.REGISTRATION_MODE = "closed";
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: vi.fn() } as unknown as UserDao,
    });
    await expect(service.register(basePayload, undefined, MX_HOST)).rejects.toThrow("El registro está cerrado");
  });

  it("allows public registration by default (open) with no env var set", async () => {
    const create = vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve(makeUser(data as object)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao,
      billingService: makeBillingService(),
    });
    const result = await service.register(basePayload, undefined, MX_HOST);
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(create).toHaveBeenCalledOnce();
  });

  it("requires an invitation token in invite mode", async () => {
    process.env.REGISTRATION_MODE = "invite";
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: vi.fn() } as unknown as UserDao,
    });
    await expect(service.register(basePayload, undefined, MX_HOST)).rejects.toThrow(
      "Se requiere un token de invitación",
    );
  });

  it("rejects an invalid invitation token in invite mode without creating a tenant", async () => {
    process.env.REGISTRATION_MODE = "invite";
    const tenantRepository = makeTenantRepository();
    const service = makeAuthService({
      userDao: {
        findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
      } as unknown as UserDao,
      tenantRepository,
      tenantInvitationDao: {
        consume: vi.fn().mockResolvedValue(false),
      } as unknown as TenantInvitationDao,
    });
    await expect(service.register({ ...basePayload, invitationToken: "nope" }, undefined, MX_HOST)).rejects.toThrow(
      "Invitación inválida o expirada",
    );
    expect(tenantRepository.save).not.toHaveBeenCalled();
  });

  it("accepts a valid invitation and consumes it exactly once", async () => {
    process.env.REGISTRATION_MODE = "invite";
    const consume = vi.fn().mockResolvedValue(true);
    const tenantInvitationDao = { consume } as unknown as TenantInvitationDao;
    const create = vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve(makeUser(data as object)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao,
      tenantInvitationDao,
      billingService: makeBillingService(),
    });
    const result = await service.register({ ...basePayload, invitationToken: "tok123" }, undefined, MX_HOST);
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(consume).toHaveBeenCalledOnce();
  });

  it("dos registros paralelos con la misma invitación: solo uno crea taller (OWASP M5)", async () => {
    process.env.REGISTRATION_MODE = "invite";
    // consume atómico como el UPDATE condicional real: el primero gana.
    let consumed = false;
    const consume = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (consumed) return false;
      consumed = true;
      return true;
    });
    const create = vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve(makeUser(data as object)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const tenantRepository = makeTenantRepository();
    const service = makeAuthService({
      userDao,
      tenantRepository,
      tenantInvitationDao: { consume } as unknown as TenantInvitationDao,
      billingService: makeBillingService(),
    });

    const results = await Promise.allSettled([
      service.register({ ...basePayload, email: "uno@example.com", invitationToken: "tok" }),
      service.register({ ...basePayload, email: "dos@example.com", invitationToken: "tok" }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.message).toContain("Invitación inválida o expirada");
    expect(tenantRepository.save).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
  });

  it("correo ya registrado no quema la invitación", async () => {
    process.env.REGISTRATION_MODE = "invite";
    const consume = vi.fn().mockResolvedValue(true);
    const service = makeAuthService({
      userDao: {
        findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser()),
        create: vi.fn(),
      } as unknown as UserDao,
      tenantInvitationDao: { consume } as unknown as TenantInvitationDao,
    });
    await expect(service.register({ ...basePayload, invitationToken: "tok123" })).rejects.toThrow(
      "No pudimos completar el registro con ese correo",
    );
    expect(consume).not.toHaveBeenCalled();
  });
});

describe("AuthService.verifyEmail", () => {
  // OWASP M4: correo + código atado al usuario, 1 h de validez, quema tras
  // 5 fallos, no reutilizable.
  const CODE = "123456";
  const makeRow = async (overrides: object = {}) => {
    const { createHash } = await import("node:crypto");
    return {
      id: "20",
      userId: "1",
      tenantId: "11111111-1111-1111-1111-111111111111",
      tokenHash: createHash("sha256").update(CODE).digest("hex"),
      consumedAt: null,
      attempts: 0,
      expiresAt: new Date(Date.now() + 3_600_000),
      ...overrides,
    } as unknown as import("../../../../src/identity/auth/entities/email-verification-token.entity.js").EmailVerificationToken;
  };
  const makeVerifyService = (
    emailVerificationTokenDao: EmailVerificationTokenDao,
    user: User | null = makeUser({ emailVerifiedAt: null }),
  ) => {
    const update = vi.fn().mockResolvedValue(makeUser({ emailVerifiedAt: new Date() }));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(user),
      update,
    } as unknown as UserDao;
    return { service: makeAuthService({ userDao, emailVerificationTokenDao }), update };
  };

  it("marks the user verified and consumes the code", async () => {
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    vi.mocked(emailVerificationTokenDao.findPendingForUser).mockResolvedValue(await makeRow());
    const { service, update } = makeVerifyService(emailVerificationTokenDao);

    const result = await service.verifyEmail("admin@example.com", CODE);

    expect(update).toHaveBeenCalledWith("1", { emailVerifiedAt: expect.any(Date) });
    expect(emailVerificationTokenDao.consume).toHaveBeenCalledWith("20");
    expect(result.emailVerifiedAt).toEqual(expect.any(Date));
  });

  it("el código de otro usuario no verifica este correo y cuenta como fallo", async () => {
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    // El código pendiente de ESTE usuario es 123456; se presenta el de otro.
    vi.mocked(emailVerificationTokenDao.findPendingForUser).mockResolvedValue(await makeRow());
    const { service, update } = makeVerifyService(emailVerificationTokenDao);

    await expect(service.verifyEmail("admin@example.com", "654321")).rejects.toThrow(
      "El código de verificación es inválido o expiró",
    );
    expect(update).not.toHaveBeenCalled();
    expect(emailVerificationTokenDao.registerFailedAttempt).toHaveBeenCalledWith("20", 5);
  });

  it("correo inexistente o ya verificado: mismo mensaje genérico", async () => {
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    const { service } = makeVerifyService(emailVerificationTokenDao, null);
    await expect(service.verifyEmail("nadie@example.com", CODE)).rejects.toThrow(
      "El código de verificación es inválido o expiró",
    );
    const verified = makeVerifyService(
      emailVerificationTokenDao,
      makeUser({ emailVerifiedAt: new Date() }),
    ).service;
    await expect(verified.verifyEmail("admin@example.com", CODE)).rejects.toThrow(
      "El código de verificación es inválido o expiró",
    );
  });

  it("tras 5 fallos el código se quema y ni el código correcto sirve", async () => {
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    const row = await makeRow();
    vi.mocked(emailVerificationTokenDao.findPendingForUser).mockImplementation(async () =>
      row.consumedAt ? null : row,
    );
    // El DAO real quema al llegar al máximo; el mock replica ese efecto.
    vi.mocked(emailVerificationTokenDao.registerFailedAttempt).mockImplementation(
      async (_id: string, max: number) => {
        row.attempts += 1;
        if (row.attempts >= max) row.consumedAt = new Date();
        return row.attempts;
      },
    );
    const { service, update } = makeVerifyService(emailVerificationTokenDao);

    for (let i = 0; i < 5; i++) {
      await expect(service.verifyEmail("admin@example.com", "000000")).rejects.toThrow(
        "inválido o expiró",
      );
    }
    expect(row.consumedAt).not.toBeNull();
    await expect(service.verifyEmail("admin@example.com", CODE)).rejects.toThrow(
      "inválido o expiró",
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("un código vencido (más de 1 h) no sirve", async () => {
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    vi.mocked(emailVerificationTokenDao.findPendingForUser).mockResolvedValue(
      await makeRow({ expiresAt: new Date(Date.now() - 1000) }),
    );
    const { service, update } = makeVerifyService(emailVerificationTokenDao);
    await expect(service.verifyEmail("admin@example.com", CODE)).rejects.toThrow(
      "inválido o expiró",
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("el código no es reutilizable: el segundo uso se rechaza", async () => {
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    vi.mocked(emailVerificationTokenDao.findPendingForUser).mockResolvedValue(await makeRow());
    vi.mocked(emailVerificationTokenDao.consume)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const { service } = makeVerifyService(emailVerificationTokenDao);
    await service.verifyEmail("admin@example.com", CODE);
    await expect(service.verifyEmail("admin@example.com", CODE)).rejects.toThrow("ya fue usado");
  });

  it("el código emitido vence en 1 hora y el enlace lleva correo + código", async () => {
    const create = vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve(makeUser(data as object)));
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create,
    } as unknown as UserDao;
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    resendClientMock.sendVerificationEmail.mockClear();
    const service = makeAuthService({ userDao, emailVerificationTokenDao });
    const before = Date.now();
    await service.register({
      firstName: "New",
      lastName: "User",
      email: "nuevo@example.com",
      password: "plain-text-password",
    });
    const created = vi.mocked(emailVerificationTokenDao.create).mock.calls[0][0] as {
      expiresAt: Date;
      attempts: number;
    };
    expect(created.attempts).toBe(0);
    expect(created.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 3_600_000 - 1000);
    expect(created.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 3_600_000);
    expect(resendClientMock.sendVerificationEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        verifyUrl: expect.stringContaining("email=nuevo%40example.com&code="),
      }),
    );
  });
});

describe("AuthService.resendVerificationEmail", () => {
  it("invalidates pending tokens and issues a new one", async () => {
    const user = makeUser({ emailVerifiedAt: null });
    const userDao = { findById: vi.fn().mockResolvedValue(user) } as unknown as UserDao;
    const emailVerificationTokenDao = makeEmailVerificationTokenDao();
    resendClientMock.sendVerificationEmail.mockClear();
    const service = makeAuthService({ userDao, emailVerificationTokenDao });

    await service.resendVerificationEmail("1");

    expect(emailVerificationTokenDao.invalidatePendingForUser).toHaveBeenCalledWith(
      user.id,
      user.tenantId,
    );
    expect(emailVerificationTokenDao.create).toHaveBeenCalledOnce();
    expect(resendClientMock.sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it("rejects when the email is already verified", async () => {
    const userDao = {
      findById: vi.fn().mockResolvedValue(makeUser({ emailVerifiedAt: new Date() })),
    } as unknown as UserDao;
    const service = makeAuthService({ userDao });
    await expect(service.resendVerificationEmail("1")).rejects.toThrow(
      "Tu correo ya está verificado",
    );
  });
});

describe("AuthService.login sessions", () => {
  it("issues a 15-minute access token and a refresh token", async () => {
    const hashed = await hash("correct-password", 10);
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(makeUser({ password: hashed })),
    } as unknown as UserDao;
    const service = makeAuthService({ userDao });
    const result = await service.login({
      email: "admin@example.com",
      password: "correct-password",
    });
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(result.refreshToken).not.toBe(result.token);
    const payload = JSON.parse(Buffer.from(result.token.split(".")[1], "base64url").toString()) as {
      exp: number;
      iat: number;
    };
    expect(payload.exp - payload.iat).toBe(900);
  });

  it("records failed logins in the audit log without revealing which check failed", async () => {
    const auditLogService = makeAuditLogService();
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
    } as unknown as UserDao;
    const service = makeAuthService({ userDao, auditLogService });
    await expect(
      service.login({ email: "nobody@example.com", password: "whatever" }),
    ).rejects.toThrow("Correo o contraseña inválidos");
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth.login_failed",
        details: { reason: "email_not_found" },
      }),
    );
  });
});

describe("AuthService.refreshSession", () => {
  const makeRow = (overrides: object = {}) =>
    ({
      id: "10",
      userId: "1",
      tenantId: "11111111-1111-1111-1111-111111111111",
      tokenHash: "abc",
      replacedByTokenHash: null,
      revokedAt: null,
      sessionStartedAt: new Date(),
      expiresAt: new Date(Date.now() + 3_600_000),
      ...overrides,
    }) as unknown as import("../../../../src/identity/auth/entities/refresh-token.entity.js").RefreshToken;

  it("rotates the refresh token and returns a new session", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    vi.mocked(refreshTokenDao.findByTokenHash).mockResolvedValue(makeRow());
    const userDao = {
      findById: vi.fn().mockResolvedValue(makeUser()),
    } as unknown as UserDao;
    const service = makeAuthService({ userDao, refreshTokenDao });
    const result = await service.refreshSession("old-token");
    expect(result.token).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(refreshTokenDao.update).toHaveBeenCalledWith(
      "10",
      expect.objectContaining({
        revokedAt: expect.any(Date),
        replacedByTokenHash: expect.any(String),
      }),
    );
  });

  it("revokes the whole family when a rotated token is reused", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    vi.mocked(refreshTokenDao.findByTokenHash).mockResolvedValue(
      makeRow({ revokedAt: new Date(), replacedByTokenHash: "def" }),
    );
    const service = makeAuthService({
      userDao: {} as unknown as UserDao,
      refreshTokenDao,
    });
    await expect(service.refreshSession("old-token")).rejects.toThrow("Sesión expirada");
    expect(refreshTokenDao.revokeAllForUser).toHaveBeenCalledWith(
      "1",
      "11111111-1111-1111-1111-111111111111",
    );
  });

  it("rejects expired and unknown refresh tokens", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    vi.mocked(refreshTokenDao.findByTokenHash).mockResolvedValue(
      makeRow({ expiresAt: new Date(Date.now() - 1_000) }),
    );
    const service = makeAuthService({
      userDao: {} as unknown as UserDao,
      refreshTokenDao,
    });
    await expect(service.refreshSession("old-token")).rejects.toThrow("Sesión expirada");
    vi.mocked(refreshTokenDao.findByTokenHash).mockResolvedValue(null);
    await expect(service.refreshSession("nope")).rejects.toThrow("Sesión expirada");
  });
});

describe("AuthService sesión absoluta y revocación (OWASP M2)", () => {
  // updateEmployee/toggleUserStatus abren transacción real: en la suite
  // completa el mock de transaction-context puede no aplicar (módulo ya
  // ligado por otro archivo), así que se asegura la conexión. Los DAOs
  // siguen mockeados; la transacción va vacía.
  let initializedHere = false;
  beforeAll(async () => {
    if (!process.env.DB_NAME) return;
    const { default: AppDataSource } = await import("../../../../src/core/config/data-source.js");
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
      initializedHere = true;
    }
  });
  afterAll(async () => {
    if (!initializedHere) return;
    const { default: AppDataSource } = await import("../../../../src/core/config/data-source.js");
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  });
  const DAY_MS = 24 * 60 * 60 * 1000;
  const makeRefreshRow = (overrides: object = {}) =>
    ({
      id: "10",
      userId: "1",
      tenantId: "11111111-1111-1111-1111-111111111111",
      tokenHash: "abc",
      replacedByTokenHash: null,
      revokedAt: null,
      sessionStartedAt: new Date(),
      expiresAt: new Date(Date.now() + 3_600_000),
      ...overrides,
    }) as unknown as import("../../../../src/identity/auth/entities/refresh-token.entity.js").RefreshToken;

  it("pasados 30 días del login original el refresh se rechaza y se revoca la familia", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    vi.mocked(refreshTokenDao.findByTokenHash).mockResolvedValue(
      makeRefreshRow({ sessionStartedAt: new Date(Date.now() - 31 * DAY_MS) }),
    );
    const service = makeAuthService({
      userDao: { findById: vi.fn().mockResolvedValue(makeUser()) } as unknown as UserDao,
      refreshTokenDao,
    });
    await expect(service.refreshSession("old-token")).rejects.toThrow("Sesión expirada");
    expect(refreshTokenDao.revokeAllForUser).toHaveBeenCalledWith(
      "1",
      "11111111-1111-1111-1111-111111111111",
    );
    expect(refreshTokenDao.create).not.toHaveBeenCalled();
  });

  it("la rotación conserva el login original y acota la expiración a los 30 días", async () => {
    const sessionStartedAt = new Date(Date.now() - 29 * DAY_MS);
    const refreshTokenDao = makeRefreshTokenDao();
    vi.mocked(refreshTokenDao.findByTokenHash).mockResolvedValue(
      makeRefreshRow({ sessionStartedAt }),
    );
    const service = makeAuthService({
      userDao: { findById: vi.fn().mockResolvedValue(makeUser()) } as unknown as UserDao,
      refreshTokenDao,
    });
    await service.refreshSession("old-token");
    const created = vi.mocked(refreshTokenDao.create).mock.calls[0][0] as {
      sessionStartedAt: Date;
      expiresAt: Date;
    };
    expect(created.sessionStartedAt).toEqual(sessionStartedAt);
    // No 7 días desde hoy: vence al cumplir 30 días del login original.
    expect(created.expiresAt.getTime()).toBe(sessionStartedAt.getTime() + 30 * DAY_MS);
  });

  const employeeTarget = () =>
    makeUser({ id: "5", email: "empleado@example.com", tenantId: "tenant-1" });
  const makeUpdateService = (refreshTokenDao: RefreshTokenDao) => {
    const target = employeeTarget();
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      findById: vi.fn().mockResolvedValue(target),
      update: vi.fn(async (_id: string, data: object) => ({ ...target, ...data })),
    } as unknown as UserDao;
    return makeAuthService({ userDao, refreshTokenDao });
  };
  const baseUpdate = {
    firstName: "Empleado",
    lastName: "Uno",
    email: "empleado@example.com",
    roles: ["cashier"],
  };

  it("cambiar la contraseña por admin revoca las sesiones del empleado", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    const service = makeUpdateService(refreshTokenDao);
    await service.updateEmployee("5", { ...baseUpdate, password: "nueva-clave-123" });
    expect(refreshTokenDao.revokeAllForUser).toHaveBeenCalledWith("5", "tenant-1");
  });

  it("cambiar el correo revoca las sesiones; editar solo el nombre no", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    const service = makeUpdateService(refreshTokenDao);
    await service.updateEmployee("5", { ...baseUpdate, firstName: "Otro" });
    expect(refreshTokenDao.revokeAllForUser).not.toHaveBeenCalled();
    await service.updateEmployee("5", { ...baseUpdate, email: "nuevo@example.com" });
    expect(refreshTokenDao.revokeAllForUser).toHaveBeenCalledWith("5", "tenant-1");
  });

  it("desactivar revoca las sesiones; reactivar no", async () => {
    const refreshTokenDao = makeRefreshTokenDao();
    const active = makeUser({ id: "5", tenantId: "tenant-1", isActive: true });
    const userDao = {
      findById: vi.fn().mockResolvedValue(active),
      toggleStatus: vi.fn().mockResolvedValue({ ...active, isActive: false }),
    } as unknown as UserDao;
    const service = makeAuthService({ userDao, refreshTokenDao });
    await service.toggleUserStatus("5");
    expect(refreshTokenDao.revokeAllForUser).toHaveBeenCalledWith("5", "tenant-1");

    const inactive = { ...active, isActive: false };
    vi.mocked(userDao.findById).mockResolvedValue(inactive);
    vi.mocked(userDao.toggleStatus).mockResolvedValue({ ...active, isActive: true });
    vi.mocked(refreshTokenDao.revokeAllForUser).mockClear();
    await service.toggleUserStatus("5");
    expect(refreshTokenDao.revokeAllForUser).not.toHaveBeenCalled();
  });
});

// OWASP M7: captcha Turnstile en registro y login cuando hay
// TURNSTILE_SECRET_KEY, y default `invite` en producción sin claves.
describe("Turnstile y default de registro (OWASP M7)", () => {
  const savedEnv = { ...process.env };
  const basePayload = {
    firstName: "New",
    lastName: "User",
    email: "new@example.com",
    password: "secret-password",
  };

  const stubSiteverify = (success: boolean) =>
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ success }),
      }),
    );

  afterEach(() => {
    // Restaurar sobre el mismo objeto: reemplazar process.env desconecta a
    // vi.stubEnv del resto de la suite y los stubs se filtran entre archivos.
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
    vi.unstubAllGlobals();
  });

  it("con secret key, el registro sin token se rechaza antes de crear nada", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    const findByEmail = vi.fn();
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: findByEmail } as unknown as UserDao,
    });
    await expect(service.register(basePayload)).rejects.toThrow(
      "Completa la verificación de seguridad",
    );
    expect(findByEmail).not.toHaveBeenCalled();
  });

  it("con secret key, un token inválido se rechaza en registro y en login", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    stubSiteverify(false);
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: vi.fn() } as unknown as UserDao,
    });
    await expect(
      service.register({ ...basePayload, turnstileToken: "token-malo" }),
    ).rejects.toThrow("La verificación de seguridad no es válida");
    await expect(
      service.login({ email: "a@example.com", password: "x", turnstileToken: "token-malo" }),
    ).rejects.toThrow("La verificación de seguridad no es válida");
  });

  it("con secret key, el login sin token se rechaza sin mirar credenciales", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    const findByEmail = vi.fn();
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: findByEmail } as unknown as UserDao,
    });
    await expect(service.login({ email: "a@example.com", password: "x" })).rejects.toThrow(
      "Completa la verificación de seguridad",
    );
    expect(findByEmail).not.toHaveBeenCalled();
  });

  it("con token válido el registro sigue su curso normal", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    stubSiteverify(true);
    const create = vi
      .fn()
      .mockImplementation((data: unknown) => Promise.resolve(makeUser(data as object)));
    const service = makeAuthService({
      userDao: {
        findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
        create,
      } as unknown as UserDao,
      billingService: makeBillingService(),
    });
    const result = await service.register({ ...basePayload, turnstileToken: "token-bueno" });
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(create).toHaveBeenCalledOnce();
  });

  it("si siteverify no responde en producción, fail-closed (503)", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    process.env.NODE_ENV = "production";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("red caída")));
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: vi.fn() } as unknown as UserDao,
    });
    await expect(
      service.login({ email: "a@example.com", password: "x", turnstileToken: "token" }),
    ).rejects.toThrow("No pudimos completar la verificación de seguridad");
  });

  it("en producción sin claves ni REGISTRATION_MODE, el registro se comporta invite", async () => {
    process.env.NODE_ENV = "production";
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.REGISTRATION_MODE;
    const service = makeAuthService({
      userDao: { findByEmailAcrossTenants: vi.fn() } as unknown as UserDao,
    });
    await expect(service.register(basePayload)).rejects.toThrow(
      "Se requiere un token de invitación",
    );
  });

  it("registrationMode: defaults por entorno y variable explícita manda", async () => {
    const { registrationMode } = await import("../../../../src/core/config/env.js");
    delete process.env.REGISTRATION_MODE;
    delete process.env.TURNSTILE_SECRET_KEY;

    process.env.NODE_ENV = "development";
    expect(registrationMode()).toBe("open");

    process.env.NODE_ENV = "production";
    expect(registrationMode()).toBe("invite");

    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    expect(registrationMode()).toBe("open");

    delete process.env.TURNSTILE_SECRET_KEY;
    process.env.REGISTRATION_MODE = "open";
    expect(registrationMode()).toBe("open");

    process.env.REGISTRATION_MODE = "closed";
    expect(registrationMode()).toBe("closed");
  });
});

describe("AuthService: enlace de verificación por dominio de país", () => {
  beforeEach(() => {
    vi.stubEnv("CLIENT_URL", "https://app.repairops.com.mx");
    vi.stubEnv("CLIENT_URL_CO", "https://app.repairops.com.co");
    vi.stubEnv("CLIENT_URL_MX", "https://app.repairops.com.mx");
    vi.stubEnv("REGISTRATION_MODE", "open");
    resendClientMock.sendVerificationEmail.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function sentVerifyUrl(): string {
    const [[input]] = resendClientMock.sendVerificationEmail.mock.calls as [
      [{ verifyUrl: string; code: string }],
    ];
    expect(input.verifyUrl.endsWith(`&code=${input.code}`)).toBe(true);
    return input.verifyUrl;
  }

  it.each([
    ["app.repairops.com.co", "https://app.repairops.com.co"],
    ["app.repairops.com.mx", "https://app.repairops.com.mx"],
  ])("el reenvío con Host %s manda el enlace a %s", async (host, base) => {
    const userDao = {
      findById: vi.fn().mockResolvedValue(makeUser({ emailVerifiedAt: null })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao,
      emailVerificationTokenDao: makeEmailVerificationTokenDao(),
    });

    await service.resendVerificationEmail("1", host);

    expect(sentVerifyUrl().startsWith(`${base}/identity/verify-email?email=`)).toBe(true);
  });

  it.each([
    ["app.repairops.com.co", "https://app.repairops.com.co"],
    ["app.repairops.com.mx", "https://app.repairops.com.mx"],
  ])("el registro con Host %s manda el enlace a %s", async (host, base) => {
    const userDao = {
      findByEmailAcrossTenants: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation((data) => Promise.resolve(makeUser(data))),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao,
      tenantRepository: makeTenantRepository(),
      billingService: makeBillingService(),
      emailVerificationTokenDao: makeEmailVerificationTokenDao(),
    });

    await service.register(
      {
        firstName: "New",
        lastName: "User",
        email: "new@example.com",
        password: "plain-text-password",
      },
      undefined,
      host,
    );

    expect(sentVerifyUrl().startsWith(`${base}/identity/verify-email?email=`)).toBe(true);
  });

  it("sin Host usa CLIENT_URL", async () => {
    const userDao = {
      findById: vi.fn().mockResolvedValue(makeUser({ emailVerifiedAt: null })),
    } as unknown as UserDao;
    const service = makeAuthService({
      userDao,
      emailVerificationTokenDao: makeEmailVerificationTokenDao(),
    });

    await service.resendVerificationEmail("1");

    expect(sentVerifyUrl().startsWith("https://app.repairops.com.mx/identity/verify-email?email=")).toBe(
      true,
    );
  });
});
