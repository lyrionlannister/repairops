import { singleton } from "tsyringe";
import type { EntityManager } from "typeorm";
import type { RepairNoteFilters, RepairNoteStats } from "../types/repair-note-page.types.js";
import type {
  AdvancePaymentInput,
  CreateNoteOptions,
  CreateRepairNotePayload,
  NoteCreateFields,
  NoteUpdateFields,
  RepairNoteItemInput,
  RepairNoteWithDevices,
  UpdateRepairNotePayload,
} from "../types/repair-note-input.types.js";
import type { Page, PageRequest } from "../../../core/common/types/page.types.js";
import AppDataSource from "../../../core/config/data-source.js";
import { runIdempotent } from "../../../core/database/run-idempotent.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { getCurrentTenantId } from "../../../core/tenancy/tenant-context.js";
import { AuditLogService, AUDIT_ACTIONS } from "../../../core/audit/services/audit-log.service.js";
import { currentUserId, lacks } from "../../../identity/authz/access.js";
import { User } from "../../../identity/auth/entities/user.entity.js";
import { UserRoleAssignment } from "../../../identity/auth/entities/user-role.entity.js";
import { LocalService } from "../../../app_platform/local/services/local.service.js";
import { WhatsappAccountService } from "../../../messaging/whatsapp/services/whatsapp-account.service.js";
import { WhatsappNoteStatusNotifier } from "../../../messaging/whatsapp/services/whatsapp-note-status-notifier.service.js";
import { buildNoteQrUrl } from "../../../messaging/whatsapp/utils/note-qr-url.js";
import { lockOpenCashSession } from "../../cash/utils/lock-open-session.js";
import { resolveOrCreateCustomer } from "../../customers/utils/resolve-customer.js";
import { ServiceTypeDao } from "../../service-types/daos/service-type.dao.js";
import { RepairNoteDao } from "../daos/repair-note.dao.js";
import { RepairNoteServiceTypeDao } from "../daos/repair-note-service-type.dao.js";
import { RepairNote } from "../entities/repair-note.entity.js";
import { RepairNoteItem } from "../entities/repair-note-item.entity.js";
import { RepairNotePayment } from "../entities/repair-note-payment.entity.js";
import { normalizeDevices, type RepairNoteDeviceView } from "../utils/devices.js";
import { noteFieldsOf } from "../utils/note-fields.js";
import { isCommitted } from "../utils/note-status.js";
import { generatePublicRef } from "../utils/public-ref.js";
import { RepairNoteDevicesService } from "./repair-note-devices.service.js";
import { RepairNotePartsService } from "./repair-note-parts.service.js";
import { RepairNotePaymentService } from "./repair-note-payment.service.js";

@singleton()
export class RepairNoteService {
  constructor(
    private repairNoteDao: RepairNoteDao,
    private localService: LocalService,
    private repairNoteServiceTypeDao: RepairNoteServiceTypeDao,
    private serviceTypeDao: ServiceTypeDao,
    private whatsappAccountService: WhatsappAccountService,
    private whatsappNoteStatusNotifier: WhatsappNoteStatusNotifier,
    private devicesService: RepairNoteDevicesService,
    private partsService: RepairNotePartsService,
    private paymentService: RepairNotePaymentService,
    // Opcional: bitácora best-effort (OWASP B4).
    private auditLog?: AuditLogService,
  ) {}

  async getAll(branchId?: string | null): Promise<RepairNoteWithDevices[]> {
    return this.devicesService.withDevices(await this.repairNoteDao.findAllOrdered(branchId));
  }

  async getPage(
    filters: RepairNoteFilters,
    request: PageRequest,
  ): Promise<Page<RepairNoteWithDevices>> {
    const page = await this.repairNoteDao.findPage(filters, request);
    return { ...page, items: await this.devicesService.withDevices(page.items) };
  }

  async getStats(filters: RepairNoteFilters): Promise<RepairNoteStats> {
    return this.repairNoteDao.countStats(filters);
  }

  async getKnownBrands(): Promise<string[]> {
    return this.devicesService.getKnownBrands();
  }

  async getById(id: string): Promise<RepairNoteWithDevices | null> {
    return this.devicesService.withDevicesOne(await this.repairNoteDao.findById(id));
  }

  async getByControlNumber(controlNumber: number): Promise<RepairNoteWithDevices | null> {
    return this.devicesService.withDevicesOne(await this.repairNoteDao.findByControlNumber(controlNumber));
  }

