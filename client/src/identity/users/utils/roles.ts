import type { TenantRole } from "@identity/roles/types/roles";

// Los roles de un usuario viajan como publicIds (GET /auth/roles resuelve el
// nombre). Sin catálogo todavía, se muestra un guión en vez del id crudo.
export const formatRoles = (roleIds: readonly string[], catalog: readonly TenantRole[]): string => {
  const names = roleIds
    .map((id) => catalog.find((role) => role.publicId === id)?.name)
    .filter((name): name is string => Boolean(name));
  return names.length > 0 ? names.join(", ") : "—";
};

export const ownerRoleId = (catalog: readonly TenantRole[]): string | null =>
  catalog.find((role) => role.systemKey === "owner")?.publicId ?? null;

export const hasOwnerRole = (
  roleIds: readonly string[],
  catalog: readonly TenantRole[],
): boolean => {
  const ownerId = ownerRoleId(catalog);
  return ownerId !== null && roleIds.includes(ownerId);
};

// Mismas reglas que la API: el administrador ya tiene todo y no se combina
// con otro rol.
export const toggleRole = (
  selected: readonly string[],
  role: TenantRole,
  catalog: readonly TenantRole[],
  checked: boolean,
): string[] => {
  if (!checked) return selected.filter((current) => current !== role.publicId);
  if (role.systemKey === "owner") return [role.publicId];
  const ownerId = ownerRoleId(catalog);
  return [
    ...selected.filter((current) => current !== ownerId && current !== role.publicId),
    role.publicId,
  ];
};
