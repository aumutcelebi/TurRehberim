// Tur Rehberim — uygulama kabuğunu önbelleğe alır; internet yokken son hâliyle açılır.
// Önce ağ denenir (her zaman güncel sürüm), ağ yoksa önbellek kullanılır. /api istekleri önbelleğe alınmaz.
// İnternetsiz tur paketi: aktivite görselleri (sayfanın istediği https adresler, tur başına en fazla 60) "tr-images"te,
// kullanıcının gerçekten baktığı OSM harita parçaları "tr-tiles"ta saklanır. Harita parçaları toplu/ön indirilmez
// (OSM kuralı): yalnızca tarayıcının istediği ve ağdan gelen parça saklanır; en fazla ~1500, en eskiler silinir.
const CACHE = 'tur-rehberim-v16';
const TILES = 'tr-tiles', IMAGES = 'tr-images';
const TILE_MAX = 1500, IMAGE_PER_TOUR = 60, IMAGE_MAX = 180;
const KEEP = [CACHE, TILES, IMAGES];
const SHELL = ['/', '/config.js', '/app.js', '/agency.js', '/i18n.js', '/more.js', '/cep.js', '/print.js', '/icon-192.png', '/styles.css', '/icon.svg', '/vendor/livekit-client.js', '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css', '/kvkk.html', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
// Eski sürümlerin kabuk önbelleği silinir (telefonda yer kaplamasın, eski dosya karışmasın); görsel ve harita önbellekleri kalır
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

/** Önbellekte en fazla max kayıt kalsın: en eskiler (ilk eklenenler) silinir; keep içindeki adresler korunur */
async function trim(name, max, keep = new Set()) {
  const c = await caches.open(name);
  const keys = await c.keys();
  let extra = keys.length - max;
  for (const k of keys) { if (extra <= 0) break; if (!keep.has(k.url)) { await c.delete(k); extra--; } }
}
// Her parçada tüm anahtarları okumamak için kırpma arada bir yapılır: servis çalışanı başladıktan sonraki İLK kayıtta
// (tarayıcı boştaki çalışanı durdurup yeniden başlatır, bellekteki sayaç sıfırlanır; az parça saklanan oturumlarda da
// sınır uygulanmalı) ve sonra her TILE_EVERY kayıtta bir. Kırpma TILE_MAX - TILE_EVERY'ye iner; iki kırpma arasında en
// fazla TILE_EVERY parça eklendiği için kayıt sayısı TILE_MAX'ı aşmaz. Kırpmalar sıraya girer (biri sürerken atlanmaz).
const TILE_EVERY = 25;
let tilePuts = 0, trimming = Promise.resolve();
function trimTiles() {
  if (tilePuts++ % TILE_EVERY !== 0) return trimming;
  trimming = trimming.then(() => trim(TILES, TILE_MAX - TILE_EVERY)).catch(() => {});
  return trimming;
}

const isTile = (url) => url.hostname === 'tile.openstreetmap.org' && /^\/\d+\/\d+\/\d+\.png$/.test(url.pathname);
const okToStore = (res) => res && (res.ok || res.type === 'opaque'); // görsel başka kökenden: yanıt opak olabilir
// Başka kökenden görsel: önce CORS ile istenir (OSM izin verir); opak yanıt telefonda kotadan çok yer sayılır (Chrome
// her opak yanıtı birkaç MB sayar). Sunucu CORS vermezse (istek hata verirse) sıradan "no-cors" isteğe dönülür.
const fetchImage = (url) => fetch(url, { mode: 'cors', credentials: 'omit' })
  .catch(() => fetch(url, { mode: 'no-cors', credentials: 'omit' }));

// Ağdan gelen yanıtı (gelirse) sakla; ağ yoksa önbellekten ver
function networkThenCache(e, name, store) {
  return (store ? fetchImage(e.request.url) : fetch(e.request))
    .then((res) => {
      if (store && okToStore(res)) { const copy = res.clone(); e.waitUntil(caches.open(name).then((c) => c.put(e.request, copy)).then(() => (name === TILES ? trimTiles() : null)).catch(() => {})); }
      return res;
    })
    .catch(() => caches.open(name).then((c) => c.match(e.request.url)).then((r) => r || Response.error()));
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) {
    if (isTile(url)) e.respondWith(networkThenCache(e, TILES, true));
    // Aktivite görselleri ön-bellek isteğiyle saklanır; burada yalnızca ağ yoksa önbellekten verilir
    else if (url.protocol === 'https:' && e.request.destination === 'image') e.respondWith(networkThenCache(e, IMAGES, false));
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('/') : Response.error())))
  );
});

// Sayfa tur açılınca aktivite görsellerini gönderir: {type:'precache-images', urls} (en fazla 60, yalnızca https)
self.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.type !== 'precache-images' || !Array.isArray(d.urls)) return;
  const urls = [...new Set(d.urls.filter((u) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u)).map((u) => { try { return new URL(u).href; } catch { return ''; } }).filter(Boolean))].slice(0, IMAGE_PER_TOUR);
  e.waitUntil((async () => {
    const c = await caches.open(IMAGES);
    for (const u of urls) {
      if (await c.match(u)) continue; // zaten saklı
      try {
        const res = await fetchImage(u);
        if (okToStore(res)) await c.put(u, res);
      } catch {} // ağ yok / adres geçersiz: sonra tekrar denenir
    }
    await trim(IMAGES, IMAGE_MAX, new Set(urls)); // açık turun görselleri silinmez
  })().catch(() => {}));
});

/** Yalnızca bu sitenin adresi (yol + sorgu) kabul edilir; "//evil.example", "/\\evil.example" gibi başka siteye giden adresler "/" olur */
function sameOriginUrl(raw) {
  try {
    const u = new URL(String(raw || '/'), self.location.origin);
    return u.origin === self.location.origin ? u.pathname + u.search + u.hash : '/';
  } catch { return '/'; }
}
// Bildirimler (Web Push): sunucu {title, body, tag, url} gönderir; bildirimde PIN, telefon ya da oda numarası yoktur
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { try { d = { body: e.data.text() }; } catch {} }
  e.waitUntil(self.registration.showNotification(String(d.title || 'Tur Rehberim'), {
    body: String(d.body || ''), tag: d.tag ? String(d.tag) : undefined, data: { url: sameOriginUrl(d.url) },
    icon: '/icon-192.png', badge: '/icon-192.png',
  }));
});
// Tıklayınca açık bir pencere öne gelir (gerekirse ilgili adrese gider); yoksa yenisi açılır
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(sameOriginUrl(e.notification.data?.url), self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
    const c = list.find((x) => x.url.startsWith(self.location.origin));
    if (c) {
      try { if (c.url !== url && 'navigate' in c) await c.navigate(url); } catch {}
      return c.focus();
    }
    return self.clients.openWindow(url);
  }).catch(() => self.clients.openWindow(url)));
});
