import type { FilterChipsProps } from "../../../props/filter-chips-props";

export const FilterChips = <T extends string>({
  label,
  options,
  value,
  onChange,
}: FilterChipsProps<T>) => (
  <div
    role="group"
    aria-label={label}
    className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto p-0.5"
  >
    {options.map((option) => {
      const active = option.value === value;
      return (
        <button
          key={option.value}
          type="button"
          aria-pressed={active}
          onClick={() => onChange(option.value)}
          className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors ${
            active
              ? "border-brand-600 bg-brand-600 text-white"
              : "border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          }`}
        >
          {option.label}
          {option.count !== undefined && (
            <span
              className={`tabular-nums ${active ? "text-white" : "text-gray-500 dark:text-gray-400"}`}
            >
              {option.count}
            </span>
          )}
        </button>
      );
    })}
  </div>
);
