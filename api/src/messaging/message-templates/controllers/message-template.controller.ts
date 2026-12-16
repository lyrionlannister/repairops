import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { MessageTemplateService } from "../services/message-template.service.js";
import { CreateMessageTemplateDto } from "../dtos/create-message-template.dto.js";
import { UpdateMessageTemplateDto } from "../dtos/update-message-template.dto.js";
import { flattenValidationErrors as validationErrors } from "../../../core/common/utils/validation-errors.js";
import { sendError } from "../../../core/http/error-response.js";

@singleton()
export class MessageTemplateController {
  constructor(private service: MessageTemplateService) {}

  getAll = async (_req: Request, res: Response): Promise<void> => {
    try {
      const templates = await this.service.getAll();
      res.status(200).json(templates);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  getByKey = async (req: Request, res: Response): Promise<void> => {
    try {
      const key = req.params["key"] as string;
      const template = await this.service.getByKey(key);
      if (!template) {
        res.status(404).json({ error: "Template no encontrado" });
        return;
      }
      res.status(200).json(template);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(CreateMessageTemplateDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      const template = await this.service.create(dto);
      res.status(201).json(template);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const dto = plainToInstance(UpdateMessageTemplateDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      const template = await this.service.update(id, dto);
      if (!template) {
        res.status(404).json({ error: "Template no encontrado" });
        return;
      }
      res.status(200).json(template);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const deleted = await this.service.delete(id);
      if (!deleted) {
        res.status(404).json({ error: "Template no encontrado" });
        return;
      }
      res.status(200).json({ message: "Template eliminado" });
    } catch (error) {
      sendError(res, error, 500);
    }
  };
}
