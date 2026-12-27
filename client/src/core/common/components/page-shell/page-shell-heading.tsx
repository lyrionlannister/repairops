import type { PageShellHeadingProps } from "../../props/page-shell-props";

export const PageShellHeading = ({ title, description }: PageShellHeadingProps) => (
  <>
    <h1 className="text-xl font-semibold tracking-tight sm:text-2xl text-brand-600 dark:text-brand-400">
      {title}
    </h1>
    <p className="line-clamp-2 text-sm sm:line-clamp-none text-gray-500 dark:text-gray-400">{description}</p>
  </>
);
