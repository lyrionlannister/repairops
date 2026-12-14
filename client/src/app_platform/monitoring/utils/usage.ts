import type { NetworkRates, SystemReport, UsageSample, UsageTone } from "../types/monitoring";

// 5 minutos a una muestra cada 5 s (MONITORING_PUSH_INTERVAL_MS en la API).
export const USAGE_HISTORY_SIZE = 60;

const TIME_FORMAT = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export const appendUsageSample = (history: UsageSample[], report: SystemReport): UsageSample[] => {
  const checkedAt = new Date(report.checkedAt);
  const timestamp = checkedAt.getTime();
  if (history[history.length - 1]?.timestamp === timestamp) return history;
  const sample: UsageSample = {
    time: TIME_FORMAT.format(checkedAt),
    timestamp,
    cpu: report.server.cpu.usedPercent,
    memory: report.server.memory.usedPercent,
    network: report.server.network,
  };
  return [...history, sample].slice(-USAGE_HISTORY_SIZE);
};

// Los contadores de red son acumulados: la tasa sale de comparar cada muestra con la
// anterior. La primera no tiene con qué compararse y queda en 0.
export const networkRates = (history: UsageSample[]): NetworkRates =>
  history.reduce<NetworkRates>(
    (rates, sample, index) => {
      const previous = history[index - 1];
      const seconds = previous ? (sample.timestamp - previous.timestamp) / 1000 : 0;
      if (!previous?.network || !sample.network || seconds <= 0) {
        rates.rx.push(0);
        rates.tx.push(0);
        return rates;
      }
      rates.rx.push(Math.max(0, (sample.network.rxBytes - previous.network.rxBytes) / seconds));
      rates.tx.push(Math.max(0, (sample.network.txBytes - previous.network.txBytes) / seconds));
      return rates;
    },
    { rx: [], tx: [] },
  );

export const usageTone = (percent: number | null | undefined): UsageTone => {
  if (percent === null || percent === undefined) return "neutral";
  if (percent >= 90) return "danger";
  if (percent >= 75) return "warning";
  return "ok";
};
