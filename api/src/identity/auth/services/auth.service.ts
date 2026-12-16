import { singleton, inject } from "tsyringe";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { Repository } from "typeorm";
import { UserDao } from "../daos/user.dao.js";
import { UserRoleDao } from "../daos/user-role.dao.js";
import { RefreshTokenDao } from "../daos/refresh-token.dao.js";
import { TenantInvitationDao } from "../daos/tenant-invitation.dao.js";
import { EmailVerificationTokenDao } from "../daos/email-verification-token.dao.js";
import { sendVerificationEmail } from "../clients/resend.client.js";
import { verifyTurnstileToken } from "../clients/turnstile.client.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import {
  mfaRequiredForPrivileged,
  registrationMode,
  optionalEnv,
} from "../../../core/config/env.js";
import { RegisterUserDto } from "../dtos/register-user.dto.js";
import { LoginUserDto } from "../dtos/login-user.dto.js";
import { CreateEmployeeDto } from "../dtos/create-employee.dto.js";
import { UpdateEmployeeDto } from "../dtos/update-employee.dto.js";
import { User } from "../entities/user.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { signJwt, verifyJwt } from "../jwt-secret.js";
import {
  hashPassword,
  verifyPassword,
  verifyPasswordOrDummy,
} from "../helpers/password.js";
import {
  allowSystemScope,
  getRequestActor,
  runWithTenant,
} from "../../../core/tenancy/tenant-context.js";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { ServiceTypeService } from "../../../commerce/service-types/services/service-type.service.js";
import { BranchService } from "../../branches/services/branch.service.js";
import {
  UserBranchService,
  type BranchAssignment,
} from "../../branches/services/user-branch.service.js";
import { BillingService } from "../../../app_platform/billing/services/billing.service.js";
import { PlanLimitService } from "../../../app_platform/billing/services/plan-limit.service.js";
import { StripePriceDao } from "../../../app_platform/billing/daos/stripe-price.dao.js";
import { SubscriptionDao } from "../../../app_platform/billing/daos/subscription.dao.js";
import type { SubscriptionStatus } from "../../../app_platform/billing/entities/subscription.entity.js";
import { effectivePermissionsFromSets, type Permission } from "../../authz/permissions.js";
import {
  RoleService,
  isOwnerRole,
  permissionsOfRoles,
  type RoleDto,
} from "../../authz/services/role.service.js";
import type { Role } from "../../authz/entities/role.entity.js";
import { toMoneyOrNull } from "../../../core/common/utils/money.js";
import { normalizeEmail } from "../../../core/common/utils/email.js";
import {
  REFRESH_TOKEN_MAX_AGE_MS,
  SESSION_ABSOLUTE_MAX_AGE_MS,
  EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS,
  EMAIL_VERIFICATION_MAX_ATTEMPTS,
  MFA_CHALLENGE_PURPOSE,
  MFA_CHALLENGE_MAX_AGE,
} from "../constants/auth.constants.js";
import { MfaService } from "./mfa.service.js";
import { UserMfaDao } from "../daos/user-mfa.dao.js";

// Solo se guarda el hash SHA-256 de un token opaco (refresh o invitación):
// si la base se filtra, los tokens no sirven sin el valor en claro.
const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

// Registro público con correo duplicado (OWASP B3): el flujo devuelve
// sesión inmediata, así que no se puede fingir un éxito genérico sin
// romper la UX; lo que sí se puede es no confirmar que el correo existe.
const REGISTER_DUPLICATE_EMAIL_MESSAGE =
  "No pudimos completar el registro con ese correo. Si ya tienes una cuenta, inicia sesión o recupera tu contraseña.";

export class UserRoleRuleError extends Error {}

// roles: publicIds de los roles del tenant (ya no claves fijas en codigo).
export type PublicUser = Omit<User, "password"> & { roles: string[] };
export type SessionUser = PublicUser & {
  isOwner: boolean;
  permissions: Permission[];
  subscriptionStatus: SubscriptionStatus;
  mfaEnrolled: boolean;
  // Privilegiado (owner/platform-admin) sin enrolar con la obligatoriedad
  // activa: el front lo lleva a enrolar y tenantMiddleware bloquea el resto.
  mfaEnrollmentRequired: boolean;
};

