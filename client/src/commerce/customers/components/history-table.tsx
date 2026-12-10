import type { FC, KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import type { HistoryTableProps } from "../props/history-table-props";

export const HistoryTable: FC<HistoryTableProps> = ({ head, empty, rows }) => {
  const navigate = useNavigate();

  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{empty}</p>;
  }

  const openOnKey = (event: KeyboardEvent, href: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      navigate(href);
    }
  };

  return (
    <div className="custom-scrollbar max-h-96 overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-white dark:bg-gray-900">
          <tr className="border-b border-gray-200 dark:border-gray-800">
            {head.map((h) => (
              <th
                key={h}
                className="px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.key}
              role="link"
              tabIndex={0}
              title={row.title}
              onClick={() => navigate(row.href)}
              onKeyDown={(event) => openOnKey(event, row.href)}
              className="cursor-pointer border-b border-gray-100 transition-colors last:border-0 hover:bg-gray-50 focus:bg-gray-50 focus:outline-hidden dark:border-gray-800/50 dark:hover:bg-white/3 dark:focus:bg-white/3"
            >
              {row.cells.map((cell, i) => (
                <td key={i} className="px-3 py-3 text-center text-gray-700 dark:text-gray-300">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
