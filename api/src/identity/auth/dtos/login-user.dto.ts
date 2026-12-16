import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

export class LoginUserDto {
  @IsNotEmpty({ message: "Correo electrónico requerido" })
  @IsEmail({}, { message: "Correo electrónico inválido" })
  email!: string;

  @IsNotEmpty({ message: "Contraseña requerida" })
  @IsString({ message: "Contraseña debe ser texto" })
  password!: string;

  // Token del widget Turnstile (OWASP M7): obligatorio solo si el servidor
  // tiene TURNSTILE_SECRET_KEY; AuthService lo verifica contra siteverify.
  @IsOptional()
  @IsString({ message: "Verificación de seguridad inválida" })
  @MaxLength(4096, { message: "Verificación de seguridad inválida" })
  turnstileToken?: string;
}
