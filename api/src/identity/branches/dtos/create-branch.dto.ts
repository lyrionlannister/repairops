import "reflect-metadata";
import { IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

// Lista blanca de lo que el cliente puede mandar al crear una sucursal:
// isActive lo fija el servicio y tenantId sale del JWT, nunca del body.
export class CreateBranchDto {
  @IsNotEmpty({ message: "El nombre de la sucursal es obligatorio" })
  @IsString({ message: "El nombre de la sucursal debe ser texto" })
  @MaxLength(255, { message: "El nombre de la sucursal admite hasta 255 caracteres" })
  name!: string;

  @IsOptional()
  @IsString({ message: "La dirección debe ser texto" })
  @MaxLength(500, { message: "La dirección admite hasta 500 caracteres" })
  address?: string;

  @IsOptional()
  @IsString({ message: "El teléfono debe ser texto" })
  @MaxLength(50, { message: "El teléfono admite hasta 50 caracteres" })
  phone?: string;
}
