import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { CatalogApplication } from "../entities/catalog-application.entity.js";

/** Copia de la aplicación en el catálogo central: dato global, sin filtro de taller. */
@singleton()
export class CatalogApplicationDao extends BaseDao<CatalogApplication> {
  constructor(
    @inject(repositoryToken(CatalogApplication)) repository: Repository<CatalogApplication>,
  ) {
    super(repository);
  }

  /**
   * Inserta o reemplaza la fila solo si `version` supera la guardada, en una sola sentencia.
   *
   * @returns `false` si la guardada ya tenía esa versión o una mayor.
   */
  async saveIfNewer(
    data: Pick<
      CatalogApplication,
      "name" | "active" | "issuerByCountry" | "countriesWithoutInvoicing" | "version"
    >,
  ): Promise<boolean> {
    const rows: unknown[] = await this.repository.query(
      `INSERT INTO catalog_application (name, active, issuer_by_country, countries_without_invoicing, version)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (name) DO UPDATE SET
         active = EXCLUDED.active,
         issuer_by_country = EXCLUDED.issuer_by_country,
         countries_without_invoicing = EXCLUDED.countries_without_invoicing,
         version = EXCLUDED.version
       WHERE catalog_application.version < EXCLUDED.version
       RETURNING id`,
      [
        data.name,
        data.active,
        JSON.stringify(data.issuerByCountry),
        JSON.stringify(data.countriesWithoutInvoicing),
        data.version,
      ],
    );
    return rows.length > 0;
  }
}
