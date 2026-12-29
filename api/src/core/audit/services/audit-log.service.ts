import { logger } from "../../logging/logger.js";
import { singleton } from "tsyringe";
import { AuditLogDao } from "../daos/audit-log.dao.js";
import { getCurrentTenantId, getRequestActor } from "../../tenancy/tenant-context.js";
import { getRequestMeta } from "../../http/request-context.js";

// Acciones registradas. La lista crece con cada módulo que audita; el
// formato es `<modulo>.<evento>` para poder filtrar por prefijo.
export const AUDIT_ACTIONS = {
  AUTH_LOGIN_FAILED: "auth.login_failed",
  AUTH_LOGIN: "auth.login",
  AUTH_ROLE_CHANGED: "auth.role_changed",
  AUTH_ROLE_CREATED: "auth.role_created",
  AUTH_ROLE_UPDATED: "auth.role_updated",
  AUTH_ROLE_DELETED: "auth.role_deleted",
  AUTH_PERMISSION_DELEGATION_DENIED: "auth.permission_delegation_denied",
  AUTH_USER_CREATED: "auth.user_created",
  AUTH_USER_STATUS_CHANGED: "auth.user_status_changed",
  AUTH_EMAIL_VERIFIED: "auth.email_verified",
  AUTH_EMAIL_VERIFICATION_RESENT: "auth.email_verification_resent",
  AUTH_PASSWORD_RESET_REQUESTED: "auth.password_reset_requested",
  AUTH_PASSWORD_RESET: "auth.password_reset",
  AUTH_MFA_ENROLLED: "auth.mfa_enrolled",
  AUTH_MFA_DISABLED: "auth.mfa_disabled",
  AUTH_MFA_RESET: "auth.mfa_reset",
  AUTH_MFA_RECOVERY_CODES_REGENERATED: "auth.mfa_recovery_codes_regenerated",
  AUTH_MFA_LOGIN_SUCCEEDED: "auth.mfa_login_succeeded",
  AUTH_MFA_LOGIN_FAILED: "auth.mfa_login_failed",
  CASH_SESSION_OPENED: "cash.session_opened",
  CASH_SESSION_CLOSED: "cash.session_closed",
  CASH_VARIANCE_AUTHORIZED: "cash.variance_authorized",
  SALES_CREATED: "sales.created",
  SALES_PRICE_SET: "sales.price_set",
  MONITORING_JOB_RETRIED: "monitoring.job_retried",
  N8N_TOKEN_ROTATED: "n8n.token_rotated",
  SALES_UPDATED: "sales.updated",
  // Acciones de plataforma y borrados relevantes (OWASP B4): antes no
  // quedaba rastro de quién creó un taller, cambió un plan, conectó el
  // WhatsApp o borró datos del negocio.
  PLATFORM_TENANT_CREATED: "platform.tenant_created",
  PLATFORM_INVITATION_CREATED: "platform.invitation_created",
  BILLING_EXTRA_REQUESTED: "billing.extra_requested",
  BILLING_FISCAL_PROFILE_SAVED: "billing.fiscal_profile_saved",
  BILLING_PACKAGE_REQUESTED: "billing.package_requested",
  BILLING_PAYMENT_METHOD_REGISTERED: "billing.payment_method_registered",
  BILLING_PAYMENT_REQUESTED: "billing.payment_requested",
  BILLING_PLAN_ASSIGNED: "billing.plan_assigned",
  BILLING_PLAN_SELECTED: "billing.plan_selected",
  BILLING_RENEWAL_CANCELED: "billing.renewal_canceled",
  BILLING_RENEWAL_RESUMED: "billing.renewal_resumed",
  WHATSAPP_ACCOUNT_CONNECTED: "whatsapp.account_connected",
  AUTOMATION_URL_CHANGED: "automation.url_changed",
  AUTOMATION_N8N_EDITOR_URL_CHANGED: "automation.n8n_editor_url_changed",
  CUSTOMERS_DELETED: "customers.deleted",
  REPAIR_NOTES_DELETED: "repair_notes.deleted",
  REPAIR_NOTES_DELIVERED_UNCOLLECTED: "repair_notes.delivered_uncollected",
  QUOTES_DELETED: "quotes.deleted",
  INVENTORY_DELETED: "inventory.deleted",
} as const;

