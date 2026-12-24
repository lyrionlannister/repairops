export const repairNotePath = (id: string): string => `/commerce/repair-notes/${id}`;

export const quotePath = (id: string): string => `/commerce/quotes/${id}/edit`;

// Ventas y apartados no tienen página de detalle: se abre su listado ya filtrado.
export const salePath = (saleNumber: number | string): string =>
  `/commerce/sales?search=${encodeURIComponent(String(saleNumber))}`;

export const layawaysPath = (customerName: string): string =>
  `/commerce/layaways?search=${encodeURIComponent(customerName)}`;
