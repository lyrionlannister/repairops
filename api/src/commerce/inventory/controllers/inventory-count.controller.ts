import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import {
  InventoryCountService,
  InventoryCountCloseBlockedError,
} from "../services/inventory-count.service.js";
import { OpenInventoryCountDto } from "../dtos/open-inventory-count.dto.js";
import { SetCountedInventoryCountItemDto } from "../dtos/set-counted-inventory-count-item.dto.js";
import { flattenValidationErrors } from "../../../core/common/utils/validation-errors.js";
import { sendError, queryString } from "../../../core/http/error-response.js";
import { BranchAccessService } from "../../../identity/branches/services/branch-access.service.js";

@singleton()
export class InventoryCountController {
  constructor(
    private service: InventoryCountService,
    private branchAccess: BranchAccessService,
  ) {}

  getOpen = async (req: Request, res: Response): Promise<void> => {
    try {
      const branchId = await this.branchAccess.resolveReadBranch(queryString(req.query["branchId"]));
      if (!branchId) {
        res.status(400).json({ error: "Se requiere la sucursal" });
        return;
      }
      res.status(200).json(await this.service.getOpenByBranch(branchId));
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    try {
      const count = await this.service.getById(req.params["id"] as string);
      if (!count) {
        res.status(404).json({ error: "Conteo no encontrado" });
        return;
      }
      const items = await this.service.getItems(count.id);
      res.status(200).json({ ...count, items });
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  open = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(OpenInventoryCountDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      // El personal solo lee el inventario de su sucursal principal: en otra, el conteo
      // se sembraría sin productos y no podría volver a abrirlo.
      await this.branchAccess.resolveReadBranch(dto.branchId);
      const branchId = await this.branchAccess.resolveWriteBranch(dto.branchId);
      res.status(201).json(await this.service.open(branchId));
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  setCounted = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(SetCountedInventoryCountItemDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      const updated = await this.service.setCounted(
        req.params["id"] as string,
        req.params["itemId"] as string,
        dto.countedQuantity,
        dto.reason,
      );
      res.status(200).json(updated);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  close = async (req: Request, res: Response): Promise<void> => {
    try {
      const closed = await this.service.close(req.params["id"] as string);
      res.status(200).json(closed);
    } catch (error) {
      if (error instanceof InventoryCountCloseBlockedError) {
        res
          .status(400)
          .json({ error: error.message, missingReasonItemIds: error.missingReasonItemIds });
        return;
      }
      sendError(res, error, 400);
    }
  };
}
