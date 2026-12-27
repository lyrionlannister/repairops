import type { FC } from "react";
import { UserPlus, Pencil, Users, ShieldOff } from "lucide-react";

import { Toggle } from "@ui/toggle/toggle";
import { Button } from "@ui/button/button";
import { DataTable } from "@ui/table/data-table";
import { formatRoles } from "../utils/roles";
import { formatDate } from "../utils/format";
import { confirmResetMfa } from "../utils/confirm-reset-mfa";
import { toUserRecord } from "../utils/user-record";
import type { UsersTableProps } from "../props/users-table-props";

export const UsersTable: FC<UsersTableProps> = ({
  loading,
  error,
  pageItems,
  tenantRoles,
  togglingId,
  page,
  pageSize,
  totalPages,
  totalItems,
  startIndex,
  onRetry,
  onCreate,
  onEdit,
  onToggleStatus,
  onResetMfa,
  onPageChange,
  onPageSizeChange,
}) => (
  <DataTable
    loading={loading}
    loadingText="Cargando usuarios..."
    error={error}
    onRetry={onRetry}
    isEmpty={pageItems.length === 0}
    empty={{
      icon: <Users />,
      title: "No hay usuarios registrados.",
      description: "Crea el primer usuario para comenzar.",
      action: (
        <Button variant="primary" startIcon={<UserPlus className="size-4" />} onClick={onCreate}>
          Nuevo usuario
        </Button>
      ),
    }}
    pagination={{
      page,
      pageSize,
      totalPages,
      totalItems,
      startIndex,
      onPageChange,
      onPageSizeChange,
    }}
    records={pageItems.map((user) =>
      toUserRecord(user, {
        tenantRoles,
        togglingId,
        onEdit,
        onToggleStatus,
        onResetMfa: (target) => confirmResetMfa(target, onResetMfa),
      }),
    )}
    className="min-w-200"
    colgroup={
      <colgroup>
        <col />
        <col />
        <col />
        <col />
        <col />
        <col />
        <col className="w-28" />
      </colgroup>
    }
    header={
      <tr className="border-b border-gray-200 dark:border-gray-800">
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Nombre
        </th>
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Email
        </th>
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Roles
        </th>
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Creado
        </th>
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Estado
        </th>
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Dos pasos
        </th>
        <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
          Acciones
        </th>
      </tr>
    }
  >
    <tbody>
      {pageItems.map((user) => (
        <tr
          key={user.id}
          className="border-b border-gray-100 transition-colors last:border-0 hover:bg-gray-50 dark:border-gray-800/50 dark:hover:bg-white/2"
        >
          <td className="px-4 py-4 text-sm font-medium text-gray-800 dark:text-white/90">
            {user.firstName} {user.lastName}
          </td>
          <td className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">{user.email}</td>
          <td className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">
            {formatRoles(user.roles, tenantRoles)}
          </td>
          <td className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">
            {formatDate(user.createdAt)}
          </td>
          <td className="px-4 py-4">
            <Toggle
              ariaLabel={`Usuario ${user.firstName} ${user.lastName} activo`}
              checked={user.isActive}
              onChange={() => onToggleStatus(user.id)}
              disabled={togglingId === user.id}
            />
          </td>
          <td className="px-4 py-4 text-center text-sm text-gray-500 dark:text-gray-400">
            {user.mfaEnrolled ? "Activado" : "Sin activar"}
          </td>
          <td className="px-4 py-4 text-right">
            {user.mfaEnrolled && (
              <button
                onClick={() => confirmResetMfa(user, onResetMfa)}
                className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/30 dark:hover:text-brand-400"
                title="Resetear verificación en dos pasos"
                aria-label="Resetear verificación en dos pasos"
              >
                <ShieldOff className="size-4" />
              </button>
            )}
            <button
              onClick={() => onEdit(user.id)}
              className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/30 dark:hover:text-brand-400"
              title="Editar"
              aria-label="Editar"
            >
              <Pencil className="size-4" />
            </button>
          </td>
        </tr>
      ))}
    </tbody>
  </DataTable>
);
