import type { SkeletonVariant } from "../../../types/skeleton";
import type { FC } from "react";
import type { SkeletonProps } from "../../../props/skeleton-props";

const VARIANT_DEFAULTS: Record<SkeletonVariant, { width: string; height: string; radius: string }> = {
  text: { width: "w-full", height: "h-4", radius: "rounded" },
  block: { width: "w-full", height: "h-full", radius: "rounded-xl" },
  circle: { width: "w-10", height: "h-10", radius: "rounded-full" },
};

// En el CSS de Tailwind w-full/h-full quedan después de w-28/h-8, así que un default
// en la misma lista ganaría al tamaño que pasa el caller: solo se agrega si no trae uno.
const hasBase = (className: string, prefixes: string[]) =>
  className.split(/\s+/).some((token) => prefixes.some((prefix) => token.startsWith(prefix)));

export const Skeleton: FC<SkeletonProps> = ({ variant = "text", className = "" }) => {
  const defaults = VARIANT_DEFAULTS[variant];
  const classes = [
    "block bg-gray-200 motion-safe:animate-pulse dark:bg-gray-800",
    hasBase(className, ["w-", "size-"]) ? "" : defaults.width,
    hasBase(className, ["h-", "size-"]) ? "" : defaults.height,
    hasBase(className, ["rounded"]) ? "" : defaults.radius,
    className,
  ];
  return <span aria-hidden="true" className={classes.filter(Boolean).join(" ")} />;
};