// Fallos de login/MFA que disparan la alerta de fuerza bruta (OWASP B4).
const AUTH_FAILURE_ACTIONS: readonly string[] = [
  AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
  AUDIT_ACTIONS.AUTH_MFA_LOGIN_FAILED,
];
const AUTH_FAILURE_ALERT_THRESHOLD = 5;
const AUTH_FAILURE_WINDOW_MS = 15 * 60 * 1000;

export interface AuditRecordInput {
  tenantId?: string | null;
  userId?: string | null;
  actorEmail?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  // Sin pasarlos, salen del contexto de la petición (request-context).
  ip?: string | null;
  userAgent?: string | null;
}

// Escritura best-effort: si la bitácora falla, la operación que la originó
// no debe fallar por eso -- el error queda solo en el log del servidor.
@singleton()
export class AuditLogService {
  constructor(private auditLogDao: AuditLogDao) {}

  async record(input: AuditRecordInput): Promise<void> {
    const meta = getRequestMeta();
    const ip = input.ip ?? meta?.ip ?? null;
    try {
      await this.auditLogDao.create({
        tenantId: input.tenantId ?? null,
        userId: input.userId ?? null,
        actorEmail: input.actorEmail ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        details: input.details ?? null,
        ip: ip ? ip.slice(0, 45) : null,
        userAgent: (input.userAgent ?? meta?.userAgent ?? null)?.slice(0, 512) ?? null,
      });
    } catch (error) {
      // Best-effort pero visible: la operación sigue, el fallo no se traga.
      logger.error("[audit] No se pudo registrar el evento", error);
      return;
    }
    if (AUTH_FAILURE_ACTIONS.includes(input.action) && input.actorEmail) {
      await this.alertOnRepeatedAuthFailures(input.actorEmail, ip);
    }
  }

  // Alerta en el log del servidor (sin servicio externo) cuando un correo
  // acumula fallos de login/MFA: 5 en 15 minutos, y luego cada 5 más para
  // no inundar el log con cada intento. Best-effort como el resto.
  private async alertOnRepeatedAuthFailures(actorEmail: string, ip: string | null): Promise<void> {
    try {
      const failures = await this.auditLogDao.countRecentAuthFailures(
        actorEmail,
        AUTH_FAILURE_ACTIONS,
        new Date(Date.now() - AUTH_FAILURE_WINDOW_MS),
      );
      if (failures >= AUTH_FAILURE_ALERT_THRESHOLD && failures % AUTH_FAILURE_ALERT_THRESHOLD === 0) {
        logger.error(
          "[audit] ALERTA fallos de autenticación repetidos",
          {
            event: "auth.login_failed_repeated",
            actorEmail,
            ip,
            failures,
            windowMinutes: AUTH_FAILURE_WINDOW_MS / 60000,
          },
        );
      }
    } catch (error) {
      logger.error("[audit] No se pudo evaluar la alerta de fallos de login", error);
    }
  }

  // Misma escritura, con tenant y actor tomados del contexto de la petición
  // (tenantMiddleware). Fuera de una petición (tests, jobs) no hay contexto:
  // el evento queda sin actor en vez de romper la operación.
  async recordForCurrentActor(input: Omit<AuditRecordInput, "tenantId" | "userId">): Promise<void> {
    await this.record({
      ...input,
      tenantId: currentTenantIdOrNull(),
      userId: getRequestActor()?.userId ?? null,
    });
  }
}

const currentTenantIdOrNull = (): string | null => {
  try {
    return getCurrentTenantId();
  } catch {
    return null;
  }
};
