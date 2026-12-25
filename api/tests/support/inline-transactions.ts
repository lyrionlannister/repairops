import { afterEach, beforeEach, vi } from "vitest";
import type { EntityManager } from "typeorm";
import AppDataSource from "../../src/core/config/data-source.js";

// Pruebas unitarias sin base: la transacción corre directo. No se mockea el
// módulo transaction-context porque el pool vmThreads comparte módulos entre
// archivos y el mock les quitaría la transacción real a las de integración.
export function runTransactionsInline(): void {
  beforeEach(() => {
    vi.spyOn(AppDataSource, "transaction").mockImplementation(((
      run: (manager: EntityManager) => Promise<unknown>,
    ) => run({} as EntityManager)) as typeof AppDataSource.transaction);
  });
  afterEach(() => {
    vi.mocked(AppDataSource.transaction).mockRestore();
  });
}
