import "reflect-metadata";
import { IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";

export class ConnectWhatsappAccountDto {
  @IsNotEmpty({ message: "Cuenta de WhatsApp Business requerida" })
  @IsString({ message: "Cuenta de WhatsApp Business inválida" })
  @MaxLength(50, { message: "Cuenta de WhatsApp Business admite hasta 50 caracteres" })
  wabaId!: string;

  @IsNotEmpty({ message: "ID del número de teléfono requerido" })
  @IsString({ message: "ID del número de teléfono inválido" })
  @MaxLength(50, { message: "ID del número de teléfono admite hasta 50 caracteres" })
  phoneNumberId!: string;

  @IsNotEmpty({ message: "Token de acceso requerido" })
  @IsString({ message: "Token de acceso debe ser texto" })
  @MaxLength(4096, { message: "Token de acceso admite hasta 4096 caracteres" })
  accessToken!: string;

  @IsNotEmpty({ message: "ID de la app de Meta requerido" })
  @IsString({ message: "ID de la app de Meta inválido" })
  @MaxLength(50, { message: "ID de la app de Meta demasiado largo" })
  appId!: string;

  @IsNotEmpty({ message: "Secreto de la app requerido" })
  @IsString({ message: "Secreto de la app debe ser texto" })
  @MaxLength(4096, { message: "Secreto de la app admite hasta 4096 caracteres" })
  appSecret!: string;

  @IsNotEmpty({ message: "Token de verificación del webhook requerido" })
  @IsString({ message: "Token de verificación del webhook debe ser texto" })
  @MinLength(16, { message: "Token de verificación del webhook demasiado corto (mínimo 16 caracteres)" })
  @MaxLength(4096, { message: "Token de verificación del webhook admite hasta 4096 caracteres" })
  webhookVerifyToken!: string;
}
