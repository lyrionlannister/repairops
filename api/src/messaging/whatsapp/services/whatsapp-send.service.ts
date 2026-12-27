import { logger } from "../../../core/logging/logger.js";
import { randomUUID } from "node:crypto";
import { singleton } from "tsyringe";
import { QueryFailedError } from "typeorm";
import { WhatsappOutboundMessageDao } from "../daos/whatsapp-outbound-message.dao.js";
import { WhatsappTemplateStatusDao } from "../daos/whatsapp-template-status.dao.js";
import { WhatsappTemplateMediaService } from "./whatsapp-template-media.service.js";
import { WhatsappTemplateCatalogEntry } from "../entities/whatsapp-template-catalog-entry.entity.js";
import { buildTemplateMessageComponents } from "../utils/template-message.js";
import type { WhatsappChannel } from "../types/whatsapp-channel.types.js";
import { WhatsappQuotaService } from "./whatsapp-quota.service.js";
import { WhatsappOutboundMessage } from "../entities/whatsapp-outbound-message.entity.js";
import { sendTemplateMessage, sendTextMessage } from "../clients/graph-messages.client.js";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

// El texto libre no tiene entrada en el catálogo de plantillas, pero la
// entidad exige `catalogKey` (no nullable, sin migración que lo cambie):
// se registra con este centinela para que la fila exista igual que la de
// una plantilla y `countSentSince` (status='sent') la cuente en la cuota.
// El cuerpo ya queda guardado en `chat_messages`, así que `variables` va vacío.
const FREE_TEXT_CATALOG_KEY = "free_text";

// Distinta de un error de Meta/red (esas quedan en el log de la nota o se
// devuelven como 500) -- el caller HTTP (ChatsController.sendMessage) la
// reconoce para responder 409 en vez de 500: no es una falla, es una regla
// de negocio de la ventana de 24h.
export class WhatsappWindowClosedError extends Error {
  constructor() {
    super("Fuera de la ventana de 24h: no se puede enviar texto libre a este contacto");
  }
}

@singleton()
export class WhatsappSendService {
  constructor(
    private whatsappOutboundMessageDao: WhatsappOutboundMessageDao,
    private whatsappTemplateStatusDao: WhatsappTemplateStatusDao,
    private whatsappTemplateMediaService: WhatsappTemplateMediaService,
    private whatsappQuotaService: WhatsappQuotaService,
  ) {}

  // Idempotente por `idempotencyKey`: la fila se reserva antes de llamar a Meta, así una
  // misma causa disparada dos veces (incluso a la vez) nunca manda el mensaje dos veces. Sin
  // plantilla queda `blocked_catalog_missing`; si no está APPROVED en la WABA del canal,
  // `blocked_not_approved`. Solo lanza si se agotó la cuota.
  async sendTemplate(
    channel: WhatsappChannel,
    entry: WhatsappTemplateCatalogEntry | null,
    catalogKey: string,
    to: string,
    variables: Record<string, string>,
    idempotencyKey: string,
  ): Promise<WhatsappOutboundMessage> {
    const existing = await this.whatsappOutboundMessageDao.findByIdempotencyKey(idempotencyKey);
    if (existing) return existing;

    const templateStatus = entry
      ? await this.whatsappTemplateStatusDao.findForEntry(channel.credentials.wabaId, entry.id)
      : null;
    const status = !entry
      ? "blocked_catalog_missing"
      : templateStatus?.status !== "APPROVED"
        ? "blocked_not_approved"
        : "sending";
    if (status === "sending") await this.whatsappQuotaService.assertCanSend();

    const reserved = await this.whatsappOutboundMessageDao.reserve({
      accountId: channel.account.id,
      catalogKey,
      to,
      variables,
      idempotencyKey,
      status,
      metaMessageId: null,
      errorMessage: null,
    });
    if (!reserved) return this.alreadyReserved(idempotencyKey);
    if (!entry || status !== "sending") return reserved;

    const { credentials } = channel;
    try {
      const headerMediaId = await this.whatsappTemplateMediaService.mediaIdForSend(entry.headerValue, credentials);
      const components = buildTemplateMessageComponents(entry, variables, entry.headerValue, headerMediaId);
      const result = await sendTemplateMessage(credentials.phoneNumberId, credentials.accessToken, to, entry, components);
      return this.finish(reserved, { status: "sent", metaMessageId: result.messages?.[0]?.id ?? null });
    } catch (error) {
      return this.finish(reserved, {
        status: "failed",
        errorMessage: error instanceof Error ? error.message : "Error desconocido al enviar",
      });
    }
  }

  private async alreadyReserved(idempotencyKey: string): Promise<WhatsappOutboundMessage> {
    const row = await this.whatsappOutboundMessageDao.findByIdempotencyKey(idempotencyKey);
    if (!row) throw new Error("No se pudo reservar el envío de la plantilla");
    return row;
  }

  private async finish(
    reserved: WhatsappOutboundMessage,
    changes: Partial<WhatsappOutboundMessage>,
  ): Promise<WhatsappOutboundMessage> {
    return (await this.whatsappOutboundMessageDao.update(reserved.id, changes)) ?? Object.assign(reserved, changes);
  }

