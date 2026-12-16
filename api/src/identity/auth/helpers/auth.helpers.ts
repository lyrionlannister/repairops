import { createHash } from "node:crypto";
import type { ValidationIssue } from "../types/auth.types.js";
import type { User } from "../entities/user.entity.js";

export function getValidationMessages(errors: ValidationIssue[]): string {
  return errors.flatMap((err) => Object.values(err.constraints || {})).join(", ");
}

// Solo se guarda el hash SHA-256 de un token opaco (refresh o invitación):
// si la base se filtra, los tokens no sirven sin el valor en claro.
export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export const withoutPassword = ({ password, ...rest }: User): Omit<User, "password"> => rest;
