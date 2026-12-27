import type { FilterChipOption } from "@common/types/filter-chips";

export const PRESENCE_OPTIONS: Array<FilterChipOption<"all" | "online">> = [
  { value: "all", label: "Todos" },
  { value: "online", label: "Conectados ahora" },
];
