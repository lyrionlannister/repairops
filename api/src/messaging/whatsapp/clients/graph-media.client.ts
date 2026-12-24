import { graphFetch, WhatsappGraphApiError } from "./graph-http.js";

const MEDIA_DOWNLOAD_TIMEOUT_MS = 60_000;

type GraphMediaBody = { url?: string; mime_type?: string; sha256?: string; file_size?: number | string };

export interface MediaInfo {
  url: string;
  mimeType: string;
  sha256: string | null;
  fileSize: number | null;
}

// GET /{media-id} devuelve una URL temporal; la descarga exige el mismo token.
export async function getMediaInfo(mediaId: string, accessToken: string): Promise<MediaInfo> {
  const body = await graphFetch<GraphMediaBody | null>(`/${mediaId}`, accessToken);
  if (!body?.url || !body?.mime_type) {
    throw new WhatsappGraphApiError("Meta no devolvió la URL del archivo", 502, null);
  }
  return {
    url: String(body.url),
    mimeType: String(body.mime_type),
    sha256: body.sha256 ? String(body.sha256) : null,
    fileSize: body.file_size != null ? Number(body.file_size) : null,
  };
}

// Descarga con tope de bytes: aborta en cuanto se pasa, sin cargar todo en memoria.
export async function downloadMedia(url: string, accessToken: string, maxBytes: number): Promise<Buffer> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(MEDIA_DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new WhatsappGraphApiError(`La descarga del archivo respondió ${response.status}`, response.status, null);
  }
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new WhatsappGraphApiError("Archivo demasiado grande", 413, null);
  const chunks: Buffer[] = [];
  let received = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    received += chunk.length;
    if (received > maxBytes) throw new WhatsappGraphApiError("Archivo demasiado grande", 413, null);
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export interface UploadableFile {
  body: Buffer;
  mimeType: string;
  fileName: string;
}

// Resumable Upload API: el handle que devuelve es el ejemplo que Meta exige
// para revisar una plantilla con encabezado de archivo. La segunda llamada
// autentica con "OAuth", no con "Bearer".
export async function uploadTemplateSample(appId: string, accessToken: string, file: UploadableFile): Promise<string> {
  const query = new URLSearchParams({
    file_name: file.fileName,
    file_length: String(file.body.length),
    file_type: file.mimeType,
  });
  const session = await graphFetch<{ id?: string }>(`/${appId}/uploads?${query.toString()}`, accessToken, {
    method: "POST",
  });
  if (!session.id) throw new WhatsappGraphApiError("Meta no abrió la sesión de carga", 502, session);
  const uploaded = await graphFetch<{ h?: string }>(`/${session.id}`, accessToken, {
    method: "POST",
    headers: { Authorization: `OAuth ${accessToken}`, file_offset: "0" },
    body: new Uint8Array(file.body),
  });
  if (!uploaded.h) throw new WhatsappGraphApiError("Meta no devolvió el handle del archivo", 502, uploaded);
  return uploaded.h;
}

export async function uploadMessageMedia(phoneNumberId: string, accessToken: string, file: UploadableFile): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", file.mimeType);
  form.append("file", new Blob([new Uint8Array(file.body)], { type: file.mimeType }), file.fileName);
  const body = await graphFetch<{ id?: string }>(`/${phoneNumberId}/media`, accessToken, { method: "POST", body: form });
  if (!body.id) throw new WhatsappGraphApiError("Meta no devolvió el id del archivo", 502, body);
  return body.id;
}
