import { vi } from "vitest";

// Mock de TenantScopedDao.findByIds que responde la misma fila para cualquier id pedido
// (o ninguna), igual que los mocks de findById con mockResolvedValue.
export const findByIdsReturning = <T>(row: T | null | undefined) =>
  vi.fn(async (ids: Array<string | number>) => new Map(row ? ids.map((id) => [String(id), row]) : []));
