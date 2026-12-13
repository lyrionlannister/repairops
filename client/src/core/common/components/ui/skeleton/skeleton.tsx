import type { FC } from "react";
import type { SkeletonProps } from "../../../props/skeleton-props";

const VARIANT_CLASS: Record<NonNullable<SkeletonProps["variant"]>, string> = {
  text: "h-4 w-full rounded",
  block: "h-full w-full rounded-xl",
  circle: "size-10 rounded-full",
};

export const Skeleton: FC<SkeletonProps> = ({ variant = "text", className = "" }) => (
  <span
    aria-hidden="true"
    className={`block bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800 ${VARIANT_CLASS[variant]} ${className}`}
  />
);
