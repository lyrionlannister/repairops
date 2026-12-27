import { useState, useCallback } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { EMPTY_DEVICE } from "../utils/devices";
import { localToday } from "@common/utils/local-date";
import type { RepairNoteRecord, RepairNoteFormData, AdvancePaymentInput, RepairNoteItemInput, RepairNoteItemRecord, RepairNoteStatus } from "../types/repair-notes";
import { readApiError, apiErrorText } from "@common/utils/api-error";

export const createInitialForm = (): RepairNoteFormData => ({ ...INITIAL_FORM, receivedAt: localToday() });

export const INITIAL_FORM: RepairNoteFormData = {
  customerName: "",
  contactNumber: "",
  devices: [EMPTY_DEVICE],
  totalValue: "0",
  status: "received",
  requiresAdvance: false,
  advanceValue: "",
  receivedAt: "",
  deliveryDate: "",
  technicianNotes: "",
  additionalFindings: "",
  assignedEmployeeId: "",
  localId: "",
  customerId: "",
  hasWarranty: false,
  hasExtendedWarranty: false,
  extendedWarrantyDays: "",
};

export const STATUS_CONFIG: Record<RepairNoteStatus, { label: string; className: string }> = {
  received: {
    label: "Recibido",
    className: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  },
  in_repair: {
    label: "En Reparación",
    className: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
  },
  done: {
    label: "Listo",
    className: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  },
  delivered: {
    label: "Entregado",
    className: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
  },
  cancelled: {
    label: "Cancelado",
    className: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  },
};

// Cómo se cobró el anticipo al recibir el equipo: entra como ingreso en la caja abierta.
const toPayload = (form: RepairNoteFormData) => ({
  ...form,
  totalValue: parseFloat(form.totalValue) || 0,
  advanceValue: form.advanceValue ? parseFloat(form.advanceValue) : undefined,
  extendedWarrantyDays: form.extendedWarrantyDays
    ? parseInt(form.extendedWarrantyDays, 10)
    : undefined,
  deliveryDate: form.deliveryDate || undefined,
  contactNumber: form.contactNumber || undefined,
  technicianNotes: form.technicianNotes || undefined,
  additionalFindings: form.additionalFindings || undefined,
  assignedEmployeeId: form.assignedEmployeeId || undefined,
  localId: form.localId || undefined,
  customerId: form.customerId || undefined,
});

// Siguiente paso del flujo de una nota; "delivered" y "cancelled" son finales.
export const NEXT_STATUS: Partial<Record<RepairNoteStatus, { status: RepairNoteStatus; label: string }>> = {
  received: { status: "in_repair", label: "Iniciar reparación" },
  in_repair: { status: "done", label: "Marcar como lista" },
  done: { status: "delivered", label: "Entregar y cobrar" },
};

export const useRepairNotes = (initialNote: RepairNoteRecord | null = null) => {
  const { apiClient } = useApiClient();
  const [notes, setNotes] = useState<RepairNoteRecord[]>([]);
  const [note, setNote] = useState<RepairNoteRecord | null>(initialNote);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);


  // Historial de un cliente, de todas las sucursales: es del cliente, no del local.
  // El listado general vive en useRepairNotesList (paginado en el servidor).
  const fetchNotes = useCallback(async (customerId: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient(`/repair-notes?customerId=${encodeURIComponent(customerId)}`);
      if (!response.ok) throw new Error(await readApiError(response, "Error al obtener notas"));
      const data = (await response.json()) as RepairNoteRecord[];
      setNotes(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  const fetchNote = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        const response = await apiClient(`/repair-notes/${id}`);
        if (!response.ok) throw new Error(await readApiError(response, "Error al obtener nota"));
        const data = (await response.json()) as RepairNoteRecord;
        setNote(data);
        return data;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setLoading(false);
      }
    },
    [apiClient],
  );

  const createNote = useCallback(
    async (
      form: RepairNoteFormData,
      items?: RepairNoteItemInput[],
      advancePayment?: AdvancePaymentInput,
      idempotencyKey?: string,
      deliverWithoutCollecting?: boolean,
    ): Promise<RepairNoteRecord | null> => {
      setSaving(true);
      setError(null);
      try {
        const response = await apiClient("/repair-notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...toPayload(form), items, advancePayment, idempotencyKey, deliverWithoutCollecting }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al crear nota"));
        }
        return (await response.json()) as RepairNoteRecord;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [apiClient],
  );

  const updateNote = useCallback(
    async (
      id: string,
      form: RepairNoteFormData,
      items?: RepairNoteItemInput[],
    ): Promise<RepairNoteRecord | null> => {
      setSaving(true);
      setError(null);
      try {
        const response = await apiClient(`/repair-notes/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(items !== undefined ? { ...toPayload(form), items } : toPayload(form)),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al actualizar nota"));
        }
        return (await response.json()) as RepairNoteRecord;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [apiClient],
  );

  // Cambia solo el estado (el API acepta una actualización parcial). Al entregar
  // se fija la fecha de entrega de hoy si la nota no tenía una.
  const changeStatus = useCallback(
    async (id: string, status: RepairNoteStatus, deliveryDate?: string): Promise<RepairNoteRecord | null> => {
      setError(null);
      try {
        const response = await apiClient(`/repair-notes/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(deliveryDate ? { status, deliveryDate } : { status }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al cambiar el estado"));
        }
        const updated = (await response.json()) as RepairNoteRecord;
        setNote(updated);
        setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
        return updated;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      }
    },
    [apiClient],
  );

  const fetchNoteItems = useCallback(
    async (id: string): Promise<RepairNoteItemRecord[]> => {
      try {
        const response = await apiClient(`/repair-notes/${id}/items`);
        if (!response.ok) return [];
        return (await response.json()) as RepairNoteItemRecord[];
      } catch {
        return [];
      }
    },
    [apiClient],
  );

  const cancelNote = useCallback(
    async (id: string): Promise<RepairNoteRecord | null> => {
      setError(null);
      try {
        const response = await apiClient(`/repair-notes/${id}/cancel`, {
          method: "POST",
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al cancelar nota"));
        }
        const updated = (await response.json()) as RepairNoteRecord;
        setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
        return updated;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      }
    },
    [apiClient],
  );

  const deleteNote = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const response = await apiClient(`/repair-notes/${id}`, {
          method: "DELETE",
        });
        if (!response.ok) throw new Error(await readApiError(response, "Error al eliminar nota"));
        setNotes((prev) => prev.filter((n) => n.id !== id));
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return false;
      }
    },
    [apiClient],
  );

  return {
    notes,
    note,
    loading,
    saving,
    error,
    fetchNotes,
    fetchNote,
    fetchNoteItems,
    createNote,
    updateNote,
    cancelNote,
    deleteNote,
    changeStatus,
    clearError: () => setError(null),
  };
};
