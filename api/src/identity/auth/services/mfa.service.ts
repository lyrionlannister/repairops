import { singleton } from "tsyringe";
import { verifyPassword } from "../helpers/password.js";
import { UserDao } from "../daos/user.dao.js";
import { UserRoleDao } from "../daos/user-role.dao.js";
import { UserMfaDao } from "../daos/user-mfa.dao.js";
import { UserMfaRecoveryCodeDao } from "../daos/user-mfa-recovery-code.dao.js";
import { RefreshTokenDao } from "../daos/refresh-token.dao.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { mfaRequiredForPrivileged } from "../../../core/config/env.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { isOwnerRole } from "../../authz/services/role.service.js";
import type { User } from "../entities/user.entity.js";
import type { UserMfa } from "../entities/user-mfa.entity.js";
import {
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  isRecoveryCodeShape,
  totpProvisioningUri,
  verifyTotpCode,
} from "../helpers/totp.js";

// Bloqueo temporal tras códigos fallidos seguidos (además del rate limit
// por IP de las rutas): 5 fallos -> 15 minutos sin aceptar códigos, ni
// siquiera el correcto. El contador vive en user_mfa, así que cambiar de
// IP no lo reinicia.
export const MFA_MAX_FAILED_ATTEMPTS = 5;
export const MFA_LOCK_MS = 15 * 60 * 1000;

export interface MfaStatus {
  enrolled: boolean;
  enrolledAt: Date | null;
  recoveryCodesRemaining: number;
  // Obligatorio para esta cuenta según la bandera de entorno y su rol.
  required: boolean;
  canDisable: boolean;
}

export type MfaCodeMethod = "totp" | "recovery_code";

// Segundo factor TOTP (OWASP A4). El login en sí lo orquesta AuthService
// (emite el token intermedio y la sesión); este servicio es dueño del
// enrolamiento, los códigos y los resets. Todo corre dentro del tenant en
// contexto, salvo el reset de plataforma, que entra al tenant del objetivo.
@singleton()
export class MfaService {
  constructor(
    private userDao: UserDao,
    private userRoleDao: UserRoleDao,
    private userMfaDao: UserMfaDao,
    private recoveryCodeDao: UserMfaRecoveryCodeDao,
    private refreshTokenDao: RefreshTokenDao,
    private auditLogService: AuditLogService,
  ) {}

  // Owner del tenant o admin de plataforma: las cuentas a las que la
  // bandera MFA_REQUIRED_FOR_PRIVILEGED puede obligar a enrolar.
  async isPrivileged(user: User): Promise<boolean> {
    if (user.isPlatformAdmin) return true;
    return this.isOwner(user);
  }

  async isOwner(user: User): Promise<boolean> {
    const roles = await this.userRoleDao.findRolesOf(user.id);
    return roles.some(isOwnerRole);
  }

  async isEnrolled(userId: string): Promise<boolean> {
    const mfa = await this.userMfaDao.findByUserId(userId);
    return Boolean(mfa?.enrolledAt && mfa.secret);
  }

  async getStatus(userId: string): Promise<MfaStatus> {
    const user = await this.requireUser(userId);
    const mfa = await this.userMfaDao.findByUserId(userId);
    const enrolled = Boolean(mfa?.enrolledAt && mfa.secret);
    const required = mfaRequiredForPrivileged() && (await this.isPrivileged(user));
    return {
      enrolled,
      enrolledAt: mfa?.enrolledAt ?? null,
      recoveryCodesRemaining: enrolled ? await this.recoveryCodeDao.countUnused(userId) : 0,
      required,
      canDisable: enrolled && !required,
    };
  }

  // Paso 1 del enrolamiento: genera un secreto pendiente y devuelve lo que
  // el front necesita para el QR y la captura manual. No habilita nada
  // hasta confirmEnrollment() con un código válido de ese secreto. Pedirlo
  // de nuevo reemplaza el pendiente (p. ej. si se cerró la pantalla).
  async beginEnrollment(userId: string): Promise<{ secret: string; otpauthUri: string }> {
    const user = await this.requireUser(userId);
    const existing = await this.userMfaDao.findByUserId(userId);
    if (existing?.enrolledAt && existing.secret) {
      throw new BusinessError(
        "La verificación en dos pasos ya está activada. Desactívala antes de enrolar otro dispositivo.",
      );
    }
    const secret = generateTotpSecret();
    if (existing) {
      existing.pendingSecret = secret;
      await this.userMfaDao.save(existing);
    } else {
      await this.userMfaDao.create({
        userId,
        secret: null,
        pendingSecret: secret,
        enrolledAt: null,
        lastUsedCounter: null,
        failedAttempts: 0,
        lockedUntil: null,
      });
    }
    return { secret, otpauthUri: totpProvisioningUri(secret, user.email) };
  }

