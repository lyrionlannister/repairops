import "reflect-metadata";
import { IsNotEmpty, IsNumber, IsString, Min, MaxLength } from "class-validator";

// Refacción usada en la nota: el precio se revalida en el servidor contra
// el precio de venta/lista (RepairNoteService.validateItemPrices).
export class RepairNoteItemInputDto {
  @IsNotEmpty({ message: "Producto requerido" })
  @IsString({ message: "Producto inválido" })
  @MaxLength(64, { message: "Producto inválido" })
  inventoryItemId!: string;

  @IsNumber({}, { message: "Cantidad debe ser numérica" })
  @Min(1, { message: "Cantidad debe ser al menos 1" })
  quantity!: number;

  @IsNumber({}, { message: "Precio unitario debe ser numérico" })
  @Min(0, { message: "Precio unitario debe ser mayor o igual a 0" })
  unitPrice!: number;
}
