import { useCallback, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import type {
  CreateRolePayload,
  PermissionCatalogGroup,
  TenantRole,
  UpdateRolePayload,
} from "../types/roles";

const errorMessage = async (response: Response, fallback: string): Promise<string> => {
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  return data?.error || fallback;
};

export const useRoles = () => {
  const { apiClient } = useApiClient();
  const [roles, setRoles] = useState<TenantRole[]>([]);
  const [catalog, setCatalog] = useState<PermissionCatalogGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchRoles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient("/roles");
      if (!response.ok) throw new Error(await errorMessage(response, "Error al obtener roles"));
      setRoles((await response.json()) as TenantRole[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  const fetchCatalog = useCallback(async () => {
    try {
      const response = await apiClient("/roles/permissions");
      if (!response.ok) {
        throw new Error(await errorMessage(response, "Error al obtener el catálogo de permisos"));
      }
      setCatalog((await response.json()) as PermissionCatalogGroup[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    }
  }, [apiClient]);

  const createRole = useCallback(
    async (payload: CreateRolePayload): Promise<TenantRole | null> => {
      setSaving(true);
      setSaveError(null);
      try {
        const response = await apiClient("/roles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error(await errorMessage(response, "Error al crear el rol"));
        const created = (await response.json()) as TenantRole;
        setRoles((prev) => [...prev, created]);
        return created;
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Error desconocido");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [apiClient],
  );

  const updateRole = useCallback(
    async (publicId: string, payload: UpdateRolePayload): Promise<TenantRole | null> => {
      setSaving(true);
      setSaveError(null);
      try {
        const response = await apiClient(`/roles/${publicId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          throw new Error(await errorMessage(response, "Error al actualizar el rol"));
        }
        const updated = (await response.json()) as TenantRole;
        setRoles((prev) => prev.map((role) => (role.publicId === publicId ? updated : role)));
        return updated;
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : "Error desconocido");
        return null;
      } finally {
        setSaving(false);
      }
    },
    [apiClient],
  );

  const deleteRole = useCallback(
    async (publicId: string): Promise<boolean> => {
      setDeletingId(publicId);
      try {
        const response = await apiClient(`/roles/${publicId}`, { method: "DELETE" });
        if (!response.ok) {
          // El toast de useApiClient ya mostró el motivo (409 si tiene usuarios).
          return false;
        }
        setRoles((prev) => prev.filter((role) => role.publicId !== publicId));
        return true;
      } catch {
        return false;
      } finally {
        setDeletingId(null);
      }
    },
    [apiClient],
  );

  return {
    roles,
    catalog,
    loading,
    error,
    saving,
    saveError,
    clearSaveError: () => setSaveError(null),
    deletingId,
    fetchRoles,
    fetchCatalog,
    createRole,
    updateRole,
    deleteRole,
  };
};
