import { centsToAmount, sumCents } from "@common/utils/money";
import type { LineDraft } from "../types/return-refund";

// Solo lineas con cantidad > 0 cuentan para el total a reembolsar -- el
// cajero deja las demas en 0 en vez de quitarlas de la lista.
export const useReturnRefund = (lines: LineDraft[]) => {
  const activeLines = lines.filter((l) => Number(l.quantity) > 0);
  const totalRefunded = Number(centsToAmount(sumCents(activeLines.map((l) => l.refundAmount))));
  return { activeLines, totalRefunded };
};
