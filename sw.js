// Service worker: faz o app abrir e funcionar sem internet.
// Quando mudar fontes ou ícones (arquivos servidos direto do cache), aumente o número da versão abaixo.
// Quando CRIAR arquivos novos que o app precisa offline, inclua-os na lista APP_FILES.
const CACHE = 'cl-moda-v3';

const APP_FILES = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'backup.js',
  'drive.js',
  'manifest.webmanifest',
  'logo-mark.svg',
  'favicon.svg',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'fonts/jost-latin-400-normal.woff2',
  'fonts/jost-latin-500-normal.woff2',
  'fonts/jost-latin-600-normal.woff2',
  'fonts/pinyon-script-latin-400-normal.woff2',
  'fonts/playfair-display-latin-600-normal.woff2',
  'fonts/playfair-display-latin-700-normal.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // links externos (ex.: WhatsApp) não passam por aqui

  // Fontes e imagens quase nunca mudam: servidas direto do cache
  if (/\.(woff2|png|svg)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // Página, estilos e código: tenta a internet primeiro (sempre a versão mais nova); sem internet, usa o cache
  event.respondWith(networkFirst(request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetchWithTimeout(request.url, 4000);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }
    return Response.error();
  }
}

// Evita ficar esperando uma conexão ruim: depois de 4 segundos usa o que está salvo
function fetchWithTimeout(url, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(url, { cache: 'no-cache' }).then(
      (response) => { clearTimeout(timer); resolve(response); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}
