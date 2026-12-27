import { singleton } from "tsyringe";
import { Decimal } from "decimal.js";
import type { EntityManager } from "typeorm";
import AppDataSource from "../../../core/config/data-source.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { toMoney } from "../../../core/common/utils/money.js";
import { currentUserId, ForbiddenError, lacks } from "../../../identity/authz/access.js";
import { LocalService } from "../../../app_platform/local/services/local.service.js";
import { CashMovement } from "../../cash/entities/cash-movement.entity.js";
import { CashSession } from "../../cash/entities/cash-session.entity.js";
import { lockOpenCashSession } from "../../cash/utils/lock-open-session.js";
import { assertCreditAvailable } from "../../customers/utils/assert-credit-available.js";
import { resolveCreditDueDate } from "../../customers/utils/credit-due-date.js";
import { RepairNoteDao } from "../daos/repair-note.dao.js";
import { RepairNotePaymentDao } from "../daos/repair-note-payment.dao.js";
import { RepairNote } from "../entities/repair-note.entity.js";
import {
  RepairNotePayment,
  type RepairNotePaymentMethod,
} from "../entities/repair-note-payment.entity.js";
import type {
  AdvancePaymentInput,
  DeliverInput,
  NoteCreateFields,
  UpdateRepairNotePayload,
} from "../types/repair-note-input.types.js";

const PAYMENT_METHODS: RepairNotePaymentMethod[] = [
  "efectivo",
  "tarjeta",
  "transferencia",
  "credito",
];

@singleton()
export class RepairNotePaymentService {
  constructor(
    private repairNoteDao: RepairNoteDao,
    private localService: LocalService,
    private repairNotePaymentDao: RepairNotePaymentDao,
  ) {}

  async assertCanCollectAdvance(
    data: NoteCreateFields,
    input: AdvancePaymentInput | undefined,
    tenantId: string,
  ): Promise<void> {
    if (!data.requiresAdvance || !new Decimal(data.advanceValue ?? 0).gt(0)) return;
    if (!input?.createdByEmployeeId) throw new BusinessError("Indica quién cobra el anticipo");
    if (!["efectivo", "tarjeta", "transferencia"].includes(input.method)) {
      throw new BusinessError(
        "El anticipo no puede quedar a crédito: se cobra al recibir el equipo",
      );
    }
    const session = await AppDataSource.manager.findOne(CashSession, {
      where: { tenantId, localId: data.localId, status: "open" },
    });
    if (!session) throw new BusinessError("Abre la caja de la sucursal para cobrar el anticipo");
  }

  // Saldo que queda sin cobrar al crear la nota ya entregada, o null si no queda ninguno.
  // Saltarse el cobro exige pedirlo expresamente y el permiso completo de entrega: quien
  // solo entrega lo suyo no puede perdonarse el registro del dinero.
  uncollectedOnCreate(data: NoteCreateFields, deliverWithoutCollecting = false): string | null {
    if (data.status !== "delivered") return null;
    if (lacks("repair-notes.deliver") && lacks("repair-notes.deliver.own")) {
      throw new ForbiddenError("No tienes permiso para entregar notas");
    }
    const advance = data.requiresAdvance ? (data.advanceValue ?? 0) : 0;
    const balance = new Decimal(data.totalValue ?? 0).minus(advance);
    if (balance.lte(0)) return null;
    if (!deliverWithoutCollecting) {
      throw new BusinessError(
        `La nota tiene un saldo de ${balance.toFixed(2)} sin cobrar: créala como lista y cobra la entrega, o confirma que se entrega sin registrar el cobro`,
        409,
        "UNCOLLECTED_BALANCE",
      );
    }
    if (lacks("repair-notes.deliver")) {
      throw new ForbiddenError("No tienes permiso para entregar sin registrar el cobro");
    }
    return toMoney(balance);
  }

  // El anticipo entra a caja en el mismo momento en que se crea la nota: un pago
  // de la nota y un ingreso en la caja abierta de la sucursal, ambos en la
  // transacción de la nota. Sin caja abierta no hay nota con anticipo.
  async registerAdvance(
    manager: EntityManager,
    note: RepairNote,
    input: AdvancePaymentInput | undefined,
    tenantId: string,
  ): Promise<void> {
    const advance = new Decimal(note.advanceValue ?? 0);
    if (!note.requiresAdvance || advance.lte(0)) return;
    if (!input?.createdByEmployeeId) throw new BusinessError("Indica quién cobra el anticipo");
    if (!["efectivo", "tarjeta", "transferencia"].includes(input.method)) {
      throw new BusinessError(
        "El anticipo no puede quedar a crédito: se cobra al recibir el equipo",
      );
    }
    const session = await lockOpenCashSession(manager, { localId: note.localId });
    if (!session) throw new BusinessError("Abre la caja de la sucursal para cobrar el anticipo");

    await manager.save(
      manager.create(RepairNotePayment, {
        tenantId,
        repairNoteId: note.id,
        kind: "advance",
        method: input.method,
        amount: toMoney(advance),
      }),
    );
    await manager.save(
      manager.create(CashMovement, {
        tenantId,
        cashSessionId: session.id,
        type: "income",
        method: input.method,
        amount: toMoney(advance),
        relatedEntityType: "repair_note",
        relatedEntityId: note.id,
        note: `Anticipo nota #${note.controlNumber}`,
        createdByEmployeeId: input.createdByEmployeeId,
      }),
    );
  }

