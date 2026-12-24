export interface UserFormData {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  roles: string[];
  salaryAmount: string;
  payCycle: PayCycle | "";
  branchIds: string[];
  primaryBranchId: string;
}

export type UserTextField = Exclude<keyof UserFormData, "branchIds" | "roles">;

export interface UserRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  roles: string[];
  salaryAmount: number | null;
  payCycle: PayCycle | null;
  // Sucursales del usuario (vacío para el owner, que accede a todas).
  branchIds: string[];
  primaryBranchId: string | null;
  isActive: boolean;
  mfaEnrolled?: boolean;
  online?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  roles: string[];
  salaryAmount?: number;
  payCycle?: PayCycle;
  branchIds?: string[];
  primaryBranchId?: string;
}

export interface UpdateUserPayload {
  firstName: string;
  lastName: string;
  email: string;
  password?: string;
  roles: string[];
  salaryAmount?: number;
  payCycle?: PayCycle;
  branchIds?: string[];
  primaryBranchId?: string;
}

export type PayCycle = "weekly" | "biweekly" | "monthly";
