import { singleton } from "tsyringe";
import { Decimal } from "decimal.js";
import AppDataSource from "../../../core/config/data-source.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { CustomerPaymentDao } from "../daos/customer-payment.dao.js";
import { CustomerPayment } from "../entities/customer-payment.entity.js";
import { lockCustomer } from "../utils/lock-customer.js";
import { sumCreditBalance } from "../utils/credit-balance.js";
import { lockOpenCashSession } from "../../cash/utils/lock-open-session.js";
import { runIdempotent } from "../../../core/database/run-idempotent.js";
import { CashMovement } from "../../cash/entities/cash-movement.entity.js";
import type { CashMovementMethod } from "../../cash/entities/cash-movement.entity.js";
import { toMoney } from "../../../core/common/utils/money.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { currentUserId } from "../../../identity/authz/access.js";

export interface RegisterCustomerPaymentInput {
  customerId: string;
  localId: string;
  amount: number;
  method: CashMovementMethod;
  // Se ignora: createdByEmployeeId siempre es el usuario autenticado (ver
  // register()), nunca lo que manda el cliente.
  createdByEmployeeId?: string | null;
  idempotencyKey?: string | null;
}

@singleton()
export class CustomerPaymentService {
  constructor(private dao: CustomerPaymentDao) {}

  async getByCustomerId(customerId: string): Promise<CustomerPayment[]> {
    return this.dao.findByCustomerId(customerId);
  }

  // Un abono baja el saldo a crédito del cliente: nunca más de lo que debe, y
  // siempre con caja abierta (entra como ingreso) -- mismo criterio que el
  // anticipo de una nota (RepairNoteService.registerAdvance).
  async register(input: RegisterCustomerPaymentInput): Promise<CustomerPayment> {
    const { idempotencyKey, createdByEmployeeId: _ignored, ...payload } = input;
    return runIdempotent(
      idempotencyKey,
      payload,
      (key) => this.dao.findByIdempotencyKey(key),
      (hash) => this.registerOnce(input, hash),
    );
  }

  private async registerOnce(
    input: RegisterCustomerPaymentInput,
    idempotencyHash: string | null,
  ): Promise<CustomerPayment> {
    const amount = new Decimal(input.amount);
    if (!amount.gt(0)) throw new BusinessError("El monto del abono debe ser mayor a 0");
    const tenantId = getCurrentTenantId();
    // createdByEmployeeId es siempre el usuario autenticado: lo que manda el
    // cliente en el body se ignora (un empleado no puede atribuir abonos a
    // otro).
    const createdByEmployeeId = currentUserId();

    return AppDataSource.transaction(async (manager) => {
      const customer = await lockCustomer(manager, input.customerId);
      if (!customer) throw new BusinessError("Cliente no encontrado");

      const balance = await sumCreditBalance(manager, tenantId, customer.id);
      if (amount.gt(balance)) {
        throw new BusinessError(
          `El abono no puede ser mayor a lo que debe el cliente (debe: ${new Decimal(balance).toFixed(2)})`,
        );
      }

      const session = await lockOpenCashSession(manager, { localId: input.localId });
      if (!session) throw new BusinessError("Abre la caja de la sucursal para registrar el abono");

      const payment = manager.create(CustomerPayment, {
        tenantId,
        localId: input.localId,
        customerId: customer.id,
        amount: toMoney(amount),
        method: input.method,
        createdByEmployeeId,
        idempotencyKey: input.idempotencyKey ?? null,
        idempotencyHash,
      });
      const savedPayment = await manager.save(payment);

      await manager.save(
        manager.create(CashMovement, {
          tenantId,
          cashSessionId: session.id,
          type: "income",
          method: input.method,
          amount: toMoney(amount),
          relatedEntityType: "customer_payment",
          relatedEntityId: savedPayment.id,
          note: `Abono cliente ${customer.name}`,
          createdByEmployeeId,
        }),
      );

      return savedPayment;
    });
  }
}
