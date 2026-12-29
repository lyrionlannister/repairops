/**
 * Pagos rechazó la petición con un 4xx. `status` y `code` son los de pagos.
 *
 * No es un `BusinessError`: `message` es el texto de pagos, sirve para el
 * registro y no se muestra al usuario. Un controlador que quiera mostrar algo
 * decide el mensaje según `code`.
 */
export class PaymentsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message = code,
  ) {
    super(message);
    this.name = "PaymentsApiError";
  }
}
