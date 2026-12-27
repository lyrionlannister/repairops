import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { Response } from "express";
import { WompiWebhookService } from "../services/wompi-webhook.service.js";
import type { WompiEventRequest } from "../middlewares/verify-wompi-event.middleware.js";

@singleton()
export class WompiWebhookController {
  constructor(private wompiWebhookService: WompiWebhookService) {}

  // La firma ya la validó verifyWompiEventMiddleware. Un 5xx hace que Wompi
  // reintente; el procesamiento es idempotente, así que reintentar es seguro.
  receive = async (req: WompiEventRequest, res: Response): Promise<void> => {
    try {
      await this.wompiWebhookService.handle(req.wompiEvent!);
    } catch (error) {
      logger.error("Error procesando evento de Wompi", error);
      res.sendStatus(500);
      return;
    }
    res.sendStatus(200);
  };
}
