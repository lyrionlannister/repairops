import type { Request, Response } from "express";
import { singleton } from "tsyringe";
import { HealthService } from "../services/health.service.js";

// GET /health es público a propósito: lo consumen el túnel y monitores
// externos sin sesión. Solo revela estado por dependencia y latencias.
@singleton()
export class HealthController {
  constructor(private healthService: HealthService) {}

  check = async (_req: Request, res: Response): Promise<void> => {
    const report = await this.healthService.check();
    res.status(report.status === "healthy" ? 200 : 503).json(report);
  };
}
