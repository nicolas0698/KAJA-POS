/* =========================================================================
   SERVICE WORKER KAJA v2 — OFFLINE FIRST
   -------------------------------------------------------------------------
   Objetivo: el PC de la caja sigue ABRIENDO y VENDIENDO sin internet.

   Estrategias:
   - Navegaciones (HTML): red primero, respaldo al cascarbon precacheado.
   - /assets/* (hash unico): cache-first (inmutables).
   - Estaticos compartidos (logo, fontawesome): cache con revalidacion.
   - GET /api/productos: red primero; si no hay red, se sirve el "snapshot"
     que la app guarda cuando la conexion funciona. El POS arranca offline
     con el ultimo catalogo conocido.
   - Todo lo demas en /api/*: SIEMPRE red (nunca cachear respuestas con
     datos sensibles ni mutaciones).

   La cola de ventas NO vive aqui: vive en IndexedDB desde la app
   (src/lib/offline/cola.ts) para que sea visible y testeable en JS normal.
   ========================================================================= */

const CACHE = 'kaja-shell-v3';
const SNAPSHOT_PRODUCTOS = 'kaja-snapshot-productos';
/* El panel puede llamar al API en su mismo origen (proxy) o directo al
   backend de Vercel; ambos deben pasar por esta logica offline. */
const API_ORIGINS = [self.location.origin, 'https://kaja-api.vercel.app'];

const SHELL = [
  '/landing/',
  '/panel/',
  '/index.html',
  '/landing/assets/logo-kaja.png',
  '/vendor/fontawesome/css/all.min.css',
  '/vendor/fontawesome/webfonts/fa-solid-900.woff2',
  '/vendor/fontawesome/webfonts/fa-regular-400.woff2',
  '/vendor/fontawesome/webfonts/fa-brands-400.woff2',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        /* addAll estricto: un 404 en el precache instalaria el SW roto.
           Se ignoran fallos individuales para que el resto del shell entre. */
        Promise.all(
          SHELL.map((url) =>
            cache.add(url).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE && key !== SNAPSHOT_PRODUCTOS)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* Snapshot del catalogo: la app lo escribe con un PUT a este cache desde JS
   (ver guardarSnapshotProductos) cada vez que carga productos con exito. */
async function responderProductos(request) {
  try {
    const respuesta = await fetch(request);
    if (respuesta.ok) {
      const cache = await caches.open(SNAPSHOT_PRODUCTOS);
      cache.put(request, respuesta.clone());
    }
    return respuesta;
  } catch {
    const cache = await caches.open(SNAPSHOT_PRODUCTOS);
    const hit = await cache.match(request);
    if (hit) return hit;
    /* Sin red y sin snapshot: respuesta JSON vacia para que el POS muestre
       "sin inventario" en vez de un error de red cryptico. */
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Kaja-Offline': '1' }
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const esApi = url.pathname.startsWith('/api/') && API_ORIGINS.includes(url.origin);
  if (!esApi && url.origin !== self.location.origin) return;

  /* API: solo el LISTADO de productos tiene respaldo local (el snapshot es
     una lista); el resto (detalle, movimientos, scanner) siempre red. */
  if (esApi) {
    if (url.pathname === '/api/productos' || url.pathname === '/api/productos/') {
      event.respondWith(responderProductos(request));
    }
    return;
  }

  /* Navegacion del panel/landing: red primero, shell como respaldo. */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copia));
          }
          return respuesta;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (
            (await cache.match(request)) ||
            (await cache.match('/panel/')) ||
            (await cache.match('/index.html')) ||
            new Response('<h1>Sin conexion</h1>', {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' }
            })
          );
        })
    );
    return;
  }

  /* Assets con hash (/assets/*.js|css): cache-first (son inmutables). */
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((respuesta) => {
            if (respuesta.ok) {
              const copia = respuesta.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copia));
            }
            return respuesta;
          })
      )
    );
    return;
  }

  /* Estaticos (logo, fuentes, manifest): cache con revalidacion en segundo
     plano (stale-while-revalidate): sirve ya y actualiza para la proxima. */
  event.respondWith(
    caches.match(request).then((hit) => {
      const red = fetch(request)
        .then((respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copia));
          }
          return respuesta;
        })
        .catch(() => hit);
      return hit || red;
    })
  );
});
