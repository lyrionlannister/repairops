import "reflect-metadata";
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from "class-validator";

export class SetWhatsappTemplateUsageDto {
  @IsNotEmpty({ message: "Plantilla requerida" })
  @IsString({ message: "Plantilla inválida" })
  @MaxLength(64, { message: "Plantilla inválida" })
  catalogEntryId!: string;

  @IsBoolean({ message: "Activo debe ser verdadero o falso" })
  enabled!: boolean;
}
