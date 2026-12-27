import { useState } from "react";
import { useMediaQuery } from "./use-media-query";
import type { RecordView } from "../types/record-view";

// Teléfono: nada seleccionado hasta tocar una fila (abre la hoja). Tablet: el panel de
// detalle siempre muestra algo, por omisión la primera fila.
export const useRecordSelection = (records: RecordView[]) => {
  const isSplit = useMediaQuery("(min-width: 768px)");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const picked = records.find((record) => record.id === selectedId) ?? null;
  return {
    isSplit,
    selected: picked ?? (isSplit ? (records[0] ?? null) : null),
    select: setSelectedId,
    clear: () => setSelectedId(null),
  };
};
