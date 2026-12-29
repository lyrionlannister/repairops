import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { BillingInbox, type InboxSource } from "../entities/billing-inbox.entity.js";

@singleton()
export class BillingInboxDao extends BaseDao<BillingInbox> {
  constructor(@inject(repositoryToken(BillingInbox)) repository: Repository<BillingInbox>) {
    super(repository);
  }

  /**
   * Marca un mensaje como recibido. Dentro de la transacción que lo procesa, un fallo
   * revierte la marca y el reintento vuelve a procesarlo.
   *
   * @returns `false` si el mensaje ya se había recibido.
   */
  async claim(messageId: string, source: InboxSource, type: string): Promise<boolean> {
    const inserted: unknown[] = await this.repository.query(
      `INSERT INTO "billing_inbox" ("message_id", "source", "type")
       VALUES ($1, $2, $3)
       ON CONFLICT ("message_id") DO NOTHING
       RETURNING "message_id"`,
      [messageId, source, type],
    );
    return inserted.length > 0;
  }
}
