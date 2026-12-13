import { use } from "react";
import type { ComponentType } from "react";

// Como React.lazy, pero si el módulo ya cargó (preload) renderiza la vista directo: React.lazy
// siempre suspende en su primer render, y tras mostrar el fallback React retrasa el contenido
// hasta ~300 ms (throttle de Suspense) aunque el chunk ya estuviera listo.
export const lazyPage = <K extends string>(
  load: () => Promise<Record<K, ComponentType>>,
  name: K,
) => {
  let page: ComponentType | undefined;
  let pending: Promise<ComponentType> | undefined;
  const preload = () =>
    (pending ??= load().then((module) => {
      page = module[name];
      return page;
    }));
  const LazyPage = () => {
    const Page = page ?? use(preload());
    return <Page />;
  };
  return Object.assign(LazyPage, { preload });
};
