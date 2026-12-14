import type { ReactNode } from "react";

export type PageShellSkeletonProps = {
  // Con el texto real de la vista el encabezado se pinta mientras baja su chunk.
  title?: string;
  description?: string;
  scrollHeader?: boolean;
  children?: ReactNode;
};
