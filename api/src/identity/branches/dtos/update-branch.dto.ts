import "reflect-metadata";
import { IsOptional, IsString, MaxLength } from "class-validator";

// Lista blanca de la edición de una sucursal (ver CreateBranchDto);
// activar/desactivar va por su ruta propia, no por este PATCH.
export class UpdateBranchDto {
  @IsOptional()
  @IsString({ message: "El nombre de la sucursal debe ser texto" })
  @MaxLength(255, { message: "El nombre de la sucursal admite hasta 255 caracteres" })
  name?: string;

  @IsOptional()
  @IsString({ message: "La dirección debe ser texto" })
  @MaxLength(500, { message: "La dirección admite hasta 500 caracteres" })
  address?: string;

  @IsOptional()
  @IsString({ message: "El teléfono debe ser texto" })
  @MaxLength(50, { message: "El teléfono admite hasta 50 caracteres" })
  phone?: string;
}
