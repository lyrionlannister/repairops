import { useMemo } from "react";
import { useListParams } from "@common/hooks/use-list-params";
import { usePaginatedList } from "@common/hooks/use-paginated-list";
import { matchesSearch } from "@common/utils/fold-text";
import { useBranch } from "@common/hooks/use-branch";
import { ALL_BRANCHES } from "@common/utils/all-branches";
import type { TenantRole } from "@identity/roles/types/roles";
import type { UserRecord } from "../types/users";
import { hasOwnerRole } from "../utils/roles";

export const useUsersPage = (users: UserRecord[], tenantRoles: readonly TenantRole[]) => {
  const { search, setSearch, param, setFilters, paging } = useListParams();
  const onlineOnly = param("filter") === "online";
  const { activeBranchId } = useBranch();

  const filteredUsers = useMemo(() => {
    // El owner no tiene sucursal propia (ve todas) -- nunca se oculta al filtrar
    // por una sucursal concreta en el header, igual criterio que el resto de la app.
    const byBranch = users.filter(
      (user) =>
        (activeBranchId === ALL_BRANCHES ||
          hasOwnerRole(user.roles, tenantRoles) ||
          user.branchIds.includes(activeBranchId)) &&
        (!onlineOnly || user.online),
    );

    return byBranch.filter((user) =>
      matchesSearch(paging.query, `${user.firstName} ${user.lastName}`, user.email),
    );
  }, [paging.query, users, activeBranchId, onlineOnly, tenantRoles]);

  const pagination = usePaginatedList(filteredUsers, paging);

  return {
    search,
    setSearch,
    presence: onlineOnly ? ("online" as const) : ("all" as const),
    setPresence: (value: "all" | "online") =>
      setFilters({ filter: value === "online" ? "online" : undefined }),
    pagination,
  };
};
