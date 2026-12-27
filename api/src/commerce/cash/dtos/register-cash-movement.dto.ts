import "reflect-metadata";
import { IsIn, IsNumber, IsOptional, IsString, Min, MaxLength } from "class-validator";
import type { CashMovementMethod, CashMovementRelatedEntityType, CashMovementType } from "../entities/cash-movement.entity.js";

const TYPES: CashMovementType[] = ["income", "expense"];
const METHODS: CashMovementMethod[] = ["efectivo", "tarjeta", "transferencia"];
const RELATED_ENTITY_TYPES: CashMovementRelatedEntityType[] = ["repair_note", "quote", "sale", "manual"];

export class RegisterCashMovementDto {
  @IsIn(TYPES, { message: "Tipo inválido" })
  type!: CashMovementType;

  @IsIn(METHODS, { message: "Método de pago inválido" })
  method!: CashMovementMethod;

  @IsNumber({}, { message: "Monto debe ser numérico" })
  @Min(0.01, { message: "Monto debe ser mayor a 0" })
  amount!: number;

  @IsOptional()
  @IsString({ message: "Nota debe ser texto" })
  @MaxLength(5000, { message: "Nota admite hasta 5000 caracteres" })
  note?: string;

  @IsOptional()
  @IsIn(RELATED_ENTITY_TYPES, { message: "Tipo de entidad relacionada inválido" })
  relatedEntityType?: CashMovementRelatedEntityType;

  @IsOptional()
  @IsString({ message: "Entidad relacionada inválida" })
  @MaxLength(64, { message: "Entidad relacionada inválida" })
  relatedEntityId?: string;

  @IsOptional()
  @IsString({ message: "Clave de idempotencia debe ser texto" })
  @MaxLength(100, { message: "Clave de idempotencia admite hasta 100 caracteres" })
  idempotencyKey?: string;
}
