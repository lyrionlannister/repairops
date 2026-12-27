export interface FilterChipOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}
