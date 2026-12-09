import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Length, Max, Matches, Min } from "class-validator";
import {
  WOMPI_PAYMENT_SOURCE_TYPES,
  type WompiPaymentSourceType,
} from "../entities/wompi-payment-source.entity.js";

// Solo el token de Wompi y los datos públicos que devolvió la tokenización
// en el navegador: este endpoint nunca recibe número de tarjeta ni CVC.
export class RegisterWompiPaymentSourceDto {
  @IsIn(WOMPI_PAYMENT_SOURCE_TYPES, { message: "Tipo de método de pago inválido" })
  type!: WompiPaymentSourceType;

  @IsString({ message: "Token debe ser texto" })
  @IsNotEmpty({ message: "Token requerido" })
  @Length(1, 120, { message: "Token inválido" })
  token!: string;

  @IsString({ message: "Token de aceptación debe ser texto" })
  @IsNotEmpty({ message: "Debes aceptar los términos de Wompi" })
  acceptanceToken!: string;

  @IsString({ message: "Autorización de datos personales debe ser texto" })
  @IsNotEmpty({ message: "Debes autorizar el tratamiento de datos personales" })
  acceptPersonalAuth!: string;

  @IsOptional()
  @IsString({ message: "Marca debe ser texto" })
  @Length(1, 30, { message: "Marca inválida" })
  brand?: string;

  @IsOptional()
  @Matches(/^\d{4}$/, { message: "Últimos 4 dígitos inválidos" })
  lastFour?: string;

  @IsOptional()
  @IsInt({ message: "Mes de vencimiento inválido" })
  @Min(1, { message: "Mes de vencimiento inválido" })
  @Max(12, { message: "Mes de vencimiento inválido" })
  expMonth?: number;

  @IsOptional()
  @IsInt({ message: "Año de vencimiento inválido" })
  @Min(2000, { message: "Año de vencimiento inválido" })
  @Max(2100, { message: "Año de vencimiento inválido" })
  expYear?: number;
}
