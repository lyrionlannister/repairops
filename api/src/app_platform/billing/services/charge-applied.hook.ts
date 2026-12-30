import { container, singleton } from "tsyringe";
import type { BillingCharge } from "../entities/billing-charge.entity.js";

/**
 * Reacción a un cobro aprobado cuyo efecto se acaba de aplicar; ocurre una vez por cobro.
 * Corre con el taller en contexto y dentro de la misma transacción: si lanza, no queda nada
 * aplicado.
 */
export interface ChargeAppliedHook {
  onApplied(charge: BillingCharge): Promise<void>;
}

/** Implementación por defecto: no hace nada. */
@singleton()
export class NoopChargeAppliedHook implements ChargeAppliedHook {
  async onApplied(): Promise<void> {}
}

/** Token del contenedor; registrar otra clase en él reemplaza la implementación por defecto. */
export const CHARGE_APPLIED_HOOK = Symbol("ChargeAppliedHook");

container.register(CHARGE_APPLIED_HOOK, { useToken: NoopChargeAppliedHook });
