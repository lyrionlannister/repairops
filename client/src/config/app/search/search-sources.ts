import { toCustomerHit, toInventoryHit, toNoteHit, toSaleHit } from "./search-hits";
import type { SearchSource } from "./types/search-source";

const listHref = (path: string) => (query: string) =>
  `${path}?${new URLSearchParams({ search: query })}`;

export const SEARCH_SOURCES: SearchSource[] = [
  {
    key: "repair-notes",
    label: "Reparaciones",
    path: "/repair-notes",
    permissions: ["repair-notes.read", "repair-notes.read.own"],
    byBranch: true,
    // El listado abre en "En taller": sin status=all escondería las entregadas encontradas aquí.
    allHref: (query) =>
      `/commerce/repair-notes?${new URLSearchParams({ search: query, status: "all" })}`,
    toHit: toNoteHit,
  },
  {
    key: "customers",
    label: "Clientes",
    path: "/customers",
    permissions: ["customers.read", "customers.read.own"],
    byBranch: false,
    allHref: listHref("/commerce/customers"),
    toHit: toCustomerHit,
  },
  {
    key: "inventory",
    label: "Inventario",
    path: "/inventory",
    permissions: ["inventory.read", "inventory.lookup"],
    byBranch: true,
    allHref: listHref("/commerce/inventory"),
    toHit: toInventoryHit,
  },
  {
    key: "sales",
    label: "Ventas",
    path: "/sales",
    permissions: ["sales.read"],
    byBranch: true,
    allHref: listHref("/commerce/sales"),
    toHit: toSaleHit,
  },
];
