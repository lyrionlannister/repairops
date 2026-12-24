import { singleton } from "tsyringe";
import { randomInt, timingSafeEqual } from "node:crypto";
import { UserDao } from "../daos/user.dao.js";
import { EmailVerificationTokenDao } from "../daos/email-verification-token.dao.js";
import { sendVerificationEmail } from "../clients/resend.client.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { resolveClientUrl } from "../../../core/config/client-url.js";
import { User } from "../entities/user.entity.js";
import { hashToken } from "../helpers/auth.helpers.js";
import { allowSystemScope, runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { normalizeEmail } from "../../../core/common/utils/email.js";
import {
  EMAIL_VERIFICATION_TOKEN_MAX_AGE_MS,
  EMAIL_VERIFICATION_MAX_ATTEMPTS,
} from "../constants/auth.constants.js";
import { SessionService } from "./session.service.js";
import type { SessionUser } from "../types/auth.types.js";

// Verificación de correo del owner recién registrado: emisión del código,
// consumo atado al usuario y reenvío. Extraído de AuthService (SRP);
// AuthService delega acá.
@singleton()
export class EmailVerificationService {
  constructor(
    private userDao: UserDao,
    private emailVerificationTokenDao: EmailVerificationTokenDao,
    private auditLogService: AuditLogService,
    private sessionService: SessionService,
  ) {}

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
      return this.sessionService.toSessionUser(updated);
    });
  }

  // A diferencia de issueEmailVerification en register() (best-effort), acá
  // un fallo sí debe llegar al usuario: pidió el reenvío a propósito, así que
  // si no se pudo mandar, el botón debe decir que falló, no fingir éxito.
  async resendVerificationEmail(userId: string, requestHost?: string): Promise<void> {
    const user = await this.userDao.findById(userId);
    if (!user) {
      throw new BusinessError("Usuario no encontrado.");
    }
    if (user.emailVerifiedAt) {
      throw new BusinessError("Tu correo ya está verificado.");
    }
    await this.emailVerificationTokenDao.invalidatePendingForUser(user.id, user.tenantId);
    await this.issueEmailVerification(user, requestHost);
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
  // Público: lo usa TenantRegistrationService tras el registro
  // (best-effort ahí; ver el try/catch de register).
  async issueEmailVerification(user: User, requestHost?: string): Promise<void> {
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
      `${resolveClientUrl(requestHost)}/identity/verify-email` +
      `?email=${encodeURIComponent(user.email)}&code=${code}`;
    await sendVerificationEmail({ to: user.email, firstName: user.firstName, code, verifyUrl });
  }
}
