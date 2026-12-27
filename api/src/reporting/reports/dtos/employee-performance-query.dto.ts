import "reflect-metadata";
import { IsOptional, IsString, MaxLength } from "class-validator";
import { ReportPeriodQueryDto } from "./report-period-query.dto.js";

export class EmployeePerformanceQueryDto extends ReportPeriodQueryDto {
  @IsOptional()
  @IsString({ message: "Empleado inválido" })
  @MaxLength(64, { message: "Empleado inválido" })
  employeeId?: string;
}
