import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { Tenant } from "../../../../src/core/tenancy/entities/tenant.entity.js";
import { User } from "../../../../src/identity/auth/entities/user.entity.js";
import { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import { TenantRegistrationService } from "../../../../src/identity/auth/services/tenant-registration.service.js";
import type { TenantInvitationDao } from "../../../../src/identity/auth/daos/tenant-invitation.dao.js";
import type { SessionService } from "../../../../src/identity/auth/services/session.service.js";
import type { EmailVerificationService } from "../../../../src/identity/auth/services/email-verification.service.js";
import type { ServiceTypeService } from "../../../../src/commerce/service-types/services/service-type.service.js";
import type { BranchService } from "../../../../src/identity/branches/services/branch.service.js";
import { Subscription } from "../../../../src/app_platform/billing/entities/subscription.entity.js";
import { Plan } from "../../../../src/app_platform/billing/entities/plan.entity.js";
import { SubscriptionDao } from "../../../../src/app_platform/billing/daos/subscription.dao.js";
import { PlanDao } from "../../../../src/app_platform/billing/daos/plan.dao.js";
import type { BillingAccountDao } from "../../../../src/app_platform/billing/daos/billing-account.dao.js";
import { BillingService } from "../../../../src/app_platform/billing/services/billing.service.js";
import type { PlanLimitService } from "../../../../src/app_platform/billing/services/plan-limit.service.js";
import { Role } from "../../../../src/identity/authz/entities/role.entity.js";
import { RoleDao } from "../../../../src/identity/authz/daos/role.dao.js";
import { RoleService } from "../../../../src/identity/authz/services/role.service.js";
import { makeAuditLogStub, makeUserRoleDao } from "../../../support/authz-deps.js";

describe("alta de un taller", () => {
  const email = `alta.${Date.now()}@test.local`;
  let service: TenantRegistrationService;
  let tenantId = "";

  beforeAll(async () => {
    await AppDataSource.initialize();
    const subscriptionDao = new SubscriptionDao(AppDataSource.getRepository(Subscription));
    const userRoleDao = makeUserRoleDao();
    const auditLog = makeAuditLogStub();
    service = new TenantRegistrationService(
      new UserDao(AppDataSource.getRepository(User)),
      AppDataSource.getRepository(Tenant),
      { seed: async () => undefined } as unknown as ServiceTypeService,
      { seed: async () => undefined } as unknown as BranchService,
      new BillingService(
        new PlanDao(AppDataSource.getRepository(Plan)),
        subscriptionDao,
        {} as PlanLimitService,
        {} as BillingAccountDao,
      ),
      userRoleDao,
      new RoleService(
        new RoleDao(AppDataSource.getRepository(Role)),
        userRoleDao,
        subscriptionDao,
        auditLog,
      ),
      {} as TenantInvitationDao,
      auditLog,
      {
        issueSession: async () => ({ accessToken: "a", refreshToken: "r" }),
        toSessionUser: async (user: unknown) => user,
      } as unknown as SessionService,
      { issueEmailVerification: async () => undefined } as unknown as EmailVerificationService,
    );
  });

  afterAll(async () => {
    if (tenantId) await AppDataSource.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
    await AppDataSource.destroy();
  });

  it.each(["app.repairops.com.mx", "app.repairops.com.co"])(
    "registrar un tenant no llama a ninguna pasarela y deja la suscripción incomplete sin plan (%s)",
    async (host) => {
      const fetched = vi.spyOn(globalThis, "fetch");
      const { tenant } = await service.createTenantByAdmin(
        { firstName: "Taller", lastName: "Alta", email: `${host}.${email}`, password: "clave-larga-123" },
        host,
      );
      tenantId = tenant.id;

      const rows = await AppDataSource.query(
        `SELECT plan_id AS "planId", status FROM subscriptions WHERE tenant_id = $1`,
        [tenant.id],
      );
      expect(rows).toEqual([{ planId: null, status: "incomplete" }]);
      expect(fetched).not.toHaveBeenCalled();
      fetched.mockRestore();
      await AppDataSource.query(`DELETE FROM tenants WHERE id = $1`, [tenant.id]);
    },
  );

  it("el registro público deja la suscripción incomplete sin plan", async () => {
    const { owner } = await service.register(
      { firstName: "Taller", lastName: "Público", email: `publico.${email}`, password: "clave-larga-123" },
      undefined,
      "app.repairops.com.co",
    );
    const [{ tenantId: created }] = await AppDataSource.query(
      `SELECT tenant_id AS "tenantId" FROM usuarios WHERE email = $1`,
      [owner.email],
    );
    tenantId = created;

    const rows = await AppDataSource.query(
      `SELECT plan_id AS "planId", status FROM subscriptions WHERE tenant_id = $1`,
      [created],
    );
    expect(rows).toEqual([{ planId: null, status: "incomplete" }]);
  });
});
