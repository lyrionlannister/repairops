import type { FC } from "react";
import { EyeCloseIcon, EyeIcon } from "@common/icons";
import type { PasswordToggleProps } from "@common/props/password-toggle-props";

export const PasswordToggle: FC<PasswordToggleProps> = ({ visible, onToggle }) => {
  const Icon = visible ? EyeIcon : EyeCloseIcon;

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
      className="absolute right-0 top-1/2 z-30 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg"
    >
      <Icon className="size-5 text-gray-500 dark:text-gray-400" />
    </button>
  );
};
