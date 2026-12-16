import { singleton } from "tsyringe";
import { UserDao } from "../daos/user.dao.js";
import { UserRoleDao } from "../daos/user-role.dao.js";
import { RefreshTokenDao } from "../daos/refresh-token.dao.js";
import { UserMfaDao } from "../daos/user-mfa.dao.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { CreateEmployeeDto } from "../dtos/create-employee.dto.js";
import { UpdateEmployeeDto } from "../dtos/update-employee.dto.js";
import { User } from "../entities/user.entity.js";
import { hashPassword } from "../helpers/password.js";
import { withoutPassword } from "../helpers/auth.helpers.js";
import { allowSystemScope, getRequestActor } from "../../../core/tenancy/tenant-context.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import {
  UserBranchService,
  type BranchAssignment,
} from "../../branches/services/user-branch.service.js";
import { PlanLimitService } from "../../../app_platform/billing/services/plan-limit.service.js";
import {
  RoleService,
  isOwnerRole,
  permissionsOfRoles,
  type RoleDto,
} from "../../authz/services/role.service.js";
import type { Role } from "../../authz/entities/role.entity.js";
import { toMoneyOrNull } from "../../../core/common/utils/money.js";
import { normalizeEmail } from "../../../core/common/utils/email.js";
import type { PublicUser } from "../types/auth.types.js";

export class UserRoleRuleError extends Error {}

// Administración de empleados del tenant en contexto: alta/edición/
// activación, listados y el techo de delegación de roles (OWASP A3).
// Extraído de AuthService (SRP); AuthService delega acá y re-exporta
// UserRoleRuleError para los consumidores existentes.
@singleton()
export class EmployeeService {
  constructor(
    private userDao: UserDao,
    private userBranchService: UserBranchService,
    private planLimitService: PlanLimitService,
    private userRoleDao: UserRoleDao,
    private roleService: RoleService,
    private refreshTokenDao: RefreshTokenDao,
    private auditLogService: AuditLogService,
    private userMfaDao: UserMfaDao,
  ) {}

  // Cada usuario sale con sus roles y sus sucursales (branchIds y la principal); el owner
  // no tiene filas de sucursal.
  async getAllUsers(): Promise<Array<PublicUser & BranchAssignment & { mfaEnrolled: boolean }>> {
    const [users, assignments, roles, mfaEnrolledIds] = await Promise.all([
      this.userDao.findAll(),
      this.userBranchService.getAssignments(),
      this.userRoleDao.findAllOfTenant(),
      this.userMfaDao.findEnrolledUserIds(),
    ]);
    return users.map((user) => ({
      ...withoutPassword(user),
      roles: roles.get(String(user.id)) ?? [],
      mfaEnrolled: mfaEnrolledIds.has(String(user.id)),
      ...(assignments.get(String(user.id)) ?? { branchIds: [], primaryBranchId: null }),
    }));
  }

