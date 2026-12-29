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
}
