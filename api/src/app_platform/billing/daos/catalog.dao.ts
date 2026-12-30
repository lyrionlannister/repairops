import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { CatalogApplication } from "../entities/catalog-application.entity.js";
import { CatalogItem, type CatalogPrice } from "../entities/catalog-item.entity.js";
import { CatalogApplicationDao } from "./catalog-application.dao.js";

/** Copia del catálogo central: datos globales, sin filtro de taller. */
@singleton()
export class CatalogDao extends BaseDao<CatalogItem> {
  constructor(
    @inject(repositoryToken(CatalogItem)) repository: Repository<CatalogItem>,
    @inject(CatalogApplicationDao) private readonly applications: CatalogApplicationDao,
  ) {
    super(repository);
  }

  async findItem(itemCode: string): Promise<CatalogItem | null> {
    return this.findOne({ itemCode });
  }

  async application(): Promise<CatalogApplication | null> {
    return this.applications.findOne({ name: "repairops" });
  }

  /** Precio del país con el `validFrom` más reciente que no supere `at`. */
  async currentPrice(itemCode: string, country: string, at: Date): Promise<CatalogPrice | null> {
    const item = await this.findItem(itemCode);
    let current: CatalogPrice | null = null;
    for (const price of item?.prices ?? []) {
      const from = Date.parse(price.validFrom);
      if (price.country !== country || from > at.getTime()) continue;
      if (!current || from > Date.parse(current.validFrom)) current = price;
    }
    return current;
  }

  /** Planes a la venta. */
  async listPlans(): Promise<CatalogItem[]> {
    return this.repository.find({ where: { kind: "plan", active: true }, order: { itemCode: "ASC" } });
  }

  /**
   * Inserta o reemplaza el artículo solo si `version` supera la guardada, en una sola
   * sentencia. Dentro de una transacción la fila queda bloqueada hasta confirmarla.
   *
   * @returns `false` si la guardada ya tenía esa versión o una mayor.
   */
  async saveItemIfNewer(
    item: Pick<
      CatalogItem,
      "itemCode" | "kind" | "name" | "active" | "period" | "trialDays" | "limits" | "prices" | "version"
    >,
  ): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `INSERT INTO catalog_items
         (item_code, kind, name, active, period, trial_days, limits, prices, version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (item_code) DO UPDATE SET
         kind = EXCLUDED.kind,
         name = EXCLUDED.name,
         active = EXCLUDED.active,
         period = EXCLUDED.period,
         trial_days = EXCLUDED.trial_days,
         limits = EXCLUDED.limits,
         prices = EXCLUDED.prices,
         version = EXCLUDED.version
       WHERE catalog_items.version < EXCLUDED.version
       RETURNING id`,
      [
        item.itemCode,
        item.kind,
        item.name,
        item.active,
        item.period,
        item.trialDays,
        JSON.stringify(item.limits),
        JSON.stringify(item.prices),
        item.version,
      ],
    );
    return rows.length > 0;
  }
}
