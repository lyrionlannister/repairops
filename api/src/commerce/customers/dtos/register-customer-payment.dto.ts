import "reflect-metadata";
import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Min, MaxLength } from "class-validator";
import type { CashMovementMethod } from "../../cash/entities/cash-movement.entity.js";

const METHODS: CashMovementMethod[] = ["efectivo", "tarjeta", "transferencia"];

export class RegisterCustomerPaymentDto {
  @IsNotEmpty({ message: "Sucursal requerida" })
  @IsString({ message: "Sucursal inválida" })
  @MaxLength(64, { message: "Sucursal inválida" })
  localId!: string;

  @IsNumber({}, { message: "Monto debe ser numérico" })
  @Min(0.01, { message: "El monto del abono debe ser mayor a 0" })
  amount!: number;

  @IsIn(METHODS, { message: "Método de pago inválido" })
  method!: CashMovementMethod;

  @IsOptional()
  @IsString({ message: "Empleado que registra inválido" })
  @MaxLength(64, { message: "Empleado que registra inválido" })
  createdByEmployeeId?: string;

  @IsOptional()
  @IsString({ message: "Clave de idempotencia debe ser texto" })
  @MaxLength(100, { message: "Clave de idempotencia admite hasta 100 caracteres" })
  idempotencyKey?: string;
}
