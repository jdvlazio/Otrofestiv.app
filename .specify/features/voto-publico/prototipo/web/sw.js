// Guarda las páginas en el celular para que el pase y el lector abran sin internet. Los datos no pasan por acá: van por POST y cada página guarda los suyos.
// El servidor llena la versión y la lista. Se guarda todo o nada: nunca una página nueva con piezas viejas.
const CAJA = 'voto-VERSION', LISTA = [];
self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(LISTA.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('voto-') && n !== CAJA).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Primero lo guardado, sin esperar a la red: con mala señal un pedido puede colgarse. Lo nuevo llega con la versión siguiente.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !LISTA.includes(u.pathname)) return;
  e.respondWith(caches.open(CAJA).then(c => c.match(u.pathname)).then(r => r || fetch(e.request)));
});
