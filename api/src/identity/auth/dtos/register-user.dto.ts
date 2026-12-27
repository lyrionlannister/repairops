import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import { IsNotCommonPassword, MaxPasswordBytes, PASSWORD_MIN_LENGTH } from "../helpers/password.js";

export class RegisterUserDto {
  @IsNotEmpty({ message: "Nombre requerido" })
  @IsString({ message: "Nombre debe ser texto" })
  @MaxLength(100, { message: "Nombre admite hasta 100 caracteres" })
  firstName!: string;

  @IsNotEmpty({ message: "Apellido requerido" })
  @IsString({ message: "Apellido debe ser texto" })
  @MaxLength(100, { message: "Apellido admite hasta 100 caracteres" })
  lastName!: string;

  @IsNotEmpty({ message: "Correo electrónico requerido" })
  @IsEmail({}, { message: "Correo electrónico inválido" })
  email!: string;

  @IsNotEmpty({ message: "Contraseña requerida" })
  @IsString({ message: "Contraseña debe ser texto" })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: `Contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`,
  })
  @MaxPasswordBytes()
  @IsNotCommonPassword()
  password!: string;

  // Solo en modo `invite`: token de invitación de un solo uso.
  @IsOptional()
  @IsString({ message: "Token de invitación debe ser texto" })
  @MaxLength(4096, { message: "Token de invitación admite hasta 4096 caracteres" })
  invitationToken?: string;

  // Token del widget Turnstile (OWASP M7): obligatorio solo si el servidor
  // tiene TURNSTILE_SECRET_KEY; AuthService lo verifica contra siteverify.
  @IsOptional()
  @IsString({ message: "Verificación de seguridad inválida" })
  @MaxLength(4096, { message: "Verificación de seguridad inválida" })
  turnstileToken?: string;
}
