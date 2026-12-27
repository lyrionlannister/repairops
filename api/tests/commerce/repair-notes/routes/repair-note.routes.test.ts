import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { User } from "../../../../src/identity/auth/entities/user.entity.js";
import { UserDao } from "../../../../src/identity/auth/daos/user.dao.js";
import { AuthService } from "../../../../src/identity/auth/services/auth.service.js";
import { EmployeeService } from "../../../../src/identity/auth/services/employee.service.js";
import type { TenantRegistrationService } from "../../../../src/identity/auth/services/tenant-registration.service.js";
import type { SessionService } from "../../../../src/identity/auth/services/session.service.js";
import type { EmailVerificationService } from "../../../../src/identity/auth/services/email-verification.service.js";
import { Local } from "../../../../src/app_platform/local/entities/local.entity.js";
import { LocalDao } from "../../../../src/app_platform/local/daos/local.dao.js";
import { LocalService } from "../../../../src/app_platform/local/services/local.service.js";
import { RepairNoteController } from "../../../../src/commerce/repair-notes/controllers/repair-note.controller.js";
import { PdfRendererService } from "../../../../src/reporting/pdf/pdf-renderer.service.js";
import { createRepairNoteRouter } from "../../../../src/commerce/repair-notes/routes/repair-note.routes.js";
import type { UserRole } from "../../../../src/identity/auth/entities/user.entity.js";
import { ensureFixtureTenant } from "../../../support/tenant-fixture.subscriber.js";
import { BranchAccessService } from "../../../../src/identity/branches/services/branch-access.service.js";
import { BranchDao } from "../../../../src/identity/branches/daos/branch.dao.js";
import { Branch } from "../../../../src/identity/branches/entities/branch.entity.js";
import { buildRepairNoteServices } from "../../../support/repair-note-service.js";
import { setupStaff } from "../../../support/staff.js";
// Mock compartido de Stripe (tests/support/stripe-client.mock.ts): con
// pool vmThreads el servicio queda ligado a la instancia del primer
// archivo que lo importa; si cada archivo usa su propia factoría, los
// demás afirman sobre otra instancia (0 llamadas) o sobre el cliente
// real ("Falta STRIPE_PRIVATE_KEY") solo en la suite completa.
vi.mock(
  "../../../../src/app_platform/billing/clients/stripe.client.js",
  async () => (await import("../../../support/stripe-client.mock.js")).stripeClientMock,
);
vi.mock("../../../../src/app_platform/billing/clients/wompi.client.js", async (importOriginal) =>
  (await import("../../../support/wompi-client.mock.js")).wompiClientModuleMock(importOriginal),
);
vi.mock(
  "../../../../src/identity/auth/clients/resend.client.js",
  async () => (await import("../../../support/resend-client.mock.js")).resendClientMock,
);

