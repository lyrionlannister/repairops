import "reflect-metadata";
import { IsBoolean, IsNotEmpty, IsString } from "class-validator";

export class SetWhatsappTemplateUsageDto {
  @IsNotEmpty({ message: "Plantilla requerida" })
  @IsString({ message: "Plantilla inválida" })
  catalogEntryId!: string;

  @IsBoolean({ message: "Activo debe ser verdadero o falso" })
  enabled!: boolean;
}
