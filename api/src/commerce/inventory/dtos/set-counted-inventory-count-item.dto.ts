import { IsInt, IsOptional, IsString, Min, MaxLength } from "class-validator";

export class SetCountedInventoryCountItemDto {
  @IsInt({ message: "Cantidad contada debe ser un entero" })
  @Min(0, { message: "Cantidad contada no puede ser negativa" })
  countedQuantity!: number;

  @IsOptional()
  @IsString({ message: "Motivo debe ser texto" })
  @MaxLength(5000, { message: "Motivo admite hasta 5000 caracteres" })
  reason?: string;
}
