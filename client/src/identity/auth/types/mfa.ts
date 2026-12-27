export interface MfaStatus {
  enrolled: boolean;
  enrolledAt: string | null;
  recoveryCodesRemaining: number;
  required: boolean;
  canDisable: boolean;
}

export interface MfaEnrollmentStart {
  secret: string;
  otpauthUri: string;
}

export interface MfaRecoveryCodesResponse {
  message: string;
  recoveryCodes: string[];
}

export type MfaSettingsMode = "idle" | "enroll" | "disable" | "regenerate" | "codes";
