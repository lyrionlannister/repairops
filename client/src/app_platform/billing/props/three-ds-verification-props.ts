import type { WompiCardAttempt } from "../types/wompi";

export interface ThreeDsVerificationProps {
  attempt: WompiCardAttempt;
  onClose: () => void;
}

export interface ThreeDsFrameProps {
  html: string;
}
