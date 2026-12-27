export interface StatusStats {
  total: number;
  byStatus: Partial<Record<string, number>>;
}
