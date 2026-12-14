import { BackButton } from "@ui/back-button/back-button";
import type { PageShellFrameProps } from "../../props/page-shell-props";

export const PageShellFrame = ({
  heading,
  action,
  showBack,
  scrollHeader = false,
  children,
}: PageShellFrameProps) => (
  <div className={`flex flex-col ${scrollHeader ? "" : "xl:flex-1 xl:min-h-0"}`}>
    <div className="flex shrink-0 flex-col gap-4 pb-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        {showBack && <BackButton />}
        <div className="space-y-1">{heading}</div>
      </div>

      {action}
    </div>

    <div
      className={`flex flex-1 flex-col gap-6 ${scrollHeader ? "" : "custom-scrollbar overflow-x-hidden xl:min-h-0 xl:overflow-y-auto"}`}
    >
      {children}
    </div>
  </div>
);
