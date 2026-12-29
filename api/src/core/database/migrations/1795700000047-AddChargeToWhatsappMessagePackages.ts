import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Los paquetes acreditados por el servicio de pagos no traen datos de Stripe. Revertir exige
 * que no exista ninguno.
 */
export class AddChargeToWhatsappMessagePackages1795700000047 implements MigrationInterface {
  name = "AddChargeToWhatsappMessagePackages1795700000047";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          ALTER TABLE "whatsapp_message_packages" ADD "charge_id" uuid
        `);
    await queryRunner.query(`
          ALTER TABLE "whatsapp_message_packages" ALTER COLUMN "stripe_checkout_session_id" DROP NOT NULL
        `);
    await queryRunner.query(`
          ALTER TABLE "whatsapp_message_packages" ALTER COLUMN "stripe_price_key" DROP NOT NULL
        `);
    await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_whatsapp_message_packages_charge" ON "whatsapp_message_packages" ("charge_id")
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          DROP INDEX "public"."UQ_whatsapp_message_packages_charge"
        `);
    await queryRunner.query(`
          ALTER TABLE "whatsapp_message_packages" ALTER COLUMN "stripe_price_key" SET NOT NULL
        `);
    await queryRunner.query(`
          ALTER TABLE "whatsapp_message_packages" ALTER COLUMN "stripe_checkout_session_id" SET NOT NULL
        `);
    await queryRunner.query(`
          ALTER TABLE "whatsapp_message_packages" DROP COLUMN "charge_id"
        `);
  }
}
