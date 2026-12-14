import type { Permission } from "./auth/permission";

export interface CurrentUser {
  id: string;
  roles: string[];
  // Lo calcula el API (rol con clave de sistema "owner"): así el shell sabe desde el
  // primer render si ve todas las sucursales, sin pedir el catálogo de roles.
  isOwner?: boolean;
  permissions: Permission[];
  firstName: string;
  lastName: string;
  email: string;
  isPlatformAdmin: boolean;
}
