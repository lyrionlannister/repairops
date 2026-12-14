import { useCallback, useEffect, useRef } from "react";
import { useSuppliers } from "@commerce/suppliers/hooks/use-suppliers";
import { usePermissions } from "@common/hooks/use-permissions";

// Sin suppliers.read (el técnico) no se piden proveedores: la API los rechazaría. Y solo se
// piden cuando alguna fila visible trae proveedor: la mayoría de las páginas no necesita el catálogo.
export const useSupplierName = (supplierIds: ReadonlyArray<string | null>) => {
  const { suppliers, fetchAll } = useSuppliers();
  const canRead = usePermissions().can("suppliers.read");
  const requested = useRef(false);
  const needed = supplierIds.some(Boolean);

  useEffect(() => {
    if (!canRead || !needed || requested.current) return;
    requested.current = true;
    fetchAll();
  }, [fetchAll, canRead, needed]);

  return useCallback(
    (supplierId: string | null) => suppliers.find((s) => s.id === supplierId)?.name ?? "—",
    [suppliers],
  );
};
