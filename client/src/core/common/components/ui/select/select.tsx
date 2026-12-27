import type { FC } from "react";
import { useFieldId } from "../../../hooks/use-field-id";
import type { SelectProps } from "../../../props/select-props";

export const Select: FC<SelectProps> = ({
  value,
  onChange,
  options,
  label,
  placeholder,
  disabled = false,
  className = "",
}) => {
  const id = useFieldId();

  return (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className={`h-11 w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-gray-800 shadow-theme-xs transition-colors duration-200 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 ${className}`}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  );
};
