import type { StatusStats } from "../types/status-stats.types.js";

export const toStatusStats = (rows: Array<{ status: string; count: number }>): StatusStats => ({
  total: rows.reduce((sum, row) => sum + Number(row.count), 0),
  byStatus: Object.fromEntries(rows.map((row) => [row.status, Number(row.count)])),
});
