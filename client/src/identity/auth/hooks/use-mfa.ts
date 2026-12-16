import { useCallback, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type { MfaEnrollmentStart, MfaRecoveryCodesResponse, MfaStatus } from "../types/mfa";

// Verificación en dos pasos (MFA TOTP) del propio usuario. Los errores los
// muestra el toast de apiClient; acá cada acción devuelve null si falló.
export const useMfa = () => {
  const { apiClient } = useApiClient();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchStatus = useCallback(async (): Promise<MfaStatus | null> => {
    setLoading(true);
    try {
      const res = await apiClient("/auth/mfa/status");
      if (!res.ok) return null;
      const data = (await res.json()) as MfaStatus;
      setStatus(data);
      return data;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  const beginEnrollment = useCallback(async (): Promise<MfaEnrollmentStart | null> => {
    setLoading(true);
    try {
      const res = await apiClient("/auth/mfa/enroll/start", { method: "POST" });
      if (!res.ok) return null;
      return (await res.json()) as MfaEnrollmentStart;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  const confirmEnrollment = useCallback(
    async (code: string): Promise<string[] | null> => {
      setLoading(true);
      try {
        const res = await apiClient("/auth/mfa/enroll/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as MfaRecoveryCodesResponse;
        await fetchStatus();
        return data.recoveryCodes;
      } catch {
        return null;
      } finally {
        setLoading(false);
      }
    },
    [apiClient, fetchStatus],
  );

  const disable = useCallback(
    async (password: string, code: string): Promise<boolean> => {
      setLoading(true);
      try {
        const res = await apiClient("/auth/mfa/disable", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password, code }),
        });
        if (!res.ok) return false;
        await fetchStatus();
        return true;
      } catch {
        return false;
      } finally {
        setLoading(false);
      }
    },
    [apiClient, fetchStatus],
  );

  const regenerateRecoveryCodes = useCallback(
    async (password: string, code: string): Promise<string[] | null> => {
      setLoading(true);
      try {
        const res = await apiClient("/auth/mfa/recovery-codes/regenerate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password, code }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as MfaRecoveryCodesResponse;
        await fetchStatus();
        return data.recoveryCodes;
      } catch {
        return null;
      } finally {
        setLoading(false);
      }
    },
    [apiClient, fetchStatus],
  );

  return {
    status,
    loading,
    fetchStatus,
    beginEnrollment,
    confirmEnrollment,
    disable,
    regenerateRecoveryCodes,
  };
};
