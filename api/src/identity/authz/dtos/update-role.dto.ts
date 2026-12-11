import { ArrayUnique, IsArray, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { TENANT_PERMISSIONS, type TenantPermission } from "../../permissions.js";

export class UpdateRoleDto {
  @IsOptional()
  @IsString({ message: "El nombre debe ser texto" })
  @MaxLength(60, { message: "El nombre no puede pasar de 60 caracteres" })
  name?: string;

  @IsOptional()
  @IsString({ message: "La descripción debe ser texto" })
  @MaxLength(255, { message: "La descripción no puede pasar de 255 caracteres" })
  description?: string | null;

  @IsOptional()
  @IsArray({ message: "Los permisos deben ser una lista" })
  @ArrayUnique({ message: "Permisos repetidos" })
  @IsIn([...TENANT_PERMISSIONS], { each: true, message: "Permiso inválido" })
  permissions?: TenantPermission[];
}
