import type { PaymentMethod } from "../types/payment-method";

export interface ThreeDsVerificationProps {
  attempt: PaymentMethod;
  /** Se dejó de consultar sin respuesta del banco. */
  timedOut: boolean;
  onClose: () => void;
}

export interface ThreeDsFrameProps {
  html: string;
}
