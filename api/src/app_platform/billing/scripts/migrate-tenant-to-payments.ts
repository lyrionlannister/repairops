/**
 * Traslada al servicio de pagos la suscripción de un taller.
 *
 * Uso: `node dist/app_platform/billing/scripts/migrate-tenant-to-payments.js --tenant <publicId> [--apply]`
 *
 * Sin `--apply` solo lee. Termina con código 1 si algo falla.
 */
import "reflect-metadata";
import { parseArgs } from "node:util";
import { container } from "tsyringe";
import AppDataSource from "../../../core/config/data-source.js";
import { registerRepositories } from "../../../core/di/register-repositories.js";
import { logger } from "../../../core/logging/logger.js";
import { TenantPaymentsMigrationService } from "../services/tenant-payments-migration.service.js";

try {
  const { values } = parseArgs({
    options: { tenant: { type: "string" }, apply: { type: "boolean", default: false } },
  });
  if (!values.tenant) throw new Error("Falta --tenant <publicId>");
  await AppDataSource.initialize();
  registerRepositories();
  const migration = container.resolve(TenantPaymentsMigrationService);
  const lines = await migration.run(values.tenant, values.apply);
  process.stdout.write(`${lines.join("\n")}\n`);
  await AppDataSource.destroy();
  process.exit(0);
} catch (error) {
  logger.error("No se pudo trasladar el taller a pagos", error);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exit(1);
}
