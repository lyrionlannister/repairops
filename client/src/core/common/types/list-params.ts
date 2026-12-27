export interface ListPaging {
  page: number;
  pageSize: number;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
}

export interface ServerListPaging extends ListPaging {
  // Búsqueda ya asentada en la URL (con la espera entre teclas aplicada).
  query: string;
}

export type ListParamValues = Record<string, string | undefined>;
