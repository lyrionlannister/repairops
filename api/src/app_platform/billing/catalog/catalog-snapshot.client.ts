import { singleton } from "tsyringe";
import { billingEnv } from "../../../core/config/env.js";

const SNAPSHOT_TIMEOUT_MS = 10_000;

/** Foto completa del catálogo, con sus elementos aún sin validar. */
export interface CatalogSnapshot {
  applications: unknown[];
  items: unknown[];
}

/** Pide la foto completa al catálogo con la clave de la aplicación en `X-Api-Key`. */
@singleton()
export class CatalogSnapshotClient {
  /**
   * No sigue redirecciones, para no enviar la clave a otro origen. Ningún error la incluye.
   *
   * @throws {Error} Si falla la red, pasan 10 s, el estado no es 2xx o el cuerpo no trae
   * las listas `applications` e `items`.
   */
  async fetch(): Promise<CatalogSnapshot> {
    const { catalogApiUrl, catalogApiKey } = billingEnv();
    const response = await fetch(`${catalogApiUrl.replace(/\/+$/, "")}/v1/snapshot`, {
      redirect: "error",
      signal: AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS),
      headers: { Accept: "application/json", "X-Api-Key": catalogApiKey },
    });
    if (!response.ok) throw new Error(`La foto del catálogo respondió ${response.status}`);
    const body = (await response.json()) as Partial<CatalogSnapshot> | null;
    const { applications, items } = body ?? {};
    if (!Array.isArray(applications) || !Array.isArray(items)) {
      throw new Error("La foto del catálogo no trae applications e items");
    }
    return { applications, items };
  }
}
