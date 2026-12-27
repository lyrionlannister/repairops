import type { LucideIcon } from "lucide-react";
import type { Permission } from "@common/types/auth/permission";

export interface BottomNavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  permissions: Permission[];
}
