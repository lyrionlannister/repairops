import { singleton } from "tsyringe";
import { Request, Response } from "express";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { BillingService } from "../services/billing.service.js";
import {
  BillingDashboardService,
  DASHBOARD_PERIOD_DAYS,
  type DashboardPeriodDays,
} from "../services/billing-dashboard.service.js";
import { BillingCatalogService } from "../services/billing-catalog.service.js";
import { BillingCommandsService } from "../services/billing-commands.service.js";
import { AssignSubscriptionDto } from "../dtos/assign-subscription.dto.js";
import { SelectPlanDto } from "../dtos/select-plan.dto.js";
import { BuyExtrasDto } from "../dtos/buy-extras.dto.js";
import { idempotencyKeyOf } from "../utils/idempotency-key.js";
import { WHATSAPP_PACKAGE_SIZES, type WhatsappPackageSize } from "../constants.js";
import { sendError } from "../../../core/http/error-response.js";
import { flattenValidationErrors } from "../../../core/common/utils/validation-errors.js";

/** La orden quedó en el outbox; el resultado se consulta en `GET /plan`. */
const accepted = (res: Response): void => {
  res.status(202).json({ processing: true });
};

@singleton()
export class BillingController {
  constructor(
    private service: BillingService,
    private dashboardService: BillingDashboardService,
    private commands: BillingCommandsService,
    private catalog: BillingCatalogService,
  ) {}

  getPlan = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json({
        ...(await this.service.getCurrent()),
        ...(await this.commands.state()),
      });
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  listPlans = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.service.listPlans());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  listPublicPlans = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.catalog.listPublicPlans());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  listTenants = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.service.listTenants());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  assignSubscription = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(AssignSubscriptionDto, req.body ?? {});
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      const summary = await this.service.assign(req.params["tenantId"] as string, dto);
      if (!summary) {
        res.status(404).json({ error: "Taller no encontrado" });
        return;
      }
      res.status(200).json(summary);
    } catch (error) {
      sendError(res, error, 400);
    }
  };

  selectPlan = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(SelectPlanDto, req.body ?? {});
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      await this.commands.selectPlan(dto.planKey, dto.billingInterval, idempotencyKeyOf(req));
      accepted(res);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  payPending = (req: Request, res: Response): Promise<void> =>
    this.command(res, () => this.commands.payPending(idempotencyKeyOf(req), req.get("host")));

  cancelRenewal = (req: Request, res: Response): Promise<void> =>
    this.command(res, () => this.commands.cancelRenewal(idempotencyKeyOf(req)));

  resumeRenewal = (req: Request, res: Response): Promise<void> =>
    this.command(res, () => this.commands.resumeRenewal(idempotencyKeyOf(req)));

  buyWhatsappPackage = async (req: Request, res: Response): Promise<void> => {
    const size = Number(req.params["size"]);
    if (!WHATSAPP_PACKAGE_SIZES.includes(size as WhatsappPackageSize)) {
      res.status(400).json({ error: "Paquete de mensajes inválido" });
      return;
    }
    await this.command(res, () =>
      this.commands.buyWhatsappPackage(
        size as WhatsappPackageSize,
        idempotencyKeyOf(req),
        req.get("host"),
      ),
    );
  };

  listWhatsappPackages = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.catalog.listWhatsappPackages());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  listExtras = async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json(await this.catalog.listExtras());
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  buyExtras = async (req: Request, res: Response): Promise<void> => {
    try {
      const dto = plainToInstance(BuyExtrasDto, req.body ?? {});
      const errors = await validate(dto, { whitelist: true });
      if (errors.length > 0) {
        res.status(400).json({ error: flattenValidationErrors(errors) });
        return;
      }
      await this.commands.buyExtras(
        dto.kind,
        dto.quantity,
        idempotencyKeyOf(req),
        req.get("host"),
      );
      accepted(res);
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  getOverview = async (req: Request, res: Response): Promise<void> => {
    try {
      const requested = Number(req.query["days"]);
      const days = (
        DASHBOARD_PERIOD_DAYS.includes(requested as DashboardPeriodDays) ? requested : 30
      ) as DashboardPeriodDays;
      res.status(200).json(await this.dashboardService.getOverview(days));
    } catch (error) {
      sendError(res, error, 500);
    }
  };

  private async command(res: Response, run: () => Promise<void>): Promise<void> {
    try {
      await run();
      accepted(res);
    } catch (error) {
      sendError(res, error, 500);
    }
  }
}
