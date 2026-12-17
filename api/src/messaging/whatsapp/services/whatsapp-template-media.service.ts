import { randomUUID } from "node:crypto";
import { inject, singleton } from "tsyringe";
import { MEDIA_STORAGE, type MediaStorage } from "../../chats/storage/media-storage.js";
import { uploadMessageMedia, uploadTemplateSample } from "../clients/graph-media.client.js";
import { WhatsappTemplateAppIdMissingError, WhatsappTemplateInvalidError } from "../errors/whatsapp-template.errors.js";
import { headerFormatOfMime } from "../utils/template-components.js";
import type { WhatsappCredentials } from "../types/whatsapp-credentials.types.js";
import type { TemplateHeaderValue } from "../types/whatsapp-template.types.js";

export const MAX_TEMPLATE_HEADER_BYTES = 16 * 1024 * 1024;

export interface TemplateHeaderFile {
  body: Buffer;
  mimeType: string;
  fileName: string;
}

export interface PreparedTemplateHeader {
  headerHandle: string;
  headerValue: Extract<TemplateHeaderValue, { kind: "media" }>;
}

export const templateMediaPrefix = (scope: string): string => `whatsapp-templates/${scope}/`;

// El archivo se guarda una vez y se usa dos veces: como ejemplo para que Meta
// revise la plantilla (handle de Resumable Upload) y en cada envío (se sube
// como media del número, porque Meta no acepta un archivo privado por link).
@singleton()
export class WhatsappTemplateMediaService {
  constructor(@inject(MEDIA_STORAGE) private storage: MediaStorage) {}

  async prepare(scope: string, credentials: WhatsappCredentials, file: TemplateHeaderFile): Promise<PreparedTemplateHeader> {
    if (!headerFormatOfMime(file.mimeType)) {
      throw new WhatsappTemplateInvalidError(["Formato no admitido: usa JPG, PNG, MP4, 3GP o PDF"]);
    }
    if (file.body.length === 0 || file.body.length > MAX_TEMPLATE_HEADER_BYTES) {
      throw new WhatsappTemplateInvalidError(["El archivo debe pesar menos de 16 MB"]);
    }
    if (!credentials.appId) throw new WhatsappTemplateAppIdMissingError();
    const storageKey = `${templateMediaPrefix(scope)}${randomUUID()}`;
    await this.storage.put(storageKey, file.body, file.mimeType);
    const headerHandle = await uploadTemplateSample(credentials.appId, credentials.accessToken, file);
    return { headerHandle, headerValue: { kind: "media", storageKey, mimeType: file.mimeType, fileName: file.fileName } };
  }

  async copy(headerValue: TemplateHeaderValue | null, scope: string): Promise<TemplateHeaderValue | null> {
    if (headerValue?.kind !== "media") return headerValue;
    const stored = await this.storage.get(headerValue.storageKey);
    if (!stored) return null;
    const storageKey = `${templateMediaPrefix(scope)}${randomUUID()}`;
    await this.storage.put(storageKey, stored.body, stored.contentType);
    return { ...headerValue, storageKey };
  }

  async sampleHandle(headerValue: TemplateHeaderValue | null, credentials: WhatsappCredentials): Promise<string | null> {
    if (headerValue?.kind !== "media") return null;
    if (!credentials.appId) throw new WhatsappTemplateAppIdMissingError();
    const stored = await this.storage.get(headerValue.storageKey);
    if (!stored) return null;
    return uploadTemplateSample(credentials.appId, credentials.accessToken, {
      body: stored.body,
      mimeType: headerValue.mimeType,
      fileName: headerValue.fileName,
    });
  }

  async mediaIdForSend(headerValue: TemplateHeaderValue | null, credentials: WhatsappCredentials): Promise<string | null> {
    if (headerValue?.kind !== "media") return null;
    const stored = await this.storage.get(headerValue.storageKey);
    if (!stored) return null;
    return uploadMessageMedia(credentials.phoneNumberId, credentials.accessToken, {
      body: stored.body,
      mimeType: headerValue.mimeType,
      fileName: headerValue.fileName,
    });
  }
}
