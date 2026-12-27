import { Decimal } from "decimal.js";
import type { EntityManager } from "typeorm";
import { BusinessError } from "../../../core/http/business-error.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { lockCustomer } from "./lock-customer.js";
import { sumCreditBalance } from "./credit-balance.js";

export async function assertCreditAvailable(
  manager: EntityManager,
  customerId: string,
  amount: Decimal,
  subject: string,
): Promise<void> {
  const customer = await lockCustomer(manager, customerId);
  if (!customer) throw new BusinessError("Cliente no encontrado");
  const balance = await sumCreditBalance(manager, getCurrentTenantId(), customer.id);
  const limit = new Decimal(customer.creditLimit);
  if (new Decimal(balance).plus(amount).greaterThan(limit)) {
    throw new BusinessError(
      `${subject} supera el límite disponible del cliente (límite: ${limit.toFixed(2)}, saldo actual: ${balance})`,
    );
  }
}
