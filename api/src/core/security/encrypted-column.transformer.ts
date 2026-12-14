import type { ValueTransformer } from "typeorm";
import { decrypt, encrypt } from "./encryption.js";

// La AAD fija por columna ("tabla.columna") impide copiar un valor cifrado
// a otra columna y que descifre. No lo ata a la fila: el transformer de
// TypeORM no recibe la entidad.
export function encryptedColumn(aad: string): ValueTransformer {
  return {
    to(value: string | null | undefined): string | null {
      if (value === null || value === undefined) return null;
      return encrypt(value, aad);
    },
    from(value: string | null | undefined): string | null {
      if (value === null || value === undefined) return null;
      return decrypt(value, aad);
    },
  };
}
