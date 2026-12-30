import { Check, Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

export const INBOX_SOURCES = ["payments", "invoicing", "catalog"] as const;
export type InboxSource = (typeof INBOX_SOURCES)[number];

/** Mensajes ya recibidos: el identificador impide procesar dos veces el mismo. */
@Entity("billing_inbox")
@Check("CHK_billing_inbox_source", `"source" IN ('payments', 'invoicing', 'catalog')`)
export class BillingInbox {
  @PrimaryColumn({
    type: "uuid",
    name: "message_id",
    primaryKeyConstraintName: "PK_billing_inbox",
  })
  messageId!: string;

  @Column({ type: "varchar", length: 20, name: "source" })
  source!: InboxSource;

  @Column({ type: "varchar", length: 50, name: "type" })
  type!: string;

  @CreateDateColumn({
    type: "timestamptz",
    name: "received_at",
    default: () => "CURRENT_TIMESTAMP",
  })
  receivedAt!: Date;
}
