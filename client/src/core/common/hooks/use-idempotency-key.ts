import { useCallback, useState } from "react";
import { newIdempotencyKey } from "../utils/idempotency-key";

// La clave se conserva entre reintentos: si la respuesta se perdió, el servidor devuelve
// lo ya registrado en vez de duplicarlo. Solo se renueva para una operación nueva.
export const useIdempotencyKey = () => {
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const renewIdempotencyKey = useCallback(() => setIdempotencyKey(newIdempotencyKey()), []);
  return { idempotencyKey, renewIdempotencyKey };
};
