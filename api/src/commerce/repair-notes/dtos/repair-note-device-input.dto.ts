import "reflect-metadata";
import { IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

// Un equipo de la nota: solo estos campos viajan del cliente; el id, el
// tenant y la posición los pone el servidor al reemplazar los equipos.
export class RepairNoteDeviceInputDto {
  @IsNotEmpty({ message: "La marca del equipo es obligatoria" })
  @IsString({ message: "La marca del equipo debe ser texto" })
  @MaxLength(255, { message: "La marca del equipo admite hasta 255 caracteres" })
  brand!: string;

  @IsNotEmpty({ message: "El modelo del equipo es obligatorio" })
  @IsString({ message: "El modelo del equipo debe ser texto" })
  @MaxLength(255, { message: "El modelo del equipo admite hasta 255 caracteres" })
  model!: string;

  @IsNotEmpty({ message: "La falla reportada es obligatoria" })
  @IsString({ message: "La falla reportada debe ser texto" })
  @MaxLength(5000, { message: "La falla reportada admite hasta 5000 caracteres" })
  reportedFailure!: string;

  @IsOptional()
  @IsBoolean({ message: "Equipo apagado debe ser verdadero o falso" })
  deviceOff?: boolean;

  @IsOptional()
  @IsArray({ message: "Tipos de servicio deben ser una lista" })
  @IsString({ each: true, message: "Tipos de servicio contienen un valor inválido" })
  @MaxLength(64, { each: true, message: "Tipos de servicio contienen un valor inválido" })
  serviceTypeIds?: string[];
}
