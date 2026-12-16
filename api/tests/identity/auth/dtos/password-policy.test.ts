import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it } from "vitest";
import { RegisterUserDto } from "../../../../src/identity/auth/dtos/register-user.dto.js";
import { CreateEmployeeDto } from "../../../../src/identity/auth/dtos/create-employee.dto.js";
import { UpdateEmployeeDto } from "../../../../src/identity/auth/dtos/update-employee.dto.js";
import { ResetPasswordDto } from "../../../../src/identity/auth/dtos/reset-password.dto.js";
import { LoginUserDto } from "../../../../src/identity/auth/dtos/login-user.dto.js";

// OWASP B3: al fijar contraseña, mínimo 12, máximo 72 bytes y nada de
// contraseñas comunes. Al login no hay mínimo: las viejas siguen entrando.
const errorsOf = async (dtoClass: new () => object, body: Record<string, unknown>) => {
  const errors = await validate(plainToInstance(dtoClass, body), { whitelist: true });
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
};

const registerBody = (password: string) => ({
  firstName: "Ana",
  lastName: "Pérez",
  email: "ana@example.com",
  password,
});

describe("política de contraseñas en DTOs", () => {
  it("registro rechaza menos de 12 y acepta 12+", async () => {
    expect(await errorsOf(RegisterUserDto, registerBody("corta12345"))).not.toHaveLength(0);
    expect(await errorsOf(RegisterUserDto, registerBody("clave-larga-123"))).toHaveLength(0);
  });

  it("registro rechaza contraseñas comunes aunque tengan 12+", async () => {
    const errors = await errorsOf(RegisterUserDto, registerBody("Password1234"));
    expect(errors.join(" ")).toContain("demasiado común");
  });

  it("máximo 72 bytes: 73 ASCII no, y los multibyte cuentan por byte", async () => {
    expect(await errorsOf(RegisterUserDto, registerBody("a".repeat(72)))).toHaveLength(0);
    expect(await errorsOf(RegisterUserDto, registerBody("a".repeat(73)))).not.toHaveLength(0);
    // 40 caracteres pero 80 bytes en UTF-8: bcrypt truncaría en silencio.
    expect(await errorsOf(RegisterUserDto, registerBody("á".repeat(40)))).not.toHaveLength(0);
  });

  it("empleado (crear y editar) y reset aplican la misma política", async () => {
    const employee = {
      firstName: "Ana",
      lastName: "Pérez",
      email: "ana@example.com",
      roles: ["cashier"],
    };
    expect(
      await errorsOf(CreateEmployeeDto, { ...employee, password: "corta12345" }),
    ).not.toHaveLength(0);
    expect(
      await errorsOf(UpdateEmployeeDto, { ...employee, password: "corta12345" }),
    ).not.toHaveLength(0);
    // Editar sin contraseña sigue válido (no cambiarla).
    expect(await errorsOf(UpdateEmployeeDto, employee)).toHaveLength(0);
    expect(
      await errorsOf(ResetPasswordDto, { token: "a".repeat(64), password: "corta12345" }),
    ).not.toHaveLength(0);
    expect(
      await errorsOf(ResetPasswordDto, { token: "a".repeat(64), password: "clave-larga-123" }),
    ).toHaveLength(0);
  });

  it("login no exige el mínimo nuevo (contraseñas viejas entran)", async () => {
    expect(
      await errorsOf(LoginUserDto, { email: "ana@example.com", password: "vieja123" }),
    ).toHaveLength(0);
  });
});
