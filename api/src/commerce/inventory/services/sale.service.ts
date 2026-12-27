import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { runIdempotent } from "../../../core/database/run-idempotent.js";
import { Decimal } from "decimal.js";
import AppDataSource from "../../../core/config/data-source.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { currentUserId } from "../../../identity/authz/access.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { InventoryService } from "./inventory.service.js";
import { LocalService } from "../../../app_platform/local/services/local.service.js";
import { CashSessionDao } from "../../cash/daos/cash-session.dao.js";
import { ServiceTypeDao } from "../../service-types/daos/service-type.dao.js";
import { InventoryItemDao } from "../daos/inventory-item.dao.js";
import { PriceListDao } from "../../price-list/daos/price-list.dao.js";
import { SaleDao } from "../daos/sale.dao.js";
import { SaleItemDao } from "../daos/sale-item.dao.js";
import { Sale, SaleOrigin } from "../entities/sale.entity.js";
import { SaleItem, SaleItemLineType } from "../entities/sale-item.entity.js";
import { SalePayment, SalePaymentMethod } from "../../payments/entities/sale-payment.entity.js";
import { SalePaymentDao } from "../../payments/daos/sale-payment.dao.js";
import { CashMovement } from "../../cash/entities/cash-movement.entity.js";
import { CustomerDao } from "../../customers/daos/customer.dao.js";
import { assertCreditAvailable } from "../../customers/utils/assert-credit-available.js";
import { lockOpenCashSession } from "../../cash/utils/lock-open-session.js";
import { resolveCreditDueDate } from "../../customers/utils/credit-due-date.js";
import { calculateSaleTotals } from "../../pricing/calculate-sale-totals.js";
import { lockInventoryItems } from "../utils/lock-inventory-items.js";
import { assertInventoryPrices } from "../../pricing/assert-inventory-prices.js";
import { toMoney } from "../../../core/common/utils/money.js";
import type { UserRole } from "../../../identity/auth/entities/user.entity.js";
import type { Page, PageRequest } from "../../../core/common/types/page.types.js";
import type { SaleFilters, SaleStats, SalePeriod } from "../types/sale-page.types.js";
import { BranchDiscountCapService } from "../../../identity/branches/services/branch-discount-cap.service.js";

export interface SaleItemInput {
  lineType: SaleItemLineType;
  referenceId: string;
  quantity: number;
  unitPrice: Decimal.Value;
  discountPercent?: Decimal.Value;
}

export interface PaymentInput {
  method: SalePaymentMethod;
  amount: Decimal.Value;
  providerReference?: string | null;
  providerAuthorizationCode?: string | null;
  dueDate?: string | null;
}

export interface CreateSalePayload {
  applyTax?: boolean;
  localId: string;
  cashSessionId: string;
  customerId?: string | null;
  customerName?: string | null;
  origin?: SaleOrigin;
  payments: PaymentInput[];
  // Se ignora: createdByEmployeeId siempre es el usuario autenticado (ver
  // create()), nunca lo que manda el cliente.
  createdByEmployeeId?: string | null;
  idempotencyKey?: string | null;
  items: SaleItemInput[];
}

// Renglón con precio fijado por un humano (sin precio de referencia en el
// servidor): queda en bitácora después de crear la venta.
interface HumanPricedLine {
  lineKind: string;
  unitPrice: string;
}

@singleton()
export class SaleService {
  constructor(
    private saleDao: SaleDao,
    private saleItemDao: SaleItemDao,
    private salePaymentDao: SalePaymentDao,
    private inventoryService: InventoryService,
    private localService: LocalService,
    private cashSessionDao: CashSessionDao,
    private serviceTypeDao: ServiceTypeDao,
    private customerDao: CustomerDao,
    private discountCapService: BranchDiscountCapService,
    private itemDao: InventoryItemDao,
    private priceListDao: PriceListDao,
    // Opcional: la bitácora es best-effort (nunca rompe la venta); un
    // servicio construido sin ella simplemente no registra precios fijados.
    private auditLog?: AuditLogService,
  ) {}

  async getAll(branchId?: string | null, customerId?: string): Promise<Sale[]> {
    return this.saleDao.findAllOrdered(branchId, customerId);
  }

  async getPage(filters: SaleFilters, request: PageRequest, period?: SalePeriod): Promise<Page<Sale>> {
    return this.saleDao.findPage(await this.withPeriod(filters, period), request);
  }

  async getStats(filters: SaleFilters, period?: SalePeriod): Promise<SaleStats> {
    return this.saleDao.stats(await this.withPeriod(filters, period));
  }

  private async withPeriod(filters: SaleFilters, period?: SalePeriod): Promise<SaleFilters> {
    if (!period) return filters;
    const { timeZone } = await this.localService.getConfig();
    return { ...filters, since: { unit: period === "today" ? "day" : period, timeZone } };
  }

  async getById(id: string): Promise<Sale | null> {
    return this.saleDao.findById(id);
  }

