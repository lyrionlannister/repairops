import { Transform } from "class-transformer";
import { IsEmail, IsIn, Length, Matches, MaxLength } from "class-validator";
import { PERSON_TYPES, type PersonType } from "../entities/tenant-fiscal-profile.entity.js";

/** Códigos DIAN de tipo de documento. */
const CO_IDENTIFICATION_TYPES = ["13", "22", "31", "41", "42", "47", "48", "50", "91"] as const;

/** Campos que se piden en todos los países. */
class BaseFiscalProfileDto {
  @IsIn(PERSON_TYPES, { message: "Tipo de persona inválido" })
  personType!: PersonType;

  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @Length(2, 200, { message: "Nombre o razón social debe tener entre 2 y 200 caracteres" })
  legalName!: string;

  @IsEmail({}, { message: "Correo inválido" })
  @MaxLength(254, { message: "Correo admite hasta 254 caracteres" })
  email!: string;
}

export class CoFiscalProfileDto extends BaseFiscalProfileDto {
  @IsIn(CO_IDENTIFICATION_TYPES, { message: "Tipo de identificación inválido" })
  identificationType!: string;

  @Matches(/^[0-9A-Za-z-]{5,20}$/, {
    message: "Número de identificación debe tener de 5 a 20 letras, números o guiones",
  })
  identification!: string;

  @Matches(/^\d{5}$/, { message: "Código de municipio debe tener 5 dígitos" })
  municipalityCode!: string;
}

export class MxFiscalProfileDto extends BaseFiscalProfileDto {
  @Matches(/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/, { message: "RFC inválido" })
  identification!: string;

  @Matches(/^\d{3}$/, { message: "Régimen fiscal debe tener 3 dígitos" })
  taxRegime!: string;

  @Matches(/^\d{5}$/, { message: "Código postal debe tener 5 dígitos" })
  postalCode!: string;
}

export type FiscalProfileInput = CoFiscalProfileDto | MxFiscalProfileDto;
export type FiscalProfileInputType = new () => FiscalProfileInput;

/** Reglas de entrada por país del taller. */
export const FISCAL_PROFILE_INPUTS: Readonly<Record<string, FiscalProfileInputType | undefined>> = {
  CO: CoFiscalProfileDto,
  MX: MxFiscalProfileDto,
};
