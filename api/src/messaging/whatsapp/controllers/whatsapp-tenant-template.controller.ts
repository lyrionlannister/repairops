import { singleton } from "tsyringe";
import type { Request, Response } from "express";
import { WhatsappTenantTemplateService } from "../services/whatsapp-tenant-template.service.js";
import { CreateWhatsappTemplateDto } from "../dtos/create-whatsapp-template.dto.js";
import { UpdateWhatsappTemplateDto } from "../dtos/update-whatsapp-template.dto.js";
import { ImportWhatsappTemplatesDto } from "../dtos/import-whatsapp-templates.dto.js";
import { headerFileOf, sendTemplateError, validBody } from "./template-request.js";

const NOT_FOUND = { error: "Plantilla no encontrada" };

@singleton()
export class WhatsappTenantTemplateController {
  constructor(private whatsappTenantTemplateService: WhatsappTenantTemplateService) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.whatsappTenantTemplateService.list());
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = await validBody(CreateWhatsappTemplateDto, req, res);
      if (dto) res.status(201).json(await this.whatsappTenantTemplateService.create(dto));
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = await validBody(UpdateWhatsappTemplateDto, req, res);
      if (!dto) return;
      const template = await this.whatsappTenantTemplateService.update(req.params["id"] as string, dto);
      if (template) res.status(200).json(template);
      else res.status(404).json(NOT_FOUND);
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    try {
      if (await this.whatsappTenantTemplateService.delete(req.params["id"] as string)) res.status(204).send();
      else res.status(404).json(NOT_FOUND);
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  resync = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.whatsappTenantTemplateService.resync());
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  uploadHeader = async (req: Request, res: Response): Promise<void> => {
    try {
      const file = headerFileOf(req);
      if (!file) {
        res.status(400).json({ error: "Archivo requerido" });
        return;
      }
      res.status(201).json(await this.whatsappTenantTemplateService.uploadHeader(file));
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  listImportable = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.whatsappTenantTemplateService.listImportable());
    } catch (error) {
      sendTemplateError(res, error);
    }
  };

  import = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = await validBody(ImportWhatsappTemplatesDto, req, res);
      if (dto) res.status(200).json(await this.whatsappTenantTemplateService.import(dto.catalogEntryIds));
    } catch (error) {
      sendTemplateError(res, error);
    }
  };
}
