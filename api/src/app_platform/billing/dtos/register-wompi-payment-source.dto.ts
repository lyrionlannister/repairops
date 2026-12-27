import { Type } from "class-transformer";
import {
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
  MaxLength,
} from "class-validator";
import {
  WOMPI_PAYMENT_SOURCE_TYPES,
  type WompiPaymentSourceType,
} from "../entities/wompi-payment-source.entity.js";

// Datos del navegador que el banco evalúa en el 3DS. Van a Wompi y no se
// guardan ni se registran en logs.
export class WompiBrowserInfoDto {
  @Matches(/^\d{1,3}$/, { message: "Profundidad de color inválida" })
  colorDepth!: string;

  @Matches(/^\d{1,5}$/, { message: "Alto de pantalla inválido" })
  screenHeight!: string;

  @Matches(/^\d{1,5}$/, { message: "Ancho de pantalla inválido" })
  screenWidth!: string;

  @IsString({ message: "Idioma del navegador debe ser texto" })
  @Length(2, 35, { message: "Idioma del navegador inválido" })
  language!: string;

  @IsString({ message: "Navegador debe ser texto" })
  @Length(1, 1024, { message: "Navegador inválido" })
  userAgent!: string;

  @Matches(/^-?\d{1,4}$/, { message: "Zona horaria inválida" })
  timezone!: string;
}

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
  @MaxLength(4096, { message: "Token de aceptación admite hasta 4096 caracteres" })
  acceptanceToken!: string;

  @IsString({ message: "Autorización de datos personales debe ser texto" })
  @IsNotEmpty({ message: "Debes autorizar el tratamiento de datos personales" })
  @MaxLength(4096, { message: "Autorización de datos personales admite hasta 4096 caracteres" })
  acceptPersonalAuth!: string;

  @ValidateIf((dto: RegisterWompiPaymentSourceDto) => dto.type === "CARD")
  @IsString({ message: "Titular de la tarjeta debe ser texto" })
  @Matches(/\S/, { message: "Titular de la tarjeta requerido" })
  @Length(5, 120, { message: "Titular de la tarjeta debe tener entre 5 y 120 caracteres" })
  cardHolder!: string;

  @ValidateIf((dto: RegisterWompiPaymentSourceDto) => dto.type === "CARD")
  @IsDefined({ message: "Faltan los datos del navegador para verificar la tarjeta" })
  @ValidateNested({ message: "Datos del navegador inválidos" })
  @Type(() => WompiBrowserInfoDto)
  browserInfo!: WompiBrowserInfoDto;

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
