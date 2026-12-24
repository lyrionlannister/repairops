import type {
  LiveStatus,
  ServiceMeta,
  ServiceState,
  UsageMetricOption,
  UsageTone,
} from "../types/monitoring";

export const USAGE_METRICS: UsageMetricOption[] = [
  { key: "cpu", label: "CPU" },
  { key: "memory", label: "Memoria" },
  { key: "network", label: "Red" },
];

export const STATE_LABEL: Record<ServiceState, string> = {
  ok: "Operativo",
  degraded: "Degradado",
  down: "Caído",
};

export const STATE_BADGE_CLASS: Record<ServiceState, string> = {
  ok: "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500",
  degraded: "bg-warning-50 text-warning-600 dark:bg-warning-500/15 dark:text-orange-400",
  down: "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500",
};

export const STATE_DOT_CLASS: Record<ServiceState, string> = {
  ok: "bg-success-500",
  degraded: "bg-warning-500",
  down: "bg-error-500",
};

export const LIVE_STATUS_LABEL: Record<LiveStatus, string> = {
  connecting: "Conectando…",
  live: "En vivo",
  offline: "Sin tiempo real · actualiza cada 15 s",
};

export const LIVE_STATUS_CLASS: Record<LiveStatus, string> = {
  connecting: "bg-gray-100 text-gray-700 dark:bg-white/5 dark:text-gray-300",
  live: "bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400",
  offline: "bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-orange-400",
};

export const USAGE_TONE_CLASS: Record<UsageTone, string> = {
  ok: "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500",
  warning: "bg-warning-50 text-warning-600 dark:bg-warning-500/15 dark:text-orange-400",
  danger: "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500",
  neutral: "bg-gray-100 text-gray-700 dark:bg-white/5 dark:text-gray-300",
};

const SERVICE_META: Record<string, ServiceMeta> = {
  api: { name: "API", role: "Atiende las peticiones de la app" },
  database: { name: "Postgres", role: "Base de datos principal" },
  redis: { name: "Redis", role: "Caché, sesiones en vivo y colas" },
  automation: { name: "Automatizaciones (n8n)", role: "Flujos de WhatsApp y notificaciones" },
  "chat-retention": { name: "Retención de chat", role: "Depura conversaciones vencidas cada hora" },
  queues: { name: "Colas", role: "Consulta del estado de las colas" },
};

const QUEUE_LABEL: Record<string, string> = {
  "whatsapp-inbound": "WhatsApp entrante",
  "whatsapp-automation": "Automatización de WhatsApp",
};

export const queueLabel = (queue: string): string => QUEUE_LABEL[queue] ?? queue;

export const serviceMeta = (service: string): ServiceMeta => {
  const known = SERVICE_META[service];
  if (known) return known;
  if (service.startsWith("worker:")) {
    const queue = service.slice("worker:".length);
    return { name: `Worker ${queueLabel(queue)}`, role: `Procesa la cola ${queue}` };
  }
  return { name: service, role: "" };
};