  // Las sub-lecturas pasan por findById: una nota que el usuario no ve (otro taller,
  // otra sucursal o, para el técnico, ajena) no deja ver sus items, tipos ni pagos.
  async getItems(
    repairNoteId: string,
  ): Promise<Array<RepairNoteItem & { itemName: string | null }>> {
    if (!(await this.repairNoteDao.findById(repairNoteId))) return [];
    return this.partsService.findByNote(repairNoteId);
  }

  async getServiceTypeIds(repairNoteId: string): Promise<string[]> {
    if (!(await this.repairNoteDao.findById(repairNoteId))) return [];
    const links = await this.repairNoteServiceTypeDao.findByRepairNoteId(repairNoteId);
    return [...new Set(links.map((l) => l.serviceTypeId))];
  }

  async serviceTypeNameResolver(): Promise<(ids: string[]) => string[]> {
    const types = await this.serviceTypeDao.findAllOrdered();
    const nameById = new Map(types.map((t) => [t.id, t.name]));
    return (ids) => ids.map((id) => nameById.get(id)).filter((n): n is string => Boolean(n));
  }

  // Si la nota lleva items (accesorios/partes usados), crearla y reservar su
  // stock (o descontarlo real si la nota ya nace "comprometida", caso raro)
  // corre en una sola transaccion, junto con los equipos y sus tipos de servicio.
  async create(
    data: CreateRepairNotePayload,
    items: RepairNoteItemInput[] = [],
    advancePayment?: AdvancePaymentInput,
    { matchPayload = true }: CreateNoteOptions = {},
  ): Promise<RepairNoteWithDevices> {
    const { idempotencyKey, ...payload } = data;
    return runIdempotent(
      idempotencyKey,
      matchPayload ? { ...payload, items, advancePayment } : null,
      async (key) =>
        this.devicesService.withDevicesOne(await this.repairNoteDao.findByIdempotencyKey(key)),
      (hash) => this.createOnce(data, items, advancePayment, hash),
    );
  }

  private async createOnce(
    data: CreateRepairNotePayload,
    items: RepairNoteItemInput[],
    advancePayment: AdvancePaymentInput | undefined,
    idempotencyHash: string | null,
  ): Promise<RepairNoteWithDevices> {
    if (!data.localId) throw new BusinessError("La sucursal es obligatoria");
    const { devices: rawDevices, idempotencyKey, deliverWithoutCollecting, ...noteData } = data;
    const devices = normalizeDevices(rawDevices);
    await this.partsService.validatePrices(items);
    // repair-notes.create.own: la nota queda asignada a quien la crea, mande lo que mande.
    const fields: NoteCreateFields = {
      ...noteFieldsOf(noteData),
      localId: data.localId,
      customerName: data.customerName,
      receivedAt: data.receivedAt,
      ...(lacks("repair-notes.create") && { assignedEmployeeId: currentUserId() }),
    };
    const uncollected = this.paymentService.uncollectedOnCreate(fields, deliverWithoutCollecting);
    const tenantId = getCurrentTenantId();
    await this.assertAssignableTechnician(fields.assignedEmployeeId, tenantId);
    await this.paymentService.assertCanCollectAdvance(fields, advancePayment, tenantId);
    const local = await this.localService.getConfig();
    if (fields.status === "delivered" && !fields.deliveryDate) {
      fields.deliveryDate = new Date().toLocaleDateString("en-CA", { timeZone: local.timeZone });
    }
    const receivedTime = new Date().toLocaleTimeString("en-GB", {
      timeZone: local.timeZone,
      hour: "2-digit",
      minute: "2-digit",
    });

    // public_ref es unico en toda la tabla: ante un choque (1 en ~10^12) se
    // reintenta la transaccion completa con otra referencia.
    for (let attempt = 1; ; attempt++) {
      try {
        const note = await this.createWithRef(
          fields,
          devices,
          items,
          tenantId,
          advancePayment,
          receivedTime,
          { idempotencyKey: idempotencyKey ?? null, idempotencyHash },
        );
        if (uncollected) {
          await this.auditLog?.recordForCurrentActor({
            action: AUDIT_ACTIONS.REPAIR_NOTES_DELIVERED_UNCOLLECTED,
            entity: "repair_note",
            entityId: note.publicId,
            details: { controlNumber: note.controlNumber ?? null, amount: uncollected },
          });
        }
        this.notifyInBackground(note, undefined);
        return Object.assign(note, { devices });
      } catch (error) {
        const isRefCollision =
          (error as { code?: string; constraint?: string }).code === "23505" &&
          (error as { constraint?: string }).constraint === "UQ_repair_notes_public_ref";
        if (!isRefCollision || attempt >= 5) throw error;
      }
    }
  }

