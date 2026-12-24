import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { WhatsappPlatformAccountService } from "../services/whatsapp-platform-account.service.js";
import { UpdateWhatsappPlatformAccountDto } from "../dtos/update-whatsapp-platform-account.dto.js";
import { WhatsappGraphApiError } from "../clients/graph-http.js";
import { flattenValidationErrors as validationErrors } from "../../../core/common/utils/validation-errors.js";
import { sendError } from "../../../core/http/error-response.js";

@singleton()
export class WhatsappPlatformAccountController {
  constructor(private whatsappPlatformAccountService: WhatsappPlatformAccountService) {}

  get = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.whatsappPlatformAccountService.view());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(UpdateWhatsappPlatformAccountDto, req.body ?? {});
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      res.status(200).json(await this.whatsappPlatformAccountService.update(dto));
    } catch (error) {
      sendError(res, error, error instanceof WhatsappGraphApiError ? 400 : 500);
    }
  };
}
