import { Check } from "lucide-react";

import { toggleRole } from "../utils/roles";
import type { RoleCheckboxesProps } from "../props/role-checkboxes-props";

// Roles dinámicos del tenant (GET /auth/roles): los 4 del sistema y los
// propios que el administrador haya creado en la pantalla de Roles.
export const RoleCheckboxes: React.FC<RoleCheckboxesProps> = ({
  roles,
  availableRoles,
  loading,
  disabled,
  onChange,
}) => (
  <fieldset>
    <legend className="sr-only">Roles</legend>
    {loading ? (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-busy="true">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-20 animate-pulse rounded-xl bg-gray-100 dark:bg-white/5" />
        ))}
      </div>
    ) : availableRoles.length === 0 ? (
      <p className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
        No se pudieron cargar los roles del taller.
      </p>
    ) : (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {availableRoles.map((role) => {
          const checked = roles.includes(role.publicId);
          return (
            <label
              key={role.publicId}
              className={`relative flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-brand-500/40 ${
                checked
                  ? "border-brand-500 bg-brand-50/60 dark:bg-brand-500/10"
                  : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700"
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(event) =>
                  onChange(toggleRole(roles, role, availableRoles, event.target.checked))
                }
                className="sr-only"
              />
              <span className="flex flex-1 flex-col pr-6">
                <span className="text-sm font-semibold text-gray-800 dark:text-white/90">
                  {role.name}
                </span>
                {role.description && (
                  <span className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                    {role.description}
                  </span>
                )}
              </span>
              <span
                className={`absolute top-4 right-4 flex size-5 items-center justify-center rounded-full border-2 ${
                  checked
                    ? "border-brand-500 bg-brand-500 text-white"
                    : "border-gray-300 dark:border-gray-600"
                }`}
                aria-hidden
              >
                {checked && <Check className="size-3" strokeWidth={3} />}
              </span>
            </label>
          );
        })}
      </div>
    )}
    <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
      Puedes combinar roles y sus permisos se suman. El administrador ya tiene todos y va solo.
    </p>
  </fieldset>
);
