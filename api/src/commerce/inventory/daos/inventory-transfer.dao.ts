import { Repository, type SelectQueryBuilder } from "typeorm";
import { singleton, inject } from "tsyringe";
import { repositoryToken } from "../../../core/di/repository-token.js";
import { InventoryTransfer } from "../entities/inventory-transfer.entity.js";
import { TenantScopedDao } from "../../../core/daos/tenant-scoped.dao.js";
import { InventoryItem } from "../entities/inventory-item.entity.js";
import { UNPAGED_LIST_LIMIT } from "../../../core/common/dtos/page-query.dto.js";
import { getBranchScope } from "../../../core/tenancy/tenant-context.js";
import type { Page, PageRequest } from "../../../core/common/types/page.types.js";
import type {
  InventoryTransferItemRef,
  InventoryTransferListRow,
} from "../types/inventory-transfer-page.types.js";

const itemRef = (item: InventoryItem | undefined): InventoryTransferItemRef | null =>
  item ? { name: item.name, localId: item.localId } : null;

@singleton()
export class InventoryTransferDao extends TenantScopedDao<InventoryTransfer> {
  constructor(@inject(repositoryToken(InventoryTransfer)) repository: Repository<InventoryTransfer>) {
    super(repository);
  }

  // Nombre y sucursal de cada producto viajan con la fila: la pantalla ya no necesita
  // descargar el inventario completo solo para etiquetar el historial.
  async findPage(request: PageRequest): Promise<Page<InventoryTransferListRow>> {
    const builder = this.visible()
      .addSelect(["fromItem", "toItem"])
      .orderBy("entity.createdAt", "DESC")
      .addOrderBy("entity.id", "DESC");
    const page = await this.paginate(builder, request);
    return {
      ...page,
      items: page.items.map((row) => {
        const { fromItem, toItem, ...transfer } = row;
        return Object.assign(Object.create(Object.getPrototypeOf(row)), transfer, {
          fromItem: itemRef(fromItem),
          toItem: itemRef(toItem),
        }) as InventoryTransferListRow;
      }),
    };
  }

  async findAllOrdered(): Promise<InventoryTransfer[]> {
    return this.visible().orderBy("entity.createdAt", "DESC").take(UNPAGED_LIST_LIMIT).getMany();
  }

  // Un traspaso no tiene sucursal propia, tiene dos: el personal ve los que salen o llegan
  // a la suya.
  private visible(): SelectQueryBuilder<InventoryTransfer> {
    const builder = this.scoped()
      .leftJoin("entity.fromItem", "fromItem", "fromItem.tenantId = entity.tenantId")
      .leftJoin("entity.toItem", "toItem", "toItem.tenantId = entity.tenantId");
    const branch = getBranchScope();
    if (!branch) return builder;
    if (branch.readIds.length === 0) return builder.andWhere("1 = 0");
    return builder.andWhere(
      "(fromItem.localId IN (:...visibleBranches) OR toItem.localId IN (:...visibleBranches))",
      { visibleBranches: branch.readIds },
    );
  }
}
