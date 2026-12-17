import { singleton } from "tsyringe";
import type { Request, Response } from "express";
import { bodyOf } from "../../../core/http/request-body.js";
import { settingsService } from "../../../identity/settings/settings.service.js";
import { parseAbsoluteUrl } from "../../../core/common/utils/absolute-url.js";
import { sendError } from "../../../core/http/error-response.js";
import { checkAutomationUrl } from "../../../core/common/utils/automation-url.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";

@singleton()
export class AutomationAdminController {
  // Opcional para los tests que lo construyen a mano; en producción
  // tsyringe inyecta la bitácora (OWASP B4).
  constructor(private auditLog?: AuditLogService) {}

  getConfig = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await settingsService.getAutomationConfig());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  updateConfig = async (req: Request, res: Response): Promise<void> => {
    try {
      const { automationUrl } = bodyOf(req);
      if (typeof automationUrl !== "string" || !automationUrl.trim()) {
        res.status(400).json({ error: "La URL de automatización es requerida y debe ser texto" });
        return;
      }
      const parsedUrl = parseAbsoluteUrl(automationUrl.trim());
      if (!parsedUrl) {
        res.status(400).json({ error: "La URL de automatización debe ser una URL absoluta válida" });
        return;
      }
      const check = checkAutomationUrl(parsedUrl.toString());
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      const savedUrl = await settingsService.setAutomationUrl(parsedUrl.toString());
      await this.auditLog?.recordForCurrentActor({
        action: AUDIT_ACTIONS.AUTOMATION_URL_CHANGED,
        entity: "automation_config",
        // Solo el origen: la ruta del webhook puede llevar un secreto.
        details: { origin: parsedUrl.origin },
      });
      res.status(200).json({ automationUrl: savedUrl, source: "db" });
    } catch (error) {
      sendError(res, error, 500);
    }
  };
}
