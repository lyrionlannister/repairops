import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateBillingInbox1795700000046 implements MigrationInterface {
  name = "CreateBillingInbox1795700000046";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          CREATE TABLE "billing_inbox" (
            "message_id" uuid NOT NULL,
            "source" character varying(20) NOT NULL,
            "type" character varying(50) NOT NULL,
            "received_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT "CHK_billing_inbox_source" CHECK ("source" IN ('payments', 'invoicing', 'catalog')),
            CONSTRAINT "PK_billing_inbox" PRIMARY KEY ("message_id")
          )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
          DROP TABLE "billing_inbox"
        `);
  }
}
