export interface EmployeeOption {
  id: string;
  firstName: string;
  lastName: string;
  isActive: boolean;
  // PublicIds de los roles del tenant; systemRoleKeys trae las claves de los
  // roles del sistema (owner/cashier/technician/employee) que tenga.
  roles: string[];
  systemRoleKeys: string[];
}
