// Service Worker para funcionamiento 100 % sin conexión (PWA en GitHub Pages / navegador).
const CACHE = 'registro-gastos-v1';
const ARCHIVOS = [
  './',
  './index.html',
  './estilos.css',
  './tema.js',
  './app.js',
  './estado.js',
  './almacen.js',
  './logica.js',
  './ui.js',
  './ruta.js',
  './atajos.js',
  './formulario.js',
  './exportar.js',
  './xlsx.js',
  './icono.svg',
  './icono-192.png',
  './icono-512.png',
  './icono-maskable-512.png',
  './apple-touch-icon.png',
  './manifest.webmanifest',
  './vistas/inicio.js',
  './vistas/registrar.js',
  './vistas/movimientos.js',
  './vistas/personas.js',
  './vistas/tarjeta.js',
  './vistas/cierre.js',
  './vistas/ajustes.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ARCHIVOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(
        claves.filter((c) => c.startsWith('registro-gastos-') && c !== CACHE).map((c) => caches.delete(c)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const esNavegacion = req.mode === 'navigate';
    const enCache = (await cache.match(req)) || (esNavegacion ? await cache.match('./index.html') : null);

    const actualizar = fetch(req).then((resp) => {
      if (resp && resp.ok && resp.type === 'basic') {
        cache.put(req, resp.clone()).catch(() => {});
      }
      return resp;
    }).catch(() => null);

    if (enCache) {
      event.waitUntil(actualizar);
      return enCache;
    }

    const deRed = await actualizar;
    if (deRed) return deRed;
    if (esNavegacion) {
      const respaldo = await cache.match('./index.html');
      if (respaldo) return respaldo;
    }
    return new Response('Sin conexión.', { status: 503, statusText: 'Sin conexión' });
  })());
});
