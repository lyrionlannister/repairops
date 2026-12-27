import { useEffect, useId, useRef } from "react";
import type { FC } from "react";
import type { Instance } from "flatpickr/dist/types/instance";
import flatpickr from "flatpickr";
import { Spanish } from "flatpickr/dist/l10n/es.js";
import "flatpickr/dist/flatpickr.css";
import "./date-picker.css";
import { Calendar } from "lucide-react";
import { useFieldId } from "../../../hooks/use-field-id";
import type { DatePickerProps } from "../../../props/date-picker-props";
import { clearNativeValidity, handleNativeInvalid } from "../../../utils/native-validation";

const VALUE_FORMAT = "Y-m-d";
const DISPLAY_FORMAT = "d/m/Y";

// Sin altInput a propósito: React 19 quita el atributo `type` de un <input>
// sin prop `type` en cada re-render, así que el input original que flatpickr
// oculta con type="hidden" reaparecía junto al altInput. Un solo input
// visible en d/m/Y, y el valor hacia afuera siempre en Y-m-d.
export const DatePicker: FC<DatePickerProps> = ({
  id,
  value,
  onChange,
  placeholder = "dd/mm/aaaa",
  className = "",
  disabled = false,
  required = false,
  ariaLabel,
}) => {
  const generatedId = useId();
  const inputId = useFieldId(id) ?? generatedId;
  const instanceRef = useRef<Instance | null>(null);

  useEffect(() => {
    const instance = flatpickr(`#${CSS.escape(inputId)}`, {
      mode: "single",
      static: true,
      allowInput: true,
      locale: Spanish,
      monthSelectorType: "static",
      dateFormat: DISPLAY_FORMAT,
      defaultDate: value ? flatpickr.parseDate(value, VALUE_FORMAT) : undefined,
      onChange: ([date]) => {
        if (date) onChange?.(flatpickr.formatDate(date, VALUE_FORMAT));
      },
    });

    instanceRef.current = Array.isArray(instance) ? null : instance;

    return () => {
      instanceRef.current = null;
      if (!Array.isArray(instance)) instance.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputId]);

  useEffect(() => {
    instanceRef.current?.setDate(value || "", false, VALUE_FORMAT);
  }, [value]);

  return (
    <div className="relative">
      <input
        id={inputId}
        type="text"
        aria-label={ariaLabel}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        onInvalid={handleNativeInvalid}
        onInput={clearNativeValidity}
        className={`h-11 w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-3.5 pr-10 text-sm text-gray-800 shadow-theme-xs transition-colors duration-200 placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-500 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-gray-500 ${className}`}
      />
      <span className="pointer-events-none absolute right-3.5 top-1/2 flex -translate-y-1/2 items-center text-gray-500 dark:text-gray-400">
        <Calendar className="size-4.5" />
      </span>
    </div>
  );
};
