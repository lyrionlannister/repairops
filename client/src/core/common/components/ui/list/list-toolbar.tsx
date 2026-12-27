import type { FC } from "react";
import type { ListToolbarProps } from "../../../props/list-toolbar-props";
import { SearchInput } from "./search-input";

// Se queda fija al bajar por la lista; el top negativo compensa el padding del área con
// scroll de AppShell (p-4 / md:p-6).
export const ListToolbar: FC<ListToolbarProps> = ({ search, children }) => (
  <div className="sticky -top-4 z-20 flex shrink-0 flex-col gap-2 bg-gray-50 py-2 md:-top-6 xl:static xl:flex-row xl:items-center xl:gap-4 xl:py-0 dark:bg-gray-950">
    <SearchInput {...search} className="xl:w-96 xl:shrink-0" />
    {children}
  </div>
);
