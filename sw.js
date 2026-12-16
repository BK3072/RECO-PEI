// Service worker Reco PEI : à placer dans le même dossier que index.html
const APP = 'pei-app-v1.13', TILES = 'pei-tuiles-v1', MAX_TILES = 2000;
const ASSETS = [
  './', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.1/files/inter-latin-500-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.1/files/inter-latin-600-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.3.1/files/inter-latin-700-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/barlow@5.3.1/files/barlow-latin-500-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/barlow@5.3.1/files/barlow-latin-600-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/barlow@5.3.1/files/barlow-latin-700-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/barlow-condensed@5.3.1/files/barlow-condensed-latin-600-normal.woff2',
  'https://cdn.jsdelivr.net/npm/@fontsource/barlow-condensed@5.3.1/files/barlow-condensed-latin-700-normal.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('pei-') && k !== APP && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function put(name, req, res) {
  if (!res.ok) return;
  const c = await caches.open(name);
  await c.put(req, res);
  if (name === TILES) {
    const keys = await c.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await c.delete(k);
  }
}

// Fichiers du module de scan, servis sous ./ocr/ et conservés hors ligne
const OCR = {
  'ocr/worker.min.js': 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
  'ocr/core/': 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/',
  'ocr/lang/': 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int/'
};

async function ocrFile(path, e) {
  const prefix = Object.keys(OCR).find(k => path.startsWith(k));
  const target = OCR[prefix] + path.slice(prefix.length);
  let res = await caches.match(target);
  if (!res) {
    res = await fetch(target);
    e.waitUntil(put(APP, target, res.clone()));
  }
  // Nouvelle réponse : un worker refuse une réponse venant d'un autre domaine
  return new Response(res.body, { status: res.status, headers: res.headers });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isTile = url.hostname === 'tile.openstreetmap.org';
  const isLib = /(^|\.)(jsdelivr\.net|cdnjs\.cloudflare\.com|projectnaptha\.com)$/.test(url.hostname);

  const root = new URL('./', self.location.href).href;
  const path = req.url.startsWith(root) ? req.url.slice(root.length) : '';
  if (path.startsWith('ocr/')) {
    e.respondWith(ocrFile(path, e));
  } else if (url.origin === location.origin) {
    // Application : réseau d'abord (pour les mises à jour), cache en secours
    e.respondWith(fetch(req).then(res => {
      e.waitUntil(put(APP, req, res.clone()));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
  } else if (isTile || isLib) {
    // Cartes et bibliothèques : cache d'abord
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      e.waitUntil(put(isTile ? TILES : APP, req, res.clone()));
      return res;
    })));
  }
});
