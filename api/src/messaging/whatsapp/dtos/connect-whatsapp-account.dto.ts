import "reflect-metadata";
import { IsNotEmpty, IsString, MaxLength, MinLength } from "class-validator";

export class ConnectWhatsappAccountDto {
  @IsNotEmpty({ message: "Cuenta de WhatsApp Business requerida" })
  @IsString({ message: "Cuenta de WhatsApp Business inválida" })
  wabaId!: string;

  @IsNotEmpty({ message: "ID del número de teléfono requerido" })
  @IsString({ message: "ID del número de teléfono inválido" })
  phoneNumberId!: string;

  @IsNotEmpty({ message: "Token de acceso requerido" })
  @IsString({ message: "Token de acceso debe ser texto" })
  accessToken!: string;

  @IsNotEmpty({ message: "ID de la app de Meta requerido" })
  @IsString({ message: "ID de la app de Meta inválido" })
  @MaxLength(50, { message: "ID de la app de Meta demasiado largo" })
  appId!: string;

  @IsNotEmpty({ message: "Secreto de la app requerido" })
  @IsString({ message: "Secreto de la app debe ser texto" })
  appSecret!: string;

  @IsNotEmpty({ message: "Token de verificación del webhook requerido" })
  @IsString({ message: "Token de verificación del webhook debe ser texto" })
  @MinLength(16, { message: "Token de verificación del webhook demasiado corto (mínimo 16 caracteres)" })
  webhookVerifyToken!: string;
}
