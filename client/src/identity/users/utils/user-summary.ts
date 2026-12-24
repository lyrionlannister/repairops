import type { BranchRecord } from "@common/types/branch-context";
import type { TenantRole } from "@identity/roles/types/roles";
import { formatRoles, hasOwnerRole } from "./roles";
import type { UserFormData } from "../types/users";
import type { UserSummary } from "../types/user-summary";

export const buildUserSummary = (
  form: UserFormData,
  branches: readonly BranchRecord[],
  tenantRoles: readonly TenantRole[],
): UserSummary => ({
  fullName: `${form.firstName} ${form.lastName}`.trim(),
  email: form.email.trim(),
  roleLabels: form.roles.length > 0 ? [formatRoles(form.roles, tenantRoles)] : [],
  allBranches: hasOwnerRole(form.roles, tenantRoles),
  branches: branches
    .filter((branch) => form.branchIds.includes(branch.id))
    .map((branch) => ({
      id: branch.id,
      name: branch.name,
      primary: branch.id === form.primaryBranchId,
    })),
});
