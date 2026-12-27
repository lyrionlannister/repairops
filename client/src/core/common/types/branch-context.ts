export interface BranchRecord {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  isActive: boolean;
  // Solo para el personal: su sucursal principal (la activa, no la puede cambiar).
  isPrimary?: boolean;
}

export type BranchContextType = {
  // Solo las sucursales permitidas: el owner recibe todas; el personal, las suyas.
  branches: BranchRecord[];
  // Sucursal que se está viendo. "all" solo existe para el owner.
  activeBranchId: string;
  // Sucursal concreta en la que se registra algo (ventas, notas, caja...). Igual a la activa;
  // si el owner mira "Todas", la última sucursal concreta que eligió (o la primera activa).
  workingBranchId: string;
  workingBranchName: string;
  // true cuando /branches ya respondió (o falló): antes de eso activeBranchId puede cambiar.
  ready: boolean;
  // Solo el owner cambia de sucursal; el personal tiene la suya fija.
  canSwitch: boolean;
  setActiveBranchId: (id: string) => void;
  refreshBranches: () => Promise<void>;
};
