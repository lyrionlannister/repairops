export interface MfaRecoveryCodesProps {
  codes: string[];
  onDone: () => void;
  doneLabel?: string;
}
