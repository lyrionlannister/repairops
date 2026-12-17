import { IsEmail, IsNotEmpty, Length } from "class-validator";

// Correo + código (OWASP M4): el código solo no verifica nada, está atado
// al usuario dueño de ese correo.
export class VerifyEmailDto {
  @IsNotEmpty({ message: "Correo requerido" })
  @IsEmail({}, { message: "Correo electrónico inválido" })
  email!: string;

  @IsNotEmpty({ message: "Código requerido" })
  @Length(6, 6, { message: "Código debe tener 6 dígitos" })
  code!: string;
}
