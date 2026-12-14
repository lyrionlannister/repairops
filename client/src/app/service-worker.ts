const RELOAD_KEY = "staleChunkReloadAt";
const RELOAD_GUARD_MS = 10_000;
const SHELL_CACHE = "shell-v1";

// public/sw.js sirve el index.html cacheado: tras un deploy, la primera carga corre el build
// anterior y sus chunks perezosos ya no existen. Se borra el index cacheado (mismo nombre de
// caché que en sw.js) para que la recarga lo pida a la red; el tope evita un bucle.
const reloadOnStaleChunk = (): void => {
  window.addEventListener("vite:preloadError", (event) => {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return;
    event.preventDefault();
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    void caches.delete(SHELL_CACHE).finally(() => window.location.reload());
  });
};

export const registerServiceWorker = (): void => {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  reloadOnStaleChunk();
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
};
