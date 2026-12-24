import { describe, expect, it } from "vitest";
import { appendUsageSample, networkRates, USAGE_HISTORY_SIZE, usageTone } from "../src/app_platform/monitoring/utils/usage";
import type { SystemReport, UsageSample } from "../src/app_platform/monitoring/types/monitoring";

const report = (checkedAt: string, rxBytes: number): SystemReport =>
  ({
    checkedAt,
    server: {
      cpu: { usedPercent: 12.5 },
      memory: { usedPercent: 40 },
      network: { rxBytes, txBytes: rxBytes / 2 },
    },
  }) as unknown as SystemReport;

describe("monitoring usage utils", () => {
  it("agrega muestras, ignora una foto repetida y recorta al tope", () => {
    let history: UsageSample[] = [];
    history = appendUsageSample(history, report("2026-12-14T00:00:00.000Z", 0));
    history = appendUsageSample(history, report("2026-12-14T00:00:00.000Z", 0));
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ cpu: 12.5, memory: 40 });

    for (let i = 1; i <= USAGE_HISTORY_SIZE + 5; i++) {
      history = appendUsageSample(
        history,
        report(new Date(Date.UTC(2026, 11, 14, 0, 0, i * 5)).toISOString(), i),
      );
    }
    expect(history).toHaveLength(USAGE_HISTORY_SIZE);
  });

  it("convierte contadores acumulados en bytes por segundo", () => {
    const history = [
      appendUsageSample([], report("2026-12-14T00:00:00.000Z", 1000)),
      appendUsageSample([], report("2026-12-14T00:00:05.000Z", 6000)),
    ].flat();
    expect(networkRates(history)).toEqual({ rx: [0, 1000], tx: [0, 500] });
  });

  it("un contador reiniciado no da tasas negativas", () => {
    const history = [
      appendUsageSample([], report("2026-12-14T00:00:00.000Z", 9000)),
      appendUsageSample([], report("2026-12-14T00:00:05.000Z", 100)),
    ].flat();
    expect(networkRates(history).rx).toEqual([0, 0]);
  });

  it("colorea el uso por umbral", () => {
    expect(usageTone(undefined)).toBe("neutral");
    expect(usageTone(50)).toBe("ok");
    expect(usageTone(80)).toBe("warning");
    expect(usageTone(95)).toBe("danger");
  });
});
