import { useLocation } from "react-router";

import { PageMeta } from "@common/pages/page-meta";
import { PageShellFrame } from "./page-shell-frame";
import { PageShellHeading } from "./page-shell-heading";
import type { PageShellProps } from "../../props/page-shell-props";

export const PageShell = ({
  title,
  description,
  action,
  scrollHeader = false,
  fillHeight = false,
  children,
}: PageShellProps) => {
  const { pathname } = useLocation();

  return (
    <>
      <PageMeta title={title} description={description} />
      <PageShellFrame
        showBack={pathname !== "/home"}
        scrollHeader={scrollHeader}
        fillHeight={fillHeight}
        action={action}
        heading={<PageShellHeading title={title} description={description} />}
      >
        {children}
      </PageShellFrame>
    </>
  );
};
