import { toMoney } from "../../core/common/utils/money.js";
import { logger } from "../../core/logging/logger.js";
import { Router, type RequestHandler } from "express";
import { MessageTemplateDao } from "../message-templates/daos/message-template.dao.js";
import { PriceListDao } from "../../commerce/price-list/daos/price-list.dao.js";
import { RepairNoteDao } from "../../commerce/repair-notes/daos/repair-note.dao.js";
import { RepairNoteDeviceDao } from "../../commerce/repair-notes/daos/repair-note-device.dao.js";
import { toDeviceView } from "../../commerce/repair-notes/utils/devices.js";

/**
 * Endpoints de consumo interno desde n8n, por tenant.
 *
 * No llevan JWT (n8n no tiene sesión de usuario): la credencial es el token
 * interno POR TENANT en el header X-Internal-Token (OWASP M1, ver
 * n8n-auth.middleware.ts y N8nTenantTokenService). El tenant se deriva del
 * token; el header X-Tenant-Public-Id ya no elige taller, solo se acepta
 * como chequeo cruzado si coincide con el dueño del token.
 *
 * CAMBIO PARA LOS WORKFLOWS DE n8n (viven fuera de este repo): cada taller
 * usa su propio token (se genera/rotable por el owner en
 * POST /api/v1/integrations/n8n/tenant-token/rotate, o por el platform-admin
 * en POST /api/v1/platform/tenants/:tenantPublicId/n8n-token/rotate) y lo
 * manda en X-Internal-Token. El secreto global viejo solo sigue válido con
 * N8N_LEGACY_GLOBAL_TOKEN=true explícito durante la migración.
 */
export const createN8nPublicRouter = (
  messageTemplateDao: MessageTemplateDao,
  priceListDao: PriceListDao,
  repairNoteDao: RepairNoteDao,
  repairNoteDeviceDao: RepairNoteDeviceDao,
  requireN8nTenantToken: RequestHandler,
): Router => {
  const router = Router();
  router.use(requireN8nTenantToken);

  router.get("/message-templates/:key", async (req, res) => {
    try {
      const template = await messageTemplateDao.findByKey(req.params.key);
      if (!template) {
        res.status(404).json({ error: "Template no encontrado", key: req.params.key });
        return;
      }
      res.status(200).json({ key: template.key, text: template.text });
    } catch (error) {
      logger.error("Error obteniendo template para n8n", error);
      res.status(500).json({ error: "Error interno" });
    }
  });

  router.get("/products/search", async (req, res) => {
    try {
      const model = (req.query.model as string | undefined)?.trim();
      const supplier = (req.query.supplier as string | undefined)?.toLowerCase().trim();

      if (!model) {
        res.status(400).json({ error: "El parámetro 'model' es requerido" });
        return;
      }

      let items = await priceListDao.searchByModel(model);

      if (supplier) {
        items = items.filter((item) => item.supplier.name.toLowerCase().includes(supplier));
      }

      res.status(200).json(
        items.map((i) => ({
          brand: i.brand,
          model: i.model,
          // Los flujos de n8n ya leen `price` como número; el importe exacto es `priceAmount`.
          price: Number(i.price),
          priceAmount: toMoney(i.price),
          supplier: i.supplier.name,
        })),
      );
    } catch (error) {
      logger.error("Error buscando productos para n8n", error);
      res.status(500).json({ error: "Error interno" });
    }
  });

  router.get("/repair-notes/:controlNumber", async (req, res) => {
    try {
      const controlNumber = parseInt(req.params.controlNumber, 10);
      if (isNaN(controlNumber)) {
        res.status(400).json({ error: "Número de nota inválido", exists: false });
        return;
      }

      const note = await repairNoteDao.findByControlNumber(controlNumber);
      const devices = note
        ? (await repairNoteDeviceDao.findByRepairNoteIds([note.id])).map((device) =>
            toDeviceView(device),
          )
        : [];

      if (!note) {
        res.status(200).json({ exists: false });
        return;
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let isInWarrantyRange = false;
      if (note.hasWarranty && note.deliveryDate) {
        const delivery = new Date(note.deliveryDate);
        if (note.hasExtendedWarranty && note.extendedWarrantyDays) {
          const expiresAt = new Date(delivery);
          expiresAt.setDate(expiresAt.getDate() + note.extendedWarrantyDays);
          isInWarrantyRange = today <= expiresAt;
        } else {
          const thirtyDaysAfter = new Date(delivery);
          thirtyDaysAfter.setDate(thirtyDaysAfter.getDate() + 30);
          isInWarrantyRange = today <= thirtyDaysAfter;
        }
      }

      res.status(200).json({
        exists: true,
        hasWarranty: note.hasWarranty,
        hasExtendedWarranty: note.hasExtendedWarranty,
        extendedWarrantyDays: note.extendedWarrantyDays ?? null,
        deliveryDate: note.deliveryDate ?? null,
        isInWarrantyRange,
        customerName: note.customerName,
        brand: devices[0]?.brand ?? null,
        model: devices.map((d) => d.model).join(", "),
        devices: devices.map(({ brand, model }) => ({ brand, model })),
      });
    } catch (error) {
      logger.error("Error consultando nota para n8n", error);
      res.status(500).json({ error: "Error interno" });
    }
  });

  return router;
};
