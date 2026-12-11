import { MigrationInterface, QueryRunner } from "typeorm";

// Roles por tenant: `roles` + `role_permissions`, y `user_roles.role` (enum
// global) pasa a `user_roles.role_id` (FK al rol del propio tenant).
// La columna vieja `role` se conserva (nullable) en esta migración para
// poder revertir; se dropea en una migración posterior, una vez verificado
// el re-apuntado en producción.
const OWNER_PERMISSIONS = [
  "users.read",
  "users.manage",
  "roles.read",
  "roles.manage",
  "staff.list",
  "branches.read",
  "branches.manage",
  "local.manage",
  "settings.manage",
  "imports.run",
  "customers.read",
  "customers.read.own",
  "customers.write",
  "customers.delete",
  "customer-payments.register",
  "repair-notes.read",
  "repair-notes.read.own",
  "repair-notes.create",
  "repair-notes.create.own",
  "repair-notes.write",
  "repair-notes.write.own",
  "repair-notes.deliver",
  "repair-notes.deliver.own",
  "repair-notes.delete",
  "quotes.read",
  "quotes.read.own",
  "quotes.write",
  "quotes.write.own",
  "quotes.delete",
  "sales.read",
  "sales.create",
  "returns.create",
  "layaways.read",
  "layaways.write",
  "cash.read",
  "cash.operate",
  "cash.authorize-variance",
  "inventory.read",
  "inventory.lookup",
  "inventory.manage",
  "inventory.adjust",
  "inventory.count",
  "inventory.transfer",
  "suppliers.read",
  "suppliers.manage",
  "chats.read",
  "chats.read.own",
  "chats.reply",
  "chats.reply.own",
  "message-templates.read",
  "message-templates.manage",
  "notifications.own",
  "whatsapp.read",
  "whatsapp.manage",
  "dashboard.read",
  "dashboard.money",
  "reports.read",
  "billing.read",
  "billing.manage",
];

const CASHIER_PERMISSIONS = [
  "staff.list",
  "branches.read",
  "customers.read",
  "customers.write",
  "repair-notes.read",
  "repair-notes.create",
  "quotes.read",
  "quotes.write",
  "inventory.read",
  "suppliers.read",
  "chats.read",
  "chats.reply",
  "message-templates.read",
  "notifications.own",
  "dashboard.read",
  "customer-payments.register",
  "repair-notes.deliver",
  "sales.read",
  "sales.create",
  "returns.create",
  "layaways.read",
  "layaways.write",
  "cash.read",
  "cash.operate",
];

const TECHNICIAN_PERMISSIONS = [
  "branches.read",
  "customers.read.own",
  "repair-notes.read.own",
  "repair-notes.create.own",
  "repair-notes.write.own",
  "repair-notes.deliver.own",
  "quotes.read.own",
  "quotes.write.own",
  "inventory.lookup",
  "chats.read.own",
  "chats.reply.own",
  "message-templates.read",
  "notifications.own",
];

const EMPLOYEE_PERMISSIONS = [
  "staff.list",
  "branches.read",
  "customers.read",
  "customers.write",
  "repair-notes.read",
  "repair-notes.create",
  "quotes.read",
  "quotes.write",
  "inventory.read",
  "suppliers.read",
  "chats.read",
  "chats.reply",
  "message-templates.read",
  "notifications.own",
  "dashboard.read",
];

