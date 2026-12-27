import type { FC } from "react";
import { Search, X } from "lucide-react";
import type { SearchInputProps } from "../../../props/search-input-props";

export const SearchInput: FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder,
  autoFocus = false,
  className = "",
}) => (
  <div className={`relative ${className}`}>
    <Search
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400"
    />
    <input
      type="text"
      inputMode="search"
      enterKeyHint="search"
      autoComplete="off"
      autoFocus={autoFocus}
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-11 w-full rounded-xl border border-gray-300 bg-white pr-11 pl-9 text-base text-gray-800 placeholder:text-gray-500 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/20 focus:outline-hidden sm:text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-gray-400"
    />
    {value && (
      <button
        type="button"
        aria-label="Borrar búsqueda"
        onClick={() => onChange("")}
        className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-xl text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
      >
        <X className="size-4" />
      </button>
    )}
  </div>
);