  // Entregar = cobrar el saldo (total menos anticipo): todo o nada. Los pagos deben
  // sumar exacto el saldo; efectivo, tarjeta y transferencia son ingresos en la caja
  // abierta, y el crédito es cuenta por cobrar (exige cliente y respeta su límite,
  // contando también lo que ya debe por ventas y otras notas). Solo se puede
  // entregar una nota "Lista"; entregar por PATCH de estado está bloqueado.
  async deliver(id: string, input: DeliverInput): Promise<RepairNote> {
    const tenantId = getCurrentTenantId();
    if (!(await this.repairNoteDao.findById(id))) throw new BusinessError("Nota no encontrada", 404);
    if (lacks("repair-notes.deliver")) input = { ...input, createdByEmployeeId: currentUserId() };
    const local = await this.localService.getConfig();
    const today = new Date().toLocaleDateString("en-CA", { timeZone: local.timeZone });
    const payments = input.payments ?? [];
    for (const payment of payments) {
      if (!PAYMENT_METHODS.includes(payment.method))
        throw new BusinessError("Método de pago inválido");
      if (!new Decimal(payment.amount).gt(0))
        throw new BusinessError("Cada pago debe ser mayor a 0");
    }
    const dueDates = payments.map((p) => resolveCreditDueDate(p.method, p.dueDate, today));

    const deliveredNote = await AppDataSource.transaction(async (manager) => {
      const note = await manager.findOne(RepairNote, {
        where: { id, tenantId },
        lock: { mode: "pessimistic_write" },
      });
      if (!note) throw new BusinessError("Nota no encontrada", 404);
      if (note.status !== "done")
        throw new BusinessError("La nota debe estar Lista para poder entregarse");

      const advances = await manager.find(RepairNotePayment, {
        where: { repairNoteId: id, tenantId, kind: "advance" },
      });
      const advancePaid = advances.reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
      const balance = Decimal.max(0, new Decimal(note.totalValue ?? 0).minus(advancePaid));
      const paid = payments.reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
      if (!paid.equals(balance)) {
        throw new BusinessError(
          `Los pagos deben sumar el saldo de la nota (${balance.toFixed(2)})`,
        );
      }

      const credit = payments
        .filter((p) => p.method === "credito")
        .reduce((sum, p) => sum.plus(p.amount), new Decimal(0));
      if (credit.gt(0)) {
        if (!note.customerId)
          throw new BusinessError("Entregar a crédito requiere un cliente registrado");
        await assertCreditAvailable(manager, note.customerId, credit, "El crédito");
      }

      const cashPayments = payments.filter((p) => p.method !== "credito");
      let session: CashSession | null = null;
      if (cashPayments.length > 0) {
        if (!input.createdByEmployeeId) throw new BusinessError("Indica quién cobra la entrega");
        session = await lockOpenCashSession(manager, { localId: note.localId });
        if (!session) throw new BusinessError("Abre la caja de la sucursal para cobrar la entrega");
      }

      for (const [paymentIndex, payment] of payments.entries()) {
        await manager.save(
          manager.create(RepairNotePayment, {
            tenantId,
            repairNoteId: id,
            kind: "delivery",
            method: payment.method,
            amount: toMoney(payment.amount),
            dueDate: dueDates[paymentIndex] ?? null,
          }),
        );
        if (payment.method !== "credito" && session) {
          await manager.save(
            manager.create(CashMovement, {
              tenantId,
              cashSessionId: session.id,
              type: "income",
              method: payment.method,
              amount: toMoney(payment.amount),
              relatedEntityType: "repair_note",
              relatedEntityId: id,
              note: `Entrega nota #${note.controlNumber}`,
              createdByEmployeeId: input.createdByEmployeeId ?? null,
            }),
          );
        }
      }

      note.status = "delivered";
      if (!note.deliveryDate) note.deliveryDate = today;
      return manager.save(note);
    });
    return deliveredNote;
  }

  async getPayments(repairNoteId: string): Promise<RepairNotePayment[]> {
    if (!(await this.repairNoteDao.findById(repairNoteId))) return [];
    return this.repairNotePaymentDao.findByRepairNoteId(repairNoteId);
  }

  // Un anticipo ya cobrado es un ingreso en caja: ni su valor ni "requiere anticipo" se editan.
  async assertAdvanceUnchanged(
    id: string,
    data: UpdateRepairNotePayload,
    tenantId: string,
  ): Promise<void> {
    const charged = await AppDataSource.manager.count(RepairNotePayment, {
      where: { repairNoteId: id, tenantId, kind: "advance" },
    });
    if (charged === 0) return;
    const current = await this.repairNoteDao.findById(id);
    if (!current) return;
    const sameValue = new Decimal(data.advanceValue ?? current.advanceValue ?? 0).equals(
      new Decimal(current.advanceValue ?? 0),
    );
    const sameFlag = (data.requiresAdvance ?? current.requiresAdvance) === current.requiresAdvance;
    if (!sameValue || !sameFlag)
      throw new BusinessError("El anticipo ya se cobró y no se puede modificar");
  }
}
