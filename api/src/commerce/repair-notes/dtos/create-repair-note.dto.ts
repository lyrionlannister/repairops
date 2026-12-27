import "reflect-metadata";
import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { RepairNoteDeviceInputDto } from "./repair-note-device-input.dto.js";
import { RepairNoteItemInputDto } from "./repair-note-item-input.dto.js";
import { AdvancePaymentInputDto } from "./advance-payment-input.dto.js";

export const REPAIR_NOTE_STATUSES = [
  "received",
  "in_repair",
  "done",
  "delivered",
  "cancelled",
] as const;
export type RepairNoteStatusInput = (typeof REPAIR_NOTE_STATUSES)[number];

// Lista blanca de lo que el cliente puede mandar al crear una nota:
// controlNumber, publicRef, receivedTime y tenantId los pone el servidor,
// nunca el body (mass-assignment, OWASP A1).
export class CreateRepairNoteDto {
  @IsOptional()
  @IsString({ message: "Sucursal inválida" })
  @MaxLength(64, { message: "Sucursal inválida" })
  localId?: string;

  @IsOptional()
  @IsString({ message: "Cliente inválido" })
  @MaxLength(64, { message: "Cliente inválido" })
  customerId?: string | null;

  @IsNotEmpty({ message: "Nombre del cliente requerido" })
  @IsString({ message: "Nombre del cliente debe ser texto" })
  @MaxLength(255, { message: "El nombre del cliente admite hasta 255 caracteres" })
  customerName!: string;

  @IsOptional()
  @IsString({ message: "Número de contacto debe ser texto" })
  @MaxLength(50, { message: "El número de contacto admite hasta 50 caracteres" })
  contactNumber?: string;

  @IsArray({ message: "Equipos deben ser una lista" })
  @ArrayMinSize(1, { message: "La nota debe tener al menos un equipo" })
  @ValidateNested({ each: true, message: "Equipos contienen un valor inválido" })
  @Type(() => RepairNoteDeviceInputDto)
  devices!: RepairNoteDeviceInputDto[];

  @IsOptional()
  @IsNumber({}, { message: "El valor total debe ser numérico" })
  @Min(0, { message: "El valor total no puede ser negativo" })
  totalValue?: number;

  @IsOptional()
  @IsIn(REPAIR_NOTE_STATUSES, { message: "Estado inválido" })
  status?: RepairNoteStatusInput;

  @IsOptional()
  @IsBoolean({ message: "Requiere anticipo debe ser verdadero o falso" })
  requiresAdvance?: boolean;

  @IsOptional()
  @IsNumber({}, { message: "El valor del anticipo debe ser numérico" })
  @Min(0, { message: "El valor del anticipo no puede ser negativo" })
  advanceValue?: number;

  @IsNotEmpty({ message: "Fecha de recepción requerida" })
  @IsString({ message: "Fecha de recepción debe ser texto" })
  @MaxLength(40, { message: "Fecha de recepción debe ser texto" })
  receivedAt!: string;

  @IsOptional()
  @IsString({ message: "Fecha de entrega debe ser texto" })
  @MaxLength(40, { message: "Fecha de entrega debe ser texto" })
  deliveryDate?: string;

  @IsOptional()
  @IsString({ message: "Notas del técnico deben ser texto" })
  @MaxLength(5000, { message: "Notas del técnico admite hasta 5000 caracteres" })
  technicianNotes?: string;

  @IsOptional()
  @IsString({ message: "Hallazgos adicionales deben ser texto" })
  @MaxLength(5000, { message: "Hallazgos adicionales admite hasta 5000 caracteres" })
  additionalFindings?: string;

  @IsOptional()
  @IsString({ message: "Empleado asignado inválido" })
  @MaxLength(64, { message: "Empleado asignado inválido" })
  assignedEmployeeId?: string | null;

  @IsOptional()
  @IsBoolean({ message: "Tiene garantía debe ser verdadero o falso" })
  hasWarranty?: boolean;

  @IsOptional()
  @IsBoolean({ message: "Tiene garantía extendida debe ser verdadero o falso" })
  hasExtendedWarranty?: boolean;

  @IsOptional()
  @IsInt({ message: "Los días de garantía extendida deben ser un número entero" })
  @Min(0, { message: "Los días de garantía extendida no pueden ser negativos" })
  extendedWarrantyDays?: number;

  @IsOptional()
  @IsArray({ message: "Renglones deben ser una lista" })
  @ValidateNested({ each: true, message: "Renglones contienen un valor inválido" })
  @Type(() => RepairNoteItemInputDto)
  items?: RepairNoteItemInputDto[];

  @IsOptional()
  @ValidateNested({ message: "Anticipo contiene un valor inválido" })
  @Type(() => AdvancePaymentInputDto)
  advancePayment?: AdvancePaymentInputDto;

  @IsOptional()
  @IsBoolean({ message: "Entregar sin registrar el cobro debe ser verdadero o falso" })
  deliverWithoutCollecting?: boolean;

  @IsOptional()
  @IsString({ message: "Clave de idempotencia debe ser texto" })
  @MaxLength(100, { message: "Clave de idempotencia admite hasta 100 caracteres" })
  idempotencyKey?: string;
}
