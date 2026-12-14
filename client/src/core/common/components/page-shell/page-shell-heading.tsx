import type { PageShellHeadingProps } from "../../props/page-shell-props";

export const PageShellHeading = ({ title, description }: PageShellHeadingProps) => (
  <>
    <h1 className="text-2xl font-semibold tracking-tight text-brand-600 dark:text-brand-400">
      {title}
    </h1>
    <p className="text-sm text-gray-500 dark:text-gray-400">{description}</p>
  </>
);
