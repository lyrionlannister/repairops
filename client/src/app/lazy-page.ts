import { lazy } from "react";
import type { ComponentType } from "react";

// Las páginas se exportan con nombre; React.lazy necesita un default.
export const lazyPage = <K extends string>(
  load: () => Promise<Record<K, ComponentType>>,
  name: K,
) => lazy(async () => ({ default: (await load())[name] }));
