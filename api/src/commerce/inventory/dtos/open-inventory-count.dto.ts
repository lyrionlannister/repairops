import { IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

export class OpenInventoryCountDto {
  @IsNotEmpty({ message: "Sucursal requerida" })
  @IsString({ message: "Sucursal inválida" })
  @MaxLength(64, { message: "Sucursal inválida" })
  branchId!: string;

  @IsOptional()
  @IsString({ message: "Empleado que abre inválido" })
  @MaxLength(64, { message: "Empleado que abre inválido" })
  openedByEmployeeId?: string;
}
