import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";

/**
 * Muestra la bienvenida a la prueba al llegar a `/home?trial=started`, una sola vez: limpia el
 * parámetro para que un refresco no repita el modal.
 */
export const useWelcomeTrialModal = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const fired = useRef(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (fired.current || searchParams.get("trial") !== "started") return;
    fired.current = true;
    setIsOpen(true);

    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("trial");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams]);

  return { isOpen, onClose: () => setIsOpen(false) };
};
