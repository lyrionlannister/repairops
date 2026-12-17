import { singleton, inject } from "tsyringe";
import { randomBytes } from "node:crypto";
import { Repository } from "typeorm";
import { UserDao } from "../daos/user.dao.js";
import { UserRoleDao } from "../daos/user-role.dao.js";
import { RefreshTokenDao } from "../daos/refresh-token.dao.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { mfaRequiredForPrivileged } from "../../../core/config/env.js";
import { LoginUserDto } from "../dtos/login-user.dto.js";
import { User } from "../entities/user.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { signJwt, verifyJwt } from "../jwt-secret.js";
import { verifyPassword, verifyPasswordOrDummy } from "../helpers/password.js";
import { hashToken, withoutPassword } from "../helpers/auth.helpers.js";
import { verifyTurnstileToken } from "../clients/turnstile.client.js";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { SubscriptionDao } from "../../../app_platform/billing/daos/subscription.dao.js";
import { effectivePermissionsFromSets } from "../../authz/permissions.js";
import { isOwnerRole } from "../../authz/services/role.service.js";
import { normalizeEmail } from "../../../core/common/utils/email.js";
import {
  REFRESH_TOKEN_MAX_AGE_MS,
  SESSION_ABSOLUTE_MAX_AGE_MS,
  MFA_CHALLENGE_PURPOSE,
  MFA_CHALLENGE_MAX_AGE,
} from "../constants/auth.constants.js";
import { MfaService } from "./mfa.service.js";
import type { LoginResult, SessionUser } from "../types/auth.types.js";

// Sesión y login: credenciales (+ segundo paso MFA), emisión/rotación/
// revocación de refresh tokens y la foto del usuario de sesión
// (toSessionUser). Extraído de AuthService (SRP); AuthService delega acá.
@singleton()
export class SessionService {
  constructor(
    private userDao: UserDao,
    @inject(repositoryToken(Tenant)) private tenantRepository: Repository<Tenant>,
    private subscriptionDao: SubscriptionDao,
    private userRoleDao: UserRoleDao,
    private refreshTokenDao: RefreshTokenDao,
    private auditLogService: AuditLogService,
    private mfaService: MfaService,
  ) {}

  // Perfil del propio usuario autenticado -- a diferencia del JWT (que solo
  // prueba identidad), esto siempre lee la fila actual, asi que recoge cambios
  // de roles/nombre hechos por un admin despues de que el usuario inicio sesion.
  async getMe(id: string): Promise<SessionUser | null> {
    const user = await this.userDao.findById(id);
    if (!user) return null;
    return this.toSessionUser(user);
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

  // Emite un par access (15 min) + refresh (7 días). Si llega `previous`,
  // lo revoca y lo apunta al nuevo (rotación) conservando el login original
  // de la familia: la vida absoluta de 30 días (OWASP M2) acota también la
  // expiración del refresh nuevo.
  // Público: lo usa TenantRegistrationService al registrar (auto-login).
  async issueSession(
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

  // Público: lo usan el registro y la verificación de correo para
  // devolver el usuario de sesión ya completo.
  async toSessionUser(user: User): Promise<SessionUser> {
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
}
