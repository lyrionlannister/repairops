import { useEffect, useMemo, useState, type FC } from "react";
import { Plus, Search } from "lucide-react";

import { Alert } from "@ui/alert/alert";
import { Button } from "@ui/button/button";
import { Input } from "@ui/inputs/input";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { PageShell } from "@common/components/page-shell/page-shell";
import { usePermissions } from "@common/hooks/use-permissions";
import { useRoles } from "../hooks/use-roles";
import { RolesTable } from "../components/roles-table";
import { RoleFormModal } from "../components/role-form-modal";
import { isOwnerRole } from "../utils/roles";
import type { RoleFormData, TenantRole } from "../types/roles";

export const RolesPage: FC = () => {
  const { can } = usePermissions();
  const canRead = can("roles.read");
  const canManage = can("roles.manage");
  const {
    roles,
    catalog,
    loading,
    error,
    saving,
    saveError,
    clearSaveError,
    deletingId,
    fetchRoles,
    fetchCatalog,
    createRole,
    updateRole,
    deleteRole,
  } = useRoles();
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<TenantRole | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [deletingRole, setDeletingRole] = useState<TenantRole | null>(null);

  useEffect(() => {
    if (!canRead) return;
    fetchRoles();
    fetchCatalog();
  }, [canRead, fetchRoles, fetchCatalog]);

  const filteredRoles = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return roles;
    return roles.filter(
      (role) =>
        role.name.toLowerCase().includes(term) ||
        (role.description ?? "").toLowerCase().includes(term),
    );
  }, [roles, search]);

  const openCreate = () => {
    clearSaveError();
    setEditingRole(null);
    setReadOnly(false);
    setFormOpen(true);
  };

  const openRole = (role: TenantRole, viewOnly: boolean) => {
    clearSaveError();
    setEditingRole(role);
    setReadOnly(viewOnly || isOwnerRole(role) || !canManage);
    setFormOpen(true);
  };

  const handleSubmit = async (form: RoleFormData) => {
    const saved = editingRole
      ? await updateRole(editingRole.publicId, {
          name: form.name,
          description: form.description || null,
          permissions: form.permissions,
        })
      : await createRole({
          name: form.name,
          ...(form.description ? { description: form.description } : {}),
          permissions: form.permissions,
        });
    if (saved) setFormOpen(false);
  };

  const handleDelete = async () => {
    if (!deletingRole) return;
    const deleted = await deleteRole(deletingRole.publicId);
    if (deleted) setDeletingRole(null);
  };

  return (
    <PageShell
      title="Roles"
      description="Define qué puede hacer cada persona combinando permisos. El rol Administrador siempre tiene acceso total."
      action={
        canManage ? (
          <Button variant="primary" startIcon={<Plus className="size-4" />} onClick={openCreate}>
            Nuevo rol
          </Button>
        ) : undefined
      }
    >
      {!canRead ? (
        <Alert
          variant="warning"
          title="Sin acceso a roles"
          message="Tu rol no incluye el permiso para ver los roles del taller. Pídele al administrador que te lo otorgue."
        />
      ) : (
        <>
          <div className="shrink-0 rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-gray-400" />
              <Input
                name="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                ariaLabel="Buscar rol" placeholder="Buscar rol"
                className="pl-9"
              />
            </div>
          </div>

          <RolesTable
            loading={loading}
            error={error}
            roles={filteredRoles}
            canManage={canManage}
            deletingId={deletingId}
            onRetry={fetchRoles}
            onCreate={openCreate}
            onView={(role) => openRole(role, true)}
            onEdit={(role) => openRole(role, false)}
            onDelete={setDeletingRole}
          />
        </>
      )}

      <RoleFormModal
        isOpen={formOpen}
        role={editingRole}
        catalog={catalog}
        readOnly={readOnly}
        saving={saving}
        error={saveError}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
      />

      <ConfirmModal
        isOpen={deletingRole !== null}
        title="Eliminar rol"
        message={
          deletingRole
            ? `Se eliminará el rol "${deletingRole.name}". Esta acción no se puede deshacer.`
            : ""
        }
        confirmLabel="Eliminar"
        danger
        loading={deletingId !== null}
        onConfirm={handleDelete}
        onClose={() => setDeletingRole(null)}
      />
    </PageShell>
  );
};
