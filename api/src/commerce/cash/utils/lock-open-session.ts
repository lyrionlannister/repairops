import type { EntityManager } from "typeorm";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { CashSession } from "../entities/cash-session.entity.js";

// FOR SHARE: varios cobros conviven, pero ninguno con el cierre de la caja (FOR UPDATE), así
// que todo movimiento queda dentro del corte. Orden de bloqueo en toda operación de dinero:
// documento, cliente, caja, folio, productos.
export async function lockOpenCashSession(
  manager: EntityManager,
  where: { id: string } | { localId: string },
): Promise<CashSession | null> {
  return manager.findOne(CashSession, {
    where: { ...where, tenantId: getCurrentTenantId(), status: "open" },
    lock: { mode: "pessimistic_read" },
  });
}
