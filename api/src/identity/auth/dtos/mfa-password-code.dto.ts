import { IsNotEmpty, IsString, Length } from "class-validator";

// Desactivar MFA / regenerar códigos de recuperación: contraseña actual +
// código vigente (TOTP o de recuperación).
export class MfaPasswordCodeDto {
  @IsNotEmpty({ message: "Contraseña requerida" })
  @IsString({ message: "Contraseña debe ser texto" })
  password!: string;

  @IsNotEmpty({ message: "Código requerido" })
  @IsString({ message: "Código debe ser texto" })
  @Length(6, 12, { message: "Código inválido" })
  code!: string;
}
