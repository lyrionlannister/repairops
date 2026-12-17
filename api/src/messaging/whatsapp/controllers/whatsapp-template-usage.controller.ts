import { singleton } from "tsyringe";
import type { Request, Response } from "express";
import { WhatsappTemplateUsageService } from "../services/whatsapp-template-usage.service.js";
import { SetWhatsappTemplateUsageDto } from "../dtos/set-whatsapp-template-usage.dto.js";
import { sendTemplateError, validBody } from "./template-request.js";

@singleton()
export class WhatsappTemplateUsageController {
  constructor(private whatsappTemplateUsageService: WhatsappTemplateUsageService) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.whatsappTemplateUsageService.list());
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  set = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = await validBody(SetWhatsappTemplateUsageDto, req, res);
      if (dto) res.status(200).json(await this.whatsappTemplateUsageService.set(req.params["event"] as string, dto));
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    try {
      await this.whatsappTemplateUsageService.remove(req.params["event"] as string);
      res.status(204).send();
    } catch (error) {
      sendTemplateError(res, error);
    }
  };
}
