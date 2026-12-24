import type { Request, Response } from "express";
import { singleton } from "tsyringe";
import { HealthService } from "../services/health.service.js";

// GET /health es público a propósito: lo consumen el túnel y monitores
// externos sin sesión. Respuesta mínima (OWASP B6): solo ok/error, sin
// detalle por dependencia ni latencias; el detalle vive en el monitoreo
// de plataforma, que sí exige permiso.
@singleton()
export class HealthController {
  constructor(private healthService: HealthService) {}

  check = async (_req: Request, res: Response): Promise<void> => {
    const report = await this.healthService.check();
    const healthy = report.status === "healthy";
    res.status(healthy ? 200 : 503).json({ status: healthy ? "ok" : "error" });
  };
}
