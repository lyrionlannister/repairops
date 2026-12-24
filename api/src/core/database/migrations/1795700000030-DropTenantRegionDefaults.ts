import { MigrationInterface, QueryRunner } from "typeorm";

// La base desplegada tiene DEFAULT 'MX'/'stripe'/'MXN' puestos a mano mientras
// main no escribía estas columnas. Con la región resuelta en el registro, un
// default ocultaría un alta que olvidó indicar el país.
export class DropTenantRegionDefaults1795700000030 implements MigrationInterface {
  name = "DropTenantRegionDefaults1795700000030";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "tenants"
        ALTER COLUMN "country" DROP DEFAULT,
        ALTER COLUMN "billing_provider" DROP DEFAULT,
        ALTER COLUMN "currency" DROP DEFAULT
    `);
  }

  public async down(): Promise<void> {
    // Sin reversa: la migración que creó las columnas tampoco dejaba default.
  }
}