// Integration test contra Postgres real + el router real (no un controller
// falso) -- prueba el criterio de aceptacion de la Fase 1: un cajero no
// puede crear/editar/cancelar/eliminar una nota de reparacion NI POR API,
// aunque la pantalla ya le oculte el boton (ver skill tenant-isolation,
// "modulo" como limite de autorizacion).
describe("repair-note routes: permisos por rol (modulo Taller)", () => {
  let app: express.Express;
  const tenantId = `${Date.now()}4`;

  // Sucursal real y un usuario por rol (el personal asignado a ella): ver tests/support/staff.ts.
  let branchId = "";
  let tokens: Record<string, string> = {};
  let userIds: Record<string, string> = {};
  // Por la API solo viajan public_ids de usuario (JWT, body y respuestas).
  const tokenFor = (role: UserRole) => tokens[role];

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({
      branchPublicId: branchId,
      tokens,
      userPublicIds: userIds,
    } = await setupStaff(AppDataSource, tenantId, ["owner", "cashier", "technician"]));
    await ensureFixtureTenant(AppDataSource, tenantId);

    const localService = new LocalService(new LocalDao(AppDataSource.getRepository(Local)));
    const { notes: repairNoteService, payments: notePayments } = buildRepairNoteServices();
    // Solo se ejercita getEmployeeName (EmployeeService); el resto de la
    // fachada va vacío.
    const authService = new AuthService(
      {} as TenantRegistrationService,
      new (EmployeeService as new (...args: unknown[]) => EmployeeService)(
        new UserDao(AppDataSource.getRepository(User)),
      ),
      {} as SessionService,
      {} as EmailVerificationService,
    );
    const controller = new RepairNoteController(
      repairNoteService,
      localService,
      new PdfRendererService(),
      authService,
      new BranchAccessService(new BranchDao(AppDataSource.getRepository(Branch))),
      notePayments,
    );

    app = express();
    app.use(express.json());
    app.use("/repair-notes", createRepairNoteRouter(controller));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  const newNotePayload = () => ({
    localId: branchId,
    customerName: "Cliente de prueba",
    contactNumber: "5551234567",
    devices: [{ brand: "Marca", model: "Modelo", reportedFailure: "Falla de prueba" }],
    receivedAt: "2026-01-01",
  });

  it("a cashier receives equipment (creates and reads notes)", async () => {
    const cashierToken = tokenFor("cashier");

    const createRes = await request(app)
      .post("/repair-notes")
      .set("Authorization", `Bearer ${cashierToken}`)
      .send(newNotePayload());
    expect(createRes.status).toBe(201);

    const readRes = await request(app)
      .get("/repair-notes")
      .set("Authorization", `Bearer ${cashierToken}`);
    expect(readRes.status).toBe(200);
  });

  it("a technician's note is assigned to them, they edit it, and only the owner cancels", async () => {
    const technicianToken = tokenFor("technician");

    const createRes = await request(app)
      .post("/repair-notes")
      .set("Authorization", `Bearer ${technicianToken}`)
      .send({ ...newNotePayload(), assignedEmployeeId: userIds["owner"] });
    expect(createRes.status).toBe(201);
    expect(String(createRes.body.assignedEmployeeId)).toBe(userIds["technician"]);
    const noteId = createRes.body.id;

    const updateRes = await request(app)
      .patch(`/repair-notes/${noteId}`)
      .set("Authorization", `Bearer ${technicianToken}`)
      .send({ technicianNotes: "Diagnóstico actualizado", assignedEmployeeId: userIds["owner"] });
    expect(updateRes.status).toBe(200);
    expect(String(updateRes.body.assignedEmployeeId)).toBe(userIds["technician"]);

    const cancelRes = await request(app)
      .post(`/repair-notes/${noteId}/cancel`)
      .set("Authorization", `Bearer ${technicianToken}`);
    expect(cancelRes.status).toBe(403);

    const ownerCancel = await request(app)
      .post(`/repair-notes/${noteId}/cancel`)
      .set("Authorization", `Bearer ${tokenFor("owner")}`);
    expect(ownerCancel.status).toBe(200);
  });

  it("a technician never sees a note assigned to someone else", async () => {
    const technicianToken = tokenFor("technician");
    const foreign = await request(app)
      .post("/repair-notes")
      .set("Authorization", `Bearer ${tokenFor("owner")}`)
      .send(newNotePayload());
    expect(foreign.status).toBe(201);
    const foreignId = foreign.body.id;

    const list = await request(app)
      .get("/repair-notes")
      .set("Authorization", `Bearer ${technicianToken}`);
    expect(list.status).toBe(200);
    expect(list.body.map((note: { id: string }) => note.id)).not.toContain(foreignId);
    expect(
      list.body.every(
        (note: { assignedEmployeeId: string }) =>
          String(note.assignedEmployeeId) === userIds["technician"],
      ),
    ).toBe(true);

    const byId = await request(app)
      .get(`/repair-notes/${foreignId}`)
      .set("Authorization", `Bearer ${technicianToken}`);
    expect(byId.status).toBe(404);

    const update = await request(app)
      .patch(`/repair-notes/${foreignId}`)
      .set("Authorization", `Bearer ${technicianToken}`)
      .send({ technicianNotes: "No es mía" });
    expect(update.status).toBe(404);

    const items = await request(app)
      .get(`/repair-notes/${foreignId}/items`)
      .set("Authorization", `Bearer ${technicianToken}`);
    expect(items.body).toEqual([]);

    const deliver = await request(app)
      .post(`/repair-notes/${foreignId}/deliver`)
      .set("Authorization", `Bearer ${technicianToken}`)
      .send({ payments: [] });
    expect(deliver.status).toBe(404);
  });

  it("rejects a cashier updating or cancelling an existing note", async () => {
    const technicianToken = tokenFor("technician");
    const cashierToken = tokenFor("cashier");

    const createRes = await request(app)
      .post("/repair-notes")
      .set("Authorization", `Bearer ${technicianToken}`)
      .send(newNotePayload());
    const noteId = createRes.body.id;

    const updateRes = await request(app)
      .patch(`/repair-notes/${noteId}`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .send({ technicianNotes: "No debería poder" });
    expect(updateRes.status).toBe(403);

    const cancelRes = await request(app)
      .post(`/repair-notes/${noteId}/cancel`)
      .set("Authorization", `Bearer ${cashierToken}`);
    expect(cancelRes.status).toBe(403);

    const deleteRes = await request(app)
      .delete(`/repair-notes/${noteId}`)
      .set("Authorization", `Bearer ${cashierToken}`);
    expect(deleteRes.status).toBe(403);
  });

  // Regresión OWASP A1 (mass-assignment): tenantId/id/controlNumber/
  // publicRef en el body no mueven la nota a otro taller ni le cambian la
  // identidad; el DTO con whitelist los descarta y el PATCH legítimo pasa.
  it("un PATCH con tenantId ajeno no mueve la nota de taller", async () => {
    const ownerToken = tokenFor("owner");

    const createRes = await request(app)
      .post("/repair-notes")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ ...newNotePayload(), tenantId: "999999999", controlNumber: 999999 });
    expect(createRes.status).toBe(201);
    expect(createRes.body.controlNumber).not.toBe(999999);
    const noteId = createRes.body.id;
    const controlNumber = createRes.body.controlNumber;
    const publicRef = createRes.body.publicRef;

    const updateRes = await request(app)
      .patch(`/repair-notes/${noteId}`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({
        technicianNotes: "Diagnóstico",
        tenantId: "999999999",
        id: "999999999",
        publicId: "00000000-0000-4000-8000-000000000099",
        controlNumber: 999999,
        publicRef: "HACKEADO",
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.technicianNotes).toBe("Diagnóstico");
    expect(updateRes.body.controlNumber).toBe(controlNumber);
    expect(updateRes.body.publicRef).toBe(publicRef);

    const readRes = await request(app)
      .get(`/repair-notes/${noteId}`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(readRes.status).toBe(200);

    const rows = await AppDataSource.query(
      `SELECT tenant_id::text AS "tenantId" FROM repair_notes WHERE numero_control = $1 AND tenant_id = $2`,
      [controlNumber, tenantId],
    );
    expect(rows).toHaveLength(1);
  });

  it("rejects requests without a valid token", async () => {
    const res = await request(app).post("/repair-notes").send(newNotePayload());
    expect(res.status).toBe(401);
  });

  it("finds a note by its control number (escáner) and 404s on an unknown one", async () => {
    const ownerToken = tokenFor("owner");

    const createRes = await request(app)
      .post("/repair-notes")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send(newNotePayload());
    const controlNumber = createRes.body.controlNumber;

    const foundRes = await request(app)
      .get(`/repair-notes/by-control-number/${controlNumber}`)
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(foundRes.status).toBe(200);
    expect(foundRes.body.customerName).toBe(newNotePayload().customerName);

    const missingRes = await request(app)
      .get("/repair-notes/by-control-number/999999")
      .set("Authorization", `Bearer ${ownerToken}`);
    expect(missingRes.status).toBe(404);
  });
});
