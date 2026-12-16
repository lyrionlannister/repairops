import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

export class LoginUserDto {
  @IsNotEmpty({ message: "Correo electrónico requerido" })
  @IsEmail({}, { message: "Correo electrónico inválido" })
  email!: string;

  @IsNotEmpty({ message: "Contraseña requerida" })
  @IsString({ message: "Contraseña debe ser texto" })
  // Sin mínimo a propósito: las contraseñas fijadas antes del mínimo de 12
  // (OWASP B3) deben seguir entrando. El tope solo acota el tamaño.
  @MaxLength(4096, { message: "Contraseña inválida" })
  password!: string;

  // Token del widget Turnstile (OWASP M7): obligatorio solo si el servidor
  // tiene TURNSTILE_SECRET_KEY; AuthService lo verifica contra siteverify.
  @IsOptional()
  @IsString({ message: "Verificación de seguridad inválida" })
  @MaxLength(4096, { message: "Verificación de seguridad inválida" })
  turnstileToken?: string;
}
