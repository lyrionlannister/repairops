import "reflect-metadata";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../src/core/config/data-source.js";
import { Role } from "../../../src/identity/authz/entities/role.entity.js";
import { RoleDao } from "../../../src/identity/authz/daos/role.dao.js";
import { RoleService } from "../../../src/identity/authz/services/role.service.js";
import { RolesController } from "../../../src/identity/authz/controllers/roles.controller.js";
import { createRolesRouter } from "../../../src/identity/authz/routes/roles.routes.js";
import { Subscription } from "../../../src/app_platform/billing/entities/subscription.entity.js";
import { SubscriptionDao } from "../../../src/app_platform/billing/daos/subscription.dao.js";
import { setupStaff } from "../../support/staff.js";
import { makeAuditLogStub, makeUserRoleDao } from "../../support/authz-deps.js";

// Integración contra Postgres real y el router real: la ruta traduce el publicId
// del rol a su id interno antes de llegar al servicio.
describe("roles routes: editar y borrar por publicId", () => {
  let app: express.Express;
  const tenantA = `${Date.now()}7`;
  const tenantB = `${Date.now()}8`;
  let ownerA = "";
  let ownerB = "";

  const createRole = async (name: string) => {
    const res = await request(app)
      .post("/roles")
      .set("Authorization", `Bearer ${ownerA}`)
      .send({ name, permissions: ["sales.read", "sales.create"] });
    expect(res.status).toBe(201);
    return res.body as { publicId: string };
  };

  beforeAll(async () => {
    await AppDataSource.initialize();
    ({
      tokens: { owner: ownerA },
    } = await setupStaff(AppDataSource, tenantA, ["owner"]));
    ({
      tokens: { owner: ownerB },
    } = await setupStaff(AppDataSource, tenantB, ["owner"]));

    const service = new RoleService(
      new RoleDao(AppDataSource.getRepository(Role)),
      makeUserRoleDao(),
      new SubscriptionDao(AppDataSource.getRepository(Subscription)),
      makeAuditLogStub(),
    );
    app = express();
    app.use(express.json());
    app.use("/roles", createRolesRouter(new RolesController(service)));
  });

  afterAll(async () => {
    await AppDataSource.destroy();
  });

  it("PATCH actualiza nombre y permisos del rol", async () => {
    const role = await createRole("Vendedor");

    const res = await request(app)
      .patch(`/roles/${role.publicId}`)
      .set("Authorization", `Bearer ${ownerA}`)
      .send({ name: "Vendedor mostrador", description: null, permissions: ["sales.read"] });

    expect(res.status).toBe(200);
    expect(res.body.publicId).toBe(role.publicId);
    expect(res.body.name).toBe("Vendedor mostrador");
    expect(res.body.permissions).toEqual(["sales.read"]);
  });

  it("DELETE borra un rol sin usuarios", async () => {
    const role = await createRole("Temporal");

    const res = await request(app)
      .delete(`/roles/${role.publicId}`)
      .set("Authorization", `Bearer ${ownerA}`);
    expect(res.status).toBe(200);

    const list = await request(app).get("/roles").set("Authorization", `Bearer ${ownerA}`);
    expect((list.body as Array<{ publicId: string }>).some((r) => r.publicId === role.publicId)).toBe(false);
  });

  it("otro tenant no puede editar ni borrar el rol (404)", async () => {
    const role = await createRole("Ajeno");

    const patch = await request(app)
      .patch(`/roles/${role.publicId}`)
      .set("Authorization", `Bearer ${ownerB}`)
      .send({ name: "Robado" });
    expect(patch.status).toBe(404);

    const del = await request(app)
      .delete(`/roles/${role.publicId}`)
      .set("Authorization", `Bearer ${ownerB}`);
    expect(del.status).toBe(404);
  });
});
