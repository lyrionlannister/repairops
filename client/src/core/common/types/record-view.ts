import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface RecordAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  tone?: "primary" | "danger";
  disabled?: boolean;
}

export interface RecordView {
  id: string;
  title: string;
  subtitle?: ReactNode;
  // Cifra al frente de la fila (existencia de un producto).
  figure?: { value: string; label: string; alert?: boolean };
  amount?: ReactNode;
  badge?: { label: string; className: string };
  // Encabezado que agrupa las filas consecutivas con el mismo valor.
  group?: string;
  details: Array<{ label: string; value: ReactNode }>;
  actions: RecordAction[];
}
