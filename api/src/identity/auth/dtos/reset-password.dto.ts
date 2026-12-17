import { IsNotEmpty, IsString, Length, MinLength } from "class-validator";
import { IsNotCommonPassword, MaxPasswordBytes, PASSWORD_MIN_LENGTH } from "../helpers/password.js";

export class ResetPasswordDto {
  @IsNotEmpty({ message: "El enlace no es válido" })
  @Length(64, 64, { message: "El enlace no es válido" })
  token!: string;

  @IsNotEmpty({ message: "Contraseña requerida" })
  @IsString({ message: "Contraseña debe ser texto" })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: `Contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`,
  })
  @MaxPasswordBytes()
  @IsNotCommonPassword()
  password!: string;
}
