import type { FC } from "react";
import type { QuickSaleLayoutProps } from "../props/quick-sale-layout-props";

export const QuickSaleLayout: FC<QuickSaleLayoutProps> = ({ main, aside, onSubmit, busy }) => (
  <form
    onSubmit={onSubmit}
    aria-busy={busy || undefined}
    className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3"
  >
    <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3 lg:col-span-2">
      {main}
    </div>
    <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-white/3">
      {aside}
    </div>
  </form>
);
