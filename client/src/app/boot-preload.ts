import { matchRoutes } from "react-router";
import { protectedRoutes } from "./routes";

// Tope de espera: si el API tarda, se pinta el skeleton en vez de retener el primer render.
const BOOT_WAIT_MS = 250;

// early-prefetch ya pidió el chunk y los datos de estas vistas junto con vendor-react: si
// llegan antes del primer render, la vista pinta su contenido en ese render en vez de pasar
// por el fallback de Suspense y por su skeleton (un frame más cada uno con CPU lenta).
export const bootPreload = async (): Promise<void> => {
  if (!sessionStorage.getItem("user")) return;
  const matches = matchRoutes(protectedRoutes, location.pathname) ?? [];
  const match = matches[matches.length - 1];
  const boot = match?.route.bootPreload?.(match.params);
  if (!boot) return;
  await Promise.race([
    boot.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, BOOT_WAIT_MS)),
  ]);
};
