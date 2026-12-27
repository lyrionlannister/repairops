import { IsEmail, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, Min, MinLength, IsArray, ArrayNotEmpty, ArrayUnique, ValidateIf, MaxLength } from "class-validator";
import { PayCycle } from "../entities/user.entity.js";
import { IsNotCommonPassword, MaxPasswordBytes, PASSWORD_MIN_LENGTH } from "../helpers/password.js";

const PAY_CYCLES: PayCycle[] = ["weekly", "biweekly", "monthly"];

export class UpdateEmployeeDto {
  @IsNotEmpty({ message: "Nombre requerido" })
  @IsString({ message: "Nombre debe ser texto" })
  @MaxLength(100, { message: "Nombre admite hasta 100 caracteres" })
  firstName!: string;

  @IsNotEmpty({ message: "Apellido requerido" })
  @IsString({ message: "Apellido debe ser texto" })
  @MaxLength(100, { message: "Apellido admite hasta 100 caracteres" })
  lastName!: string;

  @IsNotEmpty({ message: "Correo electrónico requerido" })
  @IsEmail({}, { message: "Correo electrónico inválido" })
  email!: string;

  // Opcional a proposito: dejarlo vacio significa "no cambiar la
  // contrasena actual" (a diferencia de CreateEmployeeDto, donde si es
  // obligatorio).
  @IsOptional()
  @IsString({ message: "Contraseña debe ser texto" })
  @MinLength(PASSWORD_MIN_LENGTH, {
    message: `Contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`,
  })
  @MaxPasswordBytes()
  @IsNotCommonPassword()
  password?: string;

  // Sin roles se conservan los actuales.
  @IsOptional()
  @IsArray({ message: "Roles deben ser una lista" })
  @ArrayNotEmpty({ message: "Elige al menos un rol" })
  @ArrayUnique({ message: "Roles repetidos" })
  @IsString({ each: true, message: "Rol inválido" })
  @MaxLength(64, { each: true, message: "Rol inválido" })
  roles?: string[];

  @IsOptional()
  @IsNumber({}, { message: "Salario debe ser numérico" })
  @Min(0, { message: "Salario no puede ser negativo" })
  salaryAmount?: number;

  // Sin ciclo no se puede prorratear el sueldo en el reporte de productividad.
  @ValidateIf((dto: { salaryAmount?: number; payCycle?: PayCycle }) => (dto.salaryAmount ?? 0) > 0 || dto.payCycle !== undefined)
  @IsIn(PAY_CYCLES, { message: "Elige el ciclo de pago del salario" })
  payCycle?: PayCycle;

  // Sucursales del usuario (obligatorio para quien no es owner; el owner accede a todas).
  @IsOptional()
  @IsArray({ message: "Sucursales deben ser una lista" })
  @IsString({ each: true, message: "Sucursales contienen un valor inválido" })
  @MaxLength(64, { each: true, message: "Sucursales contienen un valor inválido" })
  branchIds?: string[];

  @IsOptional()
  @IsString({ message: "Sucursal principal inválida" })
  @MaxLength(64, { message: "Sucursal principal inválida" })
  primaryBranchId?: string;
}
