import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { runWithTenant, type RequestActor } from "../../../../src/core/tenancy/tenant-context.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { User } from "../../../../src/identity/auth/entities/user.entity.js";
import { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import {
  AuthService,
  UserRoleRuleError,
} from "../../../../src/identity/auth/services/auth.service.js";
import { TenantRegistrationService } from "../../../../src/identity/auth/services/tenant-registration.service.js";
import { EmployeeService } from "../../../../src/identity/auth/services/employee.service.js";
import { SessionService } from "../../../../src/identity/auth/services/session.service.js";
import { EmailVerificationService } from "../../../../src/identity/auth/services/email-verification.service.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { UserBranch } from "../../../../src/identity/branches/entities/user-branch.entity.js";
import { UserBranchDao } from "../../../../src/identity/branches/daos/user-branch.dao.js";
import { UserBranchService } from "../../../../src/identity/branches/services/user-branch.service.js";
import { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import type { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import type { ServiceTypeService } from "../../../../src/commerce/service-types/services/service-type.service.js";
import type { BranchService } from "../../../../src/identity/branches/services/branch.service.js";
import { makeUserRoleDao } from "../../../support/authz-deps.js";
import { setupStaff } from "../../../support/staff.js";
import { RefreshToken } from "../../../../src/identity/auth/entities/refresh-token.entity.js";
import { RefreshTokenDao } from "../../../../src/identity/auth/daos/refresh-token.dao.js";
import type { TenantInvitationDao } from "../../../../src/identity/auth/daos/tenant-invitation.dao.js";
import type { EmailVerificationTokenDao } from "../../../../src/identity/auth/daos/email-verification-token.dao.js";
import { makeAuditLogStub } from "../../../support/authz-deps.js";
import { Role } from "../../../../src/identity/authz/entities/role.entity.js";
import { RoleDao } from "../../../../src/identity/authz/daos/role.dao.js";
import { RoleService } from "../../../../src/identity/authz/services/role.service.js";
import { MfaService } from "../../../../src/identity/auth/services/mfa.service.js";
import { UserMfa } from "../../../../src/identity/auth/entities/user-mfa.entity.js";
import { UserMfaDao } from "../../../../src/identity/auth/daos/user-mfa.dao.js";
import { UserMfaRecoveryCode } from "../../../../src/identity/auth/entities/user-mfa-recovery-code.entity.js";
import { UserMfaRecoveryCodeDao } from "../../../../src/identity/auth/daos/user-mfa-recovery-code.dao.js";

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
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

// Integración contra Postgres real: las reglas de roles corren en transacción.
describe("reglas de roles de usuario", () => {
  const tenantId = `${Date.now()}31`;
  const otherTenantId = `${Date.now()}32`;
  let service: AuthService;
  let ownerId = "";
  let cashierId = "";
  let branchId = "";
  let foreignOwnerId = "";
  let roleDao: ReturnType<typeof makeUserRoleDao>;
  let rolePublicIds: Record<string, string> = {};

  beforeAll(async () => {
    await AppDataSource.initialize();
    roleDao = makeUserRoleDao();
    const staff = await setupStaff(AppDataSource, tenantId, ["owner", "cashier"]);
    ({ branchId, rolePublicIds } = staff);
    ownerId = staff.userIds["owner"];
    cashierId = staff.userIds["cashier"];
    foreignOwnerId = (await setupStaff(AppDataSource, otherTenantId, ["owner"])).userIds["owner"];
    await AppDataSource.query(
      `INSERT INTO subscriptions (tenant_id, plan_id) SELECT $1, id FROM plans WHERE key = 'platform'`,
      [tenantId],
    );

    const userDao = new UserDao(AppDataSource.getRepository(User));
    const branchDao = new BranchDao(AppDataSource.getRepository(Branch));
    const subscriptionDao = new SubscriptionDao(AppDataSource.getRepository(Subscription));
    const auditLogService = makeAuditLogStub();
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
      new MfaService(
        userDao,
        roleDao,
        new UserMfaDao(AppDataSource.getRepository(UserMfa)),
        new UserMfaRecoveryCodeDao(AppDataSource.getRepository(UserMfaRecoveryCode)),
        refreshTokenDao,
        auditLogService,
      ),
    );
    const emailVerificationService = new EmailVerificationService(
      userDao,
      {} as EmailVerificationTokenDao,
      auditLogService,
      sessionService,
    );
    service = new AuthService(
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
          branchDao,
        ),
        new PlanLimitService(subscriptionDao, userDao, branchDao),
        roleDao,
        roleService,
        refreshTokenDao,
        auditLogService,
        new UserMfaDao(AppDataSource.getRepository(UserMfa)),
      ),
      sessionService,
      emailVerificationService,
    );
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
  const employeeData = (email: string, roles: string[]) => ({
    firstName: "Ana",
    lastName: "Pérez",
    email,
    password: "password123",
    roles: roles as never,
    branchIds: [branchId],
  });

  it("un usuario puede tener varios roles y los guarda todos", async () => {
    const created = await inTenant(() =>
      service.createEmployee(
        employeeData(`multi.${tenantId}@test.local`, [
          rolePublicIds.cashier,
          rolePublicIds.technician,
        ]),
      ),
    );
    expect(created.roles).toEqual([rolePublicIds.cashier, rolePublicIds.technician]);
    expect(
      (await inTenant(() => roleDao.findRolesOf(created.id))).map((role) => role.systemKey),
    ).toEqual(["cashier", "technician"]);
  });

  it("no deja quitar el rol de dueño al último dueño activo", async () => {
    await expect(
      inTenant(() =>
        service.updateEmployee(ownerId, {
          ...employeeData(`owner.${tenantId}@test.local`, [rolePublicIds.cashier]),
        }),
      ),
    ).rejects.toBeInstanceOf(UserRoleRuleError);
    expect(
      (await inTenant(() => roleDao.findRolesOf(ownerId))).map((role) => role.systemKey),
    ).toEqual(["owner"]);
  });

  it("no deja desactivar al último dueño activo", async () => {
    await expect(inTenant(() => service.toggleUserStatus(ownerId))).rejects.toThrow(
      "al menos un administrador activo",
    );
  });

  it("con otro dueño activo sí se puede degradar al primero", async () => {
    await inTenant(() =>
      service.updateEmployee(cashierId, {
        ...employeeData(`cashier.${tenantId}@test.local`, [rolePublicIds.owner]),
      }),
    );
    const demoted = await inTenant(() =>
      service.updateEmployee(ownerId, {
        ...employeeData(`owner.${tenantId}@test.local`, [rolePublicIds.employee]),
      }),
    );
    expect(demoted?.roles).toEqual([rolePublicIds.employee]);
  });

  it("los dueños de otro taller no cuentan", async () => {
    expect(
      await runWithTenant(otherTenantId, () => roleDao.countActiveOwners(foreignOwnerId)),
    ).toBe(0);
  });

  // Techo de delegacion (OWASP A3): con actor en contexto (peticion real),
  // users.manage no alcanza para escalar a owner ni asignar roles con
  // permisos que el actor no tiene. Sin actor (arriba) es sistema/bootstrap.
  const inTenantAs = <T>(actor: RequestActor, fn: () => Promise<T>) =>
    runWithTenant(tenantId, fn, null, actor);
  const delegateActor = (userId: string): RequestActor => ({
    userId,
    roles: [],
    permissions: new Set(["users.manage"]),
    isOwner: false,
    isPlatformAdmin: false,
  });

  it("nadie se auto-asigna el rol owner escalando", async () => {
    const delegate = await inTenant(() =>
      service.createEmployee(
        employeeData(`delegate.${tenantId}@test.local`, [rolePublicIds.cashier]),
      ),
    );
    await expect(
      inTenantAs(delegateActor(delegate.id), () =>
        service.updateEmployee(
          delegate.id,
          employeeData(`delegate.${tenantId}@test.local`, [rolePublicIds.owner]),
        ),
      ),
    ).rejects.toThrow("No puedes asignarte roles");
    expect(
      (await inTenant(() => roleDao.findRolesOf(delegate.id))).map((role) => role.systemKey),
    ).toEqual(["cashier"]);
  });

  it("solo un owner crea otro owner y nadie asigna roles con permisos que no tiene", async () => {
    const delegate = await inTenant(() =>
      service.createEmployee(
        employeeData(`delegate2.${tenantId}@test.local`, [rolePublicIds.cashier]),
      ),
    );
    const actor = delegateActor(delegate.id);
    await expect(
      inTenantAs(actor, () =>
        service.createEmployee(
          employeeData(`nuevo-owner.${tenantId}@test.local`, [rolePublicIds.owner]),
        ),
      ),
    ).rejects.toThrow("Solo el Administrador puede crear otro Administrador");
    await expect(
      inTenantAs(actor, () =>
        service.createEmployee(
          employeeData(`tecnico.${tenantId}@test.local`, [rolePublicIds.technician]),
        ),
      ),
    ).rejects.toThrow("No puedes otorgar permisos que tú no tienes");
  });

  it("el owner si crea otro owner (gestion legitima)", async () => {
    // cashierId quedo como owner en la prueba de degradacion de arriba.
    const ownerActor: RequestActor = {
      userId: cashierId,
      roles: [],
      permissions: new Set(),
      isOwner: true,
      isPlatformAdmin: false,
    };
    const created = await inTenantAs(ownerActor, () =>
      service.createEmployee(
        employeeData(`segundo-owner.${tenantId}@test.local`, [rolePublicIds.owner]),
      ),
    );
    expect(created.roles).toEqual([rolePublicIds.owner]);
  });

  it("no edita usuarios de otro taller", async () => {
    expect(
      await inTenant(() =>
        service.updateEmployee(
          foreignOwnerId,
          employeeData(`x.${tenantId}@test.local`, [rolePublicIds.cashier]),
        ),
      ),
    ).toBeNull();
    expect(
      (await runWithTenant(otherTenantId, () => roleDao.findRolesOf(foreignOwnerId))).map(
        (role) => role.systemKey,
      ),
    ).toEqual(["owner"]);
  });
});
