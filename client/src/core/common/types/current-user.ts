import type { Permission } from "./auth/permission";

export interface CurrentUser {
  id: string;
  roles: string[];
  permissions: Permission[];
  firstName: string;
  lastName: string;
  email: string;
  isPlatformAdmin: boolean;
}
