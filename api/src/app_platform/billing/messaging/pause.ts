import { setTimeout as delay } from "node:timers/promises";

/** Espera sin mantener vivo el proceso. Abortar `signal` la termina antes, sin error. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return delay(ms, undefined, { signal, ref: false }).catch(() => undefined);
}
