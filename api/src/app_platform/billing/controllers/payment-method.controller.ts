import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { sendError } from "../../../core/http/error-response.js";
import { flattenValidationErrors } from "../../../core/common/utils/validation-errors.js";
import { idempotencyKeyOf } from "../utils/idempotency-key.js";
import { RegisterPaymentMethodDto } from "../dtos/register-payment-method.dto.js";
import { PaymentMethodService } from "../services/payment-method.service.js";

@singleton()
export class PaymentMethodController {
  constructor(private service: PaymentMethodService) {}

  prepare = async (req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.service.prepare(req.get("host")));
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  register = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(RegisterPaymentMethodDto, req.body ?? {});
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      res.status(201).json(await this.service.register(dto.data, idempotencyKeyOf(req)));
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  get = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json({ paymentMethod: await this.service.current() });
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    try {
      const method = await this.service.refresh(req.params["methodId"] as string);
      if (!method) {
        res.status(404).json({ error: "Método de pago no encontrado" });
        return;
      }
      res.status(200).json(method);
    } catch (error) {
      sendError(res, error, 500);
    }
  };
}