  private async createWithRef(
    data: NoteCreateFields,
    devices: RepairNoteDeviceView[],
    items: RepairNoteItemInput[],
    tenantId: string,
    advancePayment: AdvancePaymentInput | undefined,
    receivedTime: string,
    idempotency: Pick<RepairNote, "idempotencyKey" | "idempotencyHash">,
  ): Promise<RepairNote> {
    return AppDataSource.transaction(async (manager) => {
      // La caja se bloquea antes que el folio, en el mismo orden que el cierre.
      if (data.requiresAdvance) await lockOpenCashSession(manager, { localId: data.localId });
      const controlNumber = await this.localService.consumeControlNumber(manager);
      const customerId = await resolveOrCreateCustomer(manager, tenantId, data);
      const note = manager.create(RepairNote, {
        ...noteFieldsOf(data),
        localId: data.localId,
        customerName: data.customerName,
        receivedAt: data.receivedAt,
        customerId,
        controlNumber,
        tenantId,
        receivedTime,
        publicRef: generatePublicRef(),
        ...idempotency,
      } as Partial<RepairNote>);
      const savedNote = await manager.save(note);
      await this.devicesService.replaceDevices(manager, savedNote.id, tenantId, devices);
      await this.paymentService.registerAdvance(manager, savedNote, advancePayment, tenantId);
      await this.partsService.add(manager, savedNote.id, items, isCommitted(savedNote.status));

      return savedNote;
    });
  }

  // Reglas del anticipo que no dependen del folio: se revisan antes de consumirlo.
  // La nota solo se asigna a quien repara: un usuario activo del tenant con
  // rol de técnico o dueño (en talleres chicos el dueño también repara).
  private async assertAssignableTechnician(
    employeeId: string | null | undefined,
    tenantId: string,
  ): Promise<void> {
    if (!employeeId) return;
    const user = await AppDataSource.manager.findOne(User, {
      where: { id: employeeId, tenantId, isActive: true },
    });
    const roles = user
      ? await AppDataSource.manager.find(UserRoleAssignment, {
          where: { userId: user.id, tenantId },
          relations: { role: true },
        })
      : [];
    if (!roles.some((r) => r.role?.systemKey === "technician" || r.role?.systemKey === "owner")) {
      throw new BusinessError("Asigna la nota a un técnico activo");
    }
  }

  // Reemplazar los items de una nota existente libera (o
  // revierte, si la nota ya estaba comprometida) los items anteriores y
  // reserva (o descuenta real, si la nota queda comprometida) los nuevos --
  // todo en la misma transaccion que el update de la nota.
  async update(
    id: string,
    data: UpdateRepairNotePayload,
    items?: RepairNoteItemInput[],
  ): Promise<RepairNoteWithDevices | null> {
    if (data.localId !== undefined && !data.localId)
      throw new BusinessError("La sucursal es obligatoria");
    const { devices: rawDevices, ...noteFields } = data;
    const devices = rawDevices === undefined ? undefined : normalizeDevices(rawDevices);
    data = noteFieldsOf(noteFields);
    const tenantId = getCurrentTenantId();
    // Las escrituras de abajo van directo al manager: este findById es el que aplica
    // sucursal y, para el técnico, que la nota sea suya.
    const existing = await this.repairNoteDao.findById(id);
    if (!existing) return null;
    this.assertEditable(existing, data);
    if (items !== undefined) await this.partsService.validatePrices(items);
    if (lacks("repair-notes.write")) {
      const { assignedEmployeeId: _ignored, ...rest } = data;
      data = rest;
    }
    if (
      data.assignedEmployeeId !== undefined &&
      String(data.assignedEmployeeId ?? "") !== String(existing.assignedEmployeeId ?? "")
    ) {
      await this.assertAssignableTechnician(data.assignedEmployeeId, tenantId);
    }

    if ("advanceValue" in data || "requiresAdvance" in data) {
      await this.paymentService.assertAdvanceUnchanged(id, data, tenantId);
    }

    let previousStatus: string | undefined;
    const savedNote = await AppDataSource.transaction(async (manager) => {
      const note = await this.lockNote(manager, id);
      if (!note) return null;
      this.assertEditable(note, data);
      previousStatus = note.status;
      const wasCommitted = isCommitted(previousStatus);
      if (items) await this.partsService.clear(manager, id, wasCommitted);

      Object.assign(note, data);
      const saved = await manager.save(note);
      if (devices) await this.devicesService.replaceDevices(manager, id, tenantId, devices);
      const willBeCommitted = isCommitted(saved.status);

      if (items) await this.partsService.add(manager, id, items, willBeCommitted);
      else if (willBeCommitted && !wasCommitted) {
        await this.partsService.consumeReserved(manager, id);
      }
      return saved;
    });
    if (savedNote) this.notifyInBackground(savedNote, previousStatus);
    return this.devicesService.withDevicesOne(savedNote);
  }

