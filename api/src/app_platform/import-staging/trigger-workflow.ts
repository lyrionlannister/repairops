import { optionalEnv } from "../../core/config/env.js";

const WEBHOOK_URL = optionalEnv(
  "IMPORT_STAGING_WEBHOOK_URL",
  "http://automation:5678/webhook/import-staging",
);
const API_INTERNAL_URL = optionalEnv("API_INTERNAL_URL", "http://api:3000");

/**
 * Dispara el workflow de n8n que mapea columnas con IA y hace staging en Redis.
 * Fire-and-forget desde el controller: n8n avisa el resultado via callback,
 * no se espera la respuesta aqui.
 */
export async function triggerImportStagingWorkflow(params: {
  tenantId: string;
  // public_id del tenant: el workflow lo manda como header
  // X-Tenant-Public-Id en /callback y /progress (esas rutas ya no confían
  // en el tenantId de la URL ni del body).
  tenantPublicId: string;
  importId: string;
  fileName: string;
  fileBuffer: Buffer;
  // Token interno efímero del tenant (OWASP M1): lo emite el controller por
  // importación; el workflow lo devuelve en X-Internal-Token al callback.
  internalToken: string;
}): Promise<void> {
  const form = new FormData();
  form.set("tenantId", params.tenantId);
  form.set("tenantPublicId", params.tenantPublicId);
  form.set("importId", params.importId);
  form.set("callbackUrl", `${API_INTERNAL_URL}/api/v1/import-staging/callback`);
  form.set("progressUrl", `${API_INTERNAL_URL}/api/v1/import-staging/progress`);
  form.set("internalToken", params.internalToken);
  form.set("file", new Blob([new Uint8Array(params.fileBuffer)]), params.fileName);

  // Timeout (OWASP B1): sin él un n8n colgado deja la importación esperando
  // para siempre. La URL es de entorno del operador (red interna), no la
  // configura un usuario, así que no pasa por la allowlist de automatización.
  const response = await fetch(WEBHOOK_URL, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`n8n respondió ${response.status} al disparar import-staging`);
  }
}