export class CreateTenantRoles1795600000031 implements MigrationInterface {
  name = "CreateTenantRoles1795600000031";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "roles" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuid_generate_v4(),
            "tenant_id" bigint NOT NULL,
            "nombre" character varying(60) NOT NULL,
            "slug" character varying(60) NOT NULL,
            "descripcion" character varying(255),
            "es_sistema" boolean NOT NULL DEFAULT false,
            "clave_sistema" character varying(20),
            "creado_por" bigint,
            "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
            "fecha_actualizacion" TIMESTAMP,
            CONSTRAINT "UQ_roles_public_id" UNIQUE ("public_id"),
            CONSTRAINT "PK_roles" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_roles_tenant_slug" ON "roles" ("tenant_id", "slug")
        `);
    await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_roles_tenant_clave_sistema" ON "roles" ("tenant_id", "clave_sistema")
          WHERE "clave_sistema" IS NOT NULL
        `);
    await queryRunner.query(`
          CREATE INDEX "IDX_roles_tenant" ON "roles" ("tenant_id")
        `);
    await queryRunner.query(`
          ALTER TABLE "roles"
          ADD CONSTRAINT "FK_roles_tenant" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
          ALTER TABLE "roles"
          ADD CONSTRAINT "FK_roles_creado_por" FOREIGN KEY ("creado_por") REFERENCES "usuarios" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
        `);

    await queryRunner.query(`
          CREATE TABLE "role_permissions" (
            "id" BIGSERIAL NOT NULL,
            "public_id" uuid NOT NULL DEFAULT uuid_generate_v4(),
            "role_id" bigint NOT NULL,
            "permission" character varying(60) NOT NULL,
            "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(),
            CONSTRAINT "UQ_role_permissions_public_id" UNIQUE ("public_id"),
            CONSTRAINT "PK_role_permissions" PRIMARY KEY ("id")
          )
        `);
    await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_role_permissions_role_permission" ON "role_permissions" ("role_id", "permission")
        `);
    await queryRunner.query(`
          CREATE INDEX "IDX_role_permissions_role" ON "role_permissions" ("role_id")
        `);
    await queryRunner.query(`
          ALTER TABLE "role_permissions"
          ADD CONSTRAINT "FK_role_permissions_role" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);

    // Límite de roles por plan, parametrizable (null = ilimitado, valor por
    // defecto para todos los planes hasta que se ajuste).
    await queryRunner.query(`
          ALTER TABLE "plans" ADD COLUMN "max_roles" integer
        `);
    await queryRunner.query(`
          ALTER TABLE "plans" DROP CONSTRAINT "CHK_plans_limits"
        `);
    await queryRunner.query(`
          ALTER TABLE "plans" ADD CONSTRAINT "CHK_plans_limits" CHECK (
            ("max_users" IS NULL OR "max_users" > 0)
            AND ("max_branches" IS NULL OR "max_branches" > 0)
            AND ("max_roles" IS NULL OR "max_roles" > 0)
          )
        `);

    // Siembra los 4 roles del sistema en cada tenant con los permisos exactos
    // del mapa en código (api/src/identity/authz/permissions.ts): el día del
    // lanzamiento nadie cambia de permisos.
    await queryRunner.query(`
          INSERT INTO "roles" ("tenant_id", "nombre", "slug", "descripcion", "es_sistema", "clave_sistema")
          SELECT t."id", seed."nombre", seed."slug", seed."descripcion", true, seed."clave_sistema"
          FROM "tenants" t
          CROSS JOIN (VALUES
            ('owner', 'Administrador', 'owner', 'Acceso total al taller'),
            ('cashier', 'Cajero', 'cashier', 'Cobra, vende y opera la caja'),
            ('technician', 'Técnico', 'technician', 'Trabaja solo las notas asignadas'),
            ('employee', 'Recepción', 'employee', 'Atiende clientes y recibe equipos')
          ) AS seed ("clave_sistema", "nombre", "slug", "descripcion")
        `);
    const seedPermissions = async (systemKey: string, permissions: readonly string[]) => {
      await queryRunner.query(
        `
          INSERT INTO "role_permissions" ("role_id", "permission")
          SELECT r."id", unnest($1::text[])
          FROM "roles" r
          WHERE r."clave_sistema" = $2
        `,
        [permissions, systemKey],
      );
    };
    await seedPermissions("owner", OWNER_PERMISSIONS);
    await seedPermissions("cashier", CASHIER_PERMISSIONS);
    await seedPermissions("technician", TECHNICIAN_PERMISSIONS);
    await seedPermissions("employee", EMPLOYEE_PERMISSIONS);

    // Re-apunta cada asignación al rol del sistema equivalente de su propio
    // tenant. La columna vieja queda (nullable) para poder revertir.
    await queryRunner.query(`
          ALTER TABLE "user_roles" ADD COLUMN "role_id" bigint
        `);
    await queryRunner.query(`
          UPDATE "user_roles" ur
          SET "role_id" = r."id"
          FROM "roles" r
          WHERE r."tenant_id" = ur."tenant_id"
            AND r."clave_sistema" = ur."role"::text
        `);
    await queryRunner.query(`
          ALTER TABLE "user_roles" ALTER COLUMN "role_id" SET NOT NULL
        `);
    await queryRunner.query(`
          ALTER TABLE "user_roles"
          ADD CONSTRAINT "FK_user_roles_role" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
          DROP INDEX "public"."UQ_user_roles_user_role"
        `);
    await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_user_roles_user_role_id" ON "user_roles" ("user_id", "role_id")
        `);
    await queryRunner.query(`
          ALTER TABLE "user_roles" ALTER COLUMN "role" DROP NOT NULL
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "user_roles" ALTER COLUMN "role" SET NOT NULL
        `);
    await queryRunner.query(`
          DROP INDEX "public"."UQ_user_roles_user_role_id"
        `);
    await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_user_roles_user_role" ON "user_roles" ("user_id", "role")
        `);
    await queryRunner.query(`
          ALTER TABLE "user_roles" DROP CONSTRAINT "FK_user_roles_role"
        `);
    await queryRunner.query(`
          ALTER TABLE "user_roles" DROP COLUMN "role_id"
        `);
    await queryRunner.query(`
          ALTER TABLE "plans" DROP CONSTRAINT "CHK_plans_limits"
        `);
    await queryRunner.query(`
          ALTER TABLE "plans" ADD CONSTRAINT "CHK_plans_limits" CHECK (
            ("max_users" IS NULL OR "max_users" > 0)
            AND ("max_branches" IS NULL OR "max_branches" > 0)
          )
        `);
    await queryRunner.query(`
          ALTER TABLE "plans" DROP COLUMN "max_roles"
        `);
    await queryRunner.query(`
          DROP TABLE "role_permissions"
        `);
    await queryRunner.query(`
          DROP TABLE "roles"
        `);
  }
}
