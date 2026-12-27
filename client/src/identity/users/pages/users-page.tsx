import { useEffect } from "react";
import { useNavigate } from "react-router";
import { UserPlus } from "lucide-react";
import { useUsers } from "../hooks/use-users";
import { usePlan } from "../../../app_platform/billing/hooks/use-plan";
import { PlanUsageCard } from "../../../app_platform/billing/components/plan-usage-card";
import { useUsersPage } from "../hooks/use-users-page";
import { useTenantRoles } from "@identity/roles/hooks/use-tenant-roles";
import { UsersTable } from "../components/users-table";
import { FilterChips } from "@ui/list/filter-chips";
import { ListToolbar } from "@ui/list/list-toolbar";
import { PRESENCE_OPTIONS } from "../utils/presence-options";
import { Button } from "@ui/button/button";
import { PageShell } from "@common/components/page-shell/page-shell";

export const UsersPage: React.FC = () => {
  const navigate = useNavigate();
  const { users, loading, error, fetchUsers, toggleUserStatus, togglingId, resetUserMfa } =
    useUsers();
  const { summary: planSummary, fetchPlan } = usePlan();
  const { tenantRoles } = useTenantRoles();
  const { search, setSearch, presence, setPresence, pagination } = useUsersPage(
    users,
    tenantRoles,
  );

  useEffect(() => {
    fetchUsers();
    fetchPlan();
  }, [fetchUsers, fetchPlan]);

  const { page, setPage, pageSize, setPageSize, totalPages, totalItems, startIndex, pageItems } =
    pagination;

  return (
    <PageShell
      title="Usuarios"
      description="Gestiona los usuarios del sistema."
      action={
        <Button
          variant="primary"
          startIcon={<UserPlus className="size-4" />}
          onClick={() => navigate("/identity/users/new")}
        >
          Nuevo usuario
        </Button>
      }
    >
      {planSummary && <PlanUsageCard summary={planSummary} />}

      <ListToolbar
        search={{ value: search, onChange: setSearch, placeholder: "Buscar por nombre o correo" }}
      >
        <FilterChips
          label="Filtrar usuarios"
          options={PRESENCE_OPTIONS}
          value={presence}
          onChange={setPresence}
        />
      </ListToolbar>

      <UsersTable
        loading={loading}
        error={error}
        pageItems={pageItems}
        tenantRoles={tenantRoles}
        togglingId={togglingId}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        totalItems={totalItems}
        startIndex={startIndex}
        onRetry={fetchUsers}
        onCreate={() => navigate("/identity/users/new")}
        onEdit={(id) => navigate(`/identity/users/${id}/edit`)}
        onToggleStatus={(id) => toggleUserStatus(id).then(fetchPlan)}
        onResetMfa={resetUserMfa}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />
    </PageShell>
  );
};
