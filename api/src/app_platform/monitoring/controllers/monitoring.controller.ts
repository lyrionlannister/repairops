import type { Request, Response } from "express";
import { singleton } from "tsyringe";
import { sendError } from "../../../core/http/error-response.js";
import { QueueMonitoringService } from "../services/queue-monitoring.service.js";
import { SystemMonitoringService } from "../services/system-monitoring.service.js";

// Monitoreo de plataforma: las rutas exigen platform.monitoring.* (solo
// isPlatformAdmin). Ningún usuario de tenant llega aquí.
@singleton()
export class MonitoringController {
  constructor(
    private queueMonitoring: QueueMonitoringService,
    private systemMonitoring: SystemMonitoringService,
  ) {}

  system = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.systemMonitoring.report());
    } catch (error) {
      sendError(res, error, 500, "Error al consultar el estado del sistema");
    }
  };

  listQueues = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json({ queues: await this.queueMonitoring.listQueues() });
    } catch (error) {
      sendError(res, error, 500, "Error al consultar las colas");
    }
  };

  listFailed = async (req: Request, res: Response): Promise<void> => {
    try {
      const page = Number(req.query.page ?? 1);
      res.status(200).json(await this.queueMonitoring.listFailed(String(req.params.queue), page));
    } catch (error) {
      sendError(res, error, 500, "Error al consultar los trabajos fallidos");
    }
  };

  retryFailed = async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await this.queueMonitoring.retryFailed(
        String(req.params.queue),
        String(req.params.jobId),
      );
      res.status(200).json({ message: "Trabajo reintentado", ...result });
    } catch (error) {
      sendError(res, error, 500, "Error al reintentar el trabajo");
    }
  };
}
