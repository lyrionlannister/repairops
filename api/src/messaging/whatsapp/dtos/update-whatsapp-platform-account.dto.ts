import { IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateWhatsappPlatformAccountDto {
  @IsOptional()
  @IsString({ message: "Cuenta de WhatsApp Business inválida" })
  @MaxLength(50, { message: "Cuenta de WhatsApp Business demasiado larga" })
  wabaId?: string;

  @IsOptional()
  @IsString({ message: "ID del número de teléfono inválido" })
  @MaxLength(50, { message: "ID del número de teléfono demasiado largo" })
  phoneNumberId?: string;

  @IsOptional()
  @IsString({ message: "ID de la app de Meta inválido" })
  @MaxLength(50, { message: "ID de la app de Meta demasiado largo" })
  appId?: string;

  @IsOptional()
  @IsString({ message: "Token de acceso debe ser texto" })
  @MaxLength(4096, { message: "Token de acceso admite hasta 4096 caracteres" })
  accessToken?: string;

  @IsOptional()
  @IsString({ message: "Secreto de la app debe ser texto" })
  @MaxLength(4096, { message: "Secreto de la app admite hasta 4096 caracteres" })
  appSecret?: string;

  @IsOptional()
  @IsString({ message: "Token de verificación del webhook debe ser texto" })
  @MaxLength(4096, { message: "Token de verificación del webhook admite hasta 4096 caracteres" })
  webhookVerifyToken?: string;
}
