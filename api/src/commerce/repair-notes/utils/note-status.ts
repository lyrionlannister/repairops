// Una nota "comprometida" ya uso stock real -- antes de eso, solo reserva
// (Fase 5, Pieza 3 de Inventario vivo: reemplaza el descuento inmediato que
// este Service hacia hasta esa fase). "delivered" solo se alcanza pasando
// por "done" antes, pero se incluye explicito por si algun flujo futuro la
// alcanza de otra forma -- nunca asumir que done siempre precede.
export function isCommitted(status: string): boolean {
  return status === "done" || status === "delivered";
}
