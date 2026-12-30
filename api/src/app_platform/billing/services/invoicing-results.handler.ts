import { singleton } from "tsyringe";
import { runInTransaction } from "../../../core/database/transaction-context.js";
import { logger } from "../../../core/logging/logger.js";
import { runWithTenant } from "../../../core/tenancy/tenant-context.js";
import { BillingChargeDao } from "../daos/billing-charge.dao.js";
import { BillingInboxDao } from "../daos/billing-inbox.dao.js";
import { BillingOutboxDao } from "../daos/billing-outbox.dao.js";
import type { BillingCharge } from "../entities/billing-charge.entity.js";
import type { InboundMessage } from "../messaging/messaging.types.js";
import {
  parseDocument,
  parseInvalidInvoice,
  parseRequestId,
} from "../messaging/invoicing-results.parsers.js";
import { InvalidResultError } from "../messaging/payment-results.parsers.js";

/** `chargeId` con el número de intento desde el segundo. */
const INVOICE_KEY =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?::(\d{1,9}))?$/i;

/**
 * Rechazos de una solicitud que se corrigen con el perfil fiscal. Los demás no admiten otra
 * clave: el servicio podría tener ya la factura y se emitiría dos veces.
 */
const RETRYABLE_CODES = new Set(["INVALID_REQUEST", "INVALID_FISCAL_DATA"]);

/** Aplica a los cobros lo que responde e informa el servicio de facturación. */
@singleton()
export class InvoicingResultsHandler {
  constructor(
    private inbox: BillingInboxDao,
    private outbox: BillingOutboxDao,
    private charges: BillingChargeDao,
  ) {}

  /**
   * Todo el efecto de un mensaje va en una transacción junto con su marca de recibido. Un tipo
   * desconocido se ignora, igual que un documento que no es una factura.
   *
   * @throws {InvalidResultError} Si el contenido no cumple el contrato.
   */
  async handle(message: InboundMessage): Promise<void> {
    try {
      await runInTransaction(async () => {
        if (!(await this.inbox.claim(message.messageId, "invoicing", message.type))) return;
        await this.dispatch(message);
      });
    } catch (error) {
      if (error instanceof InvalidResultError) {
        logger.error("Resultado de facturación sin aplicar", {
          messageId: message.messageId,
          type: message.type,
          field: error.field,
        });
      }
      throw error;
    }
  }

  private async dispatch(message: InboundMessage): Promise<void> {
    switch (message.type) {
      case "request.registered":
        return this.outbox.resolveAcrossTenants("invoicing", parseRequestId(message.data), {
          status: "sent",
        });
      case "request.invalid":
        return this.invalid(message);
      case "document.accepted":
      case "document.rejected":
        return this.document(message);
      default:
        logger.debug("Resultado de facturación ignorado", { type: message.type });
    }
  }

  /**
   * La clave puede venir nula; entonces sale del mensaje enviado que se cita. Con un código no
   * reintentable el cobro sigue `requested`, para conciliarlo a mano.
   */
  private async invalid(message: InboundMessage): Promise<void> {
    const { requestId, idempotencyKey, code } = parseInvalidInvoice(message.data);
    let key = idempotencyKey;
    if (requestId) {
      key ??= (await this.outbox.findByMessageIdAcrossTenants(requestId))?.idempotencyKey ?? null;
      await this.outbox.resolveAcrossTenants("invoicing", requestId, { status: "failed", code });
    }
    const { messageId } = message;
    if (!key) {
      logger.warn("No se pudo identificar el cobro de una solicitud rechazada", {
        messageId,
        requestId,
        code,
      });
      return;
    }
    const context = {
      messageId,
      chargeId: INVOICE_KEY.exec(key)?.[1],
      idempotencyKey: key,
      code,
    };
    if (!RETRYABLE_CODES.has(code)) {
      logger.error("Facturación rechazó la factura sin reintento, conciliar a mano", context);
      return;
    }
    logger.error("Facturación rechazó una solicitud", context);
    await this.settle(message, key, { invoiceStatus: "rejected" });
  }

  private async document(message: InboundMessage): Promise<void> {
    const document = parseDocument(message.data);
    if (document.documentType !== "invoice") return;
    await this.settle(
      message,
      document.idempotencyKey,
      message.type === "document.accepted"
        ? { invoiceStatus: "accepted", documentId: document.documentId }
        : { invoiceStatus: "rejected" },
    );
  }

  /**
   * Guarda el desenlace en el cobro de la clave. Solo cuenta el intento vigente, y una factura
   * aceptada no cambia.
   */
  private async settle(
    { messageId, type }: InboundMessage,
    idempotencyKey: string | null,
    outcome: Pick<Partial<BillingCharge>, "invoiceStatus" | "documentId">,
  ): Promise<void> {
    const [, chargeId, attempt = "1"] = INVOICE_KEY.exec(idempotencyKey ?? "") ?? [];
    const found = chargeId ? await this.charges.findByChargeIdAcrossTenants(chargeId) : null;
    if (!found) {
      logger.warn("Resultado de un cobro desconocido, se descarta", { messageId, type });
      return;
    }
    await runWithTenant(found.tenantId, async () => {
      const charge = await this.charges.lock(found.chargeId);
      if (!charge || charge.invoiceStatus === "accepted") return;
      if (Number(attempt) !== charge.invoiceAttempt) {
        logger.warn("Resultado de un intento de facturación anterior, se descarta", {
          messageId,
          type,
          chargeId,
        });
        return;
      }
      await this.charges.update(charge.id, outcome);
    });
  }
}
