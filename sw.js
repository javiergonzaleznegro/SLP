/* Bitácora SLP - service worker
   Estrategia:
   - La app (index.html y navegaciones): NETWORK-FIRST. Si hay conexión, coge
     siempre la última versión publicada; si no hay, tira de la copia guardada.
     Así las actualizaciones entran solas sin quedarse pegada una versión vieja.
   - Iconos y manifiesto: cache-first (no cambian casi nunca).
   Al publicar una versión nueva, sube el número de CACHE. */
const CACHE = "bitacora-slp-v72";
const SHELL = ["./", "./index.html", "./manifest.json"];

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function guardada() {
  return caches.match("./index.html").then(function (hit) { return hit || caches.match("./"); });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;

  var url = new URL(req.url);
  /* Lo que va a otro servidor (el marcador del grupo) no pasa por aquí: si se
     guardara en caché, el marcador enseñaría siempre la primera respuesta. */
  if (url.origin !== self.location.origin) return;
  /* Los paquetes de palabras tampoco: lo descargado se queda en la propia app, con el progreso. */
  if (url.pathname.indexOf("/packs/") !== -1) return;
  var isApp = req.mode === "navigate" ||
              url.pathname.endsWith("/") ||
              url.pathname.endsWith("index.html");

  if (isApp) {
    /* NETWORK-FIRST: intenta la red; si falla, usa la copia guardada. */
    e.respondWith(
      fetch(req).then(function (resp) {
        if (resp.type === "opaqueredirect") return resp;      // si la app se muda de dirección, se sigue el salto
        /* Un error pasajero del servidor no es la app: ni se guarda ni se enseña, si hay copia. */
        if (!resp.ok) return guardada().then(function (hit) { return hit || resp; });
        var copy = resp.clone();
        caches.open(CACHE).then(function (c) { c.put("./index.html", copy); });
        return resp;
      }).catch(guardada)
    );
    return;
  }

  /* Resto (iconos, manifiesto): cache-first. */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (resp) {
        if (!resp.ok) return resp;
        var copy = resp.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return resp;
      }).catch(function () {
        return caches.match("./index.html");
      });
    })
  );
});