  async getItems(saleId: string): Promise<Array<SaleItem & { itemName: string | null }>> {
    const items = await this.saleItemDao.findBySaleId(saleId);
    const labels = await this.itemDao.findLabels(
      items.filter((item) => item.lineType === "inventory_item").map((item) => item.referenceId),
    );
    return items.map((item) =>
      Object.assign(item, {
        itemName: item.lineType === "inventory_item" ? (labels.get(String(item.referenceId))?.name ?? null) : null,
      }),
    );
  }

  async getPayments(saleId: string): Promise<SalePayment[]> {
    return this.salePaymentDao.findBySaleId(saleId);
  }

  // Revalida el precio de cada renglón en el servidor, antes de crear la
  // venta: el unitPrice del cliente nunca se acepta tal cual. Devuelve los
  // renglones con precio fijado por un humano, para dejarlos en bitácora.
  private async validateLinePrices(items: SaleItemInput[]): Promise<HumanPricedLine[]> {
    const humanPriced: HumanPricedLine[] = [];
    const isService = (item: SaleItemInput) => item.lineType === "service_type";
    const [serviceTypes] = await Promise.all([
      this.serviceTypeDao.findByIds(items.filter(isService).map((item) => item.referenceId)),
      assertInventoryPrices(
        this.itemDao,
        this.priceListDao,
        items
          .filter((item) => !isService(item))
          .map((item) => ({ inventoryItemId: item.referenceId, unitPrice: item.unitPrice })),
      ),
    ]);
    for (const item of items.filter(isService)) {
      const serviceType = serviceTypes.get(String(item.referenceId));
      if (!serviceType) throw new BusinessError("Tipo de servicio no encontrado");
      const price = new Decimal(item.unitPrice);
      if (serviceType.basePrice !== null && serviceType.basePrice !== undefined) {
        if (!price.equals(new Decimal(serviceType.basePrice))) {
          throw new BusinessError(
            "El precio del servicio no coincide con su precio base configurado",
          );
        }
      } else {
        if (price.lessThanOrEqualTo(0)) {
          throw new BusinessError("El precio del servicio debe ser mayor a 0");
        }
        humanPriced.push({ lineKind: "service_type", unitPrice: toMoney(price) });
      }
    }
    return humanPriced;
  }

  // Best-effort: la bitácora nunca rompe la operación que ya se creó.
  private async recordHumanPrices(entityId: string, lines: HumanPricedLine[]): Promise<void> {
    const auditLog = this.auditLog;
    if (!auditLog || lines.length === 0) return;
    const tenantId = getCurrentTenantId();
    const userId = currentUserId();
    for (const line of lines) {
      try {
        await auditLog.record({
          tenantId,
          userId,
          action: AUDIT_ACTIONS.SALES_PRICE_SET,
          entity: "sale",
          entityId,
          details: { lineKind: line.lineKind, unitPrice: line.unitPrice },
        });
      } catch (error) {
        logger.error("No se pudo registrar el precio fijado en bitácora", error);
      }
    }
  }

  // Todo-o-nada: folio, caja, pagos, cada movimiento de stock y cada item en
  // una sola transaccion. Idempotente por idempotencyKey (un doble clic en
  // "Cobrar" nunca produce una segunda venta) y exige una sesion de caja
  // abierta del mismo local (cap. 3 del plan: "sin sesión de caja no hay
  // cobro"). El tope de descuento de la sucursal para los roles de quien vende se valida aquí, nunca solo en
  // pantalla (ver skill tenant-isolation / money-precision). Pago dividido
  // (Fase 3, SPEC-fase3-pos-dinero.md): sum(payments[].amount) debe cuadrar
  // exacto contra el total, sin tolerancia de redondeo -- se valida antes
  // de abrir la transaccion, mismo lugar que el tope de descuento.
  // createdByEmployeeId es siempre el usuario autenticado: lo que manda el
  // cliente en el body se ignora (un empleado no puede atribuir ventas a otro).
  async create(data: CreateSalePayload, requestingRoles: readonly UserRole[]): Promise<Sale> {
    const { idempotencyKey, createdByEmployeeId: _ignored, ...payload } = data;
    return runIdempotent(
      idempotencyKey,
      payload,
      (key) => this.saleDao.findByIdempotencyKey(key),
      (hash) => this.createOnce(data, requestingRoles, hash),
    );
  }