  // Sin await a propósito: Meta tarda entre 1 y 2.5 s (hasta 15 s si falla) y la nota ya
  // está guardada. El notificador nunca lanza y deja el resultado en su propia tabla.
  private notifyInBackground(note: RepairNote, previousStatus: string | undefined): void {
    void this.whatsappNoteStatusNotifier.notifyStatusChange(note, previousStatus);
  }

  private async lockNote(manager: EntityManager, id: string): Promise<RepairNote | null> {
    return manager.findOne(RepairNote, {
      where: { id, tenantId: getCurrentTenantId() },
      lock: { mode: "pessimistic_write" },
    });
  }

  private assertEditable(note: RepairNote, data: NoteUpdateFields): void {
    if (note.status === "cancelled") {
      throw new BusinessError("La nota está cancelada: ya no se puede editar");
    }
    if (note.status === "delivered") {
      if (data.status !== undefined && data.status !== "delivered") {
        throw new BusinessError("La nota ya fue entregada: no se puede cambiar su estado");
      }
      return;
    }
    if (data.status === "delivered") {
      throw new BusinessError("Para entregar una nota hay que cobrar el saldo: usa Entregar");
    }
  }

  // URL del QR impreso en la nota (wa.me con el mensaje prellenado), o null si el
  // taller aun no tiene numero de WhatsApp conectado. Unica fuente: el cliente y
  // el PDF solo dibujan lo que devuelve esto.
  async getWhatsappQrUrl(
    note: Pick<RepairNote, "controlNumber" | "publicRef">,
  ): Promise<string | null> {
    const [displayPhoneNumber, local] = await Promise.all([
      this.whatsappAccountService.getDisplayPhoneNumber(),
      this.localService.getConfig(),
    ]);
    return buildNoteQrUrl({
      displayPhoneNumber,
      controlNumber: note.controlNumber,
      localName: local.name,
      publicRef: note.publicRef,
    });
  }

  // Cancelar libera las reservas activas (si la nota aun no estaba
  // comprometida, nunca se movio stock de verdad) o revierte el stock real
  // (si ya estaba "done") -- nunca se borra la nota.
  async cancel(id: string): Promise<RepairNote> {
    if (!(await this.repairNoteDao.findById(id))) throw new BusinessError("Nota no encontrada", 404);
    let previousStatus = "";
    const cancelledNote = await AppDataSource.transaction(async (manager) => {
      const note = await this.lockNote(manager, id);
      if (!note) throw new BusinessError("Nota no encontrada", 404);
      if (note.status === "cancelled") throw new BusinessError("La nota ya está cancelada");
      if (note.status === "delivered")
        throw new BusinessError("No se puede cancelar una nota ya entregada");
      previousStatus = note.status;

      await this.partsService.giveBack(
        manager,
        id,
        isCommitted(note.status),
        "Nota cancelada",
      );

      note.status = "cancelled";
      return manager.save(note);
    });
    this.notifyInBackground(cancelledNote, previousStatus);
    return cancelledNote;
  }

  // Borrar arrastra en cascada pagos y renglones: una nota con dinero cobrado o
  // stock ya descontado se cancela (deja rastro), nunca se borra.
  async delete(id: string): Promise<boolean> {
    const tenantId = getCurrentTenantId();
    const existing = await this.repairNoteDao.findById(id);
    if (!existing) return false;
    const deleted = await AppDataSource.transaction(async (manager) => {
      const note = await this.lockNote(manager, id);
      if (!note) return false;
      const payments = await manager.count(RepairNotePayment, {
        where: { repairNoteId: id, tenantId },
      });
      if (payments > 0 || isCommitted(note.status)) {
        throw new BusinessError(
          "La nota tiene pagos o refacciones ya usadas: cancélala en lugar de eliminarla",
        );
      }
      if (note.status !== "cancelled") {
        await this.partsService.giveBack(manager, id, false, "Nota eliminada");
      }
      await manager.delete(RepairNote, { id, tenantId });
      return true;
    });
    if (deleted) {
      await this.auditLog?.recordForCurrentActor({
        action: AUDIT_ACTIONS.REPAIR_NOTES_DELETED,
        entity: "repair_note",
        entityId: existing.publicId,
        details: { controlNumber: existing.controlNumber ?? null },
      });
    }
    return deleted;
  }
}
