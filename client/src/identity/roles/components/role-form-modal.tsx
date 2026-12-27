import { useEffect, useMemo, useState, type FC, type FormEvent } from "react";
import { ChevronDown, Lock, Search, ShieldCheck } from "lucide-react";

import { Button } from "@ui/button/button";
import { CheckboxField } from "@ui/checkbox/checkbox-field";
import { Input } from "@ui/inputs/input";
import { Label } from "@ui/inputs/label";
import { Modal } from "@ui/modal/modal";
import { TextArea } from "@ui/textarea/textarea";
import { togglePermission, togglePermissionGroup } from "../utils/roles";
import type { RoleFormData } from "../types/roles";
import type { RoleFormModalProps } from "../props/role-form-modal-props";

const emptyForm: RoleFormData = { name: "", description: "", permissions: [] };

export const RoleFormModal: FC<RoleFormModalProps> = ({
  isOpen,
  role,
  catalog,
  readOnly,
  saving,
  error,
  onClose,
  onSubmit,
}) => {
  const [form, setForm] = useState<RoleFormData>(emptyForm);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setSearch("");
    setForm(
      role
        ? {
            name: role.name,
            description: role.description ?? "",
            permissions: [...role.permissions],
          }
        : emptyForm,
    );
  }, [isOpen, role]);

  const visibleGroups = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return catalog;
    return catalog
      .map((group) => ({
        ...group,
        permissions: group.permissions.filter(
          (entry) =>
            entry.label.toLowerCase().includes(term) ||
            entry.permission.toLowerCase().includes(term),
        ),
      }))
      .filter((group) => group.permissions.length > 0);
  }, [catalog, search]);

  const totalPermissions = useMemo(
    () => catalog.reduce((sum, group) => sum + group.permissions.length, 0),
    [catalog],
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (readOnly || !form.name.trim()) return;
    onSubmit({ ...form, name: form.name.trim(), description: form.description.trim() });
  };

  const title = readOnly ? (role?.name ?? "Rol") : role ? "Editar rol" : "Nuevo rol";

  return (
    <Modal label={title}
      isOpen={isOpen}
      onClose={onClose}
      className="max-h-[90dvh] max-w-2xl overflow-y-auto p-5 sm:p-6"
    >
      <h3 className="pr-10 text-lg font-semibold text-gray-800 dark:text-white/90">{title}</h3>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
        {readOnly
          ? "Este rol es protegido: siempre tiene todos los permisos y no se puede modificar ni eliminar."
          : "Combina los permisos del catálogo. Quien tenga este rol podrá hacer solo lo que marques."}
      </p>

      {readOnly && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-brand-50 p-3 dark:bg-brand-500/10">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden />
          <p className="text-sm text-brand-700 dark:text-brand-300">
            Acceso total: ve y administra todo el taller, en todas las sucursales.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="role-name">Nombre</Label>
            <Input
              id="role-name"
              name="name"
              value={form.name}
              disabled={readOnly}
              required
              placeholder="Ej. Supervisor de turno"
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </div>
          <div>
            <Label htmlFor="role-description">Descripción (opcional)</Label>
            <TextArea
              id="role-description"
              name="description"
              rows={1}
              value={form.description}
              disabled={readOnly}
              placeholder="Para qué sirve este rol"
              onChange={(event) =>
                setForm((prev) => ({ ...prev, description: event.target.value }))
              }
            />
          </div>
        </div>

        <div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Permisos{" "}
              <span className="text-gray-500 dark:text-gray-400">
                ({form.permissions.length} de {totalPermissions})
              </span>
            </p>
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-gray-400" />
              <Input
                name="permission-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                ariaLabel="Buscar permiso" placeholder="Buscar permiso"
                className="pl-9"
              />
            </div>
          </div>

          {catalog.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              Cargando el catálogo de permisos...
            </p>
          ) : visibleGroups.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              Ningún permiso coincide con la búsqueda.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-gray-100 rounded-2xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
              {visibleGroups.map((group) => {
                const groupPermissions = group.permissions.map((entry) => entry.permission);
                const selected = groupPermissions.filter((permission) =>
                  form.permissions.includes(permission),
                ).length;
                return (
                  <details key={group.key} className="group px-4 py-1" open>
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-lg [&::-webkit-details-marker]:hidden">
                      <span className="flex-1 text-sm font-medium text-gray-800 dark:text-white/90">
                        {group.label}
                      </span>
                      <span className="rounded-full bg-gray-100 px-2 text-xs text-gray-500 dark:bg-white/5 dark:text-gray-400">
                        {selected}/{groupPermissions.length}
                      </span>
                      <ChevronDown
                        className="size-4 text-gray-400 transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    {!readOnly && (
                      <div className="pb-2 pl-1">
                        <CheckboxField
                          label="Marcar todo el grupo"
                          checked={selected === groupPermissions.length}
                          onChange={(checked) =>
                            setForm((prev) => ({
                              ...prev,
                              permissions: togglePermissionGroup(
                                prev.permissions,
                                groupPermissions,
                                checked,
                              ),
                            }))
                          }
                        />
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-x-4 gap-y-2 pb-4 pl-1 sm:grid-cols-2">
                      {group.permissions.map((entry) => (
                        <CheckboxField
                          key={entry.permission}
                          label={entry.label}
                          checked={form.permissions.includes(entry.permission)}
                          disabled={readOnly}
                          onChange={(checked) =>
                            setForm((prev) => ({
                              ...prev,
                              permissions: togglePermission(
                                prev.permissions,
                                entry.permission,
                                checked,
                              ),
                            }))
                          }
                        />
                      ))}
                    </div>
                  </details>
                );
              })}
            </div>
          )}

          {!readOnly && form.permissions.length === 0 && (
            <p className="mt-2 text-xs text-warning-600 dark:text-warning-400">
              Sin permisos marcados, quien tenga este rol no podrá ver ninguna pantalla.
            </p>
          )}
        </div>

        {error && <p role="alert" className="text-sm text-error-500">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {readOnly ? "Cerrar" : "Cancelar"}
          </Button>
          {!readOnly && (
            <Button type="submit" variant="primary" disabled={saving || !form.name.trim()}>
              {saving ? "Guardando..." : role ? "Guardar cambios" : "Crear rol"}
            </Button>
          )}
        </div>

        {readOnly && (
          <p className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <Lock className="size-3.5" aria-hidden />
            Los demás roles del sistema sí se pueden renombrar y editar.
          </p>
        )}
      </form>
    </Modal>
  );
};
