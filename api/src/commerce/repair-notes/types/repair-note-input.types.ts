import type { Decimal } from "decimal.js";
import type { RepairNote } from "../entities/repair-note.entity.js";
import type { RepairNotePaymentMethod } from "../entities/repair-note-payment.entity.js";
import type { RepairNoteDeviceInput, RepairNoteDeviceView } from "../utils/devices.js";

// Solo los campos que el cliente puede fijar (los del DTO): tenantId,
// controlNumber, publicRef y receivedTime los pone el servidor, nunca el
// caller (mass-assignment, OWASP A1). totalValue/status/requiresAdvance/
// hasWarranty/hasExtendedWarranty tienen default en la BD, por eso son
// opcionales al crear aunque la entidad los declare requeridos.
interface NoteFields {
  localId: string;
  customerId?: string | null;
  customerName: string;
  contactNumber?: string;
  totalValue?: Decimal.Value;
  status?: string;
  requiresAdvance?: boolean;
  advanceValue?: Decimal.Value;
  receivedAt: string;
  deliveryDate?: string;
  technicianNotes?: string;
  additionalFindings?: string;
  assignedEmployeeId?: string | null;
  hasWarranty?: boolean;
  hasExtendedWarranty?: boolean;
  extendedWarrantyDays?: number;
}
export type NoteCreateFields = Pick<NoteFields, "localId" | "customerName" | "receivedAt"> &
  Partial<Omit<NoteFields, "localId" | "customerName" | "receivedAt">>;
export type NoteUpdateFields = Partial<NoteFields>;
export type CreateRepairNotePayload = NoteCreateFields & { devices: RepairNoteDeviceInput[];
  idempotencyKey?: string | null;
  deliverWithoutCollecting?: boolean;
};

export interface CreateNoteOptions {
  // false: la clave la genera el servidor e identifica por sí sola el origen de la nota.
  matchPayload?: boolean;
}

export type UpdateRepairNotePayload = NoteUpdateFields & { devices?: RepairNoteDeviceInput[] };

export type RepairNoteWithDevices = RepairNote & { devices: RepairNoteDeviceView[] };

export interface RepairNoteItemInput {
  inventoryItemId: string;
  quantity: number;
  unitPrice: Decimal.Value;
}

// Cómo se cobró el anticipo al recibir el equipo (nunca a crédito: es dinero que entra a caja).
export interface AdvancePaymentInput {
  method: "efectivo" | "tarjeta" | "transferencia";
  createdByEmployeeId: string;
}

export interface DeliveryPaymentInput {
  method: RepairNotePaymentMethod;
  amount: Decimal.Value;
  dueDate?: string | null;
}

export interface DeliverInput {
  payments: DeliveryPaymentInput[];
  createdByEmployeeId?: string | null;
}
