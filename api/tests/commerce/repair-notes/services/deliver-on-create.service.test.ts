import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import type { AuditLogService } from "../../../../src/core/audit/services/audit-log.service.js";
import { runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import { CashMovement } from "../../../../src/commerce/cash/entities/cash-movement.entity.js";
import { RepairNote } from "../../../../src/commerce/repair-notes/entities/repair-note.entity.js";
import type { RepairNoteService } from "../../../../src/commerce/repair-notes/services/repair-note.service.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";
import { buildRepairNoteServices } from "../../../support/repair-note-service.js";

describe("crear una nota ya entregada", () => {
  const tenantId = `${Date.now()}4`;
  const audit = { recordForCurrentActor: vi.fn(async () => undefined) };
  let notes: RepairNoteService;

  const create = (
    extra: Partial<Parameters<RepairNoteService["create"]>[0]> = {},
    permissions?: string[],
  ) =>
    runWithTenant(
      tenantId,
      () =>
        notes.create({
          localId: "1",
          customerName: "Entregada",
          receivedAt: "2026-01-01",
          devices: [{ brand: "Samsung", model: "A52", reportedFailure: "No carga" }],
          status: "delivered",
          totalValue: "350.10",
          ...extra,
        }),
      null,
      permissions
        ? {
            userId: "1",
            roles: [],
            permissions: new Set(["repair-notes.create", ...permissions]),
            isOwner: false,
            isPlatformAdmin: false,
          }
        : null,
    );
  const countNotes = () => AppDataSource.getRepository(RepairNote).countBy({ tenantId });

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantId);
    notes = buildRepairNoteServices(undefined, audit as unknown as AuditLogService).notes;
  });
  beforeEach(() => audit.recordForCurrentActor.mockClear());
  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("con saldo y sin confirmarlo se rechaza y no crea nada", async () => {
    const before = await countNotes();
    await expect(create()).rejects.toMatchObject({
      status: 409,
      errorCode: "UNCOLLECTED_BALANCE",
      message: expect.stringContaining("350.10"),
    });
    expect(await countNotes()).toBe(before);
  });

  it("confirmado, se entrega sin tocar caja y queda en la bitácora con el monto", async () => {
    const note = await create({ deliverWithoutCollecting: true });
    expect(note.status).toBe("delivered");
    expect(note.deliveryDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await AppDataSource.getRepository(CashMovement).countBy({ tenantId })).toBe(0);
    expect(audit.recordForCurrentActor).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        action: "repair_notes.delivered_uncollected",
        entityId: note.publicId,
        details: { controlNumber: note.controlNumber, amount: "350.10" },
      }),
    );
  });

  it("repetirla con la misma clave no duplica la nota ni la bitácora", async () => {
    const idempotencyKey = randomUUID();
    const first = await create({ deliverWithoutCollecting: true, idempotencyKey });
    const second = await create({ deliverWithoutCollecting: true, idempotencyKey });
    expect(second.id).toBe(first.id);
    expect(audit.recordForCurrentActor).toHaveBeenCalledTimes(1);
  });

  it("sin saldo se entrega sin pedir confirmación ni dejar aviso", async () => {
    expect((await create({ totalValue: 0 })).status).toBe("delivered");
    expect(audit.recordForCurrentActor).not.toHaveBeenCalled();
  });

  it("exige permiso de entrega, y el completo para saltarse el cobro", async () => {
    await expect(create({ totalValue: 0 }, [])).rejects.toMatchObject({ status: 403 });
    const own = ["repair-notes.deliver.own"];
    expect((await create({ totalValue: 0 }, own)).status).toBe("delivered");
    await expect(create({ deliverWithoutCollecting: true }, own)).rejects.toMatchObject({ status: 403 });
    const full = ["repair-notes.deliver"];
    expect((await create({ deliverWithoutCollecting: true }, full)).status).toBe("delivered");
  });

  it("la nota de un taller no se ve desde otro", async () => {
    const note = await create({ deliverWithoutCollecting: true });
    expect(await runWithTenant(`${Date.now()}5`, () => notes.getById(note.id))).toBeNull();
  });
});
