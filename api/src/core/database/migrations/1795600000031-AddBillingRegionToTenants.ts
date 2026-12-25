import { MigrationInterface, QueryRunner } from "typeorm";

// Los tenants que ya existen se registraron todos en México con Stripe: el
// backfill los deja como MX/stripe/MXN. El DEFAULT solo vive durante el ADD
// COLUMN; después se quita para que todo tenant nuevo declare su región.
export class AddBillingRegionToTenants1795600000031 implements MigrationInterface {
  name = "AddBillingRegionToTenants1795600000031";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."tenant_country" AS ENUM('MX', 'CO')`);
    await queryRunner.query(
      `CREATE TYPE "public"."tenant_billing_provider" AS ENUM('stripe', 'wompi')`,
    );
    await queryRunner.query(`CREATE TYPE "public"."tenant_currency" AS ENUM('MXN', 'COP')`);
    await queryRunner.query(`
      ALTER TABLE "tenants"
        ADD "country" "public"."tenant_country" NOT NULL DEFAULT 'MX',
        ADD "billing_provider" "public"."tenant_billing_provider" NOT NULL DEFAULT 'stripe',
        ADD "currency" "public"."tenant_currency" NOT NULL DEFAULT 'MXN'
    `);
    await queryRunner.query(`
      ALTER TABLE "tenants"
        ALTER COLUMN "country" DROP DEFAULT,
        ALTER COLUMN "billing_provider" DROP DEFAULT,
        ALTER COLUMN "currency" DROP DEFAULT
    `);
    await queryRunner.query(`
      ALTER TABLE "tenants" ADD CONSTRAINT "CHK_tenants_billing_region" CHECK (("country" = 'MX' AND "billing_provider" = 'stripe' AND "currency" = 'MXN') OR ("country" = 'CO' AND "billing_provider" = 'wompi' AND "currency" = 'COP'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tenants" DROP CONSTRAINT "CHK_tenants_billing_region"`);
    await queryRunner.query(`
      ALTER TABLE "tenants"
        DROP COLUMN "currency",
        DROP COLUMN "billing_provider",
        DROP COLUMN "country"
    `);
    await queryRunner.query(`DROP TYPE "public"."tenant_currency"`);
    await queryRunner.query(`DROP TYPE "public"."tenant_billing_provider"`);
    await queryRunner.query(`DROP TYPE "public"."tenant_country"`);
  }
}
