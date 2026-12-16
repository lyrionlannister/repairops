import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { bodyOf } from "../../../core/http/request-body.js";
import { CreateSupplierDto } from "../dtos/create-supplier.dto.js";
import { UpdateSupplierDto } from "../dtos/update-supplier.dto.js";
import { flattenValidationErrors as validationErrors } from "../../../core/common/utils/validation-errors.js";
import { SupplierService } from "../services/supplier.service.js";
import { sendError } from "../../../core/http/error-response.js";

@singleton()
export class SupplierController {
  constructor(private service: SupplierService) {}

  getAll = async (_req: Request, res: Response): Promise<void> => {
    try {
      const suppliers = await this.service.getAll();
      res.status(200).json(suppliers);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const supplier = await this.service.getById(id);
      if (!supplier) {
        res.status(404).json({ error: "Proveedor no encontrado" });
        return;
      }
      res.status(200).json(supplier);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  create = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(CreateSupplierDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      const supplier = await this.service.create(dto);
      res.status(201).json(supplier);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  update = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const dto = plainToInstance(UpdateSupplierDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: validationErrors(errors) });
        return;
      }
      const supplier = await this.service.update(id, dto);
      if (!supplier) {
        res.status(404).json({ error: "Proveedor no encontrado" });
        return;
      }
      res.status(200).json(supplier);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const deleted = await this.service.delete(id);
      if (!deleted) {
        res.status(404).json({ error: "Proveedor no encontrado" });
        return;
      }
      res.status(200).json({ message: "Proveedor eliminado" });
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  setActive = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const supplier = await this.service.setActive(id, Boolean(bodyOf(req).isActive));
      if (!supplier) {
        res.status(404).json({ error: "Proveedor no encontrado" });
        return;
      }
      res.status(200).json(supplier);
    } catch (error) {
      sendError(res, error, 400);
    }
  };
}
