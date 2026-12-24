import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { utils, write } from "xlsx";
import { ImportStagingController } from "../../../../src/app_platform/import-staging/controllers/import-staging.controller.js";
import type { ImportStagingService } from "../../../../src/app_platform/import-staging/services/import-staging.service.js";
import type { N8nTenantTokenService } from "../../../../src/messaging/n8n/services/n8n-tenant-token.service.js";

// OWASP M8: import-staging valida el contenido real, no solo la extensión
// que manda el cliente, antes de reenviar el archivo a n8n.
describe("ImportStagingController.upload validación de contenido (OWASP M8)", () => {
  const makeController = () => {
    const service = {
      startUpload: vi.fn().mockResolvedValue(null), // 404 = pasó la validación de contenido
      discard: vi.fn(),
    } as unknown as ImportStagingService;
    const controller = new ImportStagingController(
      service,
      {} as N8nTenantTokenService,
    );
    return { controller, service };
  };

  const upload = async (fileName: string, body: Buffer) => {
    const { controller, service } = makeController();
    const req = { body, query: { supplierId: "sup-1", fileName } } as unknown as Request;
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;
    await controller.upload(req, res);
    return { service, status: vi.mocked(res.status).mock.calls[0]?.[0] };
  };

  const realXlsx = (): Buffer => {
    const sheet = utils.aoa_to_sheet([["Nombre", "Precio"], ["Funda", 100]]);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, sheet, "Sheet1");
    return write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  };

  it("rechaza un .xlsx cuyo contenido es texto falso", async () => {
    const { service, status } = await upload(
      "catalogo.xlsx",
      Buffer.from("esto no es un excel, es texto plano", "utf-8"),
    );
    expect(status).toBe(400);
    expect(service.startUpload).not.toHaveBeenCalled();
  });

  it("rechaza un .pdf cuyo contenido es un xlsx (extensión mentirosa)", async () => {
    const { service, status } = await upload("catalogo.pdf", realXlsx());
    expect(status).toBe(400);
    expect(service.startUpload).not.toHaveBeenCalled();
  });

  it("acepta un xlsx real y un pdf real (pasan a buscar el proveedor)", async () => {
    const xlsx = await upload("catalogo.xlsx", realXlsx());
    expect(xlsx.status).toBe(404); // proveedor fake no encontrado: validación OK
    expect(xlsx.service.startUpload).toHaveBeenCalledOnce();

    const pdf = await upload(
      "catalogo.pdf",
      Buffer.from("%PDF-1.7\n%catalogo del proveedor", "utf-8"),
    );
    expect(pdf.status).toBe(404);
    expect(pdf.service.startUpload).toHaveBeenCalledOnce();
  });
});
