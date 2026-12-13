import { useLocation } from "react-router";

import { PageMeta } from "@common/pages/page-meta";
import { PageShellFrame } from "./page-shell-frame";
import type { PageShellProps } from "../../props/page-shell-props";

export const PageShell = ({
  title,
  description,
  action,
  scrollHeader = false,
  children,
}: PageShellProps) => {
  const { pathname } = useLocation();

  return (
    <>
      <PageMeta title={title} description={description} />
      <PageShellFrame
        showBack={pathname !== "/home"}
        scrollHeader={scrollHeader}
        action={action}
        heading={
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-brand-600 dark:text-brand-400">
              {title}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">{description}</p>
          </>
        }
      >
        {children}
      </PageShellFrame>
    </>
  );
};
