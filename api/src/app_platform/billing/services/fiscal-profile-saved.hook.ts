import { container, singleton } from "tsyringe";
import type { TenantFiscalProfile } from "../entities/tenant-fiscal-profile.entity.js";

/**
 * Reacción a un perfil fiscal guardado. Corre con el taller en contexto y dentro de la misma
 * transacción que el guardado: si lanza, el perfil no se guarda.
 */
export interface FiscalProfileSavedHook {
  onSaved(profile: TenantFiscalProfile): Promise<void>;
}

/** Implementación por defecto: no hace nada. */
@singleton()
export class NoopFiscalProfileSavedHook implements FiscalProfileSavedHook {
  async onSaved(): Promise<void> {}
}

/** Token del contenedor; registrar otra clase en él reemplaza la implementación por defecto. */
export const FISCAL_PROFILE_SAVED_HOOK = Symbol("FiscalProfileSavedHook");

container.register(FISCAL_PROFILE_SAVED_HOOK, { useToken: NoopFiscalProfileSavedHook });
