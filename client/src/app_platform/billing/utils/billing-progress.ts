import type { PollOutcome } from "../types/billing-action";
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

/**
 * Consulta el plan cada 3 s hasta que `judge` da un resultado, por 2 minutos como mucho.
 *
 * @param options.fetchPlan Devuelve `null` si la consulta falla; se vuelve a intentar.
 * @param options.signal Al abortarse se deja de consultar.
 */
export const pollPlan = async ({
  fetchPlan,
  judge,
  signal,
  wait = delay,
}: {
  fetchPlan: () => Promise<PlanSummary | null>;
  judge: (plan: PlanSummary) => PollOutcome | null;
  signal: AbortSignal;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<PollOutcome> => {
  for (let attempt = 0; attempt < POLL_LIMIT_MS / POLL_MS; attempt++) {
    await wait(POLL_MS, signal);
    if (signal.aborted) return { status: "aborted" };
    const plan = await fetchPlan().catch(() => null);
    if (signal.aborted) return { status: "aborted" };
    const outcome = plan && judge(plan);
    if (outcome) return outcome;
  }
  return { status: "timeout" };
};
