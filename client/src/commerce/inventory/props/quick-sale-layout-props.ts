import type { ComponentProps, ReactNode } from "react";

export interface QuickSaleLayoutProps {
  main: ReactNode;
  aside: ReactNode;
  onSubmit?: ComponentProps<"form">["onSubmit"];
  busy?: boolean;
}
