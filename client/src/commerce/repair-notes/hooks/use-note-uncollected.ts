import { useEffect, useState } from "react";
import { useApiClient } from "@common/hooks/use-api-client";
import { uncollectedCents } from "../utils/note-balance";
import type { RepairNoteRecord } from "../types/repair-notes";
import type { NotePaymentRow } from "../types/repair-note-delivery";

export const useNoteUncollected = (note: RepairNoteRecord | null): number => {
  const { apiClient } = useApiClient();
  const [cents, setCents] = useState(0);
  const noteId = note?.status === "delivered" ? note.id : null;
  const totalValue = note?.totalValue ?? 0;

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!noteId) return 0;
      const response = await apiClient(`/repair-notes/${noteId}/payments`);
      if (!response.ok) return 0;
      return uncollectedCents(totalValue, (await response.json()) as NotePaymentRow[]);
    };
    load()
      .catch(() => 0)
      .then((value) => {
        if (active) setCents(value);
      });
    return () => {
      active = false;
    };
  }, [noteId, totalValue, apiClient]);

  return cents;
};
