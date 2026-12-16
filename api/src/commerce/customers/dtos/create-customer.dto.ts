import "reflect-metadata";
import { IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from "class-validator";

// Lista blanca de lo que el cliente puede mandar al crear un cliente:
// cualquier otra clave del body (id, publicId, tenantId, ...) se descarta
// con whitelist antes de llegar al servicio (mass-assignment, OWASP A1).
export class CreateCustomerDto {
  @IsNotEmpty({ message: "El nombre del cliente es obligatorio" })
  @IsString({ message: "El nombre del cliente debe ser texto" })
  @MaxLength(255, { message: "El nombre del cliente admite hasta 255 caracteres" })
  name!: string;

  @IsOptional()
  @IsString({ message: "El teléfono debe ser texto" })
  @MaxLength(50, { message: "El teléfono admite hasta 50 caracteres" })
  phone?: string | null;

  @IsOptional()
  @IsString({ message: "El correo debe ser texto" })
  @MaxLength(255, { message: "El correo admite hasta 255 caracteres" })
  email?: string | null;

  @IsOptional()
  @IsNumber({}, { message: "El límite de crédito debe ser numérico" })
  @Min(0, { message: "El límite de crédito no puede ser negativo" })
  creditLimit?: number;
}
