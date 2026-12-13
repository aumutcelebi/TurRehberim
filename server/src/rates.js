// Döviz kurları: ₺ karşılığı EUR/USD/GBP (Avrupa Merkez Bankası kurları, Frankfurter üzerinden; anahtar gerekmez).
// Açılışta ve 24 saatte bir çekilir, <DATA_DIR>/rates.json'a yazılır; hata olursa eski kurlar korunur.
// TR_OFFLINE=1: dış servise gidilmez (otomatik testler dosyayı önceden yazar). Turist verisi dışarı çıkmaz: yalnızca kur sorgulanır.
const fs = require('fs');
const path = require('path');

const URL_ = 'https://api.frankfurter.dev/v1/latest?from=TRY&to=EUR,USD,GBP';
const CURS = ['EUR', 'USD', 'GBP'];
const DAY = 24 * 3600e3;

let FILE = null;
let current = null; // { base:'TRY', date, rates:{EUR,USD,GBP} }

const offline = () => process.env.TR_OFFLINE === '1';
// RATES_URL yalnızca testler için (yerel sahte sunucu); varsayılan kaynak yukarıdaki adrestir
const sourceUrl = () => process.env.RATES_URL ? process.env.RATES_URL.replace(/\/$/, '') + '/v1/latest?from=TRY&to=EUR,USD,GBP' : URL_;

function valid(d) {
  return d && typeof d === 'object' && d.rates && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && CURS.every((c) => Number.isFinite(Number(d.rates[c])) && Number(d.rates[c]) > 0);
}
const clean = (d) => ({ base: 'TRY', date: d.date, rates: { EUR: Number(d.rates.EUR), USD: Number(d.rates.USD), GBP: Number(d.rates.GBP) } });

function init(dir) {
  FILE = path.join(dir, 'rates.json');
  try { const d = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (valid(d)) current = clean(d); } catch {}
}

async function refresh() {
  if (offline()) return current;
  try {
    const res = await fetch(sourceUrl(), { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = await res.json();
    if (!valid(d)) throw new Error('beklenmeyen yanıt');
    current = clean(d);
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(current)); } catch {}
  } catch (e) {
    console.error('Döviz kurları alınamadı (eski kurlar korunuyor):', e.message);
  }
  return current;
}

/** Açılışta bir kez çeker, sonra 24 saatte bir yeniler */
function start() {
  if (offline()) return;
  refresh();
  setInterval(refresh, DAY).unref();
}

const get = () => (current ? { ...current, rates: { ...current.rates } } : { rates: null });

module.exports = { init, start, refresh, get };
