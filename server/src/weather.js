// Hava durumu: rehberin girdiği konumlar için sunucuda hazır tutulur ve arka planda yenilenir.
// Kaynak: Open-Meteo (ücretsiz, anahtar gerektirmez).
const fs = require('fs');
const path = require('path');

let FILE = null;
const cache = new Map(); // "lat,lng" → { current, daily, updatedAt }
const inflight = new Map();

// TR_OFFLINE=1: dış servislere gidilmez (otomatik testler için)
const offline = () => process.env.TR_OFFLINE === '1';

const keyOf = (loc) => `${Number(loc.lat).toFixed(2)},${Number(loc.lng).toFixed(2)}`;

function init(dir) {
  FILE = path.join(dir, 'weather.json');
  try {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(FILE, 'utf8')))) cache.set(k, v);
  } catch {}
}

function persist() {
  if (!FILE) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(Object.fromEntries(cache)));
  } catch {}
}

async function fetchOne(loc) {
  const key = keyOf(loc);
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    if (offline()) throw new Error('offline');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lng}` +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=16';
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('weather ' + res.status);
    const j = await res.json();
    cache.set(key, { current: j.current, daily: j.daily, timezone: j.timezone || '', updatedAt: new Date().toISOString() });
  })()
    .catch(() => {})
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

/** Verilen konumlardan verisi olmayan ya da maxAgeMs'den eski olanları yeniler. */
async function refresh(locs, maxAgeMs = 0) {
  const seen = new Set();
  const stale = locs.filter((l) => {
    const k = keyOf(l);
    if (seen.has(k)) return false;
    seen.add(k);
    const c = cache.get(k);
    return !c || Date.now() - new Date(c.updatedAt).getTime() > maxAgeMs;
  });
  if (!stale.length) return;
  // Open-Meteo'yu yormamak için küçük gruplar hâlinde
  for (let i = 0; i < stale.length; i += 4) await Promise.all(stale.slice(i, i + 4).map(fetchOne));
  persist();
}

const get = (loc) => cache.get(keyOf(loc)) || null;

async function getJson(url) {
  if (offline()) throw new Error('offline');
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { 'User-Agent': 'TurRehberim/0.3 (tur programi uygulamasi)', 'Accept-Language': 'tr' },
  });
  if (!res.ok) throw new Error('geocode ' + res.status);
  return res.json();
}

// Şehir / ilçe adları (Open-Meteo)
async function searchPlaces(name) {
  const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=tr&format=json&name=${encodeURIComponent(name)}`);
  // Türkiye'deki sonuçlar önce
  return (j.results || []).sort((a, b) => (b.country_code === 'TR') - (a.country_code === 'TR')).map((r) => ({
    name: [r.name, r.admin1, r.country === 'Türkiye Cumhuriyeti' ? 'Türkiye' : r.country].filter((x, i, a) => x && a.indexOf(x) === i).join(', '),
    lat: r.latitude,
    lng: r.longitude,
    country: r.country === 'Türkiye Cumhuriyeti' ? 'Türkiye' : r.country || '',
    cc: String(r.country_code || '').toUpperCase(),
    city: r.admin1 || r.name || '',
  }));
}

const fromAddress = (a = {}) => ({
  country: a.country || '',
  cc: String(a.country_code || '').toUpperCase(),
  city: a.province || a.city || a.town || a.state || a.county || a.village || '',
});

// Koordinattan ülke / şehir (pasaport için)
async function reverse(lat, lng) {
  const j = await getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat}&lon=${lng}`);
  return fromAddress(j.address);
}

// Serbest metin: bölge adları ("Kapadokya"), "ilçe, il" yazımları, müze / otel / adres (OpenStreetMap Nominatim)
async function searchFreeText(q) {
  const base = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
  let j = await getJson(base + '&countrycodes=tr'); // önce Türkiye içinde, yoksa tüm dünyada
  if (!Array.isArray(j) || !j.length) j = await getJson(base);
  return (Array.isArray(j) ? j : []).map((r) => ({
    name: String(r.display_name || '').split(', ').filter((x) => !/^\d+$/.test(x)).slice(0, 4).join(', '),
    lat: Number(r.lat),
    lng: Number(r.lon),
    ...fromAddress(r.address),
  }));
}

async function geocode(q) {
  const tries = [() => searchPlaces(q), () => searchFreeText(q)];
  const first = q.split(/[,;/]|\s+/)[0];
  if (first && first !== q && first.length >= 2) tries.push(() => searchPlaces(first));
  let failed = 0;
  for (const t of tries) {
    try {
      const r = (await t()).filter((x) => x.name && Number.isFinite(x.lat) && Number.isFinite(x.lng));
      if (r.length) return r;
    } catch {
      failed++;
    }
  }
  if (failed === tries.length) throw new Error('geocode unavailable');
  return [];
}

module.exports = { init, refresh, get, keyOf, geocode, reverse };
