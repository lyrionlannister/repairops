import { compare, hash } from "bcryptjs";
import { registerDecorator, type ValidationOptions } from "class-validator";

// Política de contraseñas al CREAR/CAMBIAR (OWASP B3): mínimo 12 caracteres
// y máximo 72 BYTES (bcrypt trunca en silencio más allá de 72 bytes, así
// que aceptar más daría una falsa sensación de longitud). No aplica al
// login: una contraseña vieja de 8 sigue entrando, solo no se puede volver
// a fijar una así.
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_BYTES = 72;
const BCRYPT_COST = 10;

export function hashPassword(password: string): Promise<string> {
  return hash(password, BCRYPT_COST);
}

// Hash señuelo con el mismo coste que los reales (generado de un valor
// aleatorio descartado): cuando el correo no existe, el login compara
// contra este hash para que el tiempo de respuesta no delate qué correos
// están registrados (OWASP B3).
const DUMMY_PASSWORD_HASH = "$2b$10$iADp39HGhVZlKboS0SoMSu5s.9k0MyWCvZ7tARD/O3NAP2zgNi6Ta";

// Indirección mínima para poder espiar el compare en tests sin mockear el
// módulo bcryptjs (con pool vmThreads el mock no aplica si otro archivo ya
// importó el servicio).
export const passwordCompare = { compare };

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return passwordCompare.compare(password, passwordHash);
}

export async function verifyPasswordOrDummy(
  password: string,
  passwordHash: string | null | undefined,
): Promise<boolean> {
  const valid = await passwordCompare.compare(password, passwordHash ?? DUMMY_PASSWORD_HASH);
  return passwordHash ? valid : false;
}

// Lista local mínima de contraseñas comunes (OWASP B3): sin servicio
// externo nuevo (un chequeo tipo HaveIBeenPwned exigiría red y una
// dependencia operativa que hoy no existe). No pretende ser exhaustiva:
// corta las obvias que un atacante prueba primero, en inglés y español.
// La comparación es exacta sin importar mayúsculas.
const COMMON_PASSWORDS = new Set([
  "123456789012",
  "123456789123",
  "123123123123",
  "111111111111",
  "000000000000",
  "qwertyuiop12",
  "qwerty123456",
  "password1234",
  "password123",
  "passw0rd1234",
  "contrasena12",
  "contraseña12",
  "clave1234567",
  "admin1234567",
  "administrador",
  "letmein12345",
  "welcome12345",
  "bienvenido12",
  "repairops123",
  "kaltrafix123",
  "taller123456",
  "mexico123456",
  "colombia1234",
  "bogota123456",
  "futbol123456",
  "america12345",
  "chivas123456",
  "iloveyou1234",
  "sunshine1234",
  "princess1234",
  "football1234",
  "baseball1234",
  "superman1234",
  "batman123456",
  "dragon123456",
  "monkey123456",
  "shadow123456",
  "master123456",
  "killer123456",
  "hunter123456",
  "charlie12345",
  "aa1234567890",
  "abcd12345678",
  "1q2w3e4r5t6y",
  "qazwsxedc123",
  "zxcvbnm12345",
  "asdfghjkl123",
]);

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase());
}

export function passwordByteLength(password: string): number {
  return Buffer.byteLength(password, "utf8");
}

// Validadores de DTO para los campos donde se fija contraseña. Mensajes en
// español como el resto de DTOs.
export function IsNotCommonPassword(options?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: "isNotCommonPassword",
      target: object.constructor,
      propertyName,
      options: {
        message: "Esa contraseña es demasiado común, elige otra",
        ...options,
      },
      validator: {
        validate(value: unknown): boolean {
          return typeof value !== "string" || !isCommonPassword(value);
        },
      },
    });
  };
}

export function MaxPasswordBytes(options?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: "maxPasswordBytes",
      target: object.constructor,
      propertyName,
      options: {
        message: `Contraseña debe tener como máximo ${PASSWORD_MAX_BYTES} caracteres`,
        ...options,
      },
      validator: {
        validate(value: unknown): boolean {
          return typeof value !== "string" || passwordByteLength(value) <= PASSWORD_MAX_BYTES;
        },
      },
    });
  };
}
