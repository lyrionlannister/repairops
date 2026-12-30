import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router";
import { useToast } from "./use-toast";
import { apiErrorText } from "../utils/api-error";
import { takePrefetched } from "../utils/prefetch";

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

const sendRequest = async (url: string, options: RequestInit = {}) => {
  return await fetch(url, options);
};

// Una sola renovación en vuelo: varias peticiones con 401 a la vez esperan
// el mismo refresh. Sin esto, dos refresh concurrentes con el mismo token
// harían saltar la detección de reutilización del servidor y revocarían
// toda la familia de tokens (el usuario quedaría deslogueado).
let refreshPromise: Promise<boolean> | null = null;

// Exportada para el socket de chats: al expirar el access token el servidor
// cierra el socket (4401) y hay que renovar la cookie antes de reconectar.
export const tryRefreshSession = async (): Promise<boolean> => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: "POST",
          credentials: "include",
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
};

// Todo mensaje de la API se muestra como toast (exito en mutaciones, error en
// cualquier metodo). Excepciones: chats/notificaciones son alta frecuencia o
// polling, y logout redirige solo, asi que unicamente avisa errores.
const SILENT_PREFIXES = ["/chats", "/notifications"];
const SILENT_SUCCESS_PREFIXES = [
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/mfa/enroll/start",
  "/billing/select-plan",
  "/billing/pending-payment",
  "/billing/payment-method",
  "/billing/whatsapp-packages",
  "/billing/extras",
  "/billing/fiscal-profile",
];

// Solo las rutas donde un 401 es un fallo real de credenciales. /auth/users/me
// y /auth/employees si renuevan: antes todo /auth/* quedaba fuera, y al vencer
// el access token (15 min) el guard veia 401 en /me y cerraba la sesion de un
// usuario activo aunque su refresh token siguiera vigente.
const NO_REFRESH_PREFIXES = [
  "/auth/login",
  "/auth/mfa/verify-login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/verify-email",
  "/auth/forgot-password",
  "/auth/reset-password",
];

// Captura renglón por renglón: un aviso por cada producto contado estorba al siguiente.
const SILENT_SUCCESS_PATTERN = /^\/inventory\/counts\/[^/]+\/items\//;

const SUCCESS_TITLE: Record<string, string> = {
  POST: "Creado correctamente",
  PUT: "Cambios guardados",
  PATCH: "Cambios guardados",
  DELETE: "Eliminado correctamente",
};

const SPECIFIC_TITLE: Array<[RegExp, string]> = [
  [/^\/auth\/login/, "Sesión iniciada"],
  [/^\/auth\/mfa\/verify-login/, "Sesión iniciada"],
  [/^\/auth\/mfa\/enroll\/confirm/, "Verificación en dos pasos activada"],
  [/^\/auth\/mfa\/disable/, "Verificación en dos pasos desactivada"],
  [/^\/auth\/mfa\/recovery-codes\/regenerate/, "Códigos de recuperación regenerados"],
  [/^\/auth\/users\/.+\/mfa\/reset/, "Verificación en dos pasos reseteada"],
  [/^\/platform\/users\/.+\/mfa\/reset/, "Verificación en dos pasos reseteada"],
  [/^\/auth\/register/, "Registro completado"],
  [/^\/cash\/sessions\/[^/]+\/close/, "Caja cerrada"],
  [/^\/cash\/sessions(\?|$)/, "Caja abierta"],
  [/^\/inventory\/counts\/[^/]+\/close/, "Conteo cerrado"],
  [/^\/inventory\/counts(\?|$)/, "Conteo abierto"],
  [/^\/inventory\/transfers/, "Transferencia registrada"],
  [/^\/layaways\/[^/]+\/complete/, "Apartado completado"],
  [/^\/layaways\/[^/]+\/cancel/, "Apartado cancelado"],
  [/^\/repair-notes\/[^/]+\/cancel/, "Nota cancelada"],
  [/^\/sales(\?|$)/, "Venta registrada"],
  [/^\/returns(\?|$)/, "Devolución registrada"],
  [/^\/billing\/renewal\/cancel/, "Cancelación solicitada"],
  [/^\/billing\/renewal\/resume/, "Reactivación solicitada"],
  [/^\/import-staging\/[^/]+\/commit/, "Importación confirmada"],
];

const SUBSCRIPTION_PATH = "/platform/subscription";

/** Estos errores los muestra la propia pantalla: abre el perfil fiscal o avisa sin cobros. */
const INLINE_ERROR_CODES = ["FISCAL_PROFILE_REQUIRED", "BILLING_UNAVAILABLE"];

/** La verificación del banco se consulta en bucle: la pantalla muestra su resultado. */
const SILENT_PATTERN = /^\/billing\/payment-method\/[^/]+\/refresh$/;

// Varias peticiones de una misma pantalla pueden fallar a la vez (API caida,
// por ejemplo): el mismo toast no se repite dentro de la ventana.
const DEDUPE_WINDOW_MS = 4000;
let lastToastKey = "";
let lastToastAt = 0;

