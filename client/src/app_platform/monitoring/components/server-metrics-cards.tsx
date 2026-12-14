import type { FC } from "react";
import { Cpu, Gauge, HardDrive, MemoryStick } from "lucide-react";
import { StatCard } from "@/home/components/stat-card";
import { formatBytes, formatLoad, formatPercent, formatUptime } from "../utils/format";
import { USAGE_TONE_CLASS } from "../utils/labels";
import { usageTone } from "../utils/usage";
import type { ServerMetricsCardsProps } from "../props/server-metrics-cards-props";

export const ServerMetricsCards: FC<ServerMetricsCardsProps> = ({ server }) => {
  const { cpu, memory, disk } = server;
  const overloaded = cpu.load1 > cpu.cores;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6 xl:grid-cols-4">
      <StatCard
        icon={<Cpu />}
        iconTone={USAGE_TONE_CLASS[usageTone(cpu.usedPercent)]}
        label={`CPU · ${cpu.cores} ${cpu.cores === 1 ? "núcleo" : "núcleos"}`}
        value={formatPercent(cpu.usedPercent)}
      />
      <StatCard
        icon={<MemoryStick />}
        iconTone={USAGE_TONE_CLASS[usageTone(memory.usedPercent)]}
        label={`Memoria · ${formatBytes(memory.usedBytes)} de ${formatBytes(memory.totalBytes)}`}
        value={formatPercent(memory.usedPercent)}
      />
      <StatCard
        icon={<HardDrive />}
        iconTone={USAGE_TONE_CLASS[usageTone(disk?.usedPercent)]}
        label={
          disk
            ? `Disco · ${formatBytes(disk.totalBytes - disk.freeBytes)} de ${formatBytes(disk.totalBytes)}`
            : "Disco"
        }
        value={formatPercent(disk?.usedPercent)}
      />
      <StatCard
        icon={<Gauge />}
        iconTone={USAGE_TONE_CLASS[overloaded ? "danger" : "neutral"]}
        label={`Carga 1 / 5 / 15 min · encendido ${formatUptime(server.hostUptimeSeconds)}`}
        value={formatLoad([cpu.load1, cpu.load5, cpu.load15])}
      />
    </div>
  );
};
