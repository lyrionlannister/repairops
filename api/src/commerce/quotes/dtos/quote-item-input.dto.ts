import "reflect-metadata";
import { IsNotEmpty, IsNumber, IsOptional, IsString, Min, MaxLength } from "class-validator";

export class QuoteItemInputDto {
  @IsOptional()
  @IsString({ message: "Producto inválido" })
  @MaxLength(64, { message: "Producto inválido" })
  inventoryItemId?: string;

  @IsNotEmpty({ message: "Descripción requerida" })
  @IsString({ message: "Descripción debe ser texto" })
  @MaxLength(255, { message: "Descripción admite hasta 255 caracteres" })
  description!: string;

  @IsNumber({}, { message: "Cantidad debe ser numérica" })
  @Min(1, { message: "Cantidad debe ser al menos 1" })
  quantity!: number;

  @IsNumber({}, { message: "Precio unitario debe ser numérico" })
  @Min(0, { message: "Precio unitario debe ser mayor o igual a 0" })
  unitPrice!: number;
}