  private async createOnce(
    data: CreateSalePayload,
    requestingRoles: readonly UserRole[],
    idempotencyHash: string | null,
  ): Promise<Sale> {
    if (data.items.length === 0) {
      throw new BusinessError("La venta debe tener al menos un producto");
    }
    if (data.payments.length === 0) {
      throw new BusinessError("La venta debe tener al menos un pago");
    }

    const session = await this.cashSessionDao.findById(data.cashSessionId);
    if (!session || session.localId !== data.localId) {
      throw new BusinessError("Sesión de caja no encontrada");
    }
    if (session.status !== "open") {
      throw new BusinessError("No se puede cobrar: la sesión de caja está cerrada");
    }

    const humanPricedLines = await this.validateLinePrices(data.items);
    const createdByEmployeeId = currentUserId();

    const local = await this.localService.getConfig();
    const discountCap = await this.discountCapService.maxDiscountFor(data.localId, requestingRoles);
    if (discountCap) {
      for (const item of data.items) {
        if (new Decimal(item.discountPercent ?? 0).greaterThan(discountCap)) {
          throw new BusinessError(
            `El descuento del renglón supera el límite permitido para tu rol (${discountCap.toFixed(2)}%)`,
          );
        }
      }
    }

    const totals = calculateSaleTotals(
      data.items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent,
      })),
      data.applyTax ? local.taxRatePercent : 0,
    );

    const paymentsSum = data.payments.reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
    if (!paymentsSum.equals(new Decimal(totals.total))) {
      throw new BusinessError("La suma de los pagos no coincide con el total de la venta");
    }
    const today = new Date().toLocaleDateString("en-CA", { timeZone: local.timeZone });
    const dueDates = data.payments.map((p) => resolveCreditDueDate(p.method, p.dueDate, today));

    // Sexta precondicion (Fase 5, Rama Cliente): credito exige cliente y
    // respeta su limite, revisado dentro de la transaccion con el cliente bloqueado.
    const creditoAmount = data.payments
      .filter((p) => p.method === "credito")
      .reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
    if (creditoAmount.greaterThan(0) && !data.customerId) {
      throw new BusinessError("Una venta a crédito requiere un cliente");
    }
    // El id del cliente llega en el body: se resuelve contra el taller aunque no haya crédito.
    if (data.customerId && !(await this.customerDao.findById(data.customerId))) {
      throw new BusinessError("Cliente no encontrado");
    }

    const tenantId = getCurrentTenantId();
    const savedSale = await AppDataSource.transaction(async (manager) => {
      if (creditoAmount.greaterThan(0) && data.customerId) {
        await assertCreditAvailable(manager, data.customerId, creditoAmount, "La venta a crédito");
      }
      if (!(await lockOpenCashSession(manager, { id: session.id }))) {
        throw new BusinessError("No se puede cobrar: la sesión de caja está cerrada");
      }
      const saleNumber = await this.localService.consumeSaleNumber(manager);
      const sale = manager.create(Sale, {
        tenantId,
        localId: data.localId,
        saleNumber,
        cashSessionId: data.cashSessionId,
        customerId: data.customerId ?? null,
        customerName: data.customerName ?? null,
        origin: data.origin ?? "counter",
        createdByEmployeeId,
        idempotencyKey: data.idempotencyKey ?? null,
        idempotencyHash,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxAmount: totals.taxAmount,
        totalValue: totals.total,
      });
      const savedSale = await manager.save(sale);

      for (const [paymentIndex, paymentInput] of data.payments.entries()) {
        const payment = manager.create(SalePayment, {
          tenantId,
          saleId: savedSale.id,
          method: paymentInput.method,
          amount: toMoney(paymentInput.amount),
          providerReference: paymentInput.providerReference ?? null,
          providerAuthorizationCode: paymentInput.providerAuthorizationCode ?? null,
          dueDate: dueDates[paymentIndex] ?? null,
        });
        await manager.save(payment);

        // Credito no es dinero en caja -- es una cuenta por cobrar, nunca un
        // movimiento (igual que ReturnService/LayawayService solo mueven
        // caja en metodos que sí son efectivo/tarjeta/transferencia).
        if (paymentInput.method !== "credito") {
          const cashMovement = manager.create(CashMovement, {
            tenantId,
            cashSessionId: data.cashSessionId,
            type: "income",
            method: paymentInput.method,
            amount: toMoney(paymentInput.amount),
            relatedEntityType: "sale",
            relatedEntityId: savedSale.id,
            createdByEmployeeId,
          });
          await manager.save(cashMovement);
        }
      }

      await lockInventoryItems(
        manager,
        data.items.filter((i) => i.lineType === "inventory_item").map((i) => i.referenceId),
      );
      for (const [index, item] of data.items.entries()) {
        const line = totals.lines[index];

        if (item.lineType === "inventory_item") {
          await this.inventoryService.assertUnreservedStock(
            manager,
            item.referenceId,
            item.quantity,
          );
          await this.inventoryService.applyMovement(manager, {
            inventoryItemId: item.referenceId,
            type: "out",
            quantity: item.quantity,
            relatedEntityType: "sale",
            relatedEntityId: savedSale.id,
            createdByEmployeeId,
          });
        }

        const saleItem = manager.create(SaleItem, {
          tenantId,
          saleId: savedSale.id,
          lineType: item.lineType,
          referenceId: item.referenceId,
          quantity: item.quantity,
          unitPrice: toMoney(item.unitPrice),
          discountAmount: line.lineDiscount,
        });
        await manager.save(saleItem);
      }

      return savedSale;
    });

    await this.recordHumanPrices(savedSale.id, humanPricedLines);
    return savedSale;
  }
}
