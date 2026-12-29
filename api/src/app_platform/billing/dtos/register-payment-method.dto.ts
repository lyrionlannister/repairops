import { IsObject } from "class-validator";

/** `data` lleva los campos de la pasarela del país, ya tokenizados; los valida pagos. */
export class RegisterPaymentMethodDto {
  @IsObject({ message: "Faltan los datos del método de pago" })
  data!: Record<string, unknown>;
}
