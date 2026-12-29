import type { PaymentMethod } from "../types/payment-method";

export interface ThreeDsVerificationProps {
  attempt: PaymentMethod;
  onClose: () => void;
}

export interface ThreeDsFrameProps {
  html: string;
}
