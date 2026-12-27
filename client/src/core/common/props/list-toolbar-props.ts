import type { ReactNode } from "react";
import type { SearchInputProps } from "./search-input-props";

export interface ListToolbarProps {
  search: Pick<SearchInputProps, "value" | "onChange" | "placeholder">;
  children?: ReactNode;
}
