import { useState, useCallback } from "react";
import { useApiClient } from "../../../core/common/hooks/use-api-client";
import { formToPayload } from "../utils/user-to-form";
import type { TenantRole } from "@identity/roles/types/roles";

import type { UserRole } from "@common/types/auth/permission";
import type {
  UserFormData,
  UserRecord,
  CreateUserPayload,
  UpdateUserPayload,
  PayCycle,
} from "../types/users";
import { apiErrorText } from "@common/utils/api-error";

export type { UserRole };
export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Administrador",
  cashier: "Cajero",
  technician: "Técnico",
  employee: "Recepción",
};

export const PAY_CYCLE_LABELS: Record<PayCycle, string> = {
  weekly: "Semanal",
  biweekly: "Quincenal",
  monthly: "Mensual",
};
// password es opcional: si se omite, el backend debe conservar la contraseña actual.
export const useUsers = () => {
  const { apiClient } = useApiClient();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient("/auth/users");
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(apiErrorText(data, "Error al obtener usuarios"));
      }
      const data = (await response.json()) as UserRecord[];
      setUsers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  // Crea un empleado dentro del tenant actual -- a diferencia de
  // /auth/register (que crea un tenant nuevo cada vez), este endpoint
  // requiere sesion y nunca aisla al usuario creado en otra empresa.
  const createUser = useCallback(
    async (form: UserFormData, tenantRoles: readonly TenantRole[]): Promise<UserRecord | null> => {
      setCreating(true);
      setCreateError(null);
      setCreateSuccess(false);
      try {
        const payload: CreateUserPayload = {
          ...formToPayload(form, tenantRoles),
          password: form.password,
        };
        const response = await apiClient("/auth/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al crear usuario"));
        }
        const data = (await response.json()) as { user: UserRecord };
        setCreateSuccess(true);
        return data.user;
      } catch (err) {
        setCreateError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setCreating(false);
      }
    },
    [apiClient],
  );

  const updateUser = useCallback(
    async (
      id: string,
      form: UserFormData,
      tenantRoles: readonly TenantRole[],
    ): Promise<UserRecord | null> => {
      setUpdating(true);
      setUpdateError(null);
      try {
        // password vacío en edición = no cambiar la contraseña actual.
        const payload: UpdateUserPayload = {
          ...formToPayload(form, tenantRoles),
          ...(form.password ? { password: form.password } : {}),
        };
        const response = await apiClient(`/auth/users/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al actualizar usuario"));
        }
        const data = (await response.json()) as UserRecord;
        return data;
      } catch (err) {
        setUpdateError(err instanceof Error ? err.message : "Algo salió mal. Intenta de nuevo.");
        return null;
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  const toggleUserStatus = useCallback(
    async (id: string): Promise<void> => {
      setTogglingId(id);
      try {
        const response = await apiClient(`/auth/users/${id}/toggle-status`, {
          method: "PATCH",
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(apiErrorText(data, "Error al cambiar estado del usuario"));
        }
        const updated = (await response.json()) as UserRecord;
        setUsers((prev) =>
          prev.map((u) => (u.id === id ? { ...u, isActive: updated.isActive } : u)),
        );
      } catch {
        // El toast de useApiClient ya mostró el motivo (402 por el plan, o último dueño activo).
      } finally {
        setTogglingId(null);
      }
    },
    [apiClient],
  );

  // Reset de la verificación en dos pasos de un empleado (solo el owner;
  // la API lo exige y audita). Tras resetear, el empleado puede enrolar de
  // nuevo desde su perfil.
  const resetUserMfa = useCallback(
    async (id: string): Promise<void> => {
      try {
        const response = await apiClient(`/auth/users/${id}/mfa/reset`, { method: "POST" });
        if (response.ok) {
          setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, mfaEnrolled: false } : u)));
        }
      } catch {
        // El toast de useApiClient ya mostró el motivo.
      }
    },
    [apiClient],
  );

  return {
    users,
    loading,
    error,
    fetchUsers,
    createUser,
    creating,
    createError,
    createSuccess,
    clearCreateError: () => setCreateError(null),
    clearCreateSuccess: () => setCreateSuccess(false),
    updateUser,
    updating,
    updateError,
    clearUpdateError: () => setUpdateError(null),
    toggleUserStatus,
    togglingId,
    resetUserMfa,
  };
};
