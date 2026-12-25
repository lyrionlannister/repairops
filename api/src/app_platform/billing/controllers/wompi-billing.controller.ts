import { singleton } from "tsyringe";
import { Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { WompiPaymentService } from "../services/wompi-payment.service.js";
import { RegisterWompiPaymentSourceDto } from "../dtos/register-wompi-payment-source.dto.js";
import { sendError } from "../../../core/http/error-response.js";
import { flattenValidationErrors } from "../../../core/common/utils/validation-errors.js";
import type { AuthenticatedRequest } from "../../../identity/auth/middlewares/auth.middleware.js";

@singleton()
export class WompiBillingController {
  constructor(private service: WompiPaymentService) {}

  getAcceptance = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.service.acceptance());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  getPaymentSource = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      res.status(200).json({ paymentSource: await this.service.activeSource() });
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  registerPaymentSource = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(RegisterWompiPaymentSourceDto, req.body ?? {});
      const errors = await validate(dto);
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      res.status(201).json(await this.service.registerSource(dto, req.user!.email));
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  getPaymentSourceAttempt = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const attempt = await this.service.sourceAttempt(req.params["id"] as string);
      if (!attempt) {
        res.status(404).json({ error: "No encontramos la tarjeta." });
        return;
      }
      res.status(200).json(attempt);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  reopenPayment = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      res.status(200).json({ pendingPayment: await this.service.reopenPayment() });
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  cancelRenewal = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      await this.service.cancelRenewal();
      res.status(204).end();
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  resumeRenewal = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      await this.service.resumeRenewal();
      res.status(204).end();
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  getPendingPayment = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      res.status(200).json({ pendingPayment: await this.service.pendingPayment() });
    } catch (error) {
      sendError(res, error, 500);
    }
  };
}
