import type { IncomingMessage } from "node:http";
import jwt from "jsonwebtoken";
import { requireJwtSecret } from "../../identity/auth/jwt-secret.js";
import { ACCESS_TOKEN_COOKIE } from "../../identity/auth/constants/auth.constants.js";
import { isMfaEnrollmentBlocked, loadAccess } from "../tenancy/tenant.middleware.js";
import { effectivePermissionsFromSets, toPermissions } from "../../identity/authz/permissions.js";
import type { Permission } from "../../identity/authz/permissions.js";

const { verify } = jwt;

export interface SocketActor {
  tenantId: string;
  userId: string;
  tenantPublicId: string;
  userPublicId: string;
  roles: readonly string[];
  permissions: ReadonlySet<Permission>;
  isOwner: boolean;
  isPlatformAdmin: boolean;
  // Vencimiento del access token del handshake (ms epoch), para cerrar el
  // socket cuando expira (OWASP M3). null en loadSocketActor: ahí no hay
  // token, es la relectura de permisos desde la base.
  accessTokenExpiresAt: number | null;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const match = header.split("; ").find((pair) => pair.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

// allowedOrigins cubre el caso de dev separado (ej. Vite en :4300 pegandole
// directo a la API en :3000, origin y Host distintos). En todo despliegue
// real (api.conf, app.conf, dev-tunnel.conf) nginx sirve app + api bajo el
// MISMO host (proxy_pass por path, no por origen) -- ahí el Origin del
// handshake siempre coincide con el Host que nginx reenvía, y esa
// comparación acepta cualquier dominio que lo sirva sin tener que mantener
// la lista sincronizada con cada dominio nuevo (dev.kaltrafix.mx, etc).
export function isAllowedSocketOrigin(
  origin: string | undefined,
  host: string | undefined,
  allowedOrigins: readonly string[],
): boolean {
  if (!origin) return false;
  if (allowedOrigins.includes(origin)) return true;
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

// Mismo criterio que authMiddleware + tenantMiddleware: el JWT solo trae public_ids,
// roles y permisos se leen de la base para que un cambio surta efecto sin esperar al token.
export async function loadSocketActor(
  tenantPublicId: string,
  userPublicId: string,
): Promise<SocketActor | null> {
  const access = await loadAccess(tenantPublicId, userPublicId);
  if (!access) return null;
  // Mismo gate que tenantMiddleware: un privilegiado sin enrolar (con la
  // obligatoriedad activa) no entra tampoco por socket.
  if (isMfaEnrollmentBlocked(access, "", "")) return null;
  return {
    tenantId: access.tenantId,
    userId: access.id,
    tenantPublicId,
    userPublicId,
    roles: access.roles,
    isOwner: access.isOwner,
    isPlatformAdmin: access.isPlatformAdmin,
    permissions: effectivePermissionsFromSets(
      [toPermissions(access.permissions)],
      access.isPlatformAdmin,
    ),
    accessTokenExpiresAt: null,
  };
}

export async function authenticateSocket(req: IncomingMessage): Promise<SocketActor | null> {
  const token =
    req.headers.authorization?.split(" ")[1] ?? readCookie(req.headers.cookie, ACCESS_TOKEN_COOKIE);
  if (!token) return null;
  try {
    const decoded = verify(token, requireJwtSecret()) as {
      id: string;
      tenantId: string;
      purpose?: string;
      exp?: number;
    };
    if (decoded.purpose) return null;
    const actor = await loadSocketActor(decoded.tenantId, decoded.id);
    if (!actor) return null;
    return {
      ...actor,
      accessTokenExpiresAt: decoded.exp ? decoded.exp * 1000 : null,
    };
  } catch {
    return null;
  }
}
