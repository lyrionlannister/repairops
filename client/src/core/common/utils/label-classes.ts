const TEXT_SIZE = /^text-(xs|sm|base|lg|\d*xl)$/;

// Sin tailwind-merge: en el CSS de Tailwind text-gray-700 queda después de text-gray-500,
// así que el default solo se agrega si el caller no trae su propio color, tamaño o margen.
export const labelClassName = (className = ""): string => {
  const tokens = className.split(/\s+/).filter(Boolean);
  const hasSize = tokens.some((token) => TEXT_SIZE.test(token));
  const hasColor = tokens.some((token) => token.startsWith("text-") && !TEXT_SIZE.test(token));
  const hasMargin = tokens.some((token) => /^m[by]?-/.test(token));
  return [
    "block font-medium dark:text-gray-400",
    hasMargin ? "" : "mb-1.5",
    hasSize ? "" : "text-sm",
    hasColor ? "" : "text-gray-700",
    className,
  ]
    .filter(Boolean)
    .join(" ");
};