  // Gate de ventana de 24h desde el ultimo mensaje entrante del contacto --
  // si ya se cerro, rechaza SIN llamar a Meta (que respondería el mismo
  // error, pero explicito en nuestro log en vez de depender de su respuesta).
  // Solo una plantilla aprobada (sendTemplate) podria reabrir contacto; eso
  // no esta en alcance de este checkpoint para el flujo de chat.
  //
  // Igual que sendTemplate, cada intento deja su fila en
  // `whatsapp_outbound_messages`: `sent` si Meta aceptó el envío (así
  // `countSentSince` lo descuenta de la cuota) y `failed` si falló -- el
  // error original se sigue propagando al caller, como antes.
  async sendFreeText(
    channel: WhatsappChannel,
    to: string,
    body: string,
    lastInboundAt: Date | null,
  ): Promise<string | null> {
    if (!lastInboundAt || Date.now() - lastInboundAt.getTime() > TWENTY_FOUR_HOURS_MS) {
      throw new WhatsappWindowClosedError();
    }
    await this.whatsappQuotaService.assertCanSend();
    const { account, credentials } = channel;
    try {
      const result = await sendTextMessage(credentials.phoneNumberId, credentials.accessToken, to, body);
      await this.whatsappOutboundMessageDao.create({
        accountId: account.id,
        catalogKey: FREE_TEXT_CATALOG_KEY,
        to,
        variables: {},
        idempotencyKey: `free-text:${randomUUID()}`,
        status: "sent",
        metaMessageId: result.messages?.[0]?.id ?? null,
        errorMessage: null,
      });
      return result.messages?.[0]?.id ?? null;
    } catch (error) {
      try {
        await this.whatsappOutboundMessageDao.create({
          accountId: account.id,
          catalogKey: FREE_TEXT_CATALOG_KEY,
          to,
          variables: {},
          idempotencyKey: `free-text:${randomUUID()}`,
          status: "failed",
          metaMessageId: null,
          errorMessage: error instanceof Error ? error.message : "Error desconocido al enviar",
        });
      } catch (recordError) {
        logger.error("No se pudo registrar el envío fallido de texto libre", recordError);
      }
      throw error;
    }
  }

  // Para respuestas dentro de un job que se reintenta: a diferencia de
  // sendFreeText (que genera una idempotencyKey nueva en cada llamada a
  // propósito, para el envío manual), aquí el caller pasa la suya y la fila en
  // `whatsapp_outbound_messages` es la marca de "ya se mandó" -- durable en
  // Postgres, se revisa ANTES de llamar a Meta. Un reintento del job (ej. por
  // una falla posterior al registrar el mensaje en chat_messages) encuentra la
  // fila ya creada y nunca vuelve a mandar el texto real.
  async sendFreeTextOnce(
    idempotencyKey: string,
    channel: WhatsappChannel,
    to: string,
    body: string,
    lastInboundAt: Date | null,
  ): Promise<string | null> {
    const existing = await this.whatsappOutboundMessageDao.findByIdempotencyKey(idempotencyKey);
    if (existing) return existing.metaMessageId;

    if (!lastInboundAt || Date.now() - lastInboundAt.getTime() > TWENTY_FOUR_HOURS_MS) {
      throw new WhatsappWindowClosedError();
    }
    await this.whatsappQuotaService.assertCanSend();
    const { account, credentials } = channel;

    try {
      const result = await sendTextMessage(credentials.phoneNumberId, credentials.accessToken, to, body);
      const created = await this.whatsappOutboundMessageDao.create({
        accountId: account.id,
        catalogKey: FREE_TEXT_CATALOG_KEY,
        to,
        variables: {},
        idempotencyKey,
        status: "sent",
        metaMessageId: result.messages?.[0]?.id ?? null,
        errorMessage: null,
      });
      return created.metaMessageId;
    } catch (error) {
      // Dos ejecuciones concurrentes del mismo job (muy raro con
      // concurrency:1, pero no imposible con mas de un worker) alcanzaron a
      // mandar el texto real antes de que ninguna guardara la fila: la que
      // pierde la carrera al insertar no reenvia, solo recupera lo que la
      // otra ya registró.
      if (error instanceof QueryFailedError && (error as { code?: string }).code === "23505") {
        const raced = await this.whatsappOutboundMessageDao.findByIdempotencyKey(idempotencyKey);
        if (raced) return raced.metaMessageId;
      }
      // Nunca bajo `idempotencyKey`: esa es la llave que un reintento revisa
      // para no reenviar. Una fila "failed" ahí dejaría un fallo transitorio
      // (ej. Meta caído un instante) marcado como resuelto para siempre, y el
      // reintento nunca volvería a mandar el texto real.
      await this.whatsappOutboundMessageDao
        .create({
          accountId: account.id,
          catalogKey: FREE_TEXT_CATALOG_KEY,
          to,
          variables: {},
          idempotencyKey: `${idempotencyKey}:failed:${randomUUID()}`,
          status: "failed",
          metaMessageId: null,
          errorMessage: error instanceof Error ? error.message : "Error desconocido al enviar",
        })
        .catch((recordError) => {
          logger.error("No se pudo registrar el envío fallido de texto libre", recordError);
        });
      throw error;
    }
  }
}
