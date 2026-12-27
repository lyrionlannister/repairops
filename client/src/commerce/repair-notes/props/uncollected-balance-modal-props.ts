import type { UncollectedChoice } from "../types/repair-note-delivery";

export interface UncollectedBalanceModalProps {
  isOpen: boolean;
  balance: number;
  canSkip: boolean;
  saving: boolean;
  onChoose: (choice: UncollectedChoice) => void;
  onClose: () => void;
}
