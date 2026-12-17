import { singleton } from "tsyringe";
import type { Page, PageRequest } from "../../../core/common/types/page.types.js";
import type { PriceListFilters } from "../types/price-list-page.types.js";
import { PriceListDao } from "../daos/price-list.dao.js";
import { PriceListItem } from "../entities/price-list-item.entity.js";
import { SupplierDao } from "../../suppliers/daos/supplier.dao.js";
import { BusinessError } from "../../../core/http/business-error.js";
import { toMoney } from "../../../core/common/utils/money.js";
import type { Decimal } from "decimal.js";

// Solo los campos que el cliente puede fijar: tenantId/id/publicId quedan
// fuera del tipo y del payload (mass-assignment, OWASP A1).
type CreatePayload = Pick<PriceListItem, "brand" | "model" | "supplierId"> & {
  price: Decimal.Value;
};
type UpdatePayload = Partial<CreatePayload>;

@singleton()
export class PriceListService {
  constructor(
    private dao: PriceListDao,
    private supplierDao: SupplierDao,
  ) {}

  async getAll(): Promise<PriceListItem[]> {
    return this.dao.findAllOrdered();
  }

  async getPage(filters: PriceListFilters, request: PageRequest): Promise<Page<PriceListItem>> {
    return this.dao.findPage(filters, request);
  }

  async getById(id: string): Promise<PriceListItem | null> {
    return this.dao.findWithSupplier(id);
  }

  async getBrands(): Promise<string[]> {
    return this.dao.distinctBrands();
  }

  async search(query: string): Promise<PriceListItem[]> {
    return this.dao.searchByModel(query);
  }

  // supplierId llega del cliente -- se resuelve con el Dao tenant-scoped
  // antes de guardarlo (ver skill tenant-isolation); antes de este cambio
  // la FK de Postgres validaba solo que la fila existiera, sin importar de
  // que tenant.
  async create(data: CreatePayload): Promise<PriceListItem> {
    if (data.supplierId) {
      const supplier = await this.supplierDao.findById(data.supplierId);
      if (!supplier) throw new BusinessError("Proveedor no encontrado");
    }
    return this.dao.create({
      brand: data.brand,
      model: data.model,
      price: toMoney(data.price),
      supplierId: data.supplierId,
    });
  }

  async update(id: string, data: UpdatePayload): Promise<PriceListItem | null> {
    if (data.supplierId) {
      const supplier = await this.supplierDao.findById(data.supplierId);
      if (!supplier) throw new BusinessError("Proveedor no encontrado");
    }
    return this.dao.update(id, {
      ...(data.brand !== undefined && { brand: data.brand }),
      ...(data.model !== undefined && { model: data.model }),
      ...(data.price !== undefined && { price: toMoney(data.price) }),
      ...(data.supplierId !== undefined && { supplierId: data.supplierId }),
    });
  }

  async delete(id: string): Promise<boolean> {
    return this.dao.delete(id);
  }
}
