import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import AppDataSource from "../../../../src/core/config/data-source.js";
import { CatalogApplication } from "../../../../src/app_platform/billing/entities/catalog-application.entity.js";
import { CatalogItem } from "../../../../src/app_platform/billing/entities/catalog-item.entity.js";
import { CatalogDao } from "../../../../src/app_platform/billing/daos/catalog.dao.js";
import { CatalogApplicationDao } from "../../../../src/app_platform/billing/daos/catalog-application.dao.js";
import { runInTransaction } from "../../../../src/core/database/transaction-context.js";

describe("CatalogDao", () => {
  let dao: CatalogDao;
  let applicationDao: CatalogApplicationDao;
  const itemCode = `product-a-${Date.now()}`;

  beforeAll(async () => {
    await AppDataSource.initialize();
    await AppDataSource.getRepository(CatalogApplication).clear();
    applicationDao = new CatalogApplicationDao(AppDataSource.getRepository(CatalogApplication));
    dao = new CatalogDao(AppDataSource.getRepository(CatalogItem), applicationDao);
  });

  afterAll(async () => {
    await AppDataSource.getRepository(CatalogApplication).clear();
    await AppDataSource.getRepository(CatalogItem).delete({ itemCode });
    await AppDataSource.destroy();
  });

  it("sin copia no hay aplicación; guardada, admite una sola fila", async () => {
    expect(await dao.application()).toBeNull();
    const applications = AppDataSource.getRepository(CatalogApplication);
    await applications.insert({ name: "repairops", active: true, issuerByCountry: {}, version: 1 });
    expect(await dao.application()).toMatchObject({ countriesWithoutInvoicing: [] });
    await expect(
      applications.insert({ name: "product-b", active: true, issuerByCountry: {}, version: 1 }),
    ).rejects.toThrow(/CHK_catalog_application_name/);
  });

  it("dentro de una transacción lee lo propio y al fallar no queda escrito", async () => {
    await AppDataSource.getRepository(CatalogApplication).clear();
    await expect(
      runInTransaction(async () => {
        await applicationDao.create({
          name: "repairops",
          active: true,
          issuerByCountry: {},
          version: 1,
        });
        expect(await dao.application()).toMatchObject({ version: 1 });
        throw new Error("revertir");
      }),
    ).rejects.toThrow("revertir");
    expect(await dao.application()).toBeNull();
  });

  it("findItem devuelve el artículo por itemCode o null", async () => {
    await AppDataSource.getRepository(CatalogItem).insert({
      itemCode,
      kind: "package",
      name: "Paquete",
      active: true,
      version: 1,
    });
    expect(await dao.findItem(itemCode)).toMatchObject({ trialDays: 0, limits: {}, prices: [] });
    expect(await dao.findItem("product-b")).toBeNull();
  });
});
