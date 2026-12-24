import { useState } from "react";
import { useApiClient } from "./use-api-client";
import type { LoginPayload, LoginResponse, LoginResult } from "../types/login";
import { apiErrorText } from "@common/utils/api-error";

export const useLogin = () => {
  const { apiClient } = useApiClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const safeReadJson = async <T>(response: Response): Promise<T | null> => {
    const raw = await response.text();
    if (!raw) return null;

    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  };

  const login = async (data: LoginPayload): Promise<LoginResult | null> => {
    setLoading(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await apiClient("/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const errorData = await safeReadJson<{ error?: string }>(response);
        throw new Error(apiErrorText(errorData, "Error al iniciar sesión"));
      }

      const result = await safeReadJson<LoginResult>(response);

      // Segundo factor pendiente: sin sesión todavía, el formulario pide
      // el código y llama a verifyMfa con el token intermedio.
      if (result && "mfaRequired" in result) {
        setLoading(false);
        return result;
      }

      if (!result?.user) {
        throw new Error("No pudimos iniciar sesión. Intenta de nuevo.");
      }

      // El token de sesion viaja en una cookie httpOnly (Set-Cookie de la
      // API) -- nunca llega aqui ni se guarda donde JS pueda leerlo. Esto
      // solo es el perfil para mostrar en la UI (nombre, permisos para ocultar
      // menus), no la credencial.
      sessionStorage.setItem("user", JSON.stringify(result.user));

      setSuccess(true);
      setLoading(false);
      return result;
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Error desconocido al iniciar sesión";
      setError(errorMessage);
      setLoading(false);
      return null;
    }
  };

  // Segundo paso del login con MFA: token intermedio + código TOTP o de
  // recuperación. Recién acá la API escribe las cookies de sesión.
  const verifyMfa = async (
    challengeToken: string,
    code: string,
  ): Promise<LoginResponse | null> => {
    setLoading(true);
    setError(null);
    setSuccess(false);
    try {
      const response = await apiClient("/auth/mfa/verify-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken, code }),
      });
      if (!response.ok) {
        const errorData = await safeReadJson<{ error?: string }>(response);
        throw new Error(apiErrorText(errorData, "El código no es válido."));
      }
      const result = await safeReadJson<LoginResponse>(response);
      if (!result?.user) {
        throw new Error("No pudimos iniciar sesión. Intenta de nuevo.");
      }
      sessionStorage.setItem("user", JSON.stringify(result.user));
      setSuccess(true);
      setLoading(false);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "El código no es válido.");
      setLoading(false);
      return null;
    }
  };

  const clearError = () => setError(null);
  const clearSuccess = () => setSuccess(false);

  return {
    login,
    verifyMfa,
    loading,
    error,
    success,
    clearError,
    clearSuccess,
  };
};
