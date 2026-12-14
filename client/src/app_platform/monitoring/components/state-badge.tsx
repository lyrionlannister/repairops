import type { FC } from "react";
import { STATE_BADGE_CLASS, STATE_LABEL } from "../utils/labels";
import type { StateBadgeProps } from "../props/state-badge-props";

export const StateBadge: FC<StateBadgeProps> = ({ state }) => (
  <span
    className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STATE_BADGE_CLASS[state]}`}
  >
    {STATE_LABEL[state]}
  </span>
);
