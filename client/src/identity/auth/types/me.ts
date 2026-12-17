import type { Permission } from "@common/types/auth/permission";

export interface Me {
  id: string;
  tenantId: string;
  roles: string[];
  isOwner: boolean;
  permissions: Permission[];
  firstName: string;
  lastName: string;
  email: string;
  isActive: boolean;
  isPlatformAdmin: boolean;
  salaryAmount: number | null;
  payCycle: "weekly" | "biweekly" | "monthly" | null;
  subscriptionStatus: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
  emailVerifiedAt: string | null;
  mfaEnrolled: boolean;
  mfaEnrollmentRequired: boolean;
}
