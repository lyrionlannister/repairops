import { MigrationInterface, QueryRunner } from "typeorm";

const CHECKS: ReadonlyArray<readonly [table: string, column: string, values: readonly string[]]> = [
  ["cash_movements", "metodo", ["efectivo", "tarjeta", "transferencia"]],
  ["cash_movements", "tipo", ["income", "expense"]],
  ["cash_movements", "tipo_entidad_relacionada", ["repair_note", "quote", "sale", "return", "layaway", "customer_payment", "manual"]],
  ["cash_sessions", "estado", ["open", "closed"]],
  ["customer_payments", "metodo", ["efectivo", "tarjeta", "transferencia"]],
  ["inventory_counts", "estado", ["open", "closed"]],
  ["inventory_items", "tipo", ["accessory", "part", "device"]],
  ["inventory_movements", "tipo", ["in", "out", "adjustment"]],
  ["inventory_movements", "tipo_entidad_relacionada", ["sale", "repair_note", "return", "transfer", "count", "layaway", "manual"]],
  ["inventory_reservations", "estado", ["active", "released", "consumed"]],
  ["inventory_reservations", "tipo_entidad_relacionada", ["repair_note_item", "layaway_item"]],
  ["layaways", "estado", ["open", "completed", "cancelled", "expired"]],
  ["layaways", "metodo_anticipo", ["efectivo", "tarjeta", "transferencia"]],
  ["notifications", "tipo", ["conversation_transferred", "new_human_message"]],
  ["quotes", "estado", ["pending", "accepted", "rejected"]],
  ["returns", "metodo_reembolso", ["efectivo", "tarjeta", "transferencia"]],
  ["sale_items", "tipo_linea", ["inventory_item", "service_type"]],
  ["sale_payments", "metodo", ["efectivo", "tarjeta", "transferencia", "credito"]],
  ["sales", "origen", ["counter", "repair_note", "quote"]],
  ["stripe_invoice_payments", "billing_interval", ["month", "year"]],
  ["whatsapp_accounts", "status", ["connected", "disconnected"]],
  ["whatsapp_outbound_messages", "status", ["sending", "sent", "failed", "blocked_not_approved", "blocked_catalog_missing"]],
  ["repair_notes", "estado", ["received", "in_repair", "done", "delivered", "cancelled"]],
];

export class AddClosedValueChecks1795700000038 implements MigrationInterface {
  name = "AddClosedValueChecks1795700000038";

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column, values] of CHECKS) {
      const list = values.map((value) => `'${value}'`).join(", ");
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "CHK_${table}_${column}" CHECK ("${column}" IN (${list}))`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [table, column] of [...CHECKS].reverse()) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP CONSTRAINT "CHK_${table}_${column}"`);
    }
  }
}
