import { Decimal } from "decimal.js";
import { BusinessError } from "../../core/http/business-error.js";
import type { InventoryItemDao } from "../inventory/daos/inventory-item.dao.js";
import type { PriceListDao } from "../price-list/daos/price-list.dao.js";

interface PricedLine {
  inventoryItemId: string;
  unitPrice: Decimal.Value;
}

// El precio de un producto debe ser igual a su precio de venta o al de la lista de precios
// del taller (proveedor + modelo). Si no coincide, el cliente intenta fijar el precio.
export async function assertInventoryPrices(
  itemDao: InventoryItemDao,
  priceListDao: PriceListDao,
  lines: PricedLine[],
): Promise<void> {
  const items = await itemDao.findByIds(lines.map((line) => line.inventoryItemId));
  const pending = lines.flatMap((line) => {
    const item = items.get(String(line.inventoryItemId));
    if (!item) throw new BusinessError("No encontramos el producto en el inventario");
    const price = new Decimal(line.unitPrice);
    return price.equals(item.salePrice) ? [] : [{ item, price }];
  });
  if (pending.length === 0) return;

  const listed = await priceListDao.findPrices(
    pending.flatMap(({ item }) =>
      item.supplierId ? [{ supplierId: item.supplierId, model: item.name }] : [],
    ),
  );
  for (const { item, price } of pending) {
    const matches = listed.some(
      (row) =>
        String(row.supplierId) === String(item.supplierId) &&
        row.model === item.name &&
        price.equals(row.price),
    );
    if (!matches) {
      throw new BusinessError(
        "El precio no coincide con el precio de venta del producto. Recarga la página e intenta de nuevo.",
      );
    }
  }
}
