import type { IncomingWhatsappMessage } from "../services/whatsapp-webhook.service.js";
import type { MetaWebhookMediaType, MetaWebhookPayload } from "../types/meta-webhook.types.js";
import type { WhatsappMetaPricingCategory } from "../entities/whatsapp-meta-pricing.entity.js";

export interface WhatsappStatusUpdate {
  messageId: string;
  category: WhatsappMetaPricingCategory | null;
  billable: boolean;
}

const PRICING_CATEGORIES: readonly string[] = [
  "marketing",
  "utility",
  "authentication",
  "service",
] satisfies WhatsappMetaPricingCategory[];

const isPricingCategory = (value: string | undefined): value is WhatsappMetaPricingCategory =>
  value !== undefined && PRICING_CATEGORIES.includes(value);

// El mismo payload de Meta trae tanto mensajes nuevos (value.messages) como
// actualizaciones de estado de entrega (value.statuses) bajo el mismo
// "field": "messages" -- esta funcion solo extrae mensajes entrantes, cualquier
// otra cosa (status, reacciones, etc.) se ignora sin error, Meta no reintenta
// por eso. Se extraen texto, imagen, audio, video, documento, sticker y ubicacion.
const MEDIA_TYPES: readonly string[] = [
  "image",
  "audio",
  "video",
  "document",
  "sticker",
] satisfies MetaWebhookMediaType[];

const isMediaType = (type: string | undefined): type is MetaWebhookMediaType =>
  type !== undefined && MEDIA_TYPES.includes(type);

export function extractIncomingMessages(payload: unknown): IncomingWhatsappMessage[] {
  const messages: IncomingWhatsappMessage[] = [];
  const entries = (payload as MetaWebhookPayload | null)?.entry;
  if (!Array.isArray(entries)) return messages;

  for (const entry of entries) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      if (!value?.messages) continue;

      const phoneNumberId = value.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      for (const raw of value.messages) {
        if (!raw?.from) continue;
        const contact = value.contacts?.find((c) => c.wa_id === raw.from);
        const common = {
          phoneNumberId,
          from: raw.from,
          messageId: raw.id,
          contactName: contact?.profile?.name,
        };

        if (raw.type === "text") {
          if (raw.text?.body)
            messages.push({ ...common, body: raw.text.body, messageType: "text" });
          continue;
        }
        if (isMediaType(raw.type)) {
          const media = raw[raw.type];
          if (!media?.id) continue;
          messages.push({
            ...common,
            body: media.caption ?? "",
            messageType: raw.type,
            media: { id: media.id, mimeType: media.mime_type, sha256: media.sha256 },
          });
          continue;
        }
        if (raw.type === "location") {
          const { latitude, longitude, name } = raw.location ?? {};
          if (typeof latitude !== "number" || typeof longitude !== "number") continue;
          messages.push({
            ...common,
            body: name ?? "",
            messageType: "location",
            location: { lat: latitude.toFixed(6), lng: longitude.toFixed(6) },
          });
        }
      }
    }
  }

  return messages;
}

// Hermana de extractIncomingMessages, pero para value.statuses -- antes se
// ignoraban por completo. Solo billable:true trae `pricing.category`
// (ver MetaWebhookStatusPricing); el resto no tiene costo que registrar.
export function extractStatusUpdates(payload: unknown): WhatsappStatusUpdate[] {
  const updates: WhatsappStatusUpdate[] = [];
  const entries = (payload as MetaWebhookPayload | null)?.entry;
  if (!Array.isArray(entries)) return updates;

  for (const entry of entries) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      if (!value?.statuses) continue;

      for (const raw of value.statuses) {
        if (!raw?.id) continue;
        const rawCategory = raw.pricing?.category;
        const category = isPricingCategory(rawCategory) ? rawCategory : null;
        updates.push({ messageId: raw.id, category, billable: raw.pricing?.billable ?? false });
      }
    }
  }

  return updates;
}

export type WhatsappTemplateEvent =
  | { kind: "status"; wabaId: string; metaTemplateId: string; event: string; reason: string | null }
  | { kind: "quality"; wabaId: string; metaTemplateId: string; qualityScore: string }
  | { kind: "category"; wabaId: string; metaTemplateId: string; category: string };

// Meta manda el cambio de estado y el de calidad bajo el mismo `field`
// (message_template_status_update); se distinguen por el contenido.
export function extractTemplateEvents(payload: unknown): WhatsappTemplateEvent[] {
  const events: WhatsappTemplateEvent[] = [];
  const entries = (payload as MetaWebhookPayload | null)?.entry;
  if (!Array.isArray(entries)) return events;

  for (const entry of entries) {
    const wabaId = entry?.id;
    if (typeof wabaId !== "string") continue;
    for (const change of entry.changes ?? []) {
      const value = change?.value;
      const id = value?.message_template_id;
      if (!value || (typeof id !== "number" && typeof id !== "string")) continue;
      const metaTemplateId = String(id);
      if (change.field === "template_category_update" && value.new_category) {
        events.push({ kind: "category", wabaId, metaTemplateId, category: value.new_category });
      } else if (change.field === "message_template_quality_update" || value.new_quality_score) {
        if (value.new_quality_score) {
          events.push({ kind: "quality", wabaId, metaTemplateId, qualityScore: value.new_quality_score });
        }
      } else if (change.field === "message_template_status_update" && value.event) {
        events.push({ kind: "status", wabaId, metaTemplateId, event: value.event, reason: value.reason ?? null });
      }
    }
  }
  return events;
}
