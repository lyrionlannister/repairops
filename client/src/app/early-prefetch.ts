import { prefetchJson } from "@common/utils/prefetch";

// Entrada aparte, async en index.html: corre en cuanto baja (~1 KB), sin esperar a React.
// Solo para rutas cuyo LCP son datos: el detalle de nota pide la nota (su LCP) y su chunk en
// paralelo con vendor-react; el resto de sus GET los dispara RoutePrefetch al montar. En las
// vistas cuyo LCP es el título esto solo competiría por ancho de banda con el arranque.
const REPAIR_NOTE_DETAIL = /^\/commerce\/repair-notes\/([^/]+)$/;

const detail = REPAIR_NOTE_DETAIL.exec(location.pathname);
if (detail && detail[1] !== "new" && sessionStorage.getItem("user")) {
  void prefetchJson(`/repair-notes/${detail[1]}`);
  void import("../commerce/repair-notes/pages/repair-note-detail-page");
}
