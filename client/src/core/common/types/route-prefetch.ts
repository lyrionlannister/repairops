export interface RoutePrefetchArgs {
  params: Record<string, string | undefined>;
  search: string;
}

export type RoutePrefetchFn = (args: RoutePrefetchArgs) => void;
