import "reflect-metadata";
import { IsOptional, IsString, MaxLength } from "class-validator";

// Lista blanca de la edición de una plantilla: la clave no se edita
// (mismo criterio que ya aplicaba el tipo del servicio).
export class UpdateMessageTemplateDto {
  @IsOptional()
  @IsString({ message: "El texto debe ser texto" })
  @MaxLength(5000, { message: "El texto admite hasta 5000 caracteres" })
  text?: string;

  @IsOptional()
  @IsString({ message: "La descripción debe ser texto" })
  @MaxLength(255, { message: "La descripción admite hasta 255 caracteres" })
  description?: string;
}
