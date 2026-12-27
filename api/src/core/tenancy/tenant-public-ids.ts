import { getTenantIdOrNull } from "./tenant-context.js";

// El log solo lleva ids públicos, pero los jobs y webhooks trabajan con el interno.
// El public_id de un taller nunca cambia: basta recordarlo.
const publicIds = new Map<string, string>();

export function rememberTenantPublicId(tenantId: string, publicId: string): void {
  publicIds.set(tenantId, publicId);
}

export function getCurrentTenantPublicId(): string | undefined {
  const tenantId = getTenantIdOrNull();
  return tenantId ? publicIds.get(tenantId) : undefined;
}
