import type { PollResult } from "../types/billing-action";
import type { PlanSummary } from "../types/plan";

export const POLL_MS = 3000;
export const POLL_LIMIT_MS = 120_000;

export const delay = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Por defecto una orden termina cuando hay enlace de pago o ya no queda nada en proceso. */
export const isSettled = (plan: PlanSummary): boolean =>
  plan.checkoutUrl !== null || !plan.processing;

/**
 * Consulta el plan cada 3 s hasta que `isDone` se cumple, por 2 minutos como mucho.
 *
 * @param options.fetchPlan Devuelve `null` si la consulta falla; se vuelve a intentar.
 * @param options.signal Al abortarse se deja de consultar.
 */
export const pollPlan = async ({
  fetchPlan,
  signal,
  isDone = isSettled,
  wait = delay,
}: {
  fetchPlan: () => Promise<PlanSummary | null>;
  signal: AbortSignal;
  isDone?: (plan: PlanSummary) => boolean;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<PollResult> => {
  for (let attempt = 0; attempt < POLL_LIMIT_MS / POLL_MS; attempt++) {
    await wait(POLL_MS, signal);
    if (signal.aborted) return "aborted";
    const plan = await fetchPlan().catch(() => null);
    if (signal.aborted) return "aborted";
    if (plan && isDone(plan)) return plan.checkoutUrl ? "checkout" : "done";
  }
  return "timeout";
};
