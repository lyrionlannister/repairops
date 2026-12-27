import type { FC } from "react";
import { Eye, KeyRound, Lock, Pencil, Plus, Trash2 } from "lucide-react";

import { Badge } from "@ui/badge/badge";
import { Button } from "@ui/button/button";
import { DataTable } from "@ui/table/data-table";
import { canDeleteRole, isOwnerRole } from "../utils/roles";
import type { RolesTableProps } from "../props/roles-table-props";

const headerCell =
  "px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400";

export const RolesTable: FC<RolesTableProps> = ({
  loading,
  error,
  roles,
  canManage,
  deletingId,
  onRetry,
  onCreate,
  onView,
  onEdit,
  onDelete,
}) => (
  <DataTable
    loading={loading}
    loadingText="Cargando roles..."
    error={error}
    onRetry={onRetry}
    isEmpty={roles.length === 0}
    empty={{
      icon: <KeyRound />,
      title: "No hay roles registrados.",
      description: "Crea el primer rol para comenzar.",
      action: canManage ? (
        <Button variant="primary" startIcon={<Plus className="size-4" />} onClick={onCreate}>
          Nuevo rol
        </Button>
      ) : undefined,
    }}
    className="min-w-160"
    colgroup={
      <colgroup>
        <col />
        <col />
        <col />
        <col />
        <col className="w-32" />
      </colgroup>
    }
    header={
      <tr className="border-b border-gray-200 dark:border-gray-800">
        <th className={headerCell}>Rol</th>
        <th className={headerCell}>Tipo</th>
        <th className={headerCell}>Permisos</th>
        <th className={headerCell}>Usuarios</th>
        <th className={headerCell}>Acciones</th>
      </tr>
    }
  >
    <tbody>
      {roles.map((role) => {
        const owner = isOwnerRole(role);
        const deletable = canDeleteRole(role);
        return (
          <tr
            key={role.publicId}
            className="border-b border-gray-100 transition-colors last:border-0 hover:bg-gray-50 dark:border-gray-800/50 dark:hover:bg-white/2"
          >
            <td className="px-4 py-4">
              <span className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-white/90">
                {role.name}
                {owner && (
                  <Lock className="size-3.5 shrink-0 text-gray-400" aria-label="Rol protegido" />
                )}
              </span>
              {role.description && (
                <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                  {role.description}
                </span>
              )}
            </td>
            <td className="px-4 py-4 text-center">
              <Badge color={role.isSystem ? "info" : "primary"}>
                {role.isSystem ? "Del sistema" : "Propio"}
              </Badge>
            </td>
            <td className="px-4 py-4 text-center text-sm text-gray-500 dark:text-gray-400">
              {role.permissions.length}
            </td>
            <td className="px-4 py-4 text-center text-sm text-gray-500 dark:text-gray-400">
              {role.userCount}
            </td>
            <td className="px-4 py-4">
              <div className="flex items-center justify-end gap-1">
                {owner || !canManage ? (
                  <button
                    onClick={() => onView(role)}
                    className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/30 dark:hover:text-brand-400"
                    title="Ver permisos"
                    aria-label={`Ver permisos de ${role.name}`}
                  >
                    <Eye className="size-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => onEdit(role)}
                    className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/30 dark:hover:text-brand-400"
                    title="Editar"
                    aria-label={`Editar ${role.name}`}
                  >
                    <Pencil className="size-4" />
                  </button>
                )}
                {canManage && !owner && (
                  <button
                    onClick={() => onDelete(role)}
                    disabled={!deletable || deletingId === role.publicId}
                    className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-error-50 hover:text-error-600 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-error-500/10 dark:hover:text-error-400"
                    title={
                      deletable
                        ? "Eliminar"
                        : `Tiene ${role.userCount} usuario(s) asignado(s); quítales el rol antes de eliminarlo`
                    }
                    aria-label={`Eliminar ${role.name}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </tbody>
  </DataTable>
);
