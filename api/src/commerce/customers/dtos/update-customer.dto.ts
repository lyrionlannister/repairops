import "reflect-metadata";
import { IsNumber, IsOptional, IsString, MaxLength, Min } from "class-validator";

// Lista blanca de la edición de un cliente (ver CreateCustomerDto).
export class UpdateCustomerDto {
  @IsOptional()
  @IsString({ message: "El nombre del cliente debe ser texto" })
  @MaxLength(255, { message: "El nombre del cliente admite hasta 255 caracteres" })
  name?: string;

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
