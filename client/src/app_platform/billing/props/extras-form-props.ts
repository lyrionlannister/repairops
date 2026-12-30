import type { ExtraKind, ExtraOption } from "../types/extra";

export interface ExtrasFormProps {
  options: ExtraOption[];
  kind: ExtraKind;
  quantity: string;
  busy: boolean;
  canManage: boolean;
  onKind: (kind: ExtraKind) => void;
  onQuantity: (quantity: string) => void;
  onBuy: () => void;
}