// Resultado del login: sesión completa, o segundo paso MFA pendiente con un
// token intermedio de alcance limitado (sin cookies de sesión todavía).
export type LoginResult =
  | { user: SessionUser; token: string; refreshToken: string }
  | { mfaRequired: true; challengeToken: string };

const withoutPassword = ({ password, ...rest }: User): Omit<User, "password"> => rest;

@singleton()
export class AuthService {
  constructor(
    private userDao: UserDao,
    @inject(repositoryToken(Tenant)) private tenantRepository: Repository<Tenant>,
    private serviceTypeService: ServiceTypeService,
    private branchService: BranchService,
    private userBranchService: UserBranchService,
    private billingService: BillingService,
    private planLimitService: PlanLimitService,
    private stripePriceDao: StripePriceDao,
    private subscriptionDao: SubscriptionDao,
    private userRoleDao: UserRoleDao,
    private roleService: RoleService,
    private refreshTokenDao: RefreshTokenDao,
    private tenantInvitationDao: TenantInvitationDao,
    private emailVerificationTokenDao: EmailVerificationTokenDao,
    private auditLogService: AuditLogService,
    private mfaService: MfaService,
    private userMfaDao: UserMfaDao,
  ) {}

  // Ya no pide plan en el registro: el owner entra directo (auto-login) a un
  // onboarding de cards (ver BillingService.selectPlan) que recién ahí crea
  // la Checkout Session de Stripe. Sin plan elegido todavía, el resto de la
  // app sigue bloqueada (status 'incomplete' -- ver AuthService.login).
  //
  // REGISTRATION_MODE (ver core/config/env.ts) decide quién puede registrar:
  // - `open` (autoservicio): cualquiera se registra solo; el abuso se
  //   controla con rate limiting, verificación de correo y captcha
  //   Turnstile (OWASP M7, obligatorio si hay TURNSTILE_SECRET_KEY).
  // - `closed`: POST /register rechaza; el tenant lo crea el
  //   platform-admin (createTenantByAdmin) o una invitación (invite).
  // - `invite`: exige un token de invitación de un solo uso en el body.
  // Sin REGISTRATION_MODE explícita, en producción sin captcha el default
  // es `invite` (ver registrationMode()).
  async register(
    data: RegisterUserDto & { invitationToken?: string },
    remoteIp?: string,
  ): Promise<{
    owner: SessionUser;
    token: string;
    refreshToken: string;
  }> {
    // Captcha primero: antes de checar modo/correo y sobre todo antes de
    // consumir la invitación, para que un bot (o un token vencido) no queme
    // invitaciones ni cree tenants.
    await verifyTurnstileToken(data.turnstileToken, remoteIp);
    const mode = registrationMode();
    if (mode === "closed") {
      throw new BusinessError(
        "El registro está cerrado. Pide a un administrador de la plataforma que cree tu taller.",
        403,
      );
    }
    if (mode === "invite") {
      const token = data.invitationToken?.trim();
      if (!token) {
        throw new BusinessError("Se requiere un token de invitación para registrarse.", 403);
      }
      // Chequeo previo de correo duplicado: es el fallo de registro más
      // común y no debe quemar la invitación (createTenantWithOwner lo
      // vuelve a checar; esto solo evita consumir en vano).
      const existingUser = await allowSystemScope(() =>
        this.userDao.findByEmailAcrossTenants(normalizeEmail(data.email)),
      );
      if (existingUser) {
        // Genérico (OWASP B3): no se confirma si el correo ya existe; el
        // mensaje igual orienta a quien sí tiene cuenta.
        throw new BusinessError(REGISTER_DUPLICATE_EMAIL_MESSAGE);
      }
      // Consumo atómico ANTES de crear el tenant (OWASP M5): el UPDATE
      // condicional es el candado -- de dos registros paralelos con la
      // misma invitación solo uno consume y el otro aborta sin crear
      // taller. Si la creación fallara después por otra causa, la
      // invitación queda quemada y el platform-admin emite otra: es el
      // precio de que nunca nazcan dos talleres de una sola invitación.
      const consumed = await this.tenantInvitationDao.consume(hashToken(token));
      if (!consumed) {
        throw new BusinessError("Invitación inválida o expirada.", 403);
      }
    }
    const { owner, tenant } = await this.createTenantWithOwner(data, false, false, true);
    await this.auditLogService.record({
      tenantId: tenant.id,
      userId: owner.id,
      actorEmail: owner.email,
      action: AUDIT_ACTIONS.PLATFORM_TENANT_CREATED,
      entity: "tenant",
      entityId: tenant.publicId,
      details: { source: "register", ownerEmail: owner.email },
    });
    const session = await this.issueSession(owner, tenant);
    try {
      await this.issueEmailVerification(owner);
    } catch (error) {
      // El registro ya terminó (tenant, owner y sesión existen); un fallo acá
      // (DB de tokens caída, etc.) no debe tirar abajo la respuesta -- el
      // owner puede pedir el correo de nuevo con POST /auth/resend-verification.
      console.error("[auth] No se pudo emitir la verificación de correo:", error);
    }
    // Sin esto, sessionStorage queda con un User a secas (sin roles/permisos/
    // subscriptionStatus) hasta que useAuthGuard lo refresque de forma
    // asíncrona -- el primer render de /home (justo al volver del Checkout de
    // Stripe) alcanza a pintar "Sin acceso" antes de que llegue ese refresh.
    const sessionOwner = await runWithTenant(tenant.id, () => this.toSessionUser(owner));
    return { owner: sessionOwner, token: session.accessToken, refreshToken: session.refreshToken };
  }

