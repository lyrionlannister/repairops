import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class RegisterUserDto {
  @IsNotEmpty({ message: "Nombre requerido" })
  @IsString({ message: "Nombre debe ser texto" })
  firstName!: string;

  @IsNotEmpty({ message: "Apellido requerido" })
  @IsString({ message: "Apellido debe ser texto" })
  lastName!: string;

  @IsNotEmpty({ message: "Correo electrónico requerido" })
  @IsEmail({}, { message: "Correo electrónico inválido" })
  email!: string;

  @IsNotEmpty({ message: "Contraseña requerida" })
  @IsString({ message: "Contraseña debe ser texto" })
  @MinLength(8, { message: "Contraseña debe tener al menos 8 caracteres" })
  password!: string;

  // Solo en modo `invite`: token de invitación de un solo uso.
  @IsOptional()
  @IsString({ message: "Token de invitación debe ser texto" })
  invitationToken?: string;

  // Token del widget Turnstile (OWASP M7): obligatorio solo si el servidor
  // tiene TURNSTILE_SECRET_KEY; AuthService lo verifica contra siteverify.
  @IsOptional()
  @IsString({ message: "Verificación de seguridad inválida" })
  @MaxLength(4096, { message: "Verificación de seguridad inválida" })
  turnstileToken?: string;
}
