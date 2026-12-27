import "reflect-metadata";
import { IsIn, IsNotEmpty, IsString, MaxLength } from "class-validator";

const METHODS = ["efectivo", "tarjeta", "transferencia"] as const;

// Cómo se cobró el anticipo al recibir el equipo (nunca a crédito).
export class AdvancePaymentInputDto {
  @IsIn(METHODS, { message: "Método de pago del anticipo inválido" })
  method!: (typeof METHODS)[number];

  @IsNotEmpty({ message: "Indica quién cobra el anticipo" })
  @IsString({ message: "Empleado que cobra inválido" })
  @MaxLength(64, { message: "Empleado que cobra inválido" })
  createdByEmployeeId!: string;
}
