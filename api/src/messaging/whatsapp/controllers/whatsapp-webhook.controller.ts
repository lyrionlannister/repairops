import { logger } from "../../../core/logging/logger.js";
import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { WhatsappInboundQueueService } from "../services/whatsapp-inbound-queue.service.js";
import { WhatsappWebhookAuthService } from "../services/whatsapp-webhook-auth.service.js";

@singleton()
export class WhatsappWebhookController {
  constructor(
    private whatsappInboundQueueService: WhatsappInboundQueueService,
    private whatsappWebhookAuthService: WhatsappWebhookAuthService,
  ) {}

  // Handshake de suscripcion que exige Meta antes de mandar cualquier POST
  // (se configura una vez por app de Meta).
  verify = async (req: Request, res: Response): Promise<void> => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    try {
      if (
        mode === "subscribe" &&
        typeof token === "string" &&
        (await this.whatsappWebhookAuthService.isValidVerifyToken(token))
      ) {
        res.status(200).send(challenge);
        return;
      }
    } catch (error) {
      logger.error("Error validando el handshake del webhook de WhatsApp", error);
      res.sendStatus(500);
      return;
    }
    res.sendStatus(403);
  };

  // 200 solo con el mensaje ya en la cola: si Redis falla, el 500 hace que
  // Meta reintente, y el jobId por wamid descarta el duplicado si el primer
  // intento si entro.
  receive = async (req: Request, res: Response): Promise<void> => {
    try {
      const valid =
        !!req.rawBody &&
        (await this.whatsappWebhookAuthService.isValidSignature(
          req.rawBody,
          req.header("x-hub-signature-256"),
        ));
      if (!valid) {
        res.sendStatus(401);
        return;
      }
      await this.whatsappInboundQueueService.enqueuePayload(req.body);
    } catch (error) {
      logger.error("Error recibiendo webhook de WhatsApp", error);
      res.sendStatus(500);
      return;
    }
    res.sendStatus(200);
  };
}