  // Empleado nuevo dentro del tenant ya resuelto por tenantMiddleware -- a
  // diferencia de register(), nunca crea un Tenant.
  async createEmployee(data: CreateEmployeeDto): Promise<PublicUser> {
    data.email = normalizeEmail(data.email);
    // email es único global (ver migración AddGlobalUniqueConstraintToUsersEmail),
    // no solo dentro del tenant -- si no, dos talleres podían terminar con el
    // mismo email en filas distintas y el login (sin selector de tenant) elegía
    // una fila arbitraria entre las dos.
    const existingUser = await allowSystemScope(() =>
      this.userDao.findByEmailAcrossTenants(data.email),
    );
    if (existingUser) {
      throw new BusinessError("Correo electrónico ya registrado");
    }

    const roles = await this.roleService.resolveRoles(data.roles);
    await this.assertCanAssignRoles(roles, null, { email: data.email });
    // Las sucursales se validan antes de crear nada: un usuario sin sucursal no puede operar.
    const assignment = await this.userBranchService.normalize(
      roles.some(isOwnerRole),
      data.branchIds,
      data.primaryBranchId,
    );

    const hashedPassword = await hashPassword(data.password);

    const user = await this.planLimitService.withCapacity("users", async () => {
      const created = await this.userDao.create({
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: hashedPassword,
        salaryAmount: toMoneyOrNull(data.salaryAmount),
        payCycle: data.payCycle ?? null,
        // Igual que createTenantByAdmin: el owner que crea el empleado y le pone
        // la contraseña directo ya vouches por el alta, no hay código que confirmar.
        emailVerifiedAt: new Date(),
      });
      await this.userRoleDao.replaceForUser(
        created.id,
        roles.map((role) => role.id),
      );
      await this.userBranchService.assign(created.id, assignment);
      return created;
    });

    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_USER_CREATED,
      entity: "user",
      entityId: user.publicId,
      details: { email: user.email, roles: roles.map((role) => role.publicId) },
    });
    return { ...withoutPassword(user), roles: roles.map((role) => role.publicId) };
  }

  // A diferencia de createEmployee, password es opcional: solo se re-hashea
  // y reemplaza si llega no vacio, nunca se borra la contrasena actual por
  // dejar el campo en blanco en el form de edicion.
  async updateEmployee(id: string, data: UpdateEmployeeDto): Promise<PublicUser | null> {
    data.email = normalizeEmail(data.email);
    // Mismo chequeo global que createEmployee: email es único en todo el
    // sistema, no solo dentro de este tenant.
    const existingUser = await allowSystemScope(() =>
      this.userDao.findByEmailAcrossTenants(data.email),
    );
    if (existingUser && existingUser.id !== id) {
      throw new BusinessError("Correo electrónico ya registrado");
    }

    const target = await this.userDao.findById(id);
    if (!target) return null;
    const currentRoles = await this.userRoleDao.findRolesOf(id);
    const roles = data.roles ? await this.roleService.resolveRoles(data.roles) : currentRoles;
    await this.assertCanUpdateEmployee(
      id,
      target.publicId,
      currentRoles,
      roles,
      Boolean(data.password),
    );

    // Sin branchIds se conservan las actuales; si el usuario deja de ser owner debe tener sucursales.
    const current = (await this.userBranchService.getAssignments()).get(String(id));
    const assignment = await this.userBranchService.normalize(
      roles.some(isOwnerRole),
      data.branchIds ?? current?.branchIds,
      data.primaryBranchId ??
        (data.branchIds ? undefined : (current?.primaryBranchId ?? undefined)),
    );

    const updatePayload: Partial<User> = {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      salaryAmount: toMoneyOrNull(data.salaryAmount),
      payCycle: data.payCycle ?? null,
    };
    if (data.password) {
      updatePayload.password = await hashPassword(data.password);
    }

    const user = await runInTransaction(async () => {
      if (target.isActive && currentRoles.some(isOwnerRole) && !roles.some(isOwnerRole)) {
        await this.assertAnotherActiveOwner(id);
      }
      const updated = await this.userDao.update(id, updatePayload);
      if (!updated) return null;
      await this.userRoleDao.replaceForUser(
        updated.id,
        roles.map((role) => role.id),
      );
      await this.userBranchService.assign(updated.id, assignment);
      return updated;
    });
    // Cambio de contraseña o de correo por un admin cierra las sesiones del
    // empleado (OWASP M2, mismo criterio que el reset por correo): si la
    // cuenta estaba comprometida, el refresh del atacante no sobrevive al
    // cambio. Incluye el cambio propio: toca volver a iniciar sesión.
    if (user && (data.password || target.email !== data.email)) {
      await this.refreshTokenDao.revokeAllForUser(id, target.tenantId);
    }
    const currentPublicIds = currentRoles.map((role) => role.publicId).sort();
    const newPublicIds = roles.map((role) => role.publicId).sort();
    if (user && JSON.stringify(currentPublicIds) !== JSON.stringify(newPublicIds)) {
      await this.auditLogService.recordForCurrentActor({
        action: AUDIT_ACTIONS.AUTH_ROLE_CHANGED,
        entity: "user",
        entityId: user.publicId,
        details: { email: user.email, previousRoles: currentPublicIds, newRoles: newPublicIds },
      });
    }
    return user ? { ...withoutPassword(user), roles: newPublicIds } : null;
  }

  // Listado ligero para poblar los <Select> de empleado en otros modulos.
  async listEmployees(): Promise<
    Array<
      Pick<User, "id" | "publicId" | "firstName" | "lastName" | "isActive"> & {
        roles: string[];
        systemRoleKeys: string[];
      }
    >
  > {
    const [users, roles, systemRoleKeys] = await Promise.all([
      this.userDao.findAll(),
      this.userRoleDao.findAllOfTenant(),
      this.userRoleDao.findSystemRoleKeysOfTenant(),
    ]);
    return users.map(({ id, publicId, firstName, lastName, isActive }) => ({
      id,
      publicId,
      firstName,
      lastName,
      isActive,
      roles: roles.get(String(id)) ?? [],
      systemRoleKeys: systemRoleKeys.get(String(id)) ?? [],
    }));
  }

  // Resolver nombre de un empleado puntual (p.ej. para el PDF de una nota).
  async getEmployeeName(id: string): Promise<string | null> {
    const user = await this.userDao.findById(id);
    return user ? `${user.firstName} ${user.lastName}`.trim() : null;
  }

  // Roles del tenant (dinámicos) para el front: GET /auth/roles.
  listRoles(): Promise<RoleDto[]> {
    return this.roleService.listRoles();
  }

  async toggleUserStatus(id: string): Promise<PublicUser | null> {
    const current = await this.userDao.findById(id);
    if (!current) return null;
    const actor = getRequestActor();
    if (actor && !actor.isOwner && actor.userId !== id) {
      const targetRoles = await this.userRoleDao.findRolesOf(id);
      if (targetRoles.some(isOwnerRole)) {
        await this.denyDelegation(
          current.publicId,
          "Solo el Administrador puede gestionar a otro Administrador",
          {
            email: current.email,
            operation: "toggle_status",
          },
        );
      }
    }
    const user = current.isActive
      ? await runInTransaction(async () => {
          if ((await this.userRoleDao.findRolesOf(id)).some(isOwnerRole))
            await this.assertAnotherActiveOwner(id);
          return this.userDao.toggleStatus(id);
        })
      : await this.planLimitService.withCapacity("users", () => this.userDao.toggleStatus(id));
    if (!user) return null;
    // Desactivar cierra las sesiones abiertas (OWASP M2): sin esto el
    // refresh seguiría renovable aunque el login ya esté bloqueado.
    if (!user.isActive) {
      await this.refreshTokenDao.revokeAllForUser(id, current.tenantId);
    }
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_USER_STATUS_CHANGED,
      entity: "user",
      entityId: user.publicId,
      details: { email: user.email, isActive: user.isActive },
    });
    return { ...withoutPassword(user), roles: await this.userRoleDao.findRolePublicIdsOf(id) };
  }

  // Techo de delegacion al asignar roles (OWASP A3). Sin actor es sistema
  // (bootstrap/seed) y no aplica. Solo un owner crea otro owner, y nadie
  // asigna un rol con permisos que el propio actor no tiene.
  private async assertCanAssignRoles(
    roles: readonly Role[],
    targetPublicId: string | null,
    details: Record<string, unknown>,
  ): Promise<void> {
    const actor = getRequestActor();
    if (!actor || actor.isOwner) return;
    if (roles.some(isOwnerRole)) {
      await this.denyDelegation(
        targetPublicId,
        "Solo el Administrador puede crear otro Administrador",
        { ...details, operation: "assign_owner_role" },
      );
    }
    await this.roleService.assertActorCanDelegatePermissions(permissionsOfRoles(roles), {
      entity: "user",
      entityId: targetPublicId,
      details: { ...details, roles: roles.map((role) => role.publicId) },
    });
  }

  // Edicion de empleado: el techo aplica cuando el conjunto de roles cambia
  // (editar nombre/correo conservando roles no re-otorga nada). Ademas:
  // nadie se escala a si mismo, un no-owner no edita a un owner, y cambiar
  // la contrasena de alguien con mas permisos es tomar su cuenta.
  private async assertCanUpdateEmployee(
    targetId: string,
    targetPublicId: string,
    currentRoles: readonly Role[],
    roles: readonly Role[],
    passwordChange: boolean,
  ): Promise<void> {
    const actor = getRequestActor();
    if (!actor || actor.isOwner) return;
    const isSelf = actor.userId === targetId;
    const currentIds = currentRoles.map((role) => role.id).sort();
    const newIds = roles.map((role) => role.id).sort();
    const rolesChanged = JSON.stringify(currentIds) !== JSON.stringify(newIds);

    if (!isSelf && currentRoles.some(isOwnerRole)) {
      await this.denyDelegation(
        targetPublicId,
        "Solo el Administrador puede gestionar a otro Administrador",
        { operation: "update_owner" },
      );
    }
    if (isSelf && rolesChanged) {
      const currentPermissions = permissionsOfRoles(currentRoles);
      const escalates =
        roles.some(isOwnerRole) && !currentRoles.some(isOwnerRole)
          ? true
          : [...permissionsOfRoles(roles)].some(
              (permission) => !currentPermissions.has(permission),
            );
      if (escalates) {
        await this.denyDelegation(
          targetPublicId,
          "No puedes asignarte roles que te den mas permisos de los que tienes",
          { operation: "self_role_escalation", roles: roles.map((role) => role.publicId) },
        );
      }
    }
    if (rolesChanged) {
      await this.assertCanAssignRoles(roles, targetPublicId, { operation: "assign_roles" });
    }
    if (passwordChange && !isSelf) {
      await this.roleService.assertActorCanDelegatePermissions(permissionsOfRoles(currentRoles), {
        entity: "user",
        entityId: targetPublicId,
        details: { operation: "reset_password_of_more_privileged_user" },
      });
    }
  }

  // Registra el intento denegado y lanza el 403 (mismo patron que RoleService).
  private async denyDelegation(
    targetPublicId: string | null,
    message: string,
    details: Record<string, unknown>,
  ): Promise<never> {
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_PERMISSION_DELEGATION_DENIED,
      entity: "user",
      entityId: targetPublicId,
      details,
    });
    throw new BusinessError(message, 403);
  }

  private async assertAnotherActiveOwner(userId: string): Promise<void> {
    if ((await this.userRoleDao.countActiveOwners(userId)) === 0) {
      throw new UserRoleRuleError("El taller necesita al menos un administrador activo");
    }
  }
}
