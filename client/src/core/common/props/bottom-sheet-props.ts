import type { ReactNode } from "react";

export interface BottomSheetProps {
  labelledBy: string;
  onClose: () => void;
  placement?: "bottom" | "top";
  initialFocus?: string;
  children: ReactNode;
}
