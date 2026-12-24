import "reflect-metadata";
import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";
import type {
  TemplateComponent,
  TemplateHeaderValue,
  WhatsappTemplateCategory,
} from "../types/whatsapp-template.types.js";

const CATEGORIES: WhatsappTemplateCategory[] = ["UTILITY", "MARKETING", "AUTHENTICATION"];

// Los componentes se validan en el servicio contra los límites de Meta, con
// todos los errores juntos (class-validator solo admite un mensaje fijo).
export class CreateWhatsappTemplateDto {
  @IsNotEmpty({ message: "Clave requerida" })
  @IsString({ message: "Clave debe ser texto" })
  @MaxLength(100, { message: "Clave admite hasta 100 caracteres" })
  @Matches(/^[a-z0-9_]+$/, { message: "Clave admite minúsculas, números y guion bajo" })
  key!: string;

  @IsNotEmpty({ message: "Nombre en Meta requerido" })
  @IsString({ message: "Nombre en Meta debe ser texto" })
  @MaxLength(100, { message: "Nombre en Meta admite hasta 100 caracteres" })
  @Matches(/^[a-z0-9_]+$/, { message: "Nombre en Meta admite minúsculas, números y guion bajo" })
  metaName!: string;

  @IsIn(CATEGORIES, { message: "Categoría inválida" })
  category!: WhatsappTemplateCategory;

  @IsNotEmpty({ message: "Idioma requerido" })
  @Matches(/^[a-z]{2,3}(_[A-Z]{2})?$/, { message: "Idioma inválido (ej. es_MX)" })
  language!: string;

  @IsArray({ message: "Componentes deben ser una lista" })
  components!: TemplateComponent[];

  @IsOptional()
  headerValue?: TemplateHeaderValue | null;
}
