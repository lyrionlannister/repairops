import { IsNotEmpty, IsString, Length } from "class-validator";

// Código TOTP de 6 dígitos (la forma exacta la valida MfaService; acá solo
// se acota el tamaño para no procesar entradas absurdas).
export class MfaCodeDto {
  @IsNotEmpty({ message: "Código requerido" })
  @IsString({ message: "Código debe ser texto" })
  @Length(6, 12, { message: "Código inválido" })
  code!: string;
}