  // Creación de tenant por el platform-admin (modo `closed`): mismo alta
  // que el registro público pero sin auto-login -- el owner entra con sus
  // credenciales y sigue el onboarding de planes normal. Correo verificado
  // de entrada: un admin de la plataforma ya vouches por este alta.
  async createTenantByAdmin(data: RegisterUserDto): Promise<{ owner: PublicUser; tenant: Tenant }> {
    const actor = getRequestActor();
    const { owner, tenant } = await this.createTenantWithOwner(data, false, true);
    await this.auditLogService.record({
      tenantId: tenant.id,
      userId: actor?.userId ?? null,
      action: AUDIT_ACTIONS.PLATFORM_TENANT_CREATED,
      entity: "tenant",
      entityId: tenant.publicId,
      details: { source: "platform_admin", ownerEmail: owner.email },
    });
    const publicOwner = await runWithTenant(tenant.id, async () => ({
      ...withoutPassword(owner),
      roles: await this.userRoleDao.findRolePublicIdsOf(owner.id),
    }));
    return { owner: publicOwner, tenant };
  }

  // Invitación de un solo uso (modo `invite`): el token en claro se devuelve
  // una sola vez; en base solo queda su hash.
  async createInvitation(input: {
    email?: string | null;
    expiresInDays?: number;
    createdByAdminId: string | null;
  }): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + (input.expiresInDays ?? 7) * 24 * 60 * 60 * 1000);
    await this.tenantInvitationDao.create({
      tokenHash: hashToken(token),
      email: input.email ?? null,
      expiresAt,
      usedAt: null,
      createdByAdminId: input.createdByAdminId,
    });
    // Sin el token en la bitácora: solo quién la creó, para quién y cuándo vence.
    await this.auditLogService.record({
      tenantId: null,
      userId: input.createdByAdminId,
      action: AUDIT_ACTIONS.PLATFORM_INVITATION_CREATED,
      entity: "tenant_invitation",
      details: { email: input.email ?? null, expiresAt: expiresAt.toISOString() },
    });
    return { token, expiresAt };
  }

  async listPendingInvitations(): Promise<
    Array<{ publicId: string; email: string | null; expiresAt: Date; createdAt: Date }>
  > {
    const invitations = await this.tenantInvitationDao.listPending();
    return invitations.map(({ publicId, email, expiresAt, createdAt }) => ({
      publicId,
      email,
      expiresAt,
      createdAt,
    }));
  }

  async registerPlatformAdmin(data: RegisterUserDto): Promise<User> {
    const { owner } = await this.createTenantWithOwner(data, true, true);
    return owner;
  }

  private async createTenantWithOwner(
    data: RegisterUserDto,
    isPlatformAdmin: boolean,
    autoVerifyEmail: boolean,
    // Solo el registro público: ahí el duplicado no se confirma (OWASP B3).
    // El alta por platform-admin sí lo dice, es un contexto administrativo.
    genericDuplicateEmail = false,
  ): Promise<{ owner: User; tenant: Tenant }> {
    // "Foo@x.com" y "foo@x.com" son el mismo login: se normaliza una sola vez
    // acá y toda la función de acá en adelante usa data.email ya normalizado.
    data.email = normalizeEmail(data.email);
    // Sin tenant en contexto todavia, igual que login: el email solo se
    // puede checar sin ambiguedad en scope de sistema. Si esto corriera
    // despues de crear el Tenant, el check siempre pasaria en falso -- un
    // tenant recien creado nunca tiene usuarios, sin importar que el email
    // ya exista en otro.
    const existingUser = await allowSystemScope(() =>
      this.userDao.findByEmailAcrossTenants(data.email),
    );
    if (existingUser) {
      throw new BusinessError(
        genericDuplicateEmail
          ? REGISTER_DUPLICATE_EMAIL_MESSAGE
          : "Correo electrónico ya registrado",
      );
    }

    const tenant = await allowSystemScope(() =>
      this.tenantRepository.save(
        this.tenantRepository.create({
          name: `${data.firstName} ${data.lastName}`.trim() || data.email,
        }),
      ),
    );

    // No esta envuelto en una transaccion de DB: si el insert del usuario
    // fallara, queda un Tenant huerfano sin dueno (basura inocua, no un
    // problema de integridad de datos como el de numero_control). La
    // suscripcion va antes que el dueno para que nunca exista un dueno sin plan.
    return runWithTenant(tenant.id, async () => {
      if (isPlatformAdmin) {
        await this.billingService.startSubscription("platform", "active");
      } else {
        const stripeCustomerId = await this.billingService.createCustomerForTenant({
          email: data.email,
          name: `${data.firstName} ${data.lastName}`,
          tenantPublicId: tenant.publicId,
        });
        await this.billingService.startSubscriptionWithoutPlan(stripeCustomerId);
      }

      const hashedPassword = await hashPassword(data.password);

      const owner = await this.userDao.create({
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        password: hashedPassword,
        isPlatformAdmin,
        emailVerifiedAt: autoVerifyEmail ? new Date() : null,
      });
      const systemRoles = await this.roleService.seedSystemRoles(owner.id);
      await this.userRoleDao.replaceForUser(owner.id, [systemRoles.owner.id]);

      // Defaults del tenant nuevo -- una sola vez, aqui, no en cada arranque
      // del server (ver core/seed, retirado: ese barrido no escala con
      // muchos tenants y hacia esto mismo en cada boot).
      await this.serviceTypeService.seed();
      await this.branchService.seed({});

      return { owner, tenant };
    });
  }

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

  // Perfil del propio usuario autenticado -- a diferencia del JWT (que solo
  // prueba identidad), esto siempre lee la fila actual, asi que recoge cambios
  // de roles/nombre hechos por un admin despues de que el usuario inicio sesion.
  async getMe(id: string): Promise<SessionUser | null> {
    const user = await this.userDao.findById(id);
    if (!user) return null;
    return this.toSessionUser(user);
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

  async login(data: LoginUserDto, remoteIp?: string): Promise<LoginResult> {
    // Captcha antes de mirar credenciales (OWASP M7): sin token válido ni
    // siquiera se confirma si el correo existe. No-op sin TURNSTILE_SECRET_KEY.
    await verifyTurnstileToken(data.turnstileToken, remoteIp);
    // findByEmail necesita tenant en contexto, pero en login todavia no se
    // sabe el tenant del usuario: se busca en scope de sistema por email
    // (unico campo sin ambiguedad antes de autenticar) y luego se re-entra
    // al tenant real para el resto de la operacion.
    //
    // Un solo mensaje genérico para los tres fallos (correo inexistente,
    // contraseña inválida, usuario inactivo): distinguirlos delata si el
    // correo existe. El motivo real queda en la bitácora, no en la respuesta.
    const email = normalizeEmail(data.email);
    const user = await allowSystemScope(() => this.userDao.findByEmailAcrossTenants(email));
    if (!user) {
      // Compare contra hash señuelo (OWASP B3): sin esto, el correo
      // inexistente respondía al instante y el existente tardaba lo que
      // tarda bcrypt -- el tiempo delataba qué correos están registrados.
      await verifyPasswordOrDummy(data.password, null);
      await this.auditLogService.record({
        tenantId: null,
        actorEmail: data.email,
        action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
        entity: "user",
        details: { reason: "email_not_found" },
      });
      throw new BusinessError("Correo o contraseña inválidos");
    }

    return runWithTenant(user.tenantId, async () => {
      const isPasswordValid = await verifyPassword(data.password, user.password);
      if (!isPasswordValid) {
        await this.auditLogService.record({
          tenantId: user.tenantId,
          userId: user.id,
          actorEmail: data.email,
          action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
          entity: "user",
          entityId: user.publicId,
          details: { reason: "wrong_password" },
        });
        throw new BusinessError("Correo o contraseña inválidos");
      }

      if (!user.isActive) {
        await this.auditLogService.record({
          tenantId: user.tenantId,
          userId: user.id,
          actorEmail: data.email,
          action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
          entity: "user",
          entityId: user.publicId,
          details: { reason: "inactive_user" },
        });
        throw new BusinessError("Correo o contraseña inválidos");
      }

      // Segundo factor (OWASP A4): con MFA enrolado, la contraseña sola no
      // emite sesión -- sale un token intermedio de 5 minutos cuyo único
      // alcance es POST /auth/mfa/verify-login (authMiddleware lo rechaza
      // como access token por el claim `purpose`).
      if (await this.mfaService.isEnrolled(user.id)) {
        const tenantForChallenge = await this.tenantRepository.findOneByOrFail({
          id: user.tenantId,
        });
        return {
          mfaRequired: true as const,
          challengeToken: signJwt(
            {
              id: user.publicId,
              email: user.email,
              tenantId: tenantForChallenge.publicId,
              purpose: MFA_CHALLENGE_PURPOSE,
            },
            MFA_CHALLENGE_MAX_AGE,
          ),
        };
      }

      // Solo identidad: roles, permisos y el flag de plataforma se leen de la base en
      // cada petición (tenantMiddleware), así un cambio aplica sin esperar a que expire.
      const tenant = await this.tenantRepository.findOneByOrFail({ id: user.tenantId });

      // Sin bloquear login por 'incomplete': el owner necesita una sesión
      // real para llegar al onboarding de planes (o reanudar su Checkout
      // seleccionando el mismo plan otra vez -- ver BillingService.selectPlan,
      // que siempre genera una Checkout Session nueva). El client decide a
      // dónde navegar según subscriptionStatus.
      const sessionUser = await this.toSessionUser(user);
      const session = await this.issueSession(user, tenant);
      await this.auditLogService.record({
        tenantId: user.tenantId,
        userId: user.id,
        actorEmail: user.email,
        action: AUDIT_ACTIONS.AUTH_LOGIN,
        entity: "user",
        entityId: user.publicId,
      });
      return { user: sessionUser, token: session.accessToken, refreshToken: session.refreshToken };
    });
  }

  // Segundo paso del login MFA: valida el token intermedio y el código
  // (TOTP o de recuperación) y recién ahí emite la sesión completa.
  async verifyMfaLogin(
    challengeToken: string,
    code: string,
  ): Promise<{ user: SessionUser; token: string; refreshToken: string }> {
    let claims: { id?: string; tenantId?: string; purpose?: string };
    try {
      claims = verifyJwt(challengeToken) as typeof claims;
    } catch {
      throw new BusinessError("La sesión de verificación expiró. Inicia sesión de nuevo.");
    }
    if (claims.purpose !== MFA_CHALLENGE_PURPOSE || !claims.id || !claims.tenantId) {
      throw new BusinessError("La sesión de verificación expiró. Inicia sesión de nuevo.");
    }
    const user = await allowSystemScope(() => this.userDao.findByPublicIdAcrossTenants(claims.id!));
    if (!user || !user.isActive) {
      throw new BusinessError("La sesión de verificación expiró. Inicia sesión de nuevo.");
    }

    return runWithTenant(user.tenantId, async () => {
      const tenant = await this.tenantRepository.findOneByOrFail({ id: user.tenantId });
      if (tenant.publicId !== claims.tenantId) {
        throw new BusinessError("La sesión de verificación expiró. Inicia sesión de nuevo.");
      }
      const method = await this.mfaService.verifyLoginCode(user, code);
      if (!method) {
        await this.auditLogService.record({
          tenantId: user.tenantId,
          userId: user.id,
          actorEmail: user.email,
          action: AUDIT_ACTIONS.AUTH_MFA_LOGIN_FAILED,
          entity: "user",
          entityId: user.publicId,
          details: { reason: "invalid_code" },
        });
        throw new BusinessError("El código no es válido.");
      }
      const sessionUser = await this.toSessionUser(user);
      const session = await this.issueSession(user, tenant);
      await this.auditLogService.record({
        tenantId: user.tenantId,
        userId: user.id,
        actorEmail: user.email,
        action: AUDIT_ACTIONS.AUTH_MFA_LOGIN_SUCCEEDED,
        entity: "user",
        entityId: user.publicId,
        details: { method },
      });
      await this.auditLogService.record({
        tenantId: user.tenantId,
        userId: user.id,
        actorEmail: user.email,
        action: AUDIT_ACTIONS.AUTH_LOGIN,
        entity: "user",
        entityId: user.publicId,
        details: { mfa: method },
      });
      return { user: sessionUser, token: session.accessToken, refreshToken: session.refreshToken };
    });
  }

  // Renueva la sesión con un refresh token: rota (el viejo queda revocado y
  // apunta al nuevo) y devuelve un par nuevo. Reutilizar un token ya rotado
  // es robo: se revoca toda la familia de tokens del usuario.
  async refreshSession(
    refreshToken: string,
  ): Promise<{ user: SessionUser; token: string; refreshToken: string }> {
    const row = await this.refreshTokenDao.findByTokenHash(hashToken(refreshToken));
    if (!row || row.revokedAt !== null || row.expiresAt.getTime() <= Date.now()) {
      if (row && row.revokedAt !== null && row.replacedByTokenHash !== null) {
        await this.refreshTokenDao.revokeAllForUser(row.userId, row.tenantId);
      }
      throw new BusinessError("Sesión expirada");
    }
    // Vida absoluta (OWASP M2): pasados 30 días del login original, la
    // sesión no se renueva más aunque el refresh siga vigente; se revoca
    // la familia y toca iniciar sesión de nuevo.
    const sessionStartedAt = row.sessionStartedAt ?? row.createdAt;
    if (
      sessionStartedAt &&
      sessionStartedAt.getTime() + SESSION_ABSOLUTE_MAX_AGE_MS <= Date.now()
    ) {
      await this.refreshTokenDao.revokeAllForUser(row.userId, row.tenantId);
      throw new BusinessError("Sesión expirada");
    }

    return runWithTenant(row.tenantId, async () => {
      const user = await this.userDao.findById(row.userId);
      if (!user || !user.isActive) {
        await this.refreshTokenDao.revokeAllForUser(row.userId, row.tenantId);
        throw new BusinessError("Sesión expirada");
      }
      const tenant = await this.tenantRepository.findOneByOrFail({ id: row.tenantId });
      const session = await this.issueSession(user, tenant, row);
      return {
        user: await this.toSessionUser(user),
        token: session.accessToken,
        refreshToken: session.refreshToken,
      };
    });
  }

  // Cierra la sesión: revoca el refresh token si llega uno válido. El access
  // token (15 min) expira solo; sin refresh válido no se puede renovar.
  async revokeSession(refreshToken?: string | null): Promise<void> {
    if (!refreshToken) return;
    const row = await this.refreshTokenDao.findByTokenHash(hashToken(refreshToken));
    if (row && row.revokedAt === null) {
      await this.refreshTokenDao.update(row.id, { revokedAt: new Date() });
    }
  }

  // Consume el código de verificación atado al usuario (OWASP M4): pide
  // correo + código, sin sesión necesaria (el usuario puede tipearlo o
  // abrir el link con ?email=&code= desde otro dispositivo). El código de
  // otro usuario no verifica este correo, vence a la hora y se quema tras
  // EMAIL_VERIFICATION_MAX_ATTEMPTS fallos. Mensaje genérico único: no se
  // distingue correo inexistente, código equivocado o código vencido.
  async verifyEmail(email: string, code: string): Promise<SessionUser> {
    const invalid = () => new BusinessError("El código de verificación es inválido o expiró.");
    const user = await allowSystemScope(() =>
      this.userDao.findByEmailAcrossTenants(normalizeEmail(email)),
    );
    if (!user || user.emailVerifiedAt) throw invalid();

    const row = await this.emailVerificationTokenDao.findPendingForUser(user.id, user.tenantId);
    if (
      !row ||
      row.expiresAt.getTime() <= Date.now() ||
      row.attempts >= EMAIL_VERIFICATION_MAX_ATTEMPTS
    ) {
      throw invalid();
    }

    const presentedHash = Buffer.from(hashToken(code));
    const storedHash = Buffer.from(row.tokenHash);
    const matches =
      presentedHash.length === storedHash.length && timingSafeEqual(presentedHash, storedHash);
    if (!matches) {
      // El fallo cuenta contra ESTE código y al llegar al máximo se quema:
      // adivinar deja de ser viable aunque se rote de IP.
      await this.emailVerificationTokenDao.registerFailedAttempt(
        row.id,
        EMAIL_VERIFICATION_MAX_ATTEMPTS,
      );
      throw invalid();
    }

    return runWithTenant(row.tenantId, async () => {
      const consumed = await this.emailVerificationTokenDao.consume(row.id);
      if (!consumed) {
        throw new BusinessError("El código de verificación ya fue usado.");
      }
      const updated = await this.userDao.update(row.userId, { emailVerifiedAt: new Date() });
      if (!updated) {
        throw new BusinessError("Usuario no encontrado.");
      }
      await this.auditLogService.record({
        tenantId: row.tenantId,
        userId: row.userId,
        actorEmail: updated.email,
        action: AUDIT_ACTIONS.AUTH_EMAIL_VERIFIED,
        entity: "user",
        entityId: updated.publicId,
      });
      return this.toSessionUser(updated);
    });
  }

  // A diferencia de issueEmailVerification en register() (best-effort), acá
  // un fallo sí debe llegar al usuario: pidió el reenvío a propósito, así que
  // si no se pudo mandar, el botón debe decir que falló, no fingir éxito.
  async resendVerificationEmail(userId: string): Promise<void> {
    const user = await this.userDao.findById(userId);
    if (!user) {
      throw new BusinessError("Usuario no encontrado.");
    }
    if (user.emailVerifiedAt) {
      throw new BusinessError("Tu correo ya está verificado.");
    }
    await this.emailVerificationTokenDao.invalidatePendingForUser(user.id, user.tenantId);
    await this.issueEmailVerification(user);
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_EMAIL_VERIFICATION_RESENT,
      entity: "user",
      entityId: user.publicId,
      details: { email: user.email },
    });
  }

  // Genera el token (hash en DB, claro solo en el link), lo guarda y manda el
  // correo. sendVerificationEmail no lanza por un error del lado de Resend
  // (ver resend.client.ts) -- solo una falla de DB al guardar el token
  // propaga, y la decisión de qué hacer con eso es de quien llama.
  private async issueEmailVerification(user: User): Promise<void> {
    // Código numérico atado al usuario (OWASP M4): el owner confirma desde
    // el botón del correo (precarga correo + código) o tipeándolos si abre
    // el correo en otro dispositivo. token_hash ya no es único global, así
    // que no hay choque posible entre usuarios ni reintentos que hacer.
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this.emailVerificationTokenDao.create({
      tenantId: user.tenantId,
      userId: user.id,
      tokenHash: hashToken(code),
      expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS),
      consumedAt: null,
      attempts: 0,
    });
    const verifyUrl =
      `${optionalEnv("CLIENT_URL", "http://localhost:5173")}/identity/verify-email` +
      `?email=${encodeURIComponent(user.email)}&code=${code}`;
    await sendVerificationEmail({ to: user.email, firstName: user.firstName, code, verifyUrl });
  }

  // Emite un par access (15 min) + refresh (7 días). Si llega `previous`,
  // lo revoca y lo apunta al nuevo (rotación) conservando el login original
  // de la familia: la vida absoluta de 30 días (OWASP M2) acota también la
  // expiración del refresh nuevo.
  private async issueSession(
    user: User,
    tenant: Tenant,
    previous?: { id: string; tokenHash: string; sessionStartedAt?: Date; createdAt?: Date },
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const refreshToken = randomBytes(32).toString("hex");
    const refreshTokenHash = hashToken(refreshToken);
    const sessionStartedAt = previous?.sessionStartedAt ?? previous?.createdAt ?? new Date();
    const absoluteExpiry = sessionStartedAt.getTime() + SESSION_ABSOLUTE_MAX_AGE_MS;
    await this.refreshTokenDao.create({
      tenantId: tenant.id,
      userId: user.id,
      tokenHash: refreshTokenHash,
      replacedByTokenHash: null,
      expiresAt: new Date(Math.min(Date.now() + REFRESH_TOKEN_MAX_AGE_MS, absoluteExpiry)),
      sessionStartedAt,
      revokedAt: null,
    });
    if (previous) {
      await this.refreshTokenDao.update(previous.id, {
        revokedAt: new Date(),
        replacedByTokenHash: refreshTokenHash,
      });
    }
    return { accessToken: this.signToken(user, tenant), refreshToken };
  }

  private signToken(user: User, tenant: Tenant): string {
    return signJwt({ id: user.publicId, email: user.email, tenantId: tenant.publicId }, "15m");
  }

  private async toSessionUser(user: User): Promise<SessionUser> {
    const [roles, subscription, mfaEnrolled] = await Promise.all([
      this.userRoleDao.findRolesOf(user.id),
      this.subscriptionDao.findCurrent(),
      this.mfaService.isEnrolled(user.id),
    ]);
    const permissions = roles.flatMap((role) =>
      (role.rolePermissions ?? []).map((row) => row.permission),
    );
    return {
      ...withoutPassword(user),
      roles: roles.map((role) => role.publicId),
      isOwner: roles.some(isOwnerRole),
      permissions: [...effectivePermissionsFromSets([permissions], user.isPlatformAdmin)],
      subscriptionStatus: subscription?.status ?? "active",
      mfaEnrolled,
      mfaEnrollmentRequired:
        !mfaEnrolled &&
        mfaRequiredForPrivileged() &&
        (user.isPlatformAdmin || roles.some(isOwnerRole)),
    };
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
