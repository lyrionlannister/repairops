import { Boxes, LayoutDashboard, ShoppingCart, Wrench } from "lucide-react";
import type { BottomNavItem } from "./types/bottom-nav-item";

export const BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  { label: "Inicio", path: "/home", icon: LayoutDashboard, permissions: ["dashboard.read"] },
  {
    label: "Notas",
    path: "/commerce/repair-notes",
    icon: Wrench,
    permissions: ["repair-notes.read", "repair-notes.read.own"],
  },
  { label: "Vender", path: "/commerce/sales/new", icon: ShoppingCart, permissions: ["sales.create"] },
  {
    label: "Inventario",
    path: "/commerce/inventory",
    icon: Boxes,
    permissions: ["inventory.read", "inventory.lookup"],
  },
];
