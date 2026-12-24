export interface PrefetchEntry {
  response: Promise<Response>;
  at: number;
  parsed?: Promise<void>;
  data?: unknown;
}
