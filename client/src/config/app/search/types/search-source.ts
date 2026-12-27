import type { Permission } from "@common/types/auth/permission";

export interface SearchHit {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  amount?: string;
}

export interface SearchSource {
  key: string;
  label: string;
  path: string;
  permissions: Permission[];
  // Clientes no pertenecen a una sucursal: su listado no se filtra por la activa.
  byBranch: boolean;
  allHref: (query: string) => string;
  toHit: (item: never) => SearchHit;
}

export interface SearchGroup {
  key: string;
  label: string;
  hits: SearchHit[];
  total: number;
  allHref: string;
}
