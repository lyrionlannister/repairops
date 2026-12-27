import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";

import { useServiceTypes } from "@common/hooks/use-service-types";
import { usePermissions } from "@common/hooks/use-permissions";
import { useCurrentUser } from "@common/hooks/use-current-user";
import { useEmployees } from "@identity/users/hooks/use-employees";
import { NEXT_STATUS, useRepairNotes } from "./use-repair-notes";
import { useRepairNoteDelivery } from "./use-repair-note-delivery";
import { deviceServiceTypeNames } from "../utils/devices";
import { peekPrefetched } from "@common/utils/prefetch";
import type { RepairNoteItemRecord, RepairNoteRecord } from "../types/repair-notes";
import { centsToAmount } from "@common/utils/money";
import { useNoteUncollected } from "./use-note-uncollected";
import type { DetailItemLine, SavedKind } from "../types/repair-note-detail";

export const useRepairNoteDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { can, canAny } = usePermissions();
  const currentUser = useCurrentUser();
  const {
    note,
    loading,
    error,
    fetchNote,
    fetchNoteItems,
    cancelNote,
    deleteNote,
    changeStatus,
  } = useRepairNotes(peekPrefetched<RepairNoteRecord>(`/repair-notes/${id}`) ?? null);
  const { employees, fetchAll: fetchEmployees } = useEmployees();
  const { serviceTypes, fetchAll: fetchServiceTypes } = useServiceTypes();

  const [itemRecords, setItemRecords] = useState<RepairNoteItemRecord[]>([]);
  const [confirm, setConfirm] = useState<"cancel" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const delivery = useRepairNoteDelivery(note, () => {
    if (id) fetchNote(id);
  });

  // Lo manda el formulario al terminar de guardar, para avisar que ya se puede imprimir.
  const navigationState = location.state as { saved?: SavedKind; collect?: boolean } | null;
  const saved = navigationState?.saved ?? null;
  const uncollected = useNoteUncollected(note);

  // Se quita del historial al abrirlo: recargar la página no debe volver a abrir el cobro.
  const collectOpened = useRef(false);
  const mustCollect = navigationState?.collect === true && note?.id === id && note?.status === "done";
  useEffect(() => {
    if (!mustCollect || collectOpened.current) return;
    collectOpened.current = true;
    navigate(location.pathname, { replace: true, state: { saved } });
    void delivery.open();
  }, [mustCollect, navigate, location.pathname, saved, delivery]);

  useEffect(() => {
    if (!id) return;
    fetchNote(id);
    fetchNoteItems(id).then(setItemRecords);
    fetchEmployees();
    fetchServiceTypes();
  }, [
    id,
    fetchNote,
    fetchNoteItems,
    fetchEmployees,
    fetchServiceTypes,
  ]);

  const technicianName = useMemo(() => {
    const employee = employees.find((e) => e.id === note?.assignedEmployeeId);
    if (employee) return `${employee.firstName} ${employee.lastName}`;
    // Sin staff.list (el técnico) no hay lista de personal: su propia nota sí se nombra.
    if (currentUser && String(note?.assignedEmployeeId) === String(currentUser.id)) {
      return `${currentUser.firstName} ${currentUser.lastName}`;
    }
    return null;
  }, [employees, note?.assignedEmployeeId, currentUser]);

  const serviceTypeNames = useMemo(
    () => deviceServiceTypeNames(note?.devices ?? [], serviceTypes),
    [note?.devices, serviceTypes],
  );

  const itemLines = useMemo<DetailItemLine[]>(
    () =>
      itemRecords.map((r) => ({
        id: r.id,
        name: r.itemName ?? "Producto",
        quantity: r.quantity,
        unitPrice: r.unitPrice,
      })),
    [itemRecords],
  );

  const confirmAction = useCallback(async () => {
    if (!id || !confirm) return;
    setBusy(true);
    if (confirm === "cancel") {
      await cancelNote(id);
      await fetchNote(id);
      setConfirm(null);
    } else if (await deleteNote(id)) {
      navigate("/commerce/repair-notes");
    } else {
      setConfirm(null);
    }
    setBusy(false);
  }, [id, confirm, cancelNote, deleteNote, fetchNote, navigate]);

  const next = note ? NEXT_STATUS[note.status] : undefined;
  const advance = useCallback(async () => {
    if (!id || !next) return;
    // Entregar no cambia el estado a secas: abre el cobro, y el servidor entrega al registrar los pagos.
    if (next.status === "delivered") {
      await delivery.open();
      return;
    }
    setAdvancing(true);
    await changeStatus(id, next.status);
    setAdvancing(false);
  }, [id, next, changeStatus, delivery]);

  const isClosed = note?.status === "delivered" || note?.status === "cancelled";

  return {
    id,
    note,
    loading,
    error,
    saved,
    technicianName,
    serviceTypeNames,
    itemLines,
    uncollected: uncollected > 0 ? Number(centsToAmount(uncollected)) : null,
    canEdit:
      note?.status !== "cancelled" && canAny("repair-notes.write", "repair-notes.write.own"),
    canCancel: !isClosed && can("repair-notes.write"),
    canDelete:
      note?.status !== "done" && note?.status !== "delivered" && can("repair-notes.delete"),
    confirm,
    setConfirm,
    busy,
    confirmAction,
    nextStep: next ?? null,
    advancing,
    advance,
    deliveryModalProps: delivery.modalProps,
  };
};
