import type { FilterChipOption } from "../types/filter-chips";

export interface FilterChipsProps<T extends string = string> {
  label: string;
  options: Array<FilterChipOption<T>>;
  value: T;
  onChange: (value: T) => void;
}
