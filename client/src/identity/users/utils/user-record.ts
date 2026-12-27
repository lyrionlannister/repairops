import { Pencil, ShieldOff, UserCheck, UserX } from "lucide-react";
import type { RecordAction, RecordView } from "@common/types/record-view";
import type { UserRecordActions } from "../types/user-record-actions";
import type { UserRecord } from "../types/users";
import { formatDate } from "./format";
import { formatRoles } from "./roles";

export const toUserRecord = (user: UserRecord, options: UserRecordActions): RecordView => {
  const roles = formatRoles(user.roles, options.tenantRoles);
  const actions: RecordAction[] = [
    { key: "edit", label: "Editar", icon: Pencil, tone: "primary", onSelect: () => options.onEdit(user.id) },
    {
      key: "toggle",
      label: user.isActive ? "Desactivar" : "Activar",
      icon: user.isActive ? UserX : UserCheck,
      tone: user.isActive ? "danger" : undefined,
      disabled: options.togglingId === user.id,
      onSelect: () => options.onToggleStatus(user.id),
    },
  ];
  if (user.mfaEnrolled) {
    actions.push({ key: "mfa", label: "Resetear dos pasos", icon: ShieldOff, onSelect: () => options.onResetMfa(user) });
  }
  return {
    id: user.id,
    title: `${user.firstName} ${user.lastName}`.trim(),
    subtitle: roles,
    badge: user.isActive
      ? { label: "Activo", className: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" }
      : { label: "Inactivo", className: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" },
    details: [
      { label: "Correo", value: user.email },
      { label: "Roles", value: roles },
      { label: "Creado", value: formatDate(user.createdAt) },
      { label: "Dos pasos", value: user.mfaEnrolled ? "Activado" : "Sin activar" },
    ],
    actions,
  };
};
