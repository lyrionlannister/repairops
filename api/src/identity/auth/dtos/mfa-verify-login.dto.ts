import { IsNotEmpty, IsString, Length, MaxLength } from "class-validator";

// Segundo paso del login: token intermedio emitido tras la contraseña
// (alcance limitado a verificar MFA) + código TOTP o de recuperación.
export class MfaVerifyLoginDto {
  @IsNotEmpty({ message: "Token requerido" })
  @IsString({ message: "Token debe ser texto" })
  @MaxLength(4096, { message: "Token admite hasta 4096 caracteres" })
  challengeToken!: string;

  @IsNotEmpty({ message: "Código requerido" })
  @IsString({ message: "Código debe ser texto" })
  @Length(6, 12, { message: "Código inválido" })
  code!: string;
}
