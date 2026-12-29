import type { FiscalCountry } from "../types/fiscal-profile";

export interface FiscalProfileModalProps {
  isOpen: boolean;
  country: FiscalCountry;
  onClose: () => void;
}
