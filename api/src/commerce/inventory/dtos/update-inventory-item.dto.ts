import "reflect-metadata";
import { IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from "class-validator";
import { InventoryItemKind } from "../entities/inventory-item.entity.js";

const KINDS: InventoryItemKind[] = ["accessory", "part", "device"];

// Lista blanca de la edición de un producto: quantityOnHand nunca se
// escribe directo (sale del ledger de movimientos) y tenantId del JWT.
export class UpdateInventoryItemDto {
  @IsOptional()
  @IsString({ message: "Sucursal inválida" })
  @MaxLength(64, { message: "Sucursal inválida" })
  localId?: string;

  @IsOptional()
  @IsString({ message: "Nombre debe ser texto" })
  @MaxLength(255, { message: "El nombre admite hasta 255 caracteres" })
  name?: string;

  @IsOptional()
  @IsString({ message: "SKU debe ser texto" })
  @MaxLength(100, { message: "El SKU admite hasta 100 caracteres" })
  sku?: string | null;

  @IsOptional()
  @IsString({ message: "Proveedor inválido" })
  @MaxLength(64, { message: "Proveedor inválido" })
  supplierId?: string | null;

  @IsOptional()
  @IsIn(KINDS, { message: "Tipo inválido" })
  kind?: InventoryItemKind;

  @IsOptional()
  @IsNumber({}, { message: "Precio de costo debe ser numérico" })
  @Min(0, { message: "Precio de costo debe ser mayor o igual a 0" })
  costPrice?: number;

  @IsOptional()
  @IsNumber({}, { message: "Precio de venta debe ser numérico" })
  @Min(0, { message: "Precio de venta debe ser mayor o igual a 0" })
  salePrice?: number;

  @IsOptional()
  @IsNumber({}, { message: "Stock mínimo debe ser numérico" })
  @Min(0, { message: "Stock mínimo debe ser mayor o igual a 0" })
  minStock?: number;
}
