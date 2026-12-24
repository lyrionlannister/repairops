import { singleton } from "tsyringe";
import type { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { RoleService } from "../services/role.service.js";
import { CreateRoleDto } from "../dtos/create-role.dto.js";
import { UpdateRoleDto } from "../dtos/update-role.dto.js";
import { getValidationMessages } from "../../auth/helpers/auth.helpers.js";
import { sendError } from "../../../core/http/error-response.js";

@singleton()
export class RolesController {
  constructor(private roleService: RoleService) {}

  listRoles = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.roleService.listRoles());
    } catch (error) {
      sendError(res, error, 500, "No se pudieron cargar los roles");
    }
  };

  listPermissions = (_req: Request, res: Response): void => {
    res.status(200).json(this.roleService.listPermissions());
  };

  createRole = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(CreateRoleDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: getValidationMessages(errors) });
        return;
      }
      const role = await this.roleService.createRole(dto);
      res.status(201).json(role);
    } catch (error) {
      sendError(res, error, 400, "No se pudo crear el rol");
    }
  };

  updateRole = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      const dto = plainToInstance(UpdateRoleDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: getValidationMessages(errors) });
        return;
      }
      const role = await this.roleService.updateRole(id, dto);
      res.status(200).json(role);
    } catch (error) {
      sendError(res, error, 400, "No se pudo actualizar el rol");
    }
  };

  deleteRole = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params["id"] as string;
      await this.roleService.deleteRole(id);
      res.status(200).json({ message: "Rol eliminado" });
    } catch (error) {
      sendError(res, error, 400, "No se pudo eliminar el rol");
    }
  };
}
