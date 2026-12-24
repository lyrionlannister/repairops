const SHELL_CACHE = "shell-v1";
const ASSET_CACHE = "assets-v1";
const SHELL_KEY = "/index.html";
// Un build tiene ~140 JS/CSS: el tope guarda unos dos builds y descarta primero los más
// viejos (keys() sale en orden de inserción).
const MAX_ASSETS = 300;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// El index.html sale de la caché y se revalida en segundo plano: así la visita repetida no
// espera un viaje completo (~600 ms en 4G lento) antes de empezar a pedir el JS. Un deploy
// nuevo se ve en la carga siguiente; los chunks perezosos del build anterior que ya no
// existan los resuelve el recargado de vite:preloadError (src/app/service-worker.ts).
const refreshShell = async (request) => {
  const response = await fetch(request);
  if (!response.ok || !(response.headers.get("content-type") ?? "").includes("text/html"))
    return response;
  const cache = await caches.open(SHELL_CACHE);
  const previous = await cache.match(SHELL_KEY);
  const fresh = response.clone();
  const changed = !previous || (await previous.text()) !== (await fresh.clone().text());
  await cache.put(SHELL_KEY, fresh);
  if (changed && previous) await trimAssets();
  return response;
};

// Se recorta por entradas y no con caches.delete: un caches.open en paralelo (los assets de
// la misma carga) puede quedarse con la caché que se está borrando y perder lo que guarda.
const trimAssets = async () => {
  const cache = await caches.open(ASSET_CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
};

// Un index cacheado cuyo JS de entrada ya no está en la caché dejaría la página en blanco
// tras un deploy (el script de entrada no dispara vite:preloadError): en ese caso, red.
const entryCached = async (shell) => {
  const entries = (await shell.clone().text()).match(/\/assets\/[^"]+\.js/g) ?? [];
  const cache = await caches.open(ASSET_CACHE);
  const hits = await Promise.all(entries.map((path) => cache.match(path, { ignoreVary: true })));
  return hits.every(Boolean);
};

const serveShell = async (event) => {
  const cached = await caches.match(SHELL_KEY, { cacheName: SHELL_CACHE });
  const refresh = refreshShell(event.request);
  if (!cached || !(await entryCached(cached))) return refresh;
  event.waitUntil(refresh.catch(() => undefined));
  return cached;
};

const serveAsset = async (request) => {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/cdn-cgi/")) return;
  // La página del 3DS se abre en un iframe (también es "navigate"): el index de la app en su
  // lugar rompería la verificación, y sin las cabeceras de nginx perdería el aislamiento.
  if (url.pathname.startsWith("/three-ds/")) return;
  if (request.mode === "navigate") {
    event.respondWith(serveShell(event));
    return;
  }
  if (url.pathname.startsWith("/assets/")) event.respondWith(serveAsset(request));
});
