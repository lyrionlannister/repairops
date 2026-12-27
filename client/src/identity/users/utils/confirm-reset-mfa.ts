import type { UserRecord } from "../types/users";

export const confirmResetMfa = (user: UserRecord, onReset: (id: string) => void): void => {
  if (
    window.confirm(
      `¿Resetear la verificación en dos pasos de ${user.firstName} ${user.lastName}? Podrá enrolar un dispositivo nuevo desde su perfil.`,
    )
  ) {
    onReset(user.id);
  }
};
