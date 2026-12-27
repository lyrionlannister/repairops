import { IsIn, IsInt, IsOptional, IsString, NotEquals, MaxLength } from "class-validator";
import { MovementType } from "../entities/inventory-movement.entity.js";

const TYPES: MovementType[] = ["in", "out", "adjustment"];

export class RegisterMovementDto {
  @IsIn(TYPES, { message: "Tipo de movimiento inválido" })
  type!: MovementType;

  @IsInt({ message: "Cantidad debe ser un entero" })
  @NotEquals(0, { message: "Cantidad no puede ser cero" })
  quantity!: number;

  @IsOptional()
  @IsString({ message: "Motivo debe ser texto" })
  @MaxLength(255, { message: "Motivo admite hasta 255 caracteres" })
  reason?: string;

  @IsOptional()
  @IsString({ message: "Empleado que registra inválido" })
  @MaxLength(64, { message: "Empleado que registra inválido" })
  createdByEmployeeId?: string;
}
