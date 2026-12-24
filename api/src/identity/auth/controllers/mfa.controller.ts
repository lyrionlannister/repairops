import { singleton } from "tsyringe";
import { Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { getValidationMessages } from "../helpers/auth.helpers.js";
import { MfaService } from "../services/mfa.service.js";
import { MfaCodeDto } from "../dtos/mfa-code.dto.js";
import { MfaPasswordCodeDto } from "../dtos/mfa-password-code.dto.js";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { sendError } from "../../../core/http/error-response.js";

// Gestión del segundo factor del propio usuario (enrolar, desactivar,
// regenerar códigos) y reset por el owner a un empleado. El segundo paso
// del login vive en AuthController porque emite la sesión.
@singleton()
export class MfaController {
  constructor(private mfaService: MfaService) {}

  status = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.mfaService.getStatus(req.user!.id));
    } catch (error) {
      sendError(res, error, 500, "No se pudo consultar la verificación en dos pasos");
    }
  };

  beginEnrollment = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.mfaService.beginEnrollment(req.user!.id));
    } catch (error) {
      sendError(res, error, 400, "No se pudo iniciar el enrolamiento");
    }
  };

  confirmEnrollment = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(MfaCodeDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: getValidationMessages(errors) });
        return;
      }
      const { recoveryCodes } = await this.mfaService.confirmEnrollment(req.user!.id, dto.code);
      res.status(200).json({
        message: "Verificación en dos pasos activada",
        recoveryCodes,
      });
    } catch (error) {
      sendError(res, error, 400, "No se pudo activar la verificación en dos pasos");
    }
  };

  disable = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(MfaPasswordCodeDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: getValidationMessages(errors) });
        return;
      }
      await this.mfaService.disable(req.user!.id, dto.password, dto.code);
      res.status(200).json({ message: "Verificación en dos pasos desactivada" });
    } catch (error) {
      sendError(res, error, 400, "No se pudo desactivar la verificación en dos pasos");
    }
  };

  regenerateRecoveryCodes = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(MfaPasswordCodeDto, req.body);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: getValidationMessages(errors) });
        return;
      }
      const { recoveryCodes } = await this.mfaService.regenerateRecoveryCodes(
        req.user!.id,
        dto.password,
        dto.code,
      );
      res.status(200).json({ message: "Códigos de recuperación regenerados", recoveryCodes });
    } catch (error) {
      sendError(res, error, 400, "No se pudieron regenerar los códigos de recuperación");
    }
  };

  // Reset por el owner a un empleado del tenant (el id ya viene traducido
  // de publicId por resolvePublicIdParam; el servicio exige rol owner).
  resetForTenantUser = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const targetId = req.params["id"] as string;
      await this.mfaService.resetForTenantUser(req.user!.id, targetId);
      res.status(200).json({ message: "Verificación en dos pasos reseteada" });
    } catch (error) {
      sendError(res, error, 400, "No se pudo resetear la verificación en dos pasos");
    }
  };

  // Reset por el admin de plataforma (ruta /platform/*): el parámetro es el
  // publicId del usuario, sin traducir, porque puede ser de otro tenant.
  resetByPlatformAdmin = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const targetPublicId = req.params["id"] as string;
      const { email } = await this.mfaService.resetByPlatformAdmin(
        { id: req.user!.id, email: req.user!.email },
        targetPublicId,
      );
      res.status(200).json({ message: "Verificación en dos pasos reseteada", email });
    } catch (error) {
      sendError(res, error, 400, "No se pudo resetear la verificación en dos pasos");
    }
  };
}

