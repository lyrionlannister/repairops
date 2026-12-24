import "reflect-metadata";
import { IsArray, IsOptional } from "class-validator";
import type { TemplateComponent, TemplateHeaderValue } from "../types/whatsapp-template.types.js";

// Nombre, idioma y categoría no se editan: Meta identifica la plantilla por
// nombre e idioma. Los componentes se validan contra la categoría guardada.
export class UpdateWhatsappTemplateDto {
  @IsArray({ message: "Componentes deben ser una lista" })
  components!: TemplateComponent[];

  @IsOptional()
  headerValue?: TemplateHeaderValue | null;
}
