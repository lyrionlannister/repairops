import { IsIn, IsInt, Max, Min } from "class-validator";

export class BuyExtrasDto {
  @IsIn(["user", "branch"], { message: "Tipo de extra inválido" })
  kind!: "user" | "branch";

  @IsInt({ message: "La cantidad debe ser un número entero" })
  @Min(1, { message: "La cantidad mínima es 1" })
  @Max(1000, { message: "La cantidad máxima es 1000" })
  quantity!: number;
}
