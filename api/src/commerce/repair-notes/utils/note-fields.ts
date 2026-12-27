import { toMoney } from "../../../core/common/utils/money.js";
import type { NoteUpdateFields } from "../types/repair-note-input.types.js";

// Payload campo a campo: lo que no está aquí no llega a la fila, aunque el
// caller lo mande igual (p. ej. un tenantId en el body del PATCH).
export function noteFieldsOf(data: NoteUpdateFields): NoteUpdateFields {
  return {
    ...(data.localId !== undefined && { localId: data.localId }),
    ...(data.customerId !== undefined && { customerId: data.customerId }),
    ...(data.customerName !== undefined && { customerName: data.customerName }),
    ...(data.contactNumber !== undefined && { contactNumber: data.contactNumber }),
    ...(data.totalValue !== undefined && { totalValue: toMoney(data.totalValue) }),
    ...(data.status !== undefined && { status: data.status }),
    ...(data.requiresAdvance !== undefined && { requiresAdvance: data.requiresAdvance }),
    ...(data.advanceValue !== undefined && { advanceValue: toMoney(data.advanceValue) }),
    ...(data.receivedAt !== undefined && { receivedAt: data.receivedAt }),
    ...(data.deliveryDate !== undefined && { deliveryDate: data.deliveryDate }),
    ...(data.technicianNotes !== undefined && { technicianNotes: data.technicianNotes }),
    ...(data.additionalFindings !== undefined && {
      additionalFindings: data.additionalFindings,
    }),
    ...(data.assignedEmployeeId !== undefined && {
      assignedEmployeeId: data.assignedEmployeeId,
    }),
    ...(data.hasWarranty !== undefined && { hasWarranty: data.hasWarranty }),
    ...(data.hasExtendedWarranty !== undefined && {
      hasExtendedWarranty: data.hasExtendedWarranty,
    }),
    ...(data.extendedWarrantyDays !== undefined && {
      extendedWarrantyDays: data.extendedWarrantyDays,
    }),
  };
}
