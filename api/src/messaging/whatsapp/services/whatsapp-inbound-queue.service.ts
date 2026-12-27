import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { Queue, Worker } from "bullmq";
import { WhatsappInboundService } from "./whatsapp-inbound.service.js";
import type { IncomingWhatsappMessage } from "../types/whatsapp-inbound.types.js";
import { WhatsappMessageCostService } from "./whatsapp-message-cost.service.js";
import { WhatsappTemplateEventService } from "./whatsapp-template-event.service.js";
import {
  extractIncomingMessages,
  extractStatusUpdates,
  extractTemplateEvents,
} from "../helpers/whatsapp-webhook.helpers.js";
import { queueOptions, retainJobs } from "../../../core/config/queue.js";

export const WHATSAPP_INBOUND_QUEUE_NAME = "whatsapp-inbound";

// Concurrencia 1: mantiene en el inbox el orden en que Meta entrego los
// mensajes. Es rapido porque la llamada a n8n va en su propia cola.
@singleton()
export class WhatsappInboundQueueService {
  private queue: Queue<IncomingWhatsappMessage> | null = null;
  private worker: Worker<IncomingWhatsappMessage> | null = null;

  constructor(
    private whatsappInboundService: WhatsappInboundService,
    private whatsappMessageCostService: WhatsappMessageCostService,
    private whatsappTemplateEventService: WhatsappTemplateEventService,
  ) {}

  async enqueuePayload(payload: unknown): Promise<void> {
    // Los status de costo se resuelven inline, no por cola: es un UPDATE
    // idempotente (pisa el mismo valor si Meta reenvia), no necesita el orden
    // ni el buffer que si necesitan los mensajes entrantes. Un error aqui
    // nunca debe tumbar el ack del webhook ni bloquear los mensajes.
    for (const update of extractStatusUpdates(payload)) {
      try {
        await this.whatsappMessageCostService.recordStatusUpdate(update);
      } catch (error) {
        logger.error("Error registrando costo de status de WhatsApp", error);
      }
    }

    for (const event of extractTemplateEvents(payload)) {
      try {
        await this.whatsappTemplateEventService.apply(event);
      } catch (error) {
        logger.error("Error aplicando aviso de plantilla de WhatsApp", error);
      }
    }

    const messages = extractIncomingMessages(payload);
    if (messages.length === 0) return;

    // jobId = wamid: Meta reenvia el mismo mensaje si no recibe 200 a tiempo,
    // y BullMQ ignora un job con un id que ya existe.
    await this.getQueue().addBulk(
      messages.map((message) => ({
        name: "incoming",
        data: message,
        opts: {
          jobId: message.messageId,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          ...retainJobs,
        },
      })),
    );
  }

  start(): void {
    this.worker = new Worker<IncomingWhatsappMessage>(
      WHATSAPP_INBOUND_QUEUE_NAME,
      (job) => this.whatsappInboundService.handle(job.data),
      { ...queueOptions, concurrency: 1 },
    );
    this.worker.on("failed", (job, error) => {
      logger.error(
        "Mensaje entrante de WhatsApp fallido",
        { jobId: job?.id, attempts: job?.attemptsMade },
        error,
      );
    });
  }

  async stop(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  // Solo lectura para el monitoreo de plataforma: nombre, cola y worker
  // salen de aquí para no duplicar literales ni crear otra conexión.
  readonly queueName = WHATSAPP_INBOUND_QUEUE_NAME;

  monitoringQueue(): Queue<never> {
    return this.getQueue() as unknown as Queue<never>;
  }

  isWorkerRunning(): boolean {
    return this.worker !== null && this.worker.isRunning();
  }

  private getQueue(): Queue<IncomingWhatsappMessage> {
    this.queue ??= new Queue<IncomingWhatsappMessage>(WHATSAPP_INBOUND_QUEUE_NAME, queueOptions);
    return this.queue;
  }
}