export const useApiClient = () => {
  const navigate = useNavigate();
  const { showToast: rawShowToast } = useToast();
  const showToast = useCallback(
    (toast: Parameters<typeof rawShowToast>[0]) => {
      const key = `${toast.variant}|${toast.title}|${toast.message ?? ""}`;
      const now = Date.now();
      if (key === lastToastKey && now - lastToastAt < DEDUPE_WINDOW_MS) return;
      lastToastKey = key;
      lastToastAt = now;
      rawShowToast(toast);
    },
    [rawShowToast],
  );

  const apiClient = useCallback(
    async (endpoint: string, options: RequestInit = {}) => {
      if (!endpoint.startsWith("/")) {
        throw new Error("Endpoint must start with a slash (/)");
      }

      if (!API_BASE_URL || typeof API_BASE_URL !== "string") {
        throw new Error(
          "VITE_API_BASE_URL no esta configurada. Define esta variable en el entorno del client.",
        );
      }

      const url = `${API_BASE_URL}${endpoint}`;
      const method = (options.method ?? "GET").toUpperCase();
      const isMutation = method in SUCCESS_TITLE;
      const notify =
        !SILENT_PATTERN.test(endpoint) &&
        !SILENT_PREFIXES.some((prefix) => endpoint.startsWith(prefix));
      const notifySuccess =
        isMutation &&
        !SILENT_SUCCESS_PATTERN.test(endpoint) &&
        !SILENT_SUCCESS_PREFIXES.some((prefix) => endpoint.startsWith(prefix));

      // La sesion viaja en una cookie httpOnly (nunca legible por JS, ver
      // OWASP Session Management Cheat Sheet): no hay header Authorization
      // que armar, solo pedirle al navegador que la mande.
      let response: Response;
      try {
        const prefetched = method === "GET" && !options.body ? takePrefetched(endpoint) : null;
        response = prefetched
          ? await prefetched.catch(() => sendRequest(url, { ...options, credentials: "include" }))
          : await sendRequest(url, { ...options, credentials: "include" });
      } catch (error) {
        if (notify)
          showToast({
            title: "Sin conexión",
            message: "No se pudo contactar al servidor.",
            variant: "error",
          });
        throw error;
      }

      // Access token de 15 min: ante un 401, se intenta renovar la sesión
      // una sola vez y reintentar la petición original. Si el refresh falla,
      // la respuesta 401 sigue su curso normal (el guard redirige al login).
      // Nunca en las rutas de auth: ahí un 401 es un fallo real de login.
      if (
        response.status === 401 &&
        !NO_REFRESH_PREFIXES.some((prefix) => endpoint.startsWith(prefix))
      ) {
        const refreshed = await tryRefreshSession();
        if (refreshed) {
          try {
            response = await sendRequest(url, { ...options, credentials: "include" });
          } catch (error) {
            if (notify)
              showToast({
                title: "Sin conexión",
                message: "No se pudo contactar al servidor.",
                variant: "error",
              });
            throw error;
          }
        }
      }

      /* Un taller sin perfil fiscal responde 404: es un formulario vacío, no un error. */
      const emptyProfile =
        response.status === 404 && method === "GET" && endpoint === "/billing/fiscal-profile";

      if (notify && !emptyProfile) {
        if (response.ok) {
          if (notifySuccess)
            showToast({
              title: SPECIFIC_TITLE.find(([re]) => re.test(endpoint))?.[1] ?? SUCCESS_TITLE[method],
              variant: "success",
            });
        } else if (response.status === 402) {
          const body = await response
            .clone()
            .json()
            .catch(() => ({}));
          const blocked = (body as { code?: string }).code === "subscription_blocked";
          // En la página de suscripción se paga lo vencido: sacarlo de ahí por
          // una petición del menú le impediría recuperar el acceso.
          if (blocked && window.location.pathname === SUBSCRIPTION_PATH) return response;
          const message = apiErrorText(body, "Algo salió mal. Intenta de nuevo.");
          showToast({ title: "No se pudo completar la acción", message, variant: "error" });
          // Suscripción vencida/cancelada: nada en la app sirve hasta que
          // elija plan de nuevo (ver tenant.middleware.ts), lo manda directo
          // ahí en vez de dejarlo varado en la pantalla que falló.
          if (blocked) {
            navigate("/identity/onboarding/plan", { replace: true });
          }
        } else if (response.status === 403) {
          const body = await response
            .clone()
            .json()
            .catch(() => ({}));
          // Correo sin verificar (ver tenant.middleware.ts): nada sirve hasta
          // que confirme el enlace o pida uno nuevo, lo manda directo ahí.
          if ((body as { code?: string }).code === "email_unverified") {
            navigate("/identity/verify-email", { replace: true });
          } else if ((body as { code?: string }).code === "mfa_enrollment_required") {
            // Privilegiado sin enrolar con la obligatoriedad activa (ver
            // tenant.middleware.ts): a enrolar antes de seguir.
            navigate("/identity/mfa-enroll", { replace: true });
          } else {
            showToast({
              title: "No se pudo completar la acción",
              message: apiErrorText(body, "Algo salió mal. Intenta de nuevo."),
              variant: "error",
            });
          }
        } else if (response.status !== 401 || endpoint.startsWith("/auth/login")) {
          // 401 en otras rutas = sesion vencida (el guard redirige), no un mensaje.
          const body = await response
            .clone()
            .json()
            .catch(() => ({}));
          if (!INLINE_ERROR_CODES.includes((body as { code?: string }).code ?? ""))
            showToast({
              title: "No se pudo completar la acción",
              message: apiErrorText(body, "Algo salió mal. Intenta de nuevo."),
              variant: "error",
            });
        }
      }

      return response;
    },
    [showToast, navigate],
  );

  return useMemo(() => ({ apiClient }), [apiClient]);
};
