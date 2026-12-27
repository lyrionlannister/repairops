import { useLayoutEffect, useRef } from "react";
import type { FC } from "react";
import { X } from "lucide-react";
import type { BottomSheetProps } from "../../../props/bottom-sheet-props";

const PLACEMENT = {
  bottom: "top-auto bottom-0 rounded-t-2xl",
  top: "top-0 bottom-auto rounded-b-2xl sm:top-16 sm:mx-auto sm:max-w-xl sm:rounded-2xl",
};

// Se monta solo mientras está abierta. showModal() encierra el foco; cerrarla al desmontar
// (antes de que React quite el nodo) es lo que lo devuelve a la fila que la abrió.
export const BottomSheet: FC<BottomSheetProps> = ({
  labelledBy,
  onClose,
  placement = "bottom",
  initialFocus,
  children,
}) => {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    if (initialFocus) dialog?.querySelector<HTMLElement>(initialFocus)?.focus();
    return () => dialog?.close();
  }, [initialFocus]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={`fixed inset-x-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto bg-white text-gray-900 backdrop:bg-gray-950/50 dark:bg-gray-900 dark:text-gray-100 ${PLACEMENT[placement]}`}
    >
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mb-1 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="-mt-2 -mr-2 flex size-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5"
          >
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
};
