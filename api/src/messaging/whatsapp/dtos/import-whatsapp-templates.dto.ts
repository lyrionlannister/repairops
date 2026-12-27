import "reflect-metadata";
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsString, MaxLength } from "class-validator";

export class ImportWhatsappTemplatesDto {
  @IsArray({ message: "Plantillas deben ser una lista" })
  @ArrayNotEmpty({ message: "Elige al menos una plantilla" })
  @ArrayMaxSize(50, { message: "Importa hasta 50 plantillas a la vez" })
  @IsString({ each: true, message: "Plantilla inválida" })
  @MaxLength(64, { each: true, message: "Plantilla inválida" })
  catalogEntryIds!: string[];
}
