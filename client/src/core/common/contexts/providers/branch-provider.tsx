import { useCallback, useEffect, useMemo, useState } from "react";
import { useApiClient } from "../../hooks/use-api-client";
import { useCurrentUser } from "../../hooks/use-current-user";
import { BranchContext } from "../branch-context";
import { ALL_BRANCHES } from "../../utils/all-branches";
import { readStoredBranch, storeBranch } from "../../utils/active-branch-storage";
import type { BranchRecord } from "../../types/branch-context";

// Única fuente de la sucursal activa del cliente. El API es quien valida (cualquier
// branchId que mande el cliente se comprueba contra el tenant y el alcance del usuario);
// este contexto solo evita que cada pantalla decida por su cuenta.
export const BranchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { apiClient } = useApiClient();
  const currentUser = useCurrentUser();
  const [isOwner, setIsOwner] = useState(false);

  // Solo el rol Administrador (systemKey "owner") accede a todas las
  // sucursales. Los roles de la sesión viajan como publicIds, así que se
  // resuelve contra el catálogo del tenant; sin permiso users.read la
  // llamada falla y se asume que no es administrador.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient("/auth/roles");
        if (!res.ok || cancelled) return;
        const catalog = (await res.json()) as Array<{ publicId: string; systemKey: string | null }>;
        const ownerId = catalog.find((role) => role.systemKey === "owner")?.publicId;
        if (!cancelled)
          setIsOwner(ownerId !== undefined && (currentUser?.roles ?? []).includes(ownerId));
      } catch {
        // noop: sin catálogo, el selector queda en su sucursal principal
      }
    })();
    return () => {
      cancelled = true;
    };
    // currentUser sale de sessionStorage: se lee una vez al montar el shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiClient]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [activeBranchId, setActiveBranchIdState] = useState<string>(
    () => readStoredBranch() ?? "",
  );
  const [lastSpecificBranchId, setLastSpecificBranchId] = useState<string>("");
  const [ready, setReady] = useState(() => Boolean(readStoredBranch()));

  const setActiveBranchId = useCallback(
    (id: string) => {
      if (!isOwner) return;
      setActiveBranchIdState(id);
      storeBranch(id);
      if (id !== ALL_BRANCHES) setLastSpecificBranchId(id);
    },
    [isOwner],
  );

  const refreshBranches = useCallback(async () => {
    try {
      const res = await apiClient("/branches");
      if (!res.ok) return;
      const data = (await res.json()) as BranchRecord[];
      setBranches(data);

      const active = data.filter((b) => b.isActive);
      setActiveBranchIdState((prev) => {
        // Personal: siempre su sucursal principal, sin importar lo guardado.
        if (!isOwner) {
          const own = active.find((b) => b.isPrimary)?.id ?? active[0]?.id ?? "";
          storeBranch(own);
          return own;
        }
        // Owner: lo guardado si sigue siendo válido; si no, todas (o la única que hay).
        if (prev === ALL_BRANCHES && active.length > 1) return prev;
        if (prev && data.some((b) => b.id === prev)) return prev;
        const fallback = active.length > 1 ? ALL_BRANCHES : (active[0]?.id ?? data[0]?.id ?? "");
        if (fallback) storeBranch(fallback);
        return fallback;
      });
    } catch {
      // noop: la app sigue usable, solo sin selector de sucursal poblado
    } finally {
      setReady(true);
    }
  }, [apiClient, isOwner]);

  useEffect(() => {
    refreshBranches();
  }, [refreshBranches]);

  const value = useMemo(() => {
    const firstActive = branches.find((b) => b.isActive)?.id ?? branches[0]?.id ?? "";
    const workingBranchId =
      activeBranchId !== ALL_BRANCHES && activeBranchId
        ? activeBranchId
        : lastSpecificBranchId && branches.some((b) => b.id === lastSpecificBranchId)
          ? lastSpecificBranchId
          : firstActive;
    return { branches, activeBranchId, workingBranchId, ready, canSwitch: isOwner, setActiveBranchId, refreshBranches };
  }, [branches, activeBranchId, lastSpecificBranchId, ready, isOwner, setActiveBranchId, refreshBranches]);

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
};
