import type { FC } from "react";
import { Link } from "react-router";
import type { GlobalSearchGroupProps } from "../../props/global-search-props";

export const GlobalSearchGroup: FC<GlobalSearchGroupProps> = ({ group, onNavigate }) => (
  <section aria-label={group.label}>
    <div className="flex items-center justify-between">
      <h3 className="text-xs font-semibold text-gray-600 dark:text-gray-300">{group.label}</h3>
      {group.total > group.hits.length && (
        <Link
          to={group.allHref}
          onClick={onNavigate}
          aria-label={`Ver los ${group.total} resultados en ${group.label}`}
          className="flex min-h-11 items-center px-1 text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
        >
          Ver los {group.total}
        </Link>
      )}
    </div>
    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
      {group.hits.map((hit) => (
        <li key={hit.id}>
          <Link
            to={hit.href}
            onClick={onNavigate}
            className="-mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-white/5"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                {hit.title}
              </span>
              <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                {hit.subtitle}
              </span>
            </span>
            {hit.amount && (
              <span className="shrink-0 text-xs font-medium text-gray-600 tabular-nums dark:text-gray-300">
                {hit.amount}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  </section>
);
