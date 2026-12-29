import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { sendError } from "../../../core/http/error-response.js";
import { flattenValidationErrors } from "../../../core/common/utils/validation-errors.js";
import { FiscalProfileService } from "../services/fiscal-profile.service.js";
import type { TenantFiscalProfile } from "../entities/tenant-fiscal-profile.entity.js";

/** Contrato público del perfil: sin ids internos ni datos de la fila. */
const toView = (profile: TenantFiscalProfile) => ({
  country: profile.country,
  personType: profile.personType,
  identificationType: profile.identificationType,
  identification: profile.identification,
  legalName: profile.legalName,
  municipalityCode: profile.municipalityCode,
  taxRegime: profile.taxRegime,
  postalCode: profile.postalCode,
  email: profile.email,
});

@singleton()
export class FiscalProfileController {
  constructor(private service: FiscalProfileService) {}

  get = async (_req: Request, res: Response): Promise<void> => {
    try {
      const profile = await this.service.find();
      if (!profile) {
        res.status(404).json({ error: "Perfil fiscal no encontrado" });
        return;
      }
      res.status(200).json(toView(profile));
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  save = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(await this.service.inputType(), (req.body ?? {}) as object);
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      res.status(200).json(toView(await this.service.save(dto)));
    } catch (error) {
      sendError(res, error, 500);
    }
  };
}
