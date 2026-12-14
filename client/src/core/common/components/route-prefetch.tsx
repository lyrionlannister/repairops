import { useState } from "react";
import { useLocation, useParams } from "react-router";
import type { RoutePrefetchProps } from "../props/route-prefetch-props";

// El inicializador de useState corre en el primer render, antes de que Suspense pida el
// chunk de la vista: los GET salen en paralelo con esa descarga. prefetchGet deduplica.
export const RoutePrefetch = ({ prefetch, children }: RoutePrefetchProps) => {
  const params = useParams();
  const { search } = useLocation();
  useState(() => prefetch?.({ params, search }));
  return <>{children}</>;
};
