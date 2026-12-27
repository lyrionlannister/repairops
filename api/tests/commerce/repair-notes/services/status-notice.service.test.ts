import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { getCurrentTenantId, runWithTenant } from "../../../../src/core/tenancy/tenant-context.js";
import type { RepairNote } from "../../../../src/commerce/repair-notes/entities/repair-note.entity.js";
import type { RepairNoteService } from "../../../../src/commerce/repair-notes/services/repair-note.service.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";
import { buildRepairNoteServices } from "../../../support/repair-note-service.js";

describe("aviso de WhatsApp al cambiar el estado de una nota", () => {
  const tenantId = `${Date.now()}7`;
  const notified: Array<{ tenantId: string; status: string; previous: string | undefined }> = [];
  const metaNeverAnswers = vi.fn((note: RepairNote, previous: string | undefined) => {
    notified.push({ tenantId: getCurrentTenantId(), status: note.status, previous });
    return new Promise<void>(() => {});
  });
  let notes: RepairNoteService;

  const create = () =>
    runWithTenant(tenantId, () =>
      notes.create({
        localId: "1",
        customerName: "Aviso",
        contactNumber: "5512345678",
        receivedAt: "2026-01-01",
        devices: [{ brand: "Samsung", model: "A52", reportedFailure: "No carga" }],
        totalValue: "100",
      }),
    );

  beforeAll(async () => {
    await AppDataSource.initialize();
    await ensureFixtureTenant(AppDataSource, tenantId);
    notes = buildRepairNoteServices(undefined, undefined, metaNeverAnswers).notes;
  });
  beforeEach(() => notified.splice(0));
  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("crear, avanzar y cancelar responden aunque Meta no conteste", async () => {
    const note = await create();
    const done = await runWithTenant(tenantId, () => notes.update(note.id, { status: "done" }));
    expect(done?.status).toBe("done");
    expect(done?.devices).toHaveLength(1);
    const cancelled = await runWithTenant(tenantId, () => notes.cancel(note.id));
    expect(cancelled.status).toBe("cancelled");
    expect(notified).toEqual([
      { tenantId, status: "received", previous: undefined },
      { tenantId, status: "done", previous: "received" },
      { tenantId, status: "cancelled", previous: "done" },
    ]);
  }, 5000);

  it("si el cambio se rechaza no se avisa", async () => {
    const note = await create();
    notified.splice(0);
    await expect(
      runWithTenant(tenantId, () => notes.update(note.id, { status: "delivered" })),
    ).rejects.toThrow();
    expect(notified).toEqual([]);
  }, 5000);
});
