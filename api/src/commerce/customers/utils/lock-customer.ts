import type { EntityManager } from "typeorm";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { Customer } from "../entities/customer.entity.js";

// Serializa a quien mueve el saldo de un cliente: el saldo se suma al vuelo, sin este
// bloqueo dos operaciones a la vez verían la misma deuda.
export async function lockCustomer(
  manager: EntityManager,
  customerId: string,
): Promise<Customer | null> {
  return manager.findOne(Customer, {
    where: { id: customerId, tenantId: getCurrentTenantId() },
    lock: { mode: "for_no_key_update" },
  });
}
