import { singleton } from "tsyringe";
import type { Request, Response } from "express";
import { N8nTenantTokenService } from "../services/n8n-tenant-token.service.js";
import { sendError } from "../../../core/http/error-response.js";

// Generación/rotación del token interno de n8n del taller (OWASP M1). El
// token en claro se devuelve una sola vez en la respuesta de rotación; el
// estado nunca lo expone (en base solo hay hash).
@singleton()
export class N8nTenantTokenController {
  constructor(private service: N8nTenantTokenService) {}

  // Owner (o platform-admin en su propio tenant): rota el token de su taller.
  rotateOwn = async (_req: Request, res: Response): Promise<void> => {
    try {
      const { token } = await this.service.rotateWorkflowTokenForCurrentTenant();
      res.status(201).json({ token });
    } catch (error) {
      sendError(res, error, 403, "No se pudo generar el token de n8n");
    }
  };

  statusOwn = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.service.workflowTokenStatusForCurrentTenant());
    } catch (error) {
      sendError(res, error, 500, "No se pudo consultar el token de n8n");
    }
  };

  // Platform-admin: rota el token de un taller concreto por public_id.
  rotateForTenant = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.service.rotateWorkflowTokenForTenant(
        req.params["tenantPublicId"] as string,
      );
      res.status(201).json(result);
    } catch (error) {
      sendError(res, error, 400, "No se pudo generar el token de n8n");
    }
  };
}
