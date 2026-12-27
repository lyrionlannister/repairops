import "reflect-metadata";
import { IsNumber, IsOptional, IsString, MaxLength, Min } from "class-validator";

// Lista blanca de la edición de un precio (ver CreatePriceListItemDto).
export class UpdatePriceListItemDto {
  @IsOptional()
  @IsString({ message: "La marca debe ser texto" })
  @MaxLength(100, { message: "La marca admite hasta 100 caracteres" })
  brand?: string;

  @IsOptional()
  @IsString({ message: "El modelo debe ser texto" })
  @MaxLength(255, { message: "El modelo admite hasta 255 caracteres" })
  model?: string;

  @IsOptional()
  @IsNumber({}, { message: "El precio debe ser numérico" })
  @Min(0, { message: "El precio no puede ser negativo" })
  price?: number;

  @IsOptional()
  @IsString({ message: "Proveedor inválido" })
  @MaxLength(64, { message: "Proveedor inválido" })
  supplierId?: string;
}
