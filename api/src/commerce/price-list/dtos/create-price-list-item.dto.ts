import "reflect-metadata";
import { IsNotEmpty, IsNumber, IsString, MaxLength, Min } from "class-validator";

// Lista blanca de lo que el cliente puede mandar al crear un precio:
// tenantId sale del JWT y el proveedor se revalida contra el tenant.
export class CreatePriceListItemDto {
  @IsNotEmpty({ message: "La marca es obligatoria" })
  @IsString({ message: "La marca debe ser texto" })
  @MaxLength(100, { message: "La marca admite hasta 100 caracteres" })
  brand!: string;

  @IsNotEmpty({ message: "El modelo es obligatorio" })
  @IsString({ message: "El modelo debe ser texto" })
  @MaxLength(255, { message: "El modelo admite hasta 255 caracteres" })
  model!: string;

  @IsNumber({}, { message: "El precio debe ser numérico" })
  @Min(0, { message: "El precio no puede ser negativo" })
  price!: number;

  @IsNotEmpty({ message: "El proveedor es obligatorio" })
  @IsString({ message: "Proveedor inválido" })
  @MaxLength(64, { message: "Proveedor inválido" })
  supplierId!: string;
}
