import "reflect-metadata";
import { IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

// Lista blanca de lo que el cliente puede mandar al crear una plantilla:
// tenantId sale del JWT, nunca del body.
export class CreateMessageTemplateDto {
  @IsNotEmpty({ message: "La clave es obligatoria" })
  @IsString({ message: "La clave debe ser texto" })
  @MaxLength(100, { message: "La clave admite hasta 100 caracteres" })
  key!: string;

  @IsNotEmpty({ message: "El texto es obligatorio" })
  @IsString({ message: "El texto debe ser texto" })
  @MaxLength(5000, { message: "El texto admite hasta 5000 caracteres" })
  text!: string;

  @IsOptional()
  @IsString({ message: "La descripción debe ser texto" })
  @MaxLength(255, { message: "La descripción admite hasta 255 caracteres" })
  description?: string;
}
