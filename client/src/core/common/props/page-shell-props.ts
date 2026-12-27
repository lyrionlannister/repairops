import type { ReactNode } from "react";

export type PageShellProps = {
  title: string;
  description: string;
  action?: ReactNode;
  // true: la página entera crece y scrollea en la capa del layout (scrollbar al borde, título incluido).
  scrollHeader?: boolean;
  // La página ocupa justo el alto disponible y cada panel scrollea por su cuenta.
  fillHeight?: boolean;
  children: ReactNode;
};

export type PageShellFrameProps = {
  heading: ReactNode;
  action?: ReactNode;
  showBack: boolean;
  scrollHeader?: boolean;
  fillHeight?: boolean;
  children: ReactNode;
};

export type PageShellHeadingProps = {
  title: string;
  description: string;
};
