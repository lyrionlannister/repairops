// El origen "null" lo da la cabecera CSP sandbox de nginx. Sin ella este HTML
// correría con el origen de la app y alcanzaría la sesión: mejor no hacer nada.
if (self.origin === "null" && window.parent !== window) {
  const appOrigin = new URL(document.currentScript.src).origin;
  window.addEventListener("message", function receive(event) {
    if (event.source !== window.parent || event.origin !== appOrigin) return;
    if (!event.data || event.data.type !== "three-ds-html") return;
    if (typeof event.data.html !== "string") return;
    window.removeEventListener("message", receive);
    document.open();
    document.write(event.data.html);
    document.close();
  });
  // Destino "*": no lleva datos, solo avisa que ya se puede enviar el HTML.
  window.parent.postMessage({ type: "three-ds-ready" }, "*");
}
