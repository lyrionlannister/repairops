import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router";
import { Tags, Upload, Plus, Pencil, Trash2, PackagePlus } from "lucide-react";

import { usePriceList } from "../hooks/use-price-list";
import { ALL_OPTION, usePriceListPage } from "../hooks/use-price-list-page";
import { Alert } from "@ui/alert/alert";
import { useSuppliers } from "@commerce/suppliers/hooks/use-suppliers";
import { Button } from "@ui/button/button";
import { ConfirmModal } from "@ui/modal/confirm-modal";
import { ListToolbar } from "@ui/list/list-toolbar";
import { DataTable } from "@ui/table/data-table";
import { Select } from "@ui/select/select";
import { PageShell } from "@common/components/page-shell/page-shell";
import { formatPrice, priceListDescription } from "../utils/format";
import { toPriceRecord } from "../utils/price-record";
import type { PriceListItem } from "../types/price-list";

export const PriceListPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { saving, remove } = usePriceList();
  const { suppliers, fetchAll: fetchSuppliers } = useSuppliers();

  useEffect(() => {
    fetchSuppliers();
  }, [fetchSuppliers]);

  const initialSuccessMessage =
    location.state?.imported !== undefined
      ? `PDF importado: ${location.state.imported} productos cargados.`
      : null;

  const {
    list,
    deleteConfirmId,
    setDeleteConfirmId,
    successMsg,
    search,
    setSearch,
    activeBrand,
    setActiveBrand,
    activeSupplierId,
    setActiveSupplierId,
    brands,
    hasFilters,
    handleDelete,
  } = usePriceListPage({ remove, initialSuccessMessage });

  const addToInventory = (item: PriceListItem) =>
    navigate("/commerce/inventory/new", {
      state: {
        prefillFromPriceList: {
          name: `${item.brand} ${item.model}`,
          costPrice: String(item.price),
          supplierId: item.supplierId,
        },
      },
    });

  return (
    <PageShell
      title="Lista de Precios"
      description={priceListDescription(list.total, hasFilters, list.loading)}
      action={
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" onClick={() => navigate("/commerce/price-list/import")}>
            <Upload className="mr-1.5 size-4" />
            Importar PDF
          </Button>
          <Button variant="primary" onClick={() => navigate("/commerce/price-list/new")}>
            <Plus className="mr-1.5 size-4" />
            Nuevo producto
          </Button>
        </div>
      }
    >
      {successMsg && <Alert variant="success" title="Listo" message={successMsg} />}
      <ListToolbar
        search={{ value: search, onChange: setSearch, placeholder: "Buscar marca o modelo" }}
      >
        <div className="grid grid-cols-2 gap-2 xl:w-112">
          <Select
            label="Marca"
            value={activeBrand}
            onChange={setActiveBrand}
            options={[
              { value: ALL_OPTION, label: "Marca" },
              ...brands.map((brand) => ({ value: brand, label: brand })),
            ]}
          />
          <Select
            label="Proveedor"
            value={activeSupplierId}
            onChange={setActiveSupplierId}
            options={[
              { value: ALL_OPTION, label: "Proveedor" },
              ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
            ]}
          />
        </div>
      </ListToolbar>

      <DataTable
        loading={list.loading}
        error={list.items.length === 0 ? list.error : null}
        onRetry={() => void list.refetch()}
        loadingText="Cargando lista de precios..."
        isEmpty={list.items.length === 0}
        empty={{
          icon: <Tags />,
          title: hasFilters ? "Sin resultados para la búsqueda." : "No hay productos en la lista de precios.",
          description: hasFilters
            ? "Prueba con otra marca, proveedor o término."
            : "Importa un PDF o agrega uno manualmente.",
          action: !hasFilters && (
            <Button
              variant="primary"
              startIcon={<Plus className="size-4" />}
              onClick={() => navigate("/commerce/price-list/new")}
            >
              Nuevo producto
            </Button>
          ),
        }}
        pagination={{
          page: list.page,
          pageSize: list.pageSize,
          totalPages: list.totalPages,
          totalItems: list.total,
          startIndex: list.startIndex,
          onPageChange: list.setPage,
          onPageSizeChange: list.setPageSize,
        }}
        records={list.items.map((item) =>
          toPriceRecord(item, {
            onAddToInventory: addToInventory,
            onEdit: (id) => navigate(`/commerce/price-list/${id}/edit`),
            onRequestDelete: setDeleteConfirmId,
          }),
        )}
        className="min-w-225"
        colgroup={
          <colgroup>
            <col />
            <col />
            <col className="w-36" />
            <col className="w-36" />
            <col className="w-44" />
          </colgroup>
        }
        header={
          <tr className="border-b border-gray-200 dark:border-gray-800">
            <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
              Marca
            </th>
            <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
              Modelo
            </th>
            <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
              Proveedor
            </th>
            <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
              Precio
            </th>
            <th className="px-4 py-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400">
              Acciones
            </th>
          </tr>
        }
      >
        <tbody>
          {list.items.map((item) => (
            <tr
              key={item.id}
              className="border-b border-gray-100 transition-colors last:border-0 hover:bg-gray-50 dark:border-gray-800/50 dark:hover:bg-white/2"
            >
              <td className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">{item.brand}</td>
              <td className="px-4 py-4 text-sm font-medium text-gray-800 dark:text-white/90">
                {item.model}
              </td>
              <td className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400">
                {item.supplier?.name ?? "—"}
              </td>
              <td className="px-4 py-4 text-right text-sm text-gray-700 dark:text-gray-300 tabular-nums">
                {formatPrice(item.price)}
              </td>
              <td className="px-4 py-4 text-right">
                <div className="flex items-center justify-end gap-1">
                  <button
                    onClick={() => addToInventory(item)}
                    title="Agregar a inventario"
                    aria-label="Agregar a inventario"
                    className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/30"
                  >
                    <PackagePlus className="size-4" />
                  </button>
                  <button
                    onClick={() => navigate(`/commerce/price-list/${item.id}/edit`)}
                    title="Editar"
                    aria-label="Editar"
                    className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/30"
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    onClick={() => setDeleteConfirmId(item.id)}
                    title="Eliminar"
                    aria-label="Eliminar"
                    className="inline-flex size-11 items-center justify-center rounded-lg xl:size-8 text-gray-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>

      <ConfirmModal
        isOpen={deleteConfirmId !== null}
        title="Eliminar producto"
        message="¿Eliminar este producto de la lista de precios? Esta acción no se puede deshacer."
        danger
        loading={saving}
        onConfirm={() => deleteConfirmId && handleDelete(deleteConfirmId)}
        onClose={() => setDeleteConfirmId(null)}
      />
    </PageShell>
  );
};
