import type { EntityManager } from "typeorm";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";

// Antes de insertar renglones y siempre por id: la FK del renglón ya bloquea el producto en
// modo compartido, y pasar de ahí a FOR UPDATE produce un deadlock entre dos operaciones.
export async function lockInventoryItems(
  manager: EntityManager,
  inventoryItemIds: string[],
): Promise<void> {
  if (inventoryItemIds.length === 0) return;
  await manager.query(
    `SELECT id FROM inventory_items WHERE id = ANY($1::bigint[]) AND tenant_id = $2 ORDER BY id FOR UPDATE`,
    [inventoryItemIds, getCurrentTenantId()],
  );
}
