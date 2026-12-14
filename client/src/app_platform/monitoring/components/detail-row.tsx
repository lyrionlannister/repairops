import type { FC } from "react";
import type { DetailRowProps } from "../props/detail-row-props";

export const DetailRow: FC<DetailRowProps> = ({ label, value }) => (
  <div>
    <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{label}</dt>
    <dd className="mt-1 text-sm text-gray-800 dark:text-white/90">{value}</dd>
  </div>
);