  // Paso 2: confirma con el primer código, activa el secreto y genera los
  // códigos de recuperación (se devuelven una sola vez; en base, hashes).
  async confirmEnrollment(userId: string, code: string): Promise<{ recoveryCodes: string[] }> {
    const user = await this.requireUser(userId);
    const mfa = await this.userMfaDao.findByUserId(userId);
    if (!mfa?.pendingSecret) {
      throw new BusinessError("Primero genera el código QR de enrolamiento.");
    }
    if (mfa.enrolledAt && mfa.secret) {
      throw new BusinessError("La verificación en dos pasos ya está activada.");
    }
    this.assertNotLocked(mfa);
    const counter = verifyTotpCode(mfa.pendingSecret, code);
    if (counter === null) {
      await this.registerFailure(mfa);
      throw new BusinessError("El código no es válido. Revisa tu app autenticadora e intenta de nuevo.");
    }
    mfa.secret = mfa.pendingSecret;
    mfa.pendingSecret = null;
    mfa.enrolledAt = new Date();
    mfa.lastUsedCounter = String(counter);
    mfa.failedAttempts = 0;
    mfa.lockedUntil = null;
    await this.userMfaDao.save(mfa);
    const recoveryCodes = generateRecoveryCodes();
    await this.recoveryCodeDao.replaceForUser(userId, recoveryCodes.map(hashRecoveryCode));
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_MFA_ENROLLED,
      entity: "user",
      entityId: user.publicId,
      details: { email: user.email },
    });
    return { recoveryCodes };
  }

  // Desactivar exige contraseña + código vigente. Una cuenta privilegiada
  // con la obligatoriedad activa no puede desactivarlo (si perdió el
  // dispositivo, lo resetea otro owner o el admin de plataforma).
  async disable(userId: string, password: string, code: string): Promise<void> {
    const user = await this.requireUser(userId);
    if (mfaRequiredForPrivileged() && (await this.isPrivileged(user))) {
      throw new BusinessError(
        "Tu cuenta debe mantener la verificación en dos pasos activada.",
        403,
      );
    }
    await this.assertPassword(user, password);
    const method = await this.verifyCode(user, code);
    if (!method) {
      throw new BusinessError("El código no es válido.");
    }
    await this.clearMfa(userId);
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_MFA_DISABLED,
      entity: "user",
      entityId: user.publicId,
      details: { email: user.email, method },
    });
  }

  // Códigos de recuperación nuevos (los anteriores dejan de servir):
  // contraseña + código vigente, igual que desactivar.
  async regenerateRecoveryCodes(
    userId: string,
    password: string,
    code: string,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.requireUser(userId);
    if (!(await this.isEnrolled(userId))) {
      throw new BusinessError("La verificación en dos pasos no está activada.");
    }
    await this.assertPassword(user, password);
    const method = await this.verifyCode(user, code);
    if (!method) {
      throw new BusinessError("El código no es válido.");
    }
    const recoveryCodes = generateRecoveryCodes();
    await this.recoveryCodeDao.replaceForUser(userId, recoveryCodes.map(hashRecoveryCode));
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_MFA_RECOVERY_CODES_REGENERATED,
      entity: "user",
      entityId: user.publicId,
      details: { email: user.email, method },
    });
    return { recoveryCodes };
  }

  // Verifica el código del segundo paso del login (TOTP o recuperación).
  // Devuelve el método si acertó; null si no (el fallo ya quedó contado y
  // puede haber disparado el bloqueo temporal).
  async verifyLoginCode(user: User, code: string): Promise<MfaCodeMethod | null> {
    return this.verifyCode(user, code);
  }

  // Reset por el owner del taller a un empleado de su tenant (p. ej. perdió
  // el teléfono). No sirve para uno mismo ni para otro owner/platform-admin:
  // eso lo hace el admin de plataforma. Revoca las sesiones del empleado y
  // queda auditado con el actor.
  async resetForTenantUser(actorId: string, targetId: string): Promise<void> {
    if (actorId === targetId) {
      throw new BusinessError("No puedes resetear tu propia verificación en dos pasos.", 403);
    }
    const actor = await this.requireUser(actorId);
    if (!(await this.isOwner(actor))) {
      throw new BusinessError(
        "Solo el Administrador puede resetear la verificación en dos pasos.",
        403,
      );
    }
    const target = await this.userDao.findById(targetId);
    if (!target) throw new BusinessError("Usuario no encontrado.", 404);
    if (target.isPlatformAdmin || (await this.isPrivileged(target))) {
      throw new BusinessError(
        "La verificación en dos pasos de un Administrador solo la resetea el admin de plataforma.",
        403,
      );
    }
    await this.clearMfa(target.id);
    await this.refreshTokenDao.revokeAllForUser(target.id, target.tenantId);
    await this.auditLogService.recordForCurrentActor({
      action: AUDIT_ACTIONS.AUTH_MFA_RESET,
      entity: "user",
      entityId: target.publicId,
      details: { email: target.email, resetBy: "owner" },
    });
  }

  // Reset por el admin de plataforma a cualquier usuario (el caso típico:
  // un owner que perdió su dispositivo). El objetivo se busca por publicId
  // entre tenants y el borrado corre dentro de su tenant.
  async resetByPlatformAdmin(
    actor: { id: string; email: string },
    targetPublicId: string,
  ): Promise<{ email: string }> {
    const target = await this.userDao.findByPublicIdAcrossTenants(targetPublicId);
    if (!target) throw new BusinessError("Usuario no encontrado.", 404);
    if (target.id === actor.id) {
      throw new BusinessError("No puedes resetear tu propia verificación en dos pasos.", 403);
    }
    await runWithTenant(target.tenantId, async () => {
      await this.clearMfa(target.id);
      await this.refreshTokenDao.revokeAllForUser(target.id, target.tenantId);
      await this.auditLogService.record({
        tenantId: target.tenantId,
        userId: actor.id,
        actorEmail: actor.email,
        action: AUDIT_ACTIONS.AUTH_MFA_RESET,
        entity: "user",
        entityId: target.publicId,
        details: { email: target.email, resetBy: "platform" },
      });
    });
    return { email: target.email };
  }

  // Núcleo de verificación: TOTP con anti-replay (un contador ya aceptado
  // no vuelve a servir) o código de recuperación de un solo uso. Cuenta
  // fallos y bloquea temporalmente al llegar al tope.
  private async verifyCode(user: User, code: string): Promise<MfaCodeMethod | null> {
    const mfa = await this.userMfaDao.findByUserId(user.id);
    if (!mfa?.enrolledAt || !mfa.secret) return null;
    this.assertNotLocked(mfa);

    const counter = verifyTotpCode(mfa.secret, code);
    if (counter !== null) {
      if (mfa.lastUsedCounter !== null && counter <= Number(mfa.lastUsedCounter)) {
        await this.registerFailure(mfa);
        return null;
      }
      await this.userMfaDao.update(mfa.id, {
        lastUsedCounter: String(counter),
        failedAttempts: 0,
        lockedUntil: null,
      });
      return "totp";
    }

    if (isRecoveryCodeShape(code)) {
      const consumed = await this.recoveryCodeDao.consume(user.id, hashRecoveryCode(code));
      if (consumed) {
        await this.userMfaDao.update(mfa.id, { failedAttempts: 0, lockedUntil: null });
        return "recovery_code";
      }
    }

    await this.registerFailure(mfa);
    return null;
  }

  private assertNotLocked(mfa: UserMfa): void {
    if (mfa.lockedUntil && mfa.lockedUntil.getTime() > Date.now()) {
      throw new BusinessError(
        "Demasiados códigos incorrectos. Espera unos minutos e intenta de nuevo.",
        429,
      );
    }
  }

  private async registerFailure(mfa: UserMfa): Promise<void> {
    const failedAttempts = mfa.failedAttempts + 1;
    const locked = failedAttempts >= MFA_MAX_FAILED_ATTEMPTS;
    await this.userMfaDao.update(mfa.id, {
      failedAttempts: locked ? 0 : failedAttempts,
      lockedUntil: locked ? new Date(Date.now() + MFA_LOCK_MS) : mfa.lockedUntil,
    });
  }

  private async clearMfa(userId: string): Promise<void> {
    const mfa = await this.userMfaDao.findByUserId(userId);
    if (mfa) await this.userMfaDao.delete(mfa.id);
    await this.recoveryCodeDao.deleteForUser(userId);
  }

  private async requireUser(userId: string): Promise<User> {
    const user = await this.userDao.findById(userId);
    if (!user) throw new BusinessError("Usuario no encontrado.", 404);
    return user;
  }

  private async assertPassword(user: User, password: string): Promise<void> {
    if (!(await verifyPassword(password, user.password))) {
      throw new BusinessError("La contraseña no es correcta.");
    }
  }
}
