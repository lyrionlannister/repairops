import { Repository } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { BaseDao } from "../../../core/daos/base.dao.js";
import { CatalogApplication } from "../entities/catalog-application.entity.js";
import { CatalogItem } from "../entities/catalog-item.entity.js";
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
}
