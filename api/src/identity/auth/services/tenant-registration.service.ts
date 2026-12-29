import { logger } from "../../../core/logging/logger.js";
import { singleton, inject } from "tsyringe";
import { randomBytes } from "node:crypto";
import { Repository } from "typeorm";
import { UserDao } from "../daos/user.dao.js";
import { UserRoleDao } from "../daos/user-role.dao.js";
import { TenantInvitationDao } from "../daos/tenant-invitation.dao.js";
import { verifyTurnstileToken } from "../clients/turnstile.client.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { registrationMode } from "../../../core/config/env.js";
import { RegisterUserDto } from "../dtos/register-user.dto.js";
import { User } from "../entities/user.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { hashPassword } from "../helpers/password.js";
import { hashToken, withoutPassword } from "../helpers/auth.helpers.js";
import {
  allowSystemScope,
  getRequestActor,
  runWithTenant,
} from "../../../core/tenancy/tenant-context.js";
import {
  regionForCountry,
  resolveRegistrationRegion,
  type TenantRegion,
} from "../../../core/tenancy/tenant-region.js";
import { ServiceTypeService } from "../../../commerce/service-types/services/service-type.service.js";
import { BranchService } from "../../branches/services/branch.service.js";
import { BillingService } from "../../../app_platform/billing/services/billing.service.js";
import { RoleService } from "../../authz/services/role.service.js";
import { normalizeEmail } from "../../../core/common/utils/email.js";
import { SessionService } from "./session.service.js";
import { EmailVerificationService } from "./email-verification.service.js";
import type { PublicUser, SessionUser } from "../types/auth.types.js";

// Registro público con correo duplicado (OWASP B3): el flujo devuelve
// sesión inmediata, así que no se puede fingir un éxito genérico sin
// romper la UX; lo que sí se puede es no confirmar que el correo existe.
const REGISTER_DUPLICATE_EMAIL_MESSAGE =
  "No pudimos completar el registro con ese correo. Si ya tienes una cuenta, inicia sesión o recupera tu contraseña.";

// Alta de tenants: registro público (modos open/closed/invite),
// invitaciones de un solo uso, alta por platform-admin y bootstrap del
// platform-admin. Extraído de AuthService (SRP); AuthService delega acá.
@singleton()
export class TenantRegistrationService {
  constructor(
    private userDao: UserDao,
    @inject(repositoryToken(Tenant)) private tenantRepository: Repository<Tenant>,
    private serviceTypeService: ServiceTypeService,
    private branchService: BranchService,
    private billingService: BillingService,
    private userRoleDao: UserRoleDao,
    private roleService: RoleService,
    private tenantInvitationDao: TenantInvitationDao,
    private auditLogService: AuditLogService,
    private sessionService: SessionService,
    private emailVerificationService: EmailVerificationService,
  ) {}

  // Ya no pide plan en el registro: el owner entra directo (auto-login) a un
  // onboarding de cards (ver BillingCommandsService.selectPlan) que recién ahí
  // pide la suscripción a pagos. Sin plan elegido todavía, el resto de la
  // app sigue bloqueada (status 'incomplete' -- ver SessionService.login).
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
    requestHost?: string,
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
    const { owner, tenant } = await this.createTenantWithOwner(
      data,
      false,
      false,
      resolveRegistrationRegion(requestHost),
      true,
    );
    await this.auditLogService.record({
      tenantId: tenant.id,
      userId: owner.id,
      actorEmail: owner.email,
      action: AUDIT_ACTIONS.PLATFORM_TENANT_CREATED,
      entity: "tenant",
      entityId: tenant.publicId,
      details: { source: "register", ownerEmail: owner.email },
    });
    const session = await this.sessionService.issueSession(owner, tenant);
    try {
      await this.emailVerificationService.issueEmailVerification(owner, requestHost);
    } catch (error) {
      // El registro ya terminó (tenant, owner y sesión existen); un fallo acá
      // (DB de tokens caída, etc.) no debe tirar abajo la respuesta -- el
      // owner puede pedir el correo de nuevo con POST /auth/resend-verification.
      logger.error("[auth] No se pudo emitir la verificación de correo", error);
    }
    // Sin esto, sessionStorage queda con un User a secas (sin roles/permisos/
    // subscriptionStatus) hasta que useAuthGuard lo refresque de forma
    // asíncrona -- el primer render de /home (justo al volver del Checkout de
    // Stripe) alcanza a pintar "Sin acceso" antes de que llegue ese refresh.
    const sessionOwner = await runWithTenant(tenant.id, () =>
      this.sessionService.toSessionUser(owner),
    );
    return { owner: sessionOwner, token: session.accessToken, refreshToken: session.refreshToken };
  }

  // Creación de tenant por el platform-admin (modo `closed`): mismo alta
  // que el registro público pero sin auto-login -- el owner entra con sus
  // credenciales y sigue el onboarding de planes normal. Correo verificado
  // de entrada: un admin de la plataforma ya vouches por este alta.
  async createTenantByAdmin(
    data: RegisterUserDto,
    requestHost?: string,
  ): Promise<{ owner: PublicUser; tenant: Tenant }> {
    const actor = getRequestActor();
    const { owner, tenant } = await this.createTenantWithOwner(
      data,
      false,
      true,
      resolveRegistrationRegion(requestHost),
    );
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
    // Plan platform, sin pasarela que cobre: la región no se usa para cobrar.
    const { owner } = await this.createTenantWithOwner(data, true, true, regionForCountry("MX"));
    return owner;
  }

  private async createTenantWithOwner(
    data: RegisterUserDto,
    isPlatformAdmin: boolean,
    autoVerifyEmail: boolean,
    region: TenantRegion,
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
          country: region.country,
          billingProvider: region.billingProvider,
          currency: region.currency,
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
        const stripeCustomerId = await this.billingService.createCustomerForTenant(
          region.billingProvider,
          {
            email: data.email,
            name: `${data.firstName} ${data.lastName}`,
            tenantPublicId: tenant.publicId,
          },
        );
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
}
