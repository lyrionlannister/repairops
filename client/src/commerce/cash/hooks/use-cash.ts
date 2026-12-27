import { useState, useCallback } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type {
  CashSessionRecord,
  CashMovementRecord,
  CashSummary,
  CashMovementType,
  CashMovementMethod,
} from "../types/cash";
import { readApiError, apiErrorText } from "@common/utils/api-error";

export const useCash = () => {
  const { apiClient } = useApiClient();
  const [session, setSession] = useState<CashSessionRecord | null>(null);
  const [closedSession, setClosedSession] = useState<CashSessionRecord | null>(null);
  const [movements, setMovements] = useState<CashMovementRecord[]>([]);
  const [summary, setSummary] = useState<CashSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOpenSession = useCallback(
    async (localId: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient(`/cash/sessions/open?localId=${encodeURIComponent(localId)}`);
        if (!res.ok) throw new Error(await readApiError(res, "Error al consultar la sesión de caja"));
        const data = (await res.json()) as CashSessionRecord | null;
        setSession(data);
        return data;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setLoading(false);
        setSessionChecked(true);
      }
    },
    [apiClient],
  );

  const openSession = useCallback(
    async (localId: string, openingBalance: number): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        const res = await apiClient("/cash/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ localId, openingBalance }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(
            apiErrorText(body, "Error al abrir caja"),
          );
        }
        setSession((await res.json()) as CashSessionRecord);
        setClosedSession(null);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [apiClient],
  );

  const closeSession = useCallback(
    async (
      id: string,
      closingBalance: number,
      reason?: string,
      authorizedByEmployeeId?: string,
    ): Promise<CashSessionRecord | null> => {
      setSaving(true);
      setError(null);
      try {
        const res = await apiClient(`/cash/sessions/${id}/close`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ closingBalance, reason, authorizedByEmployeeId }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(
            apiErrorText(body, "Error al cerrar caja"),
          );
        }
        const closed = (await res.json()) as CashSessionRecord;
        setSession(null);
        setMovements([]);
        setSummary(null);
        setClosedSession(closed);
        return closed;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [apiClient],
  );

  const fetchMovements = useCallback(
    async (sessionId: string) => {
      try {
        const res = await apiClient(`/cash/sessions/${sessionId}/movements`);
        if (!res.ok) return;
        setMovements((await res.json()) as CashMovementRecord[]);
      } catch {
        // noop: la pantalla ya tiene un estado anterior razonable
      }
    },
    [apiClient],
  );

  const fetchSummary = useCallback(
    async (sessionId: string) => {
      try {
        const res = await apiClient(`/cash/sessions/${sessionId}/summary`);
        if (!res.ok) return;
        setSummary((await res.json()) as CashSummary);
      } catch {
        // noop: la pantalla ya tiene un estado anterior razonable
      }
    },
    [apiClient],
  );

  const registerMovement = useCallback(
    async (
      sessionId: string,
      data: {
        type: CashMovementType;
        method: CashMovementMethod;
        amount: number;
        note?: string;
        relatedEntityType?: "repair_note" | "quote" | "sale" | "manual";
        relatedEntityId?: string;
        idempotencyKey?: string;
      },
    ): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        const res = await apiClient(`/cash/sessions/${sessionId}/movements`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(
            apiErrorText(body, "Error al registrar movimiento"),
          );
        }
        await Promise.all([fetchMovements(sessionId), fetchSummary(sessionId)]);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [apiClient, fetchMovements, fetchSummary],
  );

  return {
    session,
    closedSession,
    movements,
    summary,
    loading,
    sessionChecked,
    saving,
    error,
    fetchOpenSession,
    openSession,
    closeSession,
    fetchMovements,
    fetchSummary,
    registerMovement,
    clearError: () => setError(null),
    clearClosedSession: () => setClosedSession(null),
  };
};
