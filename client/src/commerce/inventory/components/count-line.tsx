import { useState } from "react";
import type { FC } from "react";
import { Check } from "lucide-react";
import { Input } from "@ui/inputs/input";
import { countInputId } from "../hooks/use-inventory-count-page";
import { countResultLabel, parseCountedQuantity } from "../utils/count-lines";
import type { CountLineProps } from "../props/inventory-count-props";

export const CountLine: FC<CountLineProps> = ({
  line,
  draft,
  isOpen,
  needsReason,
  saving,
  onDraftChange,
  onSave,
}) => {
  const [reasonOpen, setReasonOpen] = useState(false);
  const name = line.itemName ?? "Producto eliminado";
  const showReason = isOpen && (needsReason || reasonOpen || Boolean(draft.reason));

  return (
    <li className="px-4 py-2">
      <form
        className="flex min-h-12 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <div className="min-w-0 flex-1">
          <label
            htmlFor={isOpen ? countInputId(line.id) : undefined}
            className="line-clamp-2 text-sm font-medium text-gray-800 dark:text-white/90"
          >
            {name}
          </label>
          <p className="truncate text-xs text-gray-500 dark:text-gray-400">
            {line.itemSku ?? "Sin SKU"}
            {line.countedQuantity !== null && ` · contado: ${line.countedQuantity}`}
          </p>
        </div>
        {isOpen ? (
          <>
            {!showReason && (
              <button
                type="button"
                onClick={() => setReasonOpen(true)}
                className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-medium text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-brand-500/10"
              >
                Motivo
              </button>
            )}
            <div className="w-20 shrink-0">
              <Input
                id={countInputId(line.id)}
                inputMode="numeric"
                autoComplete="off"
                maxLength={9}
                value={draft.countedQuantity}
                onChange={(event) =>
                  onDraftChange({ countedQuantity: event.target.value.replace(/\D/g, "") })
                }
                className="text-center text-base tabular-nums"
              />
            </div>
            <button
              type="submit"
              aria-label={`Guardar conteo de ${name}`}
              disabled={saving || parseCountedQuantity(draft.countedQuantity) === null}
              className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white hover:bg-brand-700 disabled:bg-gray-200 disabled:text-gray-500 dark:disabled:bg-gray-800 dark:disabled:text-gray-400"
            >
              <Check className="size-5" />
            </button>
          </>
        ) : (
          <span className="max-w-[45%] text-right text-sm text-gray-600 dark:text-gray-300">
            {countResultLabel(line)}
          </span>
        )}
      </form>
      {showReason && (
        <div className="pt-2">
          <label
            htmlFor={`reason-${line.id}`}
            className={`mb-1 block text-xs font-medium ${needsReason ? "text-error-600 dark:text-error-400" : "text-gray-600 dark:text-gray-300"}`}
          >
            {needsReason
              ? "Motivo requerido: lo contado no coincide con la existencia"
              : "Motivo, si hay diferencia"}
          </label>
          <Input
            id={`reason-${line.id}`}
            value={draft.reason}
            onChange={(event) => onDraftChange({ reason: event.target.value })}
            error={needsReason}
          />
        </div>
      )}
    </li>
  );
};
