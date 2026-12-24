import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { bodyOf } from "../../../core/http/request-body.js";
import { CreateBranchDto } from "../dtos/create-branch.dto.js";
import { UpdateBranchDto } from "../dtos/update-branch.dto.js";
import { flattenValidationErrors as validationErrors } from "../../../core/common/utils/validation-errors.js";
import { BranchService } from "../services/branch.service.js";
import {
  BranchDiscountCapService,
  type DiscountCapInput,
} from "../services/branch-discount-cap.service.js";
import { sendError } from "../../../core/http/error-response.js";

@singleton()
export class BranchController {
  constructor(
    private service: BranchService,
    private discountCapService: BranchDiscountCapService,
  ) {}

  getAll = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.service.getAll());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    try {
      const branch = await this.service.getById(req.params["id"] as string);
      if (!branch) {
        res.status(404).json({ error: "Sucursal no encontrada" });
        return;
      }
      res.status(200).json(branch);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(CreateBranchDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      const branch = await this.service.create(dto);
      res.status(201).json(branch);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const dto = plainToInstance(UpdateBranchDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      const branch = await this.service.update(id, dto);
      if (!branch) {
        res.status(404).json({ error: "Sucursal no encontrada" });
        return;
      }
      res.status(200).json(branch);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  setActive = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const branch = await this.service.setActive(id, Boolean(bodyOf(req).isActive));
      if (!branch) {
        res.status(404).json({ error: "Sucursal no encontrada" });
        return;
      }
      res.status(200).json(branch);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  // Pasa primero por getById: el personal solo ve los topes de sus propias sucursales.
  getDiscountCaps = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const caps = (await this.service.getById(id))
        ? await this.discountCapService.getForBranch(id)
        : null;
      if (!caps) {
        res.status(404).json({ error: "Sucursal no encontrada" });
        return;
      }
      res.status(200).json(caps);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  replaceDiscountCaps = async (req: Request, res: Response): Promise<void> => {
    try {
      const { caps } = bodyOf(req);
      if (!Array.isArray(caps)) {
        res.status(400).json({ error: "Los topes de descuento deben ser una lista" });
        return;
      }
      const saved = await this.discountCapService.replaceForBranch(
        req.params["id"] as string,
        caps as DiscountCapInput[],
      );
      if (!saved) {
        res.status(404).json({ error: "Sucursal no encontrada" });
        return;
      }
      res.status(200).json(saved);
    } catch (error) {
      sendError(res, error, 400);
    }
  };
}
