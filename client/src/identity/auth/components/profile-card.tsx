import { Avatar } from "@common/components/ui/avatar/Avatar";
import { PAY_CYCLE_LABELS } from "@identity/users/hooks/use-users";
import { formatRoles } from "@identity/users/utils/roles";
import { useTenantRoles } from "@identity/roles/hooks/use-tenant-roles";
import type { ProfileCardProps } from "../props/profile-card-props";

export const ProfileCard: React.FC<ProfileCardProps> = ({ me }) => {
  const { tenantRoles } = useTenantRoles();
  return (
    <div className="flex flex-col gap-6 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3 sm:flex-row sm:items-start">
      <Avatar name={`${me.firstName} ${me.lastName}`} size="xxlarge" />
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            {me.firstName} {me.lastName}
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">{me.email}</p>
        </div>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase text-gray-400">Roles</dt>
            <dd className="mt-1 text-sm text-gray-700 dark:text-gray-300">
              {formatRoles(me.roles, tenantRoles)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-gray-400">Estado</dt>
            <dd className="mt-1 text-sm text-gray-700 dark:text-gray-300">
              {me.isActive ? "Activo" : "Inactivo"}
            </dd>
          </div>
          {me.payCycle && (
            <div>
              <dt className="text-xs font-semibold uppercase text-gray-400">Ciclo de pago</dt>
              <dd className="mt-1 text-sm text-gray-700 dark:text-gray-300">
                {PAY_CYCLE_LABELS[me.payCycle]}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
};
