import "reflect-metadata";
import { IsOptional, IsString, MaxLength } from "class-validator";

// Lista blanca de la edición de un proveedor (ver CreateSupplierDto);
// activar/desactivar va por su ruta propia, no por este PATCH.
export class UpdateSupplierDto {
  @IsOptional()
  @IsString({ message: "El nombre del proveedor debe ser texto" })
  @MaxLength(255, { message: "El nombre del proveedor admite hasta 255 caracteres" })
  name?: string;

  @IsOptional()
  @IsString({ message: "El teléfono debe ser texto" })
  @MaxLength(20, { message: "El teléfono admite hasta 20 caracteres" })
  phone?: string;

  @IsOptional()
  @IsString({ message: "El correo debe ser texto" })
  @MaxLength(255, { message: "El correo admite hasta 255 caracteres" })
  email?: string | null;

  @IsOptional()
  @IsString({ message: "La dirección debe ser texto" })
  @MaxLength(500, { message: "La dirección admite hasta 500 caracteres" })
  address?: string | null;

  @IsOptional()
  @IsString({ message: "El contacto debe ser texto" })
  @MaxLength(255, { message: "El contacto admite hasta 255 caracteres" })
  contactName?: string | null;
}
