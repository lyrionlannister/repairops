import type { Permission } from "./auth/permission";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  user: {
    id: string;
    tenantId: string;
    roles: string[];
    isOwner: boolean;
    permissions: Permission[];
    isPlatformAdmin: boolean;
    firstName: string;
    lastName: string;
    email: string;
    createdAt: string;
    updatedAt: string;
    subscriptionStatus: "incomplete" | "trialing" | "active" | "past_due" | "canceled";
    emailVerifiedAt: string | null;
  };
}
