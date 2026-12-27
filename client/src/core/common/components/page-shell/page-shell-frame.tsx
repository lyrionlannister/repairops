import { BackButton } from "@ui/back-button/back-button";
import type { PageShellFrameProps } from "../../props/page-shell-props";

export const PageShellFrame = ({
  heading,
  action,
  showBack,
  scrollHeader = false,
  fillHeight = false,
  children,
}: PageShellFrameProps) => (
  <div
    className={`flex flex-col ${fillHeight ? "min-h-0 flex-1" : scrollHeader ? "" : "xl:flex-1 xl:min-h-0"}`}
  >
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 pb-4 sm:flex-nowrap sm:gap-4 xl:pb-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {showBack && <BackButton />}
        <div className="min-w-0 space-y-1">{heading}</div>
      </div>

      {action}
    </div>

    <div
      className={`flex flex-1 flex-col gap-4 xl:gap-6 ${
        fillHeight
          ? "min-h-0"
          : scrollHeader
            ? ""
            : "custom-scrollbar overflow-x-clip xl:min-h-0 xl:overflow-x-hidden xl:overflow-y-auto"
      }`}
    >
      {children}
    </div>
  </div>
);
