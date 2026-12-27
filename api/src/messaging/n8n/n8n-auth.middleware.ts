import { logger } from "../../core/logging/logger.js";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { runWithTenant } from "../../core/tenancy/tenant-context.js";
import type { N8nTenantTokenService } from "./services/n8n-tenant-token.service.js";

// Header histórico con el public_id del taller. Ya no elige el tenant: el
// tenant sale del token (OWASP M1) y el header, si viene, solo se usa como
// chequeo cruzado -- un token del taller A con header del B es 401, no lee B.
export const TENANT_PUBLIC_ID_HEADER = "x-tenant-public-id";
export const INTERNAL_TOKEN_HEADER = "x-internal-token";

function headerValue(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

// Gate de las rutas internas de n8n (/api/v1/n8n/* y el callback/progress de
// import-staging): sin JWT, el token por tenant es la credencial. Deja el
// tenant dueño del token en contexto para toda la cadena (los Dao ya filtran
// por él). El secreto global legacy solo entra con N8N_LEGACY_GLOBAL_TOKEN
// =true explícito y queda en el log en cada uso.
export function createRequireN8nTenantToken(service: N8nTenantTokenService): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    service
      .resolveTenant(
        headerValue(req, INTERNAL_TOKEN_HEADER),
        headerValue(req, TENANT_PUBLIC_ID_HEADER),
      )
      .then((resolution) => {
        if (!resolution) {
          res.status(401).json({ error: "Token interno inválido" });
          return;
        }
        if (resolution.legacy) {
          logger.warn(
            "[n8n] Token global legacy aceptado (N8N_LEGACY_GLOBAL_TOKEN=true): " +
              "genera el token por tenant y apaga la ventana de migración.",
          );
        }
        // next() dentro del contexto: los handlers async corren con este
        // tenant (mismo criterio que tenantMiddleware).
        runWithTenant(resolution.tenantId, () => {
          next();
        });
      })
      .catch(next);
  };
}
