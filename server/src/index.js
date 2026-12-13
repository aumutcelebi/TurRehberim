const path = require('path');
const fs = require('fs');
const ENV_FILE = path.join(__dirname, '..', '.env');
require('dotenv').config({ path: ENV_FILE });
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { AccessToken } = require('livekit-server-sdk');
const store = require('./store');
const { meetingDate, zoneParts } = require('./zaman');
const { t: tx } = require('./metinler');
const weather = require('./weather');
const rates = require('./rates');
const { clientIp, isLocalRequest, corsOptions, limiter, safeEqual, securityHeaders, bodyParser, validEmail } = require('./security');
weather.init(store.dir);
rates.init(store.dir);
rates.start();

const PORT = process.env.PORT || 4000;

// Bulut sunucusunda (NODE_ENV=production) oturum anahtarı açıkça ve güçlü verilmeli: kendiliğinden üretilen
// anahtar konteyner her yenilendiğinde kaybolur (herkes çıkış yapar), örnek/kısa anahtarla oturumlar taklit edilebilir.
if (process.env.NODE_ENV === 'production') {
  const sec = process.env.JWT_SECRET || '';
  if (sec.length < 32 || /buraya|ornek|örnek|change|secret/i.test(sec)) {
    console.error('JWT_SECRET eksik ya da zayıf: bulut sunucusunda en az 32 karakterlik rastgele bir değer verin (ör. openssl rand -hex 32). Sunucu başlatılmadı.');
    process.exit(1);
  }
}
// JWT anahtarı yoksa bir kez üretip .env'e yaz (oturumlar yeniden başlatmada korunur)
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  fs.appendFileSync(ENV_FILE, `\nJWT_SECRET=${process.env.JWT_SECRET}\n`);
}
const JWT_SECRET = process.env.JWT_SECRET;

// LiveKit ayarları çalışırken kurulum ekranından değiştirilebilir
const lk = {
  url: process.env.LIVEKIT_URL || '',
  key: process.env.LIVEKIT_API_KEY || '',
  secret: process.env.LIVEKIT_API_SECRET || '',
};
const lkReady = () => Boolean(lk.url && lk.key && lk.secret);

function writeEnv(updates) {
  let text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
  for (const [k, v] of Object.entries(updates)) {
    const line = `${k}=${String(v).replace(/[\r\n]/g, '')}`; // satır sonu: dosyaya başka ayar eklenemesin
    const re = new RegExp(`^${k}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`;
  }
  fs.writeFileSync(ENV_FILE, text.trimStart());
}

const app = express();
// /api/Agency/finance gibi harf oyunlarıyla yetki kurallarının aşılmaması için adresler büyük/küçük harfe duyarlı
app.set('case sensitive routing', true);
app.set('strict routing', true);
// Giriş denemeleri: e-posta başına ve adres başına sınır (şifre tahmini saldırılarına karşı)
const loginByEmail = limiter(10, 15 * 60000);
const loginByIp = limiter(40, 15 * 60000);
function loginGuard(req, email) {
  const ip = clientIp(req), key = String(email || '').slice(0, 200);
  if (loginByEmail.blocked(key) || loginByIp.blocked(ip)) throw httpError(429, 'Çok fazla hatalı giriş denemesi. 15 dakika sonra tekrar deneyin.');
  return { fail: () => { loginByEmail.fail(key); loginByIp.fail(ip); }, ok: () => loginByEmail.clear(key) };
}
// Hesap açma: adres başına saatlik sınır (toplu sahte kayıt ve disk doldurmaya karşı)
const registerLimit = limiter(Number(process.env.REGISTER_LIMIT) || 10, 3600e3);
function registerGuard(req) {
  const ip = clientIp(req);
  if (registerLimit.blocked(ip)) throw httpError(429, 'Bu adresten çok fazla hesap açıldı. Daha sonra tekrar deneyin.');
  registerLimit.fail(ip);
}
const MIN_PASSWORD = 8;
function readCredentials(body) {
  const email = str(body.email, 200).toLowerCase();
  const password = String(body.password || '');
  if (!validEmail(email)) throw httpError(400, 'Geçerli bir e-posta adresi yazın');
  if (password.length < MIN_PASSWORD || password.length > 200) throw httpError(400, `Şifre en az ${MIN_PASSWORD} karakter olmalı`);
  return { email, password };
}
// Hesap yokken de şifre karşılaştırması yapılır ki yanıt süresinden hesabın var olup olmadığı anlaşılmasın
const DUMMY_HASH = bcrypt.hashSync('tur-rehberim-yok', 10);
const checkPassword = (account, password) => bcrypt.compare(String(password || ''), account?.passwordHash || DUMMY_HASH).then((ok) => ok && Boolean(account));

const CONSENT_VERSION = '2026-11-taslak';
function requireConsent(body) {
  if (body.consent !== true) throw httpError(400, 'Devam etmek için aydınlatma metnini okuyup onay kutusunu işaretleyin');
  return { consentAt: new Date().toISOString(), consentVersion: CONSENT_VERSION };
}
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(cors(corsOptions));
// Gövde boyutu varsayılan olarak küçük; yalnızca görsel / PDF taşıyan uçlarda büyük
app.use(bodyParser([
  [/^\/api\/guides\/(register|me\/application)$/, '5mb'], // kokart fotoğrafı
  [/^\/api\/agencies\/me\/brand$/, '3mb'], // logo
  [/^\/api\/ai\/tour-from-pdf$/, '13mb'], // PDF program
  [/^\/api\/tours\/[^/]+\/photos$/, '6mb'], // ortak albüm: fotoğraf (≤2,5 MB) + önizleme, base64
]));

// Web arayüzü
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/vendor/livekit-client.js', (_req, res) =>
  res.sendFile(path.join(__dirname, '..', 'node_modules', 'livekit-client', 'dist', 'livekit-client.umd.js'))
);

// ---------- Yardımcılar ----------
const newId = () => crypto.randomUUID();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // karışan karakterler (0/O, 1/I) yok
const str = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
const norm = (v) => str(v).toLocaleLowerCase('tr').replace(/\s+/g, ' ');
// Kişi adlarını eşleştirmek için: "ALI", "Ali", "Alı", "Âli" aynı kabul edilir (Türkçe İ/ı ve yabancı yazımlar)
const nameKey = (v) => norm(v).replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function newJoinCode() {
  let code;
  do {
    code = Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
  } while (store.db.tours.some((t) => t.code === code));
  return code;
}

const sign = (payload, expiresIn = '30d') => jwt.sign(payload, JWT_SECRET, { expiresIn });
// Şifre sürümü: şifre değişince eski oturumlar geçersiz olur
const pvOf = (account) => crypto.createHash('sha256').update(String(account?.passwordHash || '')).digest('hex').slice(0, 12);
const pvOk = (payload, account) => Boolean(payload.pv) && safeEqual(payload.pv, pvOf(account));
// Turist oturum sürümü: rehber kişisel kodu yenileyince o katılımcının eski oturumları kapanır
const svOk = (payload, p) => Boolean(payload.sv) && safeEqual(payload.sv, svOf(p));
/** Turist jetonunu doğrular (imza + katılımcı hâlâ var + kişisel kod yenilenmemiş). Geçersizse null. */
function verifyTourist(token) {
  try {
    const payload = jwt.verify(String(token || ''), JWT_SECRET, { algorithms: ['HS256'] });
    const p = payload.role === 'tourist' && store.db.participants.find((x) => x.id === payload.sub);
    return p && svOk(payload, p) ? p : null;
  } catch { return null; }
}
const svOf = (participant) => crypto.createHash('sha256').update('sv:' + String(participant?.pin || '') + (participant?.id || '')).digest('hex').slice(0, 12);
const expired = (res) => res.status(401).json({ error: 'Oturum geçersiz, tekrar giriş yapın' });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Turistlerin son görülme zamanı (bellekte): rehber "kim aktif" bilgisini buradan görür
const lastSeen = new Map();
const ACTIVE_MS = 20000;
const WEATHER_MAX_AGE = 30 * 60000; // hava verisi en fazla 30 dk eski olur

function auth(...roles) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Oturum gerekli' });
    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      return res.status(401).json({ error: 'Oturum geçersiz, tekrar giriş yapın' });
    }
    if (roles.length && !roles.includes(payload.role)) {
      return res.status(403).json({ error: 'Bu işlem için yetkiniz yok' });
    }
    if (payload.role === 'admin' && !pvOk(payload, store.db.admin)) return expired(res);
    if (payload.role === 'tourist') {
      const p = store.db.participants.find((x) => x.id === payload.sub);
      if (!p) return res.status(401).json({ error: 'Turdan çıkarıldınız ya da tur silindi' });
      if (!svOk(payload, p)) return expired(res);
      lastSeen.set(payload.sub, Date.now());
    }
    if (payload.role === 'traveler') {
      req.traveler = store.db.tourists.find((t) => t.id === payload.sub);
      if (!req.traveler) return res.status(401).json({ error: 'Hesap bulunamadı' });
      if (!pvOk(payload, req.traveler)) return expired(res);
    }
    if (payload.role === 'guide') {
      req.guide = store.db.guides.find((g) => g.id === payload.sub);
      if (!req.guide) return res.status(401).json({ error: 'Hesap bulunamadı' });
      if (!pvOk(payload, req.guide)) return expired(res);
    }
    if (payload.role === 'agency') {
      req.agency = store.db.agencies.find((a) => a.id === payload.sub);
      if (!req.agency) return res.status(401).json({ error: 'Hesap bulunamadı' });
      // Acente çalışanı: rolüne göre kısıtlı yetki (operasyon: para işleri yok; muhasebe: yalnızca para işlerini yazar)
      if (payload.staffId) {
        req.staff = (req.agency.staff || []).find((x) => x.id === payload.staffId);
        if (!req.staff) return res.status(401).json({ error: 'Kullanıcı hesabı kaldırılmış' });
        if (!pvOk(payload, req.staff)) return expired(res);
        const full = (req.baseUrl + req.path).toLowerCase(), write = req.method !== 'GET';
        const deny = () => res.status(403).json({ error: 'Bu işlem için yetkiniz yok' });
        if (req.staff.role === 'finance' && write && !(/^\/api\/(agency\/finance|reservations\/)/.test(full) || (req.method === 'PUT' && /^\/api\/tours\/[^/]+\/participants\/[^/]+$/.test(full)))) return deny();
        if (req.staff.role === 'operations' && (/^\/api\/(agency\/finance|agencies\/me\/brand)/.test(full) || (write && /^\/api\/reservations\//.test(full)))) return deny();
      } else if (!pvOk(payload, req.agency)) return expired(res);
    }
    req.user = payload;
    // Satış fiyatı yalnızca para işlerini gören acente kullanıcılarına gider: rehber, turist ve operasyon
    // çalışanına giden her tur yanıtından tek yerde çıkarılır (yeni eklenen uçlar da kapsanır).
    if (!canSeeMoney(req)) {
      const send = res.json.bind(res);
      res.json = (body) => send(stripPrice(body));
    }
    next();
  };
}
const canSeeMoney = (req) => req.user?.role === 'agency' && req.staff?.role !== 'operations';
function stripPrice(body) {
  if (!body || typeof body !== 'object') return body;
  const strip = (t) => { if (t && typeof t === 'object' && 'price' in t) { const { price, ...rest } = t; return rest; } return t; };
  const out = { ...body };
  if (out.tour) out.tour = strip(out.tour);
  if (Array.isArray(out.tours)) out.tours = out.tours.map(strip);
  return out;
}

const requireApproved = (req, res, next) =>
  (req.guide || req.agency).status === 'approved'
    ? next()
    : res.status(403).json({ error: 'Hesabınız henüz onaylanmadı. Onaylandıktan sonra tur oluşturabilirsiniz.' });

// Turu bulur ve isteği yapanın bu tura erişimi olup olmadığını kontrol eder.
function getTour(req) {
  const tour = store.db.tours.find((t) => t.id === req.params.id);
  if (!tour) throw httpError(404, 'Tur bulunamadı');
  const u = req.user;
  if (u.role === 'guide' && tour.guideId !== u.sub && !(tour.assistants || []).includes(u.sub)) throw httpError(403, 'Bu tur size ait değil');
  if (u.role === 'agency' && tour.agencyId !== u.sub) throw httpError(403, 'Bu tur acentenize ait değil');
  if (u.role === 'tourist' && u.tourId !== tour.id) throw httpError(403, 'Bu tura kayıtlı değilsiniz');
  return tour;
}

function findItem(tour, itemId) {
  for (const d of tour.days) {
    const item = d.items.find((i) => i.id === itemId);
    if (item) return item;
  }
  throw httpError(404, 'Aktivite bulunamadı');
}

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Genel tur puanlaması turun son günü açılır: son gün "bugün" seçildiyse, tarihi geldiyse ya da aktiviteleri bittiyse
// Turun bulunduğu yerin tarihi: ilk gün konumunun saat dilimine göre (yurt dışı turlarında sunucu saatinden farklı olabilir)
function dateIn(tz, d = new Date()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch { return localDate(d); }
}
const tourToday = (tour) => (tour.timezone ? dateIn(tour.timezone) : localDate());
function syncTimezone(tour) {
  const l = tour.days.map((d) => d.location).find(Boolean);
  const tz = l && weather.get(l)?.timezone;
  if (tz && tz !== tour.timezone) { tour.timezone = tz; store.save(); }
}
function tourPhase(tour, dates) {
  const today = tourToday(tour);
  if (dates.length && dates[0] > today) return 'upcoming';
  if (dates.length && dates[dates.length - 1] < today) return 'past';
  return 'active';
}

function ratingOpen(tour) {
  const last = tour.days[tour.days.length - 1];
  if (!last) return false;
  return tour.currentDayId === last.id || Boolean(last.date && last.date <= tourToday(tour)) || (last.items.length > 0 && last.items.every((i) => i.done));
}

// Rehberin canlı konumu yalnızca bellekte tutulur; rehber paylaşımı kapatınca ya da 5 dk güncellenmeyince kaybolur
const guideLocations = new Map();
function liveGuideLocation(tourId) {
  const g = guideLocations.get(tourId);
  return g && Date.now() - new Date(g.at).getTime() < 5 * 60000 ? g : null;
}

const cleanInfo = (raw) => { const i = raw && typeof raw === "object" ? raw : {}; return ({
  hotelName: str(i.hotelName, 120), hotelAddress: str(i.hotelAddress, 300), hotelPhone: str(i.hotelPhone, 40),
  guidePhone: str(i.guidePhone, 40), emergency: str(i.emergency, 500),
}); };

/** Turun yerel saat dilimi: tour.timezone, yoksa Europe/Istanbul (buluşma tarihi ve kalkış bildirimi aynı dilimi kullanır). */
const tourZone = (tour) => tour.timezone || 'Europe/Istanbul';
function cleanMeeting(m, timeZone) {
  if (!m || !str(m.name)) return null;
  const time = /^\d{1,2}:\d{2}$/.test(str(m.time)) ? str(m.time).padStart(5, '0') : '';
  return {
    name: str(m.name, 160), time, date: meetingDate(timeZone, time), // date: kalkış geri sayımı hangi güne ait
    note: str(m.note, 300), lat: num(m.lat), lng: num(m.lng), updatedAt: new Date().toISOString(),
  };
}

// Konumun ülke / şehir bilgisi eksikse arka planda tamamla (pasaport için)
let fillQueue = Promise.resolve();
function fillLocationDetails(tour) {
  fillQueue = fillQueue.then(async () => {
    for (const d of tour.days) {
      const l = d.location;
      if (!l || l.cc) continue;
      try {
        Object.assign(l, await weather.reverse(l.lat, l.lng));
        store.save();
      } catch {}
      await new Promise((r) => setTimeout(r, 1100));
    }
  });
}

// ---------- Dijital seyahat pasaportu ----------
function stampFor(tour) {
  const pub = toPublicTour(tour);
  const today = localDate();
  const days = tour.days.filter((d) => (d.date && d.date <= today) || d.items.some((i) => i.done));
  const locs = days.map((d) => d.location).filter(Boolean);
  const countries = [];
  for (const l of locs) if ((l.cc || l.country) && !countries.some((c) => (c.cc || c.name) === (l.cc || l.country))) countries.push({ cc: l.cc, name: l.country || l.cc });
  return {
    tourId: tour.id, title: tour.title, guideName: pub.guideName, startDate: pub.startDate, endDate: pub.endDate,
    countries, cities: [...new Set(locs.map((l) => l.city).filter(Boolean))],
    places: [...new Set(tour.days.flatMap((d) => d.items).filter((i) => i.done && i.type === 'activity').map((i) => i.title))],
  };
}

function passportOf(traveler) {
  const liveIds = new Set();
  const stamps = [];
  for (const p of store.db.participants.filter((x) => x.touristId === traveler.id)) {
    const tour = store.db.tours.find((t) => t.id === p.tourId);
    if (tour && !liveIds.has(tour.id)) { liveIds.add(tour.id); stamps.push(stampFor(tour)); }
  }
  for (const a of traveler.archived || []) if (!liveIds.has(a.tourId)) stamps.push(a);
  stamps.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  const uniq = (arr) => [...new Set(arr)];
  const countries = [];
  for (const c of stamps.flatMap((s) => s.countries)) if (!countries.some((x) => (x.cc || x.name) === (c.cc || c.name))) countries.push(c);
  return {
    totals: { countries: countries.length, cities: uniq(stamps.flatMap((s) => s.cities)).length, tours: stamps.length, places: uniq(stamps.flatMap((s) => s.places).map(norm)).length },
    countries, stamps,
  };
}

const tourLocations = (tour) => tour.days.map((d) => d.location).filter(Boolean);
const ratingsOf = (list) => ({ count: list.length, avg: list.length ? list.reduce((a, r) => a + r.rating, 0) / list.length : null });

// Acentenin kurumsal kimliği: turistler acentenin turunda logosunu ve rengini görür
function agencyBrand(agencyId) {
  const a = agencyId && store.db.agencies.find((x) => x.id === agencyId);
  if (!a) return { agencyName: '', brand: null };
  return { agencyName: a.name, brand: { name: a.name, color: a.brand?.color || '', logo: a.brand?.logoAt ? `/api/agencies/${a.id}/logo?v=${a.brand.logoAt}` : '' } };
}
const activeLink = (agencyId, guideId) => store.db.agencyGuides.some((l) => l.agencyId === agencyId && l.guideId === guideId && l.status === 'active');

function toPublicTour(tour) {
  const guide = store.db.guides.find((g) => g.id === tour.guideId);
  const dates = tour.days.map((d) => d.date).filter(Boolean).sort();
  return {
    ...tour,
    startDate: dates[0] || '',
    endDate: dates[dates.length - 1] || '',
    guideName: guide ? guide.name : '',
    phase: tourPhase(tour, dates),
    assistants: (tour.assistants || []).map((id) => ({ id, name: store.db.guides.find((g) => g.id === id)?.name || '' })).filter((a) => a.name),
    ...agencyBrand(tour.agencyId),
    ratingOpen: ratingOpen(tour),
    albumOpen: Boolean(tour.albumOpen),
    guideLocation: liveGuideLocation(tour.id),
    participantCount: store.db.participants.filter((p) => p.tourId === tour.id).length,
  };
}

// Turistin gördüğü tur: fiyat ve başkalarının yoklama yanıtları gibi iç bilgiler çıkarılır
function tourForTourist(tour, participantId) {
  const out = toPublicTour(tour);
  delete out.price;
  // Rehberin özel notu turiste hiçbir yanıtta gitmez (tur nesnesi paylaşıldığı için kopyalanır)
  out.days = out.days.map(({ prepNote, ...d }) => ({ ...d, items: d.items.map(({ guideNote, ...i }) => i) }));
  for (const k of ['summaryOff', 'summarySentFor', 'summaryHeadsFor', 'summarySentAt']) delete out[k]; // rehber denetimi; turist özeti yalnız /summary'den görür
  const rc = tour.rollCall;
  out.rollCall = rc && rc.active ? { id: rc.id, label: rc.label, startedAt: rc.startedAt, mine: Boolean(rc.responses[participantId]) } : null;
  return out;
}

const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const ITEM_TYPES = ['flight', 'transfer', 'hotel', 'meal', 'activity', 'other'];
// Turist arayüzü dilleri: rehber turda seçer; geçersizler atılır, boş kalırsa Türkçe + İngilizce
const LANGS = ['tr', 'en', 'de', 'fr', 'es'];
const cleanLangs = (v) => { const l = [...new Set((Array.isArray(v) ? v : []).filter((x) => LANGS.includes(x)))]; return l.length ? l : ['tr', 'en']; };

// Program: günler → aktiviteler. Düzenlemede var olan aktivitelerin "bitti" bilgisi korunur.
function cleanDays(days, prevTour) {
  const prev = new Map();
  for (const d of prevTour?.days || []) for (const i of d.items) prev.set(i.id, i);
  if (!Array.isArray(days)) return [];
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  return days.filter(isObj).slice(0, 60).map((d, di) => ({
    id: prevTour?.days.some((x) => x.id === d.id) ? d.id : newId(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') ? d.date : '',
    title: str(d.title, 120) || `${di + 1}. Gün`,
    summary: str(d.summary, 500),
    prepNote: d.prepNote !== undefined ? str(d.prepNote, 500) : prevTour?.days.find((x) => x.id === d.id)?.prepNote || '', // alanı göndermeyen eski istemci notu silmesin; rehberin "yarın için not"u: akşam özetinin sonuna olduğu gibi eklenir
    // Hava durumu için rehberin önceden girdiği konum
    location: d.location && num(d.location.lat) !== null && num(d.location.lng) !== null
      ? {
          name: str(d.location.name, 120) || 'Konum', lat: num(d.location.lat), lng: num(d.location.lng),
          country: str(d.location.country, 80), cc: str(d.location.cc, 2).toUpperCase(), city: str(d.location.city, 80),
        }
      : null,
    items: (Array.isArray(d.items) ? d.items.filter(isObj) : [])
      .slice(0, 80)
      .map((s) => {
        const old = prev.get(s.id);
        return {
          id: old ? old.id : newId(),
          type: ITEM_TYPES.includes(s.type) ? s.type : 'activity',
          important: Boolean(s.important),
          title: str(s.title, 160),
          description: str(s.description),
          time: /^\d{1,2}:\d{2}$/.test(str(s.time)) ? str(s.time).padStart(5, '0') : '',
          lat: num(s.lat),
          lng: num(s.lng),
          imageUrl: /^https:\/\/[^\s"'<>]+$/.test(str(s.imageUrl, 1000)) ? str(s.imageUrl, 1000) : '', // yalnızca https (izleme pikseli / karışık içerik olmasın)
          supplierId: str(s.supplierId, 40),
          guideNote: s.guideNote !== undefined ? str(s.guideNote, 2000) : old?.guideNote || '', // alanı göndermeyen (eski) istemci notu silmesin
          done: old ? old.done : false,
          doneAt: old ? old.doneAt : null,
        };
      })
      .filter((s) => s.title)
      .map((s, i) => ({ s, i }))
      .sort((a, b) => (a.s.time || '99:99').localeCompare(b.s.time || '99:99') || a.i - b.i)
      .map((x) => x.s),
  }));
}

async function liveKitToken({ room, identity, name, canPublish }) {
  if (!lkReady()) {
    throw httpError(500, 'Canlı yayın ayarlanmamış. Sunucunun çalıştığı bilgisayarda http://localhost:' + PORT + '/#kurulum adresini açın.');
  }
  const at = new AccessToken(lk.key, lk.secret, { identity, name, ttl: '8h' });
  at.addGrant({
    room,
    roomJoin: true,
    canSubscribe: true,
    canPublish, // turistler yalnızca dinler, konuşamaz
    canPublishData: canPublish,
  });
  return { url: lk.url, token: await at.toJwt() };
}

const roomName = (tourId) => `tour-${tourId}`;

// ---------- Eski verileri yeni yapıya taşı ----------
(function migrate() {
  let changed = false;
  for (const g of store.db.guides) {
    if (!g.status) { g.status = 'pending'; changed = true; }
  }
  for (const t of store.db.tours) {
    if (!t.days) {
      t.days = t.stops?.length
        ? [{ id: newId(), date: '', title: '1. Gün', summary: '', items: t.stops.map((s) => ({ type: 'activity', important: false, done: false, doneAt: null, ...s })) }]
        : [];
      delete t.stops;
      t.currentDayId = null;
      changed = true;
    }
  }
  for (const t of store.db.tours) {
    if (!t.info) {
      const g = store.db.guides.find((x) => x.id === t.guideId);
      t.info = cleanInfo({ guidePhone: g?.phone, emergency: '112 — Acil çağrı (Türkiye ve AB ülkeleri)' });
      t.meeting = null; t.rollCall = null; t.announcements = [];
      changed = true;
    }
    if (t.agencyId === undefined) { t.agencyId = null; changed = true; }
    if (!Array.isArray(t.languages)) { t.languages = ['tr', 'en']; changed = true; }
  }
  for (const p of store.db.participants) {
    // Eski kayıtlar: turistin kendi yazdığı talep (elle eklenmemiş kayıtta ya da işaretliyse) ayrı alana taşınır
    if (p.selfRequest === undefined && p.request && (p.requestBySelf === true || (p.requestBySelf === undefined && !p.manual))) { p.selfRequest = p.request; p.request = ''; changed = true; }
    if ('requestBySelf' in p) { delete p.requestBySelf; changed = true; }
    if (p.joinedAt && !p.pin) { p.pin = String(crypto.randomInt(0, 10000)).padStart(4, '0'); changed = true; }
    if (p.firstName === undefined) {
      const parts = str(p.name).split(' ');
      p.lastName = parts.length > 1 ? parts.pop() : '';
      p.firstName = parts.join(' ');
      changed = true;
    }
  }
  if (changed) store.save();
})();

// Ortak albüm (album.js aşağıda kaydedilir; silme yardımcılarını bu nesneye koyar)
let push; // push.js (aşağıda kaydedilir); silme yolları removeSubs ile abonelikleri temizler
const albumCtx = { app, store, auth, wrap, httpError, getTour, limiterFactory: limiter, newId, fs, path };
const aiCtx = { app, store, auth, wrap, httpError, str, num, isLocalRequest, writeEnv, getTour, requireApproved, toPublicTour, weather, limiterFactory: limiter, tourToday, aiReady: () => false };

// ---------- Sağlık ----------
app.get('/health', (_req, res) => res.json({ ok: true }));
// Döviz kurları (oturumsuz; turist cep kartı): ₺ karşılığı EUR/USD/GBP ya da { rates:null }
app.get('/api/rates', (_req, res) => res.json(rates.get()));

// ---------- Kurulum (LiveKit bilgileri) ----------
// Telefonların erişeceği adres: başlatma betiğinin açtığı internet tüneli, yoksa yerel ağ IP'si
function publicUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  try {
    const u = fs.readFileSync(path.join(__dirname, '..', '.public-url'), 'utf8').trim();
    if (u) return u;
  } catch {}
  if (!isLocalRequest(req)) return `${req.protocol}://${req.get('host')}`;
  const ip = Object.values(require('os').networkInterfaces())
    .flat()
    .find((n) => n && n.family === 'IPv4' && !n.internal);
  return ip ? `http://${ip.address}:${PORT}` : `http://localhost:${PORT}`;
}

app.get('/api/setup', (req, res) => {
  res.json({ livekitReady: lkReady(), livekitUrl: lk.url, isLocal: isLocalRequest(req), publicUrl: publicUrl(req), aiReady: aiCtx.aiReady() });
});

app.post(
  '/api/setup/livekit',
  wrap(async (req, res) => {
    if (!isLocalRequest(req)) throw httpError(403, 'Bu ayar yalnızca sunucunun çalıştığı bilgisayardan yapılabilir');
    const url = String(req.body.url || '').trim();
    const key = String(req.body.key || '').trim();
    const secret = String(req.body.secret || '').trim();
    if (!/^wss?:\/\//.test(url) || !key || !secret) throw httpError(400, 'URL (wss://…), API Key ve API Secret gerekli');
    // Bilgileri doğrula: LiveKit'e bu anahtarla bir istek at
    const { RoomServiceClient } = require('livekit-server-sdk');
    try {
      await new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret).listRooms();
    } catch (e) {
      const m = String(e.message || e);
      if (/invalid token|unauthenticated|401|cryptographic/i.test(m)) throw httpError(400, 'API Key veya API Secret hatalı.');
      throw httpError(400, "LiveKit sunucusuna ulaşılamadı. URL'yi kontrol edin (wss://… ile başlamalı).");
    }
    Object.assign(lk, { url, key, secret });
    writeEnv({ LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret });
    res.json({ ok: true });
  })
);

// ---------- QR kod (katılım bağlantısı için) ----------
app.get(
  '/api/qr',
  wrap(async (req, res) => {
    const text = String(req.query.text || '').slice(0, 500);
    if (!text) throw httpError(400, 'text gerekli');
    res.type('image/svg+xml').send(await QRCode.toString(text, { type: 'svg', margin: 1, width: 240 }));
  })
);

// ---------- Rehber hesabı ve başvuru (kokart doğrulaması) ----------
const KOKART_DIR = path.join(store.dir, 'kokart');

function saveKokartImage(guide, dataUrl) {
  if (!dataUrl) return;
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) throw httpError(400, 'Kokart görseli okunamadı');
  if (dataUrl.length > 3.5e6) throw httpError(400, 'Kokart görseli çok büyük');
  fs.mkdirSync(KOKART_DIR, { recursive: true });
  fs.writeFileSync(path.join(KOKART_DIR, guide.id + '.txt'), dataUrl);
  guide.hasKokartImage = true;
}

function applyApplication(guide, body) {
  const phone = str(body.phone, 40);
  const kokartNo = str(body.kokartNo, 40);
  if (!kokartNo || !phone) throw httpError(400, 'Kokart (çalışma kartı) numarası ve telefon gerekli');
  Object.assign(guide, {
    phone,
    kokartNo,
    kokartType: body.kokartType === 'Bölgesel' ? 'Bölgesel' : 'Ülkesel',
    chamber: str(body.chamber, 120),
    languages: str(body.languages, 200),
  });
  saveKokartImage(guide, body.kokartImage);
}

const guidePublic = (g) => ({
  id: g.id, name: g.name, email: g.email, phone: g.phone || '', kokartNo: g.kokartNo || '',
  kokartType: g.kokartType || '', chamber: g.chamber || '', languages: g.languages || '',
  hasKokartImage: Boolean(g.hasKokartImage), status: g.status, reviewNote: g.reviewNote || '',
  createdAt: g.createdAt, submittedAt: g.submittedAt || g.createdAt, reviewedAt: g.reviewedAt || null,
  listed: Boolean(g.listed), regions: g.regions || '', bio: g.bio || '', langCodes: g.langCodes || [],
});

app.post(
  '/api/guides/register',
  wrap(async (req, res) => {
    const name = str(req.body.name, 120);
    if (!name.includes(' ')) throw httpError(400, 'Adınızı ve soyadınızı yazın');
    const { email, password } = readCredentials(req.body);
    if (store.db.guides.some((g) => g.email === email)) throw httpError(409, 'Bu e-posta zaten kayıtlı');
    registerGuard(req);
    const now = new Date().toISOString();
    const guide = { id: newId(), name, email, status: 'pending', createdAt: now, submittedAt: now, ...requireConsent(req.body) };
    applyApplication(guide, req.body);
    guide.passwordHash = await bcrypt.hash(password, 10);
    // Şifre özetlenirken aynı e-postayla başka bir kayıt tamamlanmış olabilir: yazmadan önce yeniden bak
    if (store.db.guides.some((g) => g.email === email)) throw httpError(409, 'Bu e-posta zaten kayıtlı');
    store.db.guides.push(guide);
    store.save();
    res.status(201).json({ token: sign({ role: 'guide', sub: guide.id, name, pv: pvOf(guide) }), guide: guidePublic(guide) });
  })
);

app.post(
  '/api/guides/login',
  wrap(async (req, res) => {
    const email = str(req.body.email, 200).toLowerCase();
    const guard = loginGuard(req, email);
    const guide = store.db.guides.find((g) => g.email === email);
    if (!(await checkPassword(guide, req.body.password))) {
      guard.fail();
      throw httpError(401, 'E-posta veya şifre hatalı');
    }
    guard.ok();
    res.json({ token: sign({ role: 'guide', sub: guide.id, name: guide.name, pv: pvOf(guide) }), guide: guidePublic(guide) });
  })
);

app.get('/api/guides/me', auth('guide'), (req, res) => {
  // Rehberin bağlı olduğu ve davet aldığı acenteler
  const agencies = store.db.agencyGuides
    .filter((l) => l.guideId === req.guide.id || (!l.guideId && l.email === req.guide.email))
    .map((l) => ({ linkId: l.id, agencyId: l.agencyId, name: store.db.agencies.find((a) => a.id === l.agencyId)?.name || '', status: l.status }))
    .filter((l) => l.name);
  res.json({ guide: guidePublic(req.guide), agencies });
});

// Bilgileri güncelleyip yeniden onaya gönder (reddedilen ya da bilgisi eksik hesaplar)
app.put('/api/guides/me/application', auth('guide'), (req, res) => {
  if (req.guide.status === 'approved') throw httpError(400, 'Hesabınız zaten onaylı');
  applyApplication(req.guide, req.body);
  Object.assign(req.guide, { status: 'pending', reviewNote: '', submittedAt: new Date().toISOString() });
  store.save();
  res.json({ guide: guidePublic(req.guide) });
});

// Onaylı rehber yalnızca rehber aramasındaki görünümünü düzenler; başvuru bilgileri (kokart vb.) değişmez
app.put('/api/guides/me/profile', auth('guide'), requireApproved, (req, res) => {
  const b = req.body || {};
  const g = req.guide;
  if (b.listed !== undefined) g.listed = b.listed === true;
  if (b.regions !== undefined) g.regions = str(b.regions, 200);
  if (b.bio !== undefined) g.bio = str(b.bio, 300);
  if (b.langCodes !== undefined) g.langCodes = [...new Set((Array.isArray(b.langCodes) ? b.langCodes : []).filter((x) => LANGS.includes(x)))];
  store.save();
  res.json({ guide: guidePublic(g) });
});

// ---------- Yönetici (başvuruları onaylar) ----------
const adminLimit = limiter(8, 15 * 60000);
const tooManyFails = (req) => adminLimit.blocked(clientIp(req));

app.get('/api/admin/status', (req, res) => {
  res.json({ hasPassword: Boolean(store.db.admin?.passwordHash), isLocal: isLocalRequest(req) });
});

app.post(
  '/api/admin/setup',
  wrap(async (req, res) => {
    if (store.db.admin?.passwordHash) throw httpError(409, 'Yönetici şifresi zaten belirlenmiş');
    if (!isLocalRequest(req)) throw httpError(403, 'Yönetici şifresi yalnızca sunucunun çalıştığı bilgisayardan belirlenebilir');
    const password = String(req.body.password || '');
    if (password.length < 8) throw httpError(400, 'Şifre en az 8 karakter olmalı');
    store.db.admin = { passwordHash: await bcrypt.hash(password, 10) };
    store.save();
    res.json({ token: sign({ role: 'admin', sub: 'admin', pv: pvOf(store.db.admin) }, '12h') });
  })
);

app.post(
  '/api/admin/login',
  wrap(async (req, res) => {
    if (tooManyFails(req)) throw httpError(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.');
    const hash = store.db.admin?.passwordHash;
    if (!hash || !(await bcrypt.compare(String(req.body.password || ''), hash))) {
      adminLimit.fail(clientIp(req));
      throw httpError(401, 'Şifre hatalı');
    }
    adminLimit.clear(clientIp(req));
    res.json({ token: sign({ role: 'admin', sub: 'admin', pv: pvOf(store.db.admin) }, '12h') });
  })
);

app.get('/api/admin/guides', auth('admin'), (_req, res) => {
  const guides = store.db.guides
    .map((g) => ({
      ...guidePublic(g),
      tourCount: store.db.tours.filter((t) => t.guideId === g.id).length,
      rating: ratingsOf(store.db.tourRatings.filter((r) => r.guideId === g.id)),
    }))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  res.json({ guides });
});

app.get('/api/admin/guides/:id/kokart', auth('admin'), (req, res) => {
  if (!/^[0-9a-f-]{36}$/.test(req.params.id)) throw httpError(400, 'Geçersiz kimlik');
  try {
    res.json({ image: fs.readFileSync(path.join(KOKART_DIR, req.params.id + '.txt'), 'utf8') });
  } catch {
    throw httpError(404, 'Kokart görseli yüklenmemiş');
  }
});

// Bir rehberin aldığı tur puanları: tur tur ortalama ve yorumlar
app.get('/api/admin/guides/:id/ratings', auth('admin'), (req, res) => {
  const all = store.db.tourRatings.filter((r) => r.guideId === req.params.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tours = [];
  for (const r of all) {
    let t = tours.find((x) => x.tourId === r.tourId);
    if (!t) tours.push((t = { tourId: r.tourId, tourTitle: r.tourTitle, list: [] }));
    t.list.push({ name: r.name, rating: r.rating, comment: r.comment, createdAt: r.createdAt });
  }
  res.json({ ...ratingsOf(all), tours: tours.map((t) => ({ ...t, ...ratingsOf(t.list) })) });
});

app.post('/api/admin/guides/:id/decision', auth('admin'), (req, res) => {
  const guide = store.db.guides.find((g) => g.id === req.params.id);
  if (!guide) throw httpError(404, 'Rehber bulunamadı');
  if (!['approved', 'rejected', 'pending'].includes(req.body.status)) throw httpError(400, 'Geçersiz karar');
  Object.assign(guide, { status: req.body.status, reviewNote: str(req.body.note, 500), reviewedAt: new Date().toISOString() });
  store.save();
  res.json({ guide: guidePublic(guide) });
});

// ---------- Turlar (rehber) ----------
app.get('/api/tours', auth('guide', 'agency'), (req, res) => {
  const tours = store.db.tours
    .filter((t) => (req.user.role === 'agency' ? t.agencyId === req.user.sub : t.guideId === req.user.sub || (t.assistants || []).includes(req.user.sub)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((t) => ({ ...toPublicTour(t), myRole: req.user.role === 'guide' && t.guideId !== req.user.sub ? 'assistant' : 'owner' }));
  res.json({ tours });
});

// Turu ve ona bağlı kayıtları siler (kaydetmez; çağıran store.save() yapar)
function deleteTour(tour) {
  // Acente turu silinirken tahsil edilmiş paralar finans kayıtlarına aktarılır: toplamlar kaybolmasın
  if (tour.agencyId) {
    const at = new Date().toISOString(), date = tourToday(tour);
    const keep = (category, amount, what) => amount > 0 && store.db.finance.push({
      id: newId(), agencyId: tour.agencyId, tourId: null, kind: 'income', amount: Math.round(amount * 100) / 100, category,
      description: `Silinen tur: ${tour.title} — ${what}`, tourTitleSnap: tour.title, date, createdAt: at,
    });
    keep('Tur satışı', store.db.participants.filter((p) => p.tourId === tour.id).reduce((a, p) => a + (p.paid || 0), 0), 'katılımcı tahsilatları');
    const extras = store.db.extras.filter((e) => e.tourId === tour.id);
    keep('Ekstra tur', extras.reduce((a, e) => a + store.db.reservations.filter((r) => r.extraId === e.id && r.status === 'reserved' && r.paid).reduce((x, r) => x + r.count * e.price, 0), 0), 'ekstra tur tahsilatları');
    for (const f of store.db.finance) if (f.tourId === tour.id) f.tourTitleSnap = tour.title;
  }
  store.db.questions = store.db.questions.filter((q) => q.tourId !== tour.id);
  const extraIds = store.db.extras.filter((e) => e.tourId === tour.id).map((e) => e.id);
  store.db.extras = store.db.extras.filter((e) => e.tourId !== tour.id);
  store.db.reservations = store.db.reservations.filter((r) => !extraIds.includes(r.extraId));
  // Tur silinse de gezginlerin pasaport damgası kalsın
  const stamp = stampFor(tour);
  for (const p of store.db.participants.filter((x) => x.tourId === tour.id && x.touristId)) {
    const tr = store.db.tourists.find((t) => t.id === p.touristId);
    if (tr && !(tr.archived || []).some((a) => a.tourId === tour.id)) tr.archived = [...(tr.archived || []), stamp];
  }
  guideLocations.delete(tour.id);
  push.removeSubs((x) => x.role === 'tourist' && x.tourId === tour.id);
  albumCtx.deleteTourPhotos(tour.id); // fotoğraf kayıtları ve photos/<tourId> klasörü
  store.db.alerts = store.db.alerts.filter((a) => a.tourId !== tour.id);
  store.db.tours = store.db.tours.filter((t) => t.id !== tour.id);
  for (const p of store.db.participants) if (p.tourId === tour.id) lastSeen.delete(p.id);
  store.db.participants = store.db.participants.filter((p) => p.tourId !== tour.id);
  // Yorumlar silinmez: aynı aktivite sonraki turlarda da görünsün
}

// Turu rehber de acente de oluşturabilir. Acente, bağlı rehberlerinden birini görevlendirir;
// rehber kendi turunu isterse bağlı olduğu bir acente adına açar.
function resolveOwners(req, current = {}) {
  const b = req.body;
  if (req.user.role === 'agency') {
    let guideId = current.guideId ?? null;
    if (b.guideId !== undefined) {
      guideId = b.guideId || null;
      if (guideId && !activeLink(req.user.sub, guideId)) throw httpError(400, 'Bu rehber acentenize bağlı değil');
    }
    return { guideId, agencyId: req.user.sub };
  }
  // Rehber: yeni turda kendisi rehber olur. Var olan turda rehber değişmez (yardımcı rehber turu devralamaz);
  // acenteye ait bir tur da acenteden koparılamaz — rehber yalnızca kendi acentesiz turunu bir acenteye bağlayabilir.
  const isNew = current.guideId === undefined;
  let agencyId = current.agencyId ?? null;
  const mayAttach = isNew || (current.guideId === req.user.sub && !current.agencyId);
  if (b.agencyId !== undefined && mayAttach) {
    agencyId = b.agencyId || null;
    if (agencyId && !activeLink(agencyId, req.user.sub)) throw httpError(400, 'Bu acenteye bağlı değilsiniz');
  }
  return { guideId: isNew ? req.user.sub : current.guideId, agencyId };
}

// Rehberin (ya da yardımcı olduğu) başka bir turla tarih çakışması var mı? Engellemez, uyarır.
function guideConflicts(tour, viewerAgencyId) {
  const range = (t) => { const d = t.days.map((x) => x.date).filter(Boolean).sort(); return d.length ? [d[0], d[d.length - 1]] : null; };
  const mine = range(tour);
  if (!tour.guideId || !mine) return [];
  return store.db.tours
    .filter((t) => t.id !== tour.id && (t.guideId === tour.guideId || (t.assistants || []).includes(tour.guideId)))
    .filter((t) => { const r = range(t); return r && r[0] <= mine[1] && mine[0] <= r[1]; })
    .map((t) => (viewerAgencyId && t.agencyId !== viewerAgencyId ? 'başka bir tur' : `"${t.title}"`));
}
const conflictWarnings = (tour, req) => {
  const c = guideConflicts(tour, req.user.role === 'agency' ? req.user.sub : null);
  return c.length ? [`Dikkat: görevli rehberin bu tarihlerde ${[...new Set(c)].join(', ')} ile çakışan görevi var.`] : [];
};

app.post('/api/tours', auth('guide', 'agency'), requireApproved, (req, res) => {
  const title = str(req.body.title, 160);
  if (!title) throw httpError(400, 'Tur adı gerekli');
  const owners = resolveOwners(req);
  const phoneOf = store.db.guides.find((g) => g.id === owners.guideId)?.phone || '';
  const tour = {
    id: newId(),
    ...owners,
    title,
    description: str(req.body.description),
    meetingPoint: str(req.body.meetingPoint, 300),
    info: cleanInfo(req.body.info || { guidePhone: phoneOf, emergency: '112 — Acil çağrı (Türkiye ve AB ülkeleri)' }),
    meeting: null, rollCall: null, announcements: [], assistants: [],
    price: canSeeMoney(req) && num(req.body.price) > 0 ? num(req.body.price) : null,
    code: newJoinCode(),
    days: cleanDays(req.body.days),
    languages: cleanLangs(req.body.languages),
    currentDayId: null,
    live: { active: false, startedAt: null },
    createdAt: new Date().toISOString(),
  };
  store.db.tours.push(tour);
  store.save();
  weather.refresh(tourLocations(tour), Infinity).then(() => syncTimezone(tour)).catch((e) => console.error("Saat dilimi alınamadı:", e.message));
  fillLocationDetails(tour);
  res.status(201).json({ tour: toPublicTour(tour), warnings: conflictWarnings(tour, req) });
});

app.get('/api/tours/:id', auth('guide', 'tourist', 'agency'), (req, res) => {
  const tour = getTour(req);
  const out = { tour: req.user.role === 'tourist' ? tourForTourist(tour, req.user.sub) : toPublicTour(tour) };
  if (req.user.role === 'tourist') {
    const r = store.db.tourRatings.find((x) => x.tourId === tour.id && x.participantId === req.user.sub);
    const p = store.db.participants.find((x) => x.id === req.user.sub);
    out.myRating = r ? { rating: r.rating, comment: r.comment, anonymous: Boolean(r.anonymous) } : null;
    out.me = { firstName: p.firstName, hasAccount: Boolean(p.touristId), request: p.selfRequest || '', pin: p.pin || '', annSeenAt: p.annSeenAt || '' };
    out.tour.aiReady = aiCtx.aiReady();
    out.myQuestions = store.db.questions.filter((q) => q.tourId === tour.id && q.participantId === p.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
      .map((q) => ({ id: q.id, text: q.text, at: q.at, answer: q.answer || '', answeredAt: q.answeredAt || null }));
    // Turist yalnızca kendi yoklama durumunu (tourForTourist) ve kendi kayıp bildirimini görür
    const al = store.db.alerts.find((a) => a.tourId === tour.id && a.participantId === p.id && !a.resolvedAt);
    out.myAlert = al ? { id: al.id, at: al.at, seenAt: al.seenAt || null } : null;
  }
  res.json(out);
});

// ---------- Hava durumu (sunucuda hazır, arka planda yenilenir) ----------
app.get(
  '/api/tours/:id/weather',
  auth('guide', 'tourist'),
  wrap(async (req, res) => {
    const tour = getTour(req);
    const locs = tourLocations(tour);
    // Verisi hiç olmayan konum varsa kısa süre bekle; eskiyenleri arka planda yenile
    await Promise.race([weather.refresh(locs, Infinity), new Promise((r) => setTimeout(r, 6000))]);
    weather.refresh(locs, WEATHER_MAX_AGE);
    const locations = {};
    for (const l of locs) {
      const w = weather.get(l);
      if (w) locations[weather.keyOf(l)] = w;
    }
    res.json({
      days: tour.days.map((d) => ({ dayId: d.id, key: d.location ? weather.keyOf(d.location) : null })),
      locations,
    });
  })
);

app.get(
  '/api/geocode',
  auth('guide', 'agency'),
  wrap(async (req, res) => {
    const q = str(req.query.q, 80);
    if (q.length < 2) throw httpError(400, 'En az 2 harf yazın');
    try {
      res.json({ results: await weather.geocode(q) });
    } catch {
      throw httpError(502, 'Konum araması şu an yapılamıyor, tekrar deneyin');
    }
  })
);

// ---------- Genel tur puanlaması (son gün) ----------
app.post('/api/tours/:id/rating', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  if (!ratingOpen(tour)) throw httpError(409, 'Tur değerlendirmesi turun son günü açılır');
  const rating = Math.round(Number(req.body.rating));
  if (!(rating >= 1 && rating <= 5)) throw httpError(400, '1 ile 5 arasında bir puan verin');
  const p = store.db.participants.find((x) => x.id === req.user.sub);
  const anonymous = Boolean(req.body.anonymous);
  const data = { rating, comment: str(req.body.comment, 1000), name: anonymous ? 'Anonim katılımcı' : p.name, anonymous, tourTitle: tour.title, createdAt: new Date().toISOString() };
  const existing = store.db.tourRatings.find((x) => x.tourId === tour.id && x.participantId === p.id);
  if (existing) Object.assign(existing, data);
  else store.db.tourRatings.push({ id: newId(), guideId: tour.guideId, agencyId: tour.agencyId || null, tourId: tour.id, participantId: p.id, ...data });
  store.save();
  res.json({ ok: true });
});

app.get('/api/tours/:id/ratings', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const list = store.db.tourRatings.filter((r) => r.tourId === tour.id);
  // Rehber yorumları isimsiz görür (dürüst geri bildirim için); acente, anonim olmayanların adını görür
  const comments = list.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({ rating: r.rating, comment: r.comment, createdAt: r.createdAt, ...(req.user.role === 'agency' ? { name: r.name } : {}) }));
  res.json({ ...ratingsOf(list), list: comments, participantCount: store.db.participants.filter((p) => p.tourId === tour.id).length });
});

app.put('/api/tours/:id', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  // Önce her şey doğrulanır, sonra değiştirilir: hatalı istek turu yarı değişmiş bırakmasın
  if (req.body.title !== undefined && !str(req.body.title)) throw httpError(400, 'Tur adı gerekli');
  if (req.body.days !== undefined && !Array.isArray(req.body.days)) throw httpError(400, 'Program okunamadı'); // yanlış biçimli istek programı silmesin
  if (req.body.albumOpen !== undefined && typeof req.body.albumOpen !== 'boolean') throw httpError(400, 'Albüm ayarı okunamadı');
  if (req.body.summaryOff !== undefined && typeof req.body.summaryOff !== 'boolean') throw httpError(400, 'Akşam özeti ayarı okunamadı');
  const owners = resolveOwners(req, { guideId: tour.guideId, agencyId: tour.agencyId });
  const newDays = req.body.days !== undefined ? cleanDays(req.body.days, tour) : null;
  const newInfo = req.body.info !== undefined ? cleanInfo(req.body.info) : undefined;
  Object.assign(tour, owners);
  if (req.body.title !== undefined) tour.title = str(req.body.title, 160);
  if (req.body.description !== undefined) tour.description = str(req.body.description);
  if (req.body.meetingPoint !== undefined) tour.meetingPoint = str(req.body.meetingPoint, 300);
  if (req.body.languages !== undefined) tour.languages = cleanLangs(req.body.languages);
  if (req.body.albumOpen !== undefined) tour.albumOpen = req.body.albumOpen;
  if (req.body.summaryOff !== undefined) tour.summaryOff = req.body.summaryOff;
  if (newDays) {
    tour.days = newDays;
    if (!tour.days.some((d) => d.id === tour.currentDayId)) tour.currentDayId = null;
    weather.refresh(tourLocations(tour), Infinity).then(() => syncTimezone(tour)).catch((e) => console.error("Saat dilimi alınamadı:", e.message));
    fillLocationDetails(tour);
  }
  if (newInfo !== undefined) tour.info = newInfo;
  if (canSeeMoney(req) && req.body.price !== undefined) tour.price = num(req.body.price) > 0 ? num(req.body.price) : null;
  store.save();
  res.json({ tour: toPublicTour(tour), warnings: conflictWarnings(tour, req) });
});

app.delete('/api/tours/:id', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  if (req.user.role === 'guide' && tour.agencyId) throw httpError(403, 'Bu tur acenteye ait; yalnızca acente silebilir');
  if (req.user.role === 'guide' && tour.guideId !== req.user.sub) throw httpError(403, 'Turu yalnızca asıl rehberi silebilir');
  deleteTour(tour);
  store.save();
  res.json({ ok: true });
});

app.post('/api/tours/:id/regenerate-code', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  if (req.user.role === 'guide' && tour.guideId !== req.user.sub) throw httpError(403, 'Kodu yalnızca turun asıl rehberi yenileyebilir');
  tour.code = newJoinCode();
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

// "Bugün" olarak gösterilecek gün (null → tarihe göre otomatik)
app.post('/api/tours/:id/current-day', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const dayId = req.body.dayId || null;
  if (dayId && !tour.days.some((d) => d.id === dayId)) throw httpError(404, 'Gün bulunamadı');
  tour.currentDayId = dayId;
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

// Aktiviteyi "bitti" olarak işaretle / geri al
app.post('/api/tours/:id/items/:itemId/done', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const item = findItem(tour, req.params.itemId);
  item.done = Boolean(req.body.done);
  item.doneAt = item.done ? new Date().toISOString() : null;
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

// ---------- Aktivite yorumları ----------
// Yorumlar aktivitenin adına göre eşleşir: aynı rehberin sonraki turlarında aynı adlı aktivitede de görünür.
app.get('/api/tours/:id/feedback', auth('guide', 'tourist', 'agency'), (req, res) => {
  const tour = getTour(req);
  // Rehberi olmayan (acentenin henüz rehber atamadığı) turda yalnızca bu turun yorumları görünür
  // Rehberin başka turlarındaki yorumlar yalnızca aynı acentenin (ya da ikisi de bağımsızsa) turlarından gelir:
  // bir acentenin müşteri yorumu başka bir acenteye görünmesin.
  const sameOwner = (f) => (f.agencyId || null) === (tour.agencyId || null);
  const mine = store.db.feedback.filter((f) => f.tourId === tour.id || (tour.guideId && f.guideId === tour.guideId && sameOwner(f)));
  const out = {};
  for (const d of tour.days) {
    for (const item of d.items) {
      const key = norm(item.title);
      const list = mine
        .filter((f) => f.key === key)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((f) => ({
          id: f.id, name: f.name, rating: f.rating, comment: f.comment, createdAt: f.createdAt,
          tourTitle: f.tourTitle, otherTour: f.tourId !== tour.id, anonymous: Boolean(f.anonymous),
          mine: req.user.role === 'tourist' && f.participantId === req.user.sub && f.itemId === item.id,
        }));
      if (list.length) {
        out[item.id] = { count: list.length, avg: list.reduce((a, f) => a + f.rating, 0) / list.length, list };
      }
    }
  }
  res.json({ feedback: out });
});

app.post('/api/tours/:id/items/:itemId/feedback', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  const item = findItem(tour, req.params.itemId);
  if (!item.done) throw httpError(409, 'Bu aktivite henüz tamamlanmadı');
  const rating = Math.round(Number(req.body.rating));
  if (!(rating >= 1 && rating <= 5)) throw httpError(400, '1 ile 5 arasında bir puan verin');
  const p = store.db.participants.find((x) => x.id === req.user.sub);
  const anonymous = Boolean(req.body.anonymous);
  const data = {
    key: norm(item.title), rating, comment: str(req.body.comment, 1000), anonymous,
    name: anonymous ? 'Anonim' : `${p.firstName} ${p.lastName ? p.lastName[0].toLocaleUpperCase('tr') + '.' : ''}`.trim(),
    tourTitle: tour.title, createdAt: new Date().toISOString(),
  };
  const existing = store.db.feedback.find((f) => f.participantId === p.id && f.itemId === item.id);
  if (existing) Object.assign(existing, data);
  else store.db.feedback.push({ id: newId(), guideId: tour.guideId, tourId: tour.id, itemId: item.id, participantId: p.id, ...data });
  // Memnuniyet raporu için: aktivitenin türü (otel, yemek…) ve turun acentesi
  Object.assign(existing || store.db.feedback[store.db.feedback.length - 1], { itemType: item.type, itemTitle: item.title, supplierId: item.supplierId || '', agencyId: tour.agencyId || null });
  store.save();
  res.json({ ok: true });
});

// ---------- Katılımcılar ----------
function participantPublic(p, viewer) {
  return {
    room: p.room || '', group: p.group || '', note: p.note || '', annSeenAt: p.annSeenAt || '',
    ...(viewer === 'agency' ? { paid: p.paid || 0 } : {}), // 'agency-ops' (operasyon çalışanı) tahsilatı görmez
    id: p.id, firstName: p.firstName, lastName: p.lastName, name: p.name, manual: Boolean(p.manual),
    joined: Boolean(p.joinedAt), joinedAt: p.joinedAt,
    phone: p.phone || '', request: p.request || '', selfRequest: p.selfRequest || '', hasAccount: Boolean(p.touristId), pin: p.pin || '',
    active: Date.now() - (lastSeen.get(p.id) || 0) < ACTIVE_MS,
  };
}

// Turistin kendi kaydından gördüğü: rehberin notları, telefon ve talepler gibi bilgiler yanıtta olmaz
// (aynı adı yazan başka biri elle eklenmiş bir kaydı ele geçirirse bile bu bilgilere ulaşamasın).
const participantForTourist = (p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, name: p.name, pin: p.pin || '' });

const viewerOf = (req) => (req.staff?.role === 'operations' ? 'agency-ops' : req.user.role);

function readName(body) {
  const firstName = str(body.firstName, 60);
  const lastName = str(body.lastName, 60);
  if (!firstName || !lastName) throw httpError(400, 'Ad ve soyad gerekli');
  return { firstName, lastName, name: `${firstName} ${lastName}` };
}

app.get('/api/tours/:id/participants', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const participants = store.db.participants
    .filter((p) => p.tourId === tour.id)
    .map((p) => participantPublic(p, viewerOf(req)))
    .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, 'tr'));
  res.json({ participants });
});

// Rehber katılımcıyı elle ekler; kişi aynı ad soyadla kodu girince bu kayıtla eşleşir
// İletişim ve özel talep (diyet, erişilebilirlik vb.) — rehber ya da acente girer
app.put('/api/tours/:id/participants/:pid', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const p = store.db.participants.find((x) => x.id === req.params.pid && x.tourId === tour.id);
  if (!p) throw httpError(404, 'Katılımcı bulunamadı');
  const financeOnly = req.staff?.role === 'finance'; // muhasebe yalnızca tahsilatı işler
  if (!financeOnly) {
    if (req.body.phone !== undefined) p.phone = str(req.body.phone, 40);
    if (req.body.request !== undefined) p.request = str(req.body.request, 500);
    if (req.body.room !== undefined) p.room = str(req.body.room, 20);
    if (req.body.group !== undefined) p.group = str(req.body.group, 40);
    if (req.body.note !== undefined) p.note = str(req.body.note, 300);
  }
  if (req.user.role === 'agency' && req.staff?.role !== 'operations' && req.body.paid !== undefined) p.paid = Math.max(0, Math.round((num(req.body.paid) || 0) * 100) / 100);
  store.save();
  res.json({ participant: participantPublic(p, viewerOf(req)) });
});

// Toplu ekleme: yapıştırılan liste (ad soyad, telefon, oda, grup, özel talep)
app.post('/api/tours/:id/participants/bulk', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 300) : [];
  const existing = new Set(store.db.participants.filter((p) => p.tourId === tour.id).map((p) => nameKey(p.name)));
  const added = [], skipped = [];
  for (const r of rows) {
    const full = str(r.name, 120).replace(/\s+/g, ' ');
    const parts = full.split(' ');
    if (parts.length < 2) { if (full) skipped.push({ name: full, reason: 'soyad eksik' }); continue; }
    const lastName = parts.pop(), firstName = parts.join(' ');
    const name = `${firstName} ${lastName}`;
    if (existing.has(nameKey(name))) { skipped.push({ name, reason: 'zaten listede' }); continue; }
    existing.add(nameKey(name));
    const p = { id: newId(), tourId: tour.id, firstName, lastName, name, manual: true, joinedAt: null, phone: str(r.phone, 40), room: str(r.room, 20), group: str(r.group, 40), request: str(r.request, 500), createdAt: new Date().toISOString() };
    store.db.participants.push(p);
    added.push(name);
  }
  store.save();
  res.json({ added: added.length, skipped });
});

// Turist kendi özel talebini yazar
app.put('/api/tours/:id/my-request', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  const p = store.db.participants.find((x) => x.id === req.user.sub && x.tourId === tour.id);
  // Turistin kendi talebi ayrı tutulur: rehberin/acentenin yazdığı talebi (ör. sağlık bilgisi) silmez ve turist onu görmez
  p.selfRequest = str(req.body.request, 500);
  if (req.body.phone !== undefined) p.phone = str(req.body.phone, 40);
  store.save();
  res.json({ ok: true });
});

app.post('/api/tours/:id/participants', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const n = readName(req.body);
  if (store.db.participants.some((p) => p.tourId === tour.id && nameKey(p.name) === nameKey(n.name))) {
    throw httpError(409, 'Bu ad soyadla bir katılımcı zaten var');
  }
  const participant = { id: newId(), tourId: tour.id, ...n, manual: true, joinedAt: null, phone: str(req.body.phone, 40), request: str(req.body.request, 500), room: str(req.body.room, 20), group: str(req.body.group, 40), createdAt: new Date().toISOString() };
  store.db.participants.push(participant);
  store.save();
  res.status(201).json({ participant: participantPublic(participant, viewerOf(req)) });
});

app.delete('/api/tours/:id/participants/:pid', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const p = store.db.participants.find((x) => x.tourId === tour.id && x.id === req.params.pid);
  if (p) removeParticipant(p); // fotoğrafları albümde kalır
  store.save();
  res.json({ ok: true });
});

// ---------- Turist: kodla katılım ----------
const newPin = () => String(crypto.randomInt(0, 10000)).padStart(4, '0');
const joinLimit = limiter(10, 10 * 60000); // yanlış tur kodu denemeleri (adres başına)
const pinLimit = limiter(5, 10 * 60000); // yanlış kişisel kod denemeleri (katılımcı başına)
const newJoinLimit = limiter(100, 10 * 60000); // aynı adresten aynı tura yeni kayıt (sahte kayıt yağmuruna karşı; büyük bir grup sığar, aynı oteldeki başka gruplar etkilenmez)
const MAX_PARTICIPANTS = 300; // tur başına

app.post('/api/join', (req, res) => {
  const ip = clientIp(req);
  if (joinLimit.blocked(ip)) throw httpError(429, 'Çok fazla hatalı deneme. 10 dakika sonra tekrar deneyin.');
  const code = str(req.body.code, 12).toUpperCase();
  if (!code) throw httpError(400, 'Tur kodu gerekli');
  const n = readName(req.body);
  const tour = store.db.tours.find((t) => t.code === code);
  if (!tour) {
    joinLimit.fail(ip);
    throw httpError(404, 'Bu koda ait bir tur bulunamadı');
  }
  const traveler = travelerFromToken(req.body.travelerToken);
  // Aynı ad soyadlı kayıt varsa (rehberin elle eklediği ya da daha önce katılmış) onu kullan
  let participant = store.db.participants.find((p) => p.tourId === tour.id && nameKey(p.name) === nameKey(n.name));
  if (participant && participant.joinedAt) {
    // Bu kayıtla daha önce girilmiş: başkası aynı adı yazıp kaydı ele geçiremesin.
    // Sahibi ya pasaport hesabıyla ya da ilk girişte verilen kişisel kodla döner.
    const sameAccount = traveler && participant.touristId === traveler.id;
    if (!sameAccount) {
      if (pinLimit.blocked(participant.id)) throw httpError(429, 'Çok fazla hatalı kod denemesi. 10 dakika sonra tekrar deneyin ya da rehberinize başvurun.');
      const pin = str(req.body.pin, 8);
      if (!pin) throw Object.assign(httpError(409, 'Bu ad soyadla tura daha önce girilmiş. Kişisel kodunuzu yazın; bilmiyorsanız rehberinizden isteyin.'), { code: 'pin_required' });
      if (!safeEqual(pin, participant.pin)) {
        pinLimit.fail(participant.id);
        throw Object.assign(httpError(403, 'Kişisel kod hatalı.'), { code: 'pin_required' });
      }
      pinLimit.clear(participant.id);
    }
  } else if (participant) {
    Object.assign(participant, { joinedAt: new Date().toISOString(), pin: newPin(), ...requireConsent(req.body) });
  } else {
    const joinKey = `${ip}|${tour.id}`;
    if (newJoinLimit.blocked(joinKey)) throw httpError(429, 'Bu bağlantıdan çok fazla yeni kayıt yapıldı. 10 dakika sonra tekrar deneyin ya da rehberinize başvurun.');
    if (store.db.participants.filter((p) => p.tourId === tour.id).length >= MAX_PARTICIPANTS) throw httpError(409, 'Bu tur katılımcı sınırına ulaştı. Rehberinize başvurun.');
    const consent = requireConsent(req.body);
    newJoinLimit.fail(joinKey); // (sayaç: başarılı yeni kayıtları sayar)
    participant = { id: newId(), tourId: tour.id, ...n, manual: false, joinedAt: new Date().toISOString(), pin: newPin(), ...consent };
    store.db.participants.push(participant);
  }
  if (traveler) participant.touristId = traveler.id;
  store.save();
  lastSeen.set(participant.id, Date.now());
  res.status(201).json({
    token: sign({ role: 'tourist', sub: participant.id, tourId: tour.id, name: participant.name, sv: svOf(participant) }),
    participant: participantForTourist(participant),
    tour: tourForTourist(tour, participant.id),
  });
});

// Rehber, kodunu unutan ya da kodu başkasının eline geçen katılımcı için yeni kişisel kod üretir
app.post('/api/tours/:id/participants/:pid/pin', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const p = store.db.participants.find((x) => x.id === req.params.pid && x.tourId === tour.id);
  if (!p) throw httpError(404, 'Katılımcı bulunamadı');
  p.pin = newPin();
  pinLimit.clear(p.id);
  store.save();
  res.json({ participant: participantPublic(p) });
});

// ---------- Şifre sıfırlama ----------
// Şimdilik yönetici tek kullanımlık bağlantı üretip kullanıcıya iletir (e-posta gönderimi sunucuya taşınınca eklenecek).
const RESET_KINDS = { guide: 'guides', agency: 'agencies', traveler: 'tourists' };
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
const resetLimit = limiter(10, 15 * 60000);

app.post('/api/admin/reset-link', auth('admin'), (req, res) => {
  const coll = Object.hasOwn(RESET_KINDS, String(req.body.kind)) ? RESET_KINDS[req.body.kind] : null;
  if (!coll) throw httpError(400, 'Hesap türünü seçin');
  const email = str(req.body.email, 200).toLowerCase();
  const account = store.db[coll].find((x) => x.email === email);
  if (!account) throw httpError(404, 'Bu e-postayla bu türde bir hesap yok');
  const token = crypto.randomBytes(32).toString('hex');
  store.db.resets = store.db.resets.filter((r) => !(r.kind === req.body.kind && r.accountId === account.id) && r.expiresAt > Date.now());
  store.db.resets.push({ hash: hashToken(token), kind: req.body.kind, accountId: account.id, expiresAt: Date.now() + 24 * 3600e3 });
  store.save();
  res.json({ url: `${publicUrl(req)}/?sifre=${token}`, name: account.name || `${account.firstName} ${account.lastName}`, expiresInHours: 24 });
});

app.post(
  '/api/reset-password',
  wrap(async (req, res) => {
    const ip = clientIp(req);
    if (resetLimit.blocked(ip)) throw httpError(429, 'Çok fazla deneme. Daha sonra tekrar deneyin.');
    const r = store.db.resets.find((x) => x.hash === hashToken(String(req.body.token || '')) && x.expiresAt > Date.now());
    if (!r) {
      resetLimit.fail(ip);
      throw httpError(400, 'Bağlantı geçersiz ya da süresi dolmuş. Yeni bir bağlantı isteyin.');
    }
    const password = String(req.body.password || '');
    if (password.length < MIN_PASSWORD || password.length > 200) throw httpError(400, 'Yeni şifre en az 8 karakter olmalı');
    const account = store.db[RESET_KINDS[r.kind]].find((x) => x.id === r.accountId);
    if (!account) throw httpError(404, 'Hesap bulunamadı');
    // Bağlantı şifre özetlenmeden önce harcanır: aynı bağlantı aynı anda iki kez kullanılamaz
    store.db.resets = store.db.resets.filter((x) => x !== r);
    account.passwordHash = await bcrypt.hash(password, 10);
    store.save();
    res.json({ ok: true, kind: r.kind });
  })
);

app.get('/api/admin/backups', auth('admin'), (_req, res) => res.json({ backups: store.listBackups() }));
app.post('/api/admin/backups', auth('admin'), (_req, res) => res.json({ created: store.backup(), backups: store.listBackups() }));

// ---------- Gezgin hesabı (dijital seyahat pasaportu) ----------
function travelerFromToken(token) {
  if (!token) return null;
  try {
    const p = jwt.verify(String(token), JWT_SECRET, { algorithms: ['HS256'] });
    const t = p.role === 'traveler' ? store.db.tourists.find((x) => x.id === p.sub) : null;
    return t && pvOk(p, t) ? t : null;
  } catch {
    return null;
  }
}

// Hesap açılırken / giriş yapılırken o an katılınan tur hesaba bağlanır
function linkParticipant(traveler, participantToken) {
  if (!participantToken) return;
  // İptal edilmiş (kişisel kodu yenilenmiş) oturum bağlanamaz; başka bir hesaba bağlı kayıt da devralınamaz
  const part = verifyTourist(participantToken);
  if (part && (!part.touristId || part.touristId === traveler.id)) part.touristId = traveler.id;
}

const travelerPublic = (t) => ({ id: t.id, email: t.email, firstName: t.firstName, lastName: t.lastName });

app.post(
  '/api/travelers/register',
  wrap(async (req, res) => {
    const n = readName(req.body);
    const { email, password } = readCredentials(req.body);
    if (store.db.tourists.some((t) => t.email === email)) throw httpError(409, 'Bu e-posta ile bir hesap var. Giriş yapın.');
    registerGuard(req);
    const traveler = { id: newId(), email, firstName: n.firstName, lastName: n.lastName, passwordHash: await bcrypt.hash(password, 10), archived: [], createdAt: new Date().toISOString(), ...requireConsent(req.body) };
    if (store.db.tourists.some((t) => t.email === email)) throw httpError(409, 'Bu e-posta ile bir hesap var. Giriş yapın.');
    store.db.tourists.push(traveler);
    linkParticipant(traveler, req.body.participantToken);
    store.save();
    res.status(201).json({ token: sign({ role: 'traveler', sub: traveler.id, pv: pvOf(traveler) }, '180d'), traveler: travelerPublic(traveler) });
  })
);

app.post(
  '/api/travelers/login',
  wrap(async (req, res) => {
    const email = str(req.body.email, 200).toLowerCase();
    const guard = loginGuard(req, email);
    const traveler = store.db.tourists.find((t) => t.email === email);
    if (!(await checkPassword(traveler, req.body.password))) { guard.fail(); throw httpError(401, 'E-posta veya şifre hatalı'); }
    guard.ok();
    linkParticipant(traveler, req.body.participantToken);
    store.save();
    res.json({ token: sign({ role: 'traveler', sub: traveler.id, pv: pvOf(traveler) }, '180d'), traveler: travelerPublic(traveler) });
  })
);

// Turda zaten oturumu açık olan katılımcıyı, cihazdaki gezgin hesabına bağlar
app.post('/api/travelers/login-link', auth('tourist'), (req, res) => {
  const traveler = travelerFromToken(req.body.travelerToken);
  if (!traveler) throw httpError(401, 'Hesap bulunamadı');
  store.db.participants.find((p) => p.id === req.user.sub).touristId = traveler.id;
  store.save();
  res.json({ ok: true });
});

app.get('/api/travelers/passport', auth('traveler'), (req, res) => {
  res.json({ traveler: travelerPublic(req.traveler), ...passportOf(req.traveler) });
});

// ---------- Hesap ve veri silme (KVKK / App Store: kullanıcı kendi verisini silebilmeli) ----------
// Bir katılımcının turdaki izlerini siler. Yorum ve puanlar kalır ama isimsizleşir.
// Albüm fotoğrafları: kişi kendi verisini silerse (KVKK, selfDelete) silinir; rehber / acente kişiyi turdan
// çıkarırsa fotoğraflar adıyla kalır (ekip isterse tek tek siler).
function removeParticipant(p, { selfDelete = false } = {}) {
  if (selfDelete) albumCtx.deleteParticipantPhotos(p.id);
  else albumCtx.detachParticipantPhotos(p.id);
  store.db.questions = store.db.questions.filter((q) => q.participantId !== p.id);
  store.db.alerts = store.db.alerts.filter((a) => a.participantId !== p.id);
  store.db.reservations = store.db.reservations.filter((r) => r.participantId !== p.id || r.paid); // ödenmiş kayıt muhasebe için kalır
  for (const r of store.db.reservations) if (r.participantId === p.id) r.name = 'Silinmiş katılımcı';
  for (const f of store.db.feedback) if (f.participantId === p.id) Object.assign(f, { name: 'Anonim', anonymous: true, participantId: null });
  for (const r of store.db.tourRatings) if (r.participantId === p.id) Object.assign(r, { name: 'Anonim katılımcı', anonymous: true, participantId: null });
  for (const t of store.db.tours) if (t.id === p.tourId && t.rollCall?.responses) delete t.rollCall.responses[p.id];
  lastSeen.delete(p.id);
  push.removeSubs((x) => x.role === 'tourist' && x.participantId === p.id);
  store.db.participants = store.db.participants.filter((x) => x.id !== p.id);
}

// Turist: turdan ayrıl ve bu turdaki kişisel verilerimi sil
app.delete('/api/tours/:id/me', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  const p = store.db.participants.find((x) => x.id === req.user.sub && x.tourId === tour.id);
  if (store.db.reservations.some((r) => r.participantId === p.id && r.status === 'reserved' && r.paid)) throw httpError(409, 'Ödemesi alınmış ekstra tur kaydınız var. Önce rehberinizle görüşün.');
  removeParticipant(p, { selfDelete: true }); // yüklediği albüm fotoğrafları da silinir
  store.save();
  res.json({ ok: true });
});

// Gezgin (pasaport) hesabını sil: hesap ve damgalar silinir; katıldığı turlardaki kayıtlar hesaptan ayrılır
app.delete('/api/travelers/me', auth('traveler'), wrap(async (req, res) => {
  if (!(await checkPassword(req.traveler, req.body.password))) throw httpError(403, 'Şifre hatalı');
  for (const p of store.db.participants) if (p.touristId === req.traveler.id) delete p.touristId;
  store.db.resets = store.db.resets.filter((r) => !(r.kind === 'traveler' && r.accountId === req.traveler.id));
  store.db.tourists = store.db.tourists.filter((t) => t.id !== req.traveler.id);
  store.save();
  res.json({ ok: true });
}));

// Rehber hesabını sil: kendi (acentesiz) turları silinir, acente turlarındaki görevi boşalır
app.delete('/api/guides/me', auth('guide'), wrap(async (req, res) => {
  const g = req.guide;
  if (!(await checkPassword(g, req.body.password))) throw httpError(403, 'Şifre hatalı');
  if (store.db.tours.some((t) => t.guideId === g.id && t.live?.active)) throw httpError(409, 'Devam eden bir canlı yayınınız var. Önce yayını bitirin.');
  for (const t of [...store.db.tours]) {
    if (t.guideId === g.id && !t.agencyId) deleteTour(t);
    else if (t.guideId === g.id) t.guideId = null;
    if (t.assistants?.includes(g.id)) t.assistants = t.assistants.filter((x) => x !== g.id);
  }
  store.db.agencyGuides = store.db.agencyGuides.filter((l) => l.guideId !== g.id && l.email !== g.email);
  store.db.resets = store.db.resets.filter((r) => !(r.kind === 'guide' && r.accountId === g.id));
  // Acenteye ait olmayan yorum ve puanlar rehberle birlikte silinir
  store.db.feedback = store.db.feedback.filter((f) => f.guideId !== g.id || f.agencyId);
  store.db.tourRatings = store.db.tourRatings.filter((r) => r.guideId !== g.id || r.agencyId);
  try { fs.unlinkSync(path.join(KOKART_DIR, g.id + '.txt')); } catch {}
  push.removeSubs((x) => x.role === 'guide' && x.guideId === g.id);
  store.db.guides = store.db.guides.filter((x) => x.id !== g.id);
  store.save();
  res.json({ ok: true });
}));

// ---------- Rehberin canlı konumu ve buluşma noktası ----------
app.post('/api/tours/:id/guide-location', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const lat = num(req.body.lat), lng = num(req.body.lng);
  if (lat === null || lng === null) throw httpError(400, 'Konum gerekli');
  guideLocations.set(tour.id, { lat, lng, accuracy: num(req.body.accuracy), at: new Date().toISOString() });
  res.json({ ok: true });
});

app.delete('/api/tours/:id/guide-location', auth('guide'), (req, res) => {
  guideLocations.delete(getTour(req).id);
  res.json({ ok: true });
});

app.put('/api/tours/:id/meeting', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const prevKey = tour.meeting?.pushedFor;
  tour.meeting = cleanMeeting(req.body.meeting, tourZone(tour));
  // Aynı gün ve saat yeniden kaydedilirse kalkış bildirimi tekrar gitmez; saat/gün değişirse yeniden gidebilir
  if (tour.meeting && prevKey && prevKey === `${tour.meeting.date} ${tour.meeting.time}`) tour.meeting.pushedFor = prevKey;
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

// ---------- Duyurular ----------
app.post('/api/tours/:id/announcements', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const text = str(req.body.text, 500);
  if (!text) throw httpError(400, 'Duyuru metni gerekli');
  const ann = { id: newId(), text, at: new Date().toISOString() };
  tour.announcements = [ann, ...tour.announcements].slice(0, 30);
  store.save();
  res.json({ tour: toPublicTour(tour) });
  pushAnnouncement(tour, ann);
});

app.delete('/api/tours/:id/announcements/:aid', auth('guide'), (req, res) => {
  const tour = getTour(req);
  tour.announcements = tour.announcements.filter((a) => a.id !== req.params.aid);
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

app.post('/api/tours/:id/announcements/seen', auth('tourist'), (req, res) => {
  getTour(req);
  store.db.participants.find((p) => p.id === req.user.sub).annSeenAt = new Date().toISOString();
  store.save();
  res.json({ ok: true });
});

// ---------- Rehbere yazılı soru ----------
app.post('/api/tours/:id/questions', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  const text = str(req.body.text, 500);
  if (!text) throw httpError(400, 'Sorunuzu yazın');
  const p = store.db.participants.find((x) => x.id === req.user.sub);
  if (store.db.questions.filter((q) => q.tourId === tour.id && q.participantId === p.id).length >= 30) throw httpError(429, 'Bu tur için soru sınırına ulaştınız');
  const q = { id: newId(), tourId: tour.id, participantId: p.id, name: p.name, text, at: new Date().toISOString(), answer: '', answeredAt: null };
  store.db.questions.push(q);
  store.save();
  res.status(201).json({ ok: true });
  pushToGuides(tour, { body: tx('tr', 'questionGuide', { name: p.name, text: text.slice(0, 120) }), tag: 'q-' + q.id });
});

app.post('/api/tours/:id/questions/:qid/answer', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const q = store.db.questions.find((x) => x.id === req.params.qid && x.tourId === tour.id);
  if (!q) throw httpError(404, 'Soru bulunamadı');
  const text = str(req.body.text, 500);
  if (!text) throw httpError(400, 'Yanıtı yazın');
  Object.assign(q, { answer: text, answeredAt: new Date().toISOString() });
  store.save();
  res.json({ ok: true });
});

// ---------- Programı kaydır: günün tamamlanmamış aktivitelerinin saatini öteler / öne alır ----------
app.post('/api/tours/:id/shift', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  const day = tour.days.find((d) => d.id === req.body.dayId);
  if (!day) throw httpError(404, 'Gün bulunamadı');
  const minutes = Math.round(num(req.body.minutes) || 0);
  if (!minutes || Math.abs(minutes) > 600) throw httpError(400, 'Kaydırma süresi geçersiz');
  let moved = 0, shiftAnn = null;
  for (const it of day.items) {
    if (it.done || !it.time) continue;
    const [h, m] = it.time.split(':').map(Number);
    const t = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + minutes));
    it.time = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    moved++;
  }
  if (!moved) throw httpError(409, 'Bu günde saati olan, tamamlanmamış aktivite yok');
  if (req.body.announce) {
    const text = `Program güncellendi: bugünün kalan aktiviteleri ${Math.abs(minutes)} dakika ${minutes > 0 ? 'ertelendi' : 'öne alındı'}.`;
    shiftAnn = { id: newId(), text, at: new Date().toISOString() };
    tour.announcements = [shiftAnn, ...tour.announcements].slice(0, 30);
  }
  store.save();
  res.json({ tour: toPublicTour(tour), moved });
  if (shiftAnn) pushAnnouncement(tour, shiftAnn);
});

// ---------- Yardımcı rehber / tur lideri ----------
const ownerOnly = (req, tour) => { if (req.user.role === 'guide' && tour.guideId !== req.user.sub) throw httpError(403, 'Bunu yalnızca turun asıl rehberi yapabilir'); };
app.post('/api/tours/:id/assistants', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  ownerOnly(req, tour);
  const g = store.db.guides.find((x) => x.email === str(req.body.email, 200).toLowerCase());
  if (!g || g.status !== 'approved') throw httpError(404, 'Bu e-postayla onaylı bir rehber hesabı bulunamadı');
  if (g.id === tour.guideId) throw httpError(400, 'Bu kişi zaten turun rehberi');
  tour.assistants = [...new Set([...(tour.assistants || []), g.id])].slice(0, 5);
  store.save();
  res.json({ tour: toPublicTour(tour) });
});
app.delete('/api/tours/:id/assistants/:gid', auth('guide', 'agency'), (req, res) => {
  const tour = getTour(req);
  ownerOnly(req, tour);
  tour.assistants = (tour.assistants || []).filter((x) => x !== req.params.gid);
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

// ---------- Grup yoklaması ----------
app.post('/api/tours/:id/rollcall', auth('guide'), (req, res) => {
  const tour = getTour(req);
  tour.rollCall = { id: newId(), label: str(req.body.label, 120) || 'Hazır mısınız?', startedAt: new Date().toISOString(), active: true, responses: {} };
  store.save();
  res.json({ tour: toPublicTour(tour) });
  const rc = tour.rollCall;
  pushToTourists(tour, (sub) => ({ body: tx(sub.lang, 'rollcall', { label: rc.label }), tag: 'rollcall-' + rc.id }));
});

app.post('/api/tours/:id/rollcall/end', auth('guide'), (req, res) => {
  const tour = getTour(req);
  if (tour.rollCall) tour.rollCall.active = false;
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

// Elle yoklama: rehber kişiyi kendisi işaretler / geri alır
app.post('/api/tours/:id/rollcall/mark', auth('guide'), (req, res) => {
  const tour = getTour(req);
  if (!tour.rollCall?.active) throw httpError(409, 'Açık bir yoklama yok');
  const pid = String(req.body.participantId || '');
  if (!store.db.participants.some((p) => p.id === pid && p.tourId === tour.id)) throw httpError(404, 'Katılımcı bulunamadı');
  if (req.body.ready) tour.rollCall.responses[pid] = { at: new Date().toISOString(), by: 'guide' };
  else delete tour.rollCall.responses[pid];
  store.save();
  res.json({ tour: toPublicTour(tour) });
});

app.post('/api/tours/:id/rollcall/respond', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  if (!tour.rollCall?.active) throw httpError(409, 'Yoklama sona erdi');
  tour.rollCall.responses[req.user.sub] = { at: new Date().toISOString(), by: 'self' };
  store.save();
  res.json({ ok: true });
});

// ---------- "Grubumu kaybettim" ----------
app.post('/api/tours/:id/lost', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  const p = store.db.participants.find((x) => x.id === req.user.sub);
  let alert = store.db.alerts.find((a) => a.tourId === tour.id && a.participantId === p.id && !a.resolvedAt), created = null;
  if (!alert) {
    alert = { id: newId(), tourId: tour.id, participantId: p.id, name: p.name, at: new Date().toISOString(), resolvedAt: null };
    store.db.alerts.push(alert);
    created = alert;
  }
  // Konum yalnızca turist paylaşmayı kabul ettiyse gelir
  const lat = num(req.body.lat), lng = num(req.body.lng);
  if (lat !== null && lng !== null) Object.assign(alert, { lat, lng, locationAt: new Date().toISOString() });
  if (req.body.phone !== undefined) alert.phone = str(req.body.phone, 40);
  store.save();
  res.json({ ok: true });
  if (created) pushToGuides(tour, { body: tx('tr', 'alertGuide', { name: p.name }), tag: 'alert-' + created.id });
});

app.post('/api/tours/:id/lost/cancel', auth('tourist'), (req, res) => {
  const tour = getTour(req);
  for (const a of store.db.alerts) if (a.tourId === tour.id && a.participantId === req.user.sub && !a.resolvedAt) a.resolvedAt = new Date().toISOString();
  store.save();
  res.json({ ok: true });
});

app.post('/api/tours/:id/alerts/:aid/:action(seen|resolve)', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const alert = store.db.alerts.find((a) => a.id === req.params.aid && a.tourId === tour.id);
  if (!alert) throw httpError(404, 'Bildirim bulunamadı');
  if (req.params.action === 'seen') alert.seenAt = alert.seenAt || new Date().toISOString();
  else alert.resolvedAt = new Date().toISOString();
  store.save();
  res.json({ ok: true });
});

// Rehber ekranının tek seferde çektiği canlı durum
app.get('/api/tours/:id/guide-state', auth('guide'), (req, res) => {
  const tour = getTour(req);
  const participants = store.db.participants
    .filter((p) => p.tourId === tour.id)
    .map((p) => participantPublic(p, viewerOf(req)))
    .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, 'tr'));
  const ratings = store.db.tourRatings.filter((r) => r.tourId === tour.id);
  res.json({
    participants,
    rollCall: tour.rollCall,
    alerts: store.db.alerts.filter((a) => a.tourId === tour.id && !a.resolvedAt),
    rating: ratingsOf(ratings),
    ratingOpen: ratingOpen(tour),
    ratingComments: ratings.filter((r) => r.comment).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => ({ rating: r.rating, comment: r.comment, createdAt: r.createdAt })),
    questions: store.db.questions.filter((q) => q.tourId === tour.id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50),
    announcements: tour.announcements,
  });
});

// ---------- Turu kopyala: aynı program, yeni tarihler ----------
app.post('/api/tours/:id/copy', auth('guide', 'agency'), requireApproved, (req, res) => {
  const src = getTour(req);
  if (req.user.role === 'guide' && src.guideId !== req.user.sub) throw httpError(403, 'Turu yalnızca asıl rehberi kopyalayabilir');
  const start = /^\d{4}-\d{2}-\d{2}$/.test(req.body.startDate || '') ? req.body.startDate : '';
  const srcDates = src.days.map((d) => d.date).filter(Boolean).sort();
  const dayMs = 864e5;
  const toDate = (s) => new Date(s + 'T12:00:00Z');
  const fmt = (d) => d.toISOString().slice(0, 10);
  const days = src.days.map((d, i) => {
    let date = '';
    if (start) {
      // Günler arasındaki aralık korunur; tarihi olmayan günler sırayla dizilir
      const offset = d.date && srcDates.length ? Math.round((toDate(d.date) - toDate(srcDates[0])) / dayMs) : i;
      date = fmt(new Date(toDate(start).getTime() + offset * dayMs));
    }
    return { ...d, id: undefined, date, items: d.items.map((it) => ({ ...it, id: undefined })) };
  });
  const tour = {
    id: newId(), guideId: src.guideId, agencyId: src.agencyId || null,
    title: str(req.body.title, 160) || src.title,
    description: src.description, meetingPoint: src.meetingPoint, info: { ...src.info },
    meeting: null, rollCall: null, announcements: [], assistants: [], price: src.price || null,
    code: newJoinCode(), days: cleanDays(days), languages: cleanLangs(src.languages), currentDayId: null,
    live: { active: false, startedAt: null }, createdAt: new Date().toISOString(),
  };
  store.db.tours.push(tour);
  store.save();
  weather.refresh(tourLocations(tour), Infinity).then(() => syncTimezone(tour)).catch((e) => console.error("Saat dilimi alınamadı:", e.message));
  res.status(201).json({ tour: toPublicTour(tour) });
});

// ---------- Canlı ses yayını ----------
app.post(
  '/api/tours/:id/live/start',
  auth('guide'),
  requireApproved,
  wrap(async (req, res) => {
    const tour = getTour(req);
    const creds = await liveKitToken({
      room: roomName(tour.id),
      identity: `guide-${req.user.sub}`,
      name: req.user.name || 'Rehber',
      canPublish: true,
    });
    tour.live = { active: true, startedAt: new Date().toISOString() };
    store.save();
    res.json(creds);
  })
);

app.post('/api/tours/:id/live/stop', auth('guide'), (req, res) => {
  const tour = getTour(req);
  tour.live = { active: false, startedAt: null };
  store.save();
  res.json({ ok: true });
});

app.post(
  '/api/tours/:id/live/token',
  auth('tourist'),
  wrap(async (req, res) => {
    const tour = getTour(req);
    if (!tour.live.active) throw httpError(409, 'Rehber şu anda yayın yapmıyor');
    res.json(
      await liveKitToken({
        room: roomName(tour.id),
        identity: `tourist-${req.user.sub}`,
        name: req.user.name || 'Turist',
        canPublish: false,
      })
    );
  })
);

// ---------- Yapay zekâ: seyahat asistanı ve PDF'den tur ----------
require('./ai')(aiCtx);

// ---------- Ortak tur albümü ----------
require('./album')(albumCtx);

// ---------- Web Push (bildirimler): abonelikler, kurulum e-postası, temizlik ----------
push = require('./push')({ app, store, auth, wrap, httpError, isLocalRequest, validEmail, newId, fs, path, toPublicTour, dateIn, LANGS });

// Zamanlayıcı işleri: 15 dakikalık döngü ve test ucu aynı listeyi çalıştırır. Sonraki paketler buraya iş ekler.
const tickHandlers = [(at) => push.cleanupPushSubs(at), (at) => checkDepartures(at), (at) => summary.summaryTick(at)];

// ---------- Bildirim olayları (metinlerde PIN, telefon, oda numarası yok; her bildirim yalnızca bu turun abonelerine) ----------
// Tıklama adresi: istemcide tur için ayrı bir hash yolu yok; turist oturumu ve rehber oturumu '/' adresinde turu açar.
const PUSH_URL = '/';
function pushToTourists(tour, build) {
  try { push.sendPush(push.subsFor({ role: 'tourist', tourId: tour.id }), (sub) => { const m = build(sub); return m && { title: tour.title, url: PUSH_URL, ...m }; }); }
  catch (e) { console.error('Bildirim gönderilemedi:', e.message); }
}
/** Turun şu anki rehberi ve yardımcı rehberleri (rehber değiştiyse eskisi almaz). Metin Türkçe. */
function pushToGuides(tour, m) {
  const guideIds = [tour.guideId, ...(tour.assistants || [])].filter(Boolean);
  try { push.sendPush(push.subsFor({ role: 'guide', guideIds }), () => ({ title: tour.title, url: PUSH_URL, ...m })); }
  catch (e) { console.error('Bildirim gönderilemedi:', e.message); }
}
/** Duyuru: çeviri başlatıldıysa en çok ANNOUNCE_TRANSLATE_WAIT_MS (8 sn) beklenir; sonra herkese kendi dilinde (çeviri yoksa özgün metin). */
async function pushAnnouncement(tour, ann) {
  try {
    const p = aiCtx.translateAnnouncement?.(tour, ann);
    if (p?.started) {
      const wait = Number(process.env.ANNOUNCE_TRANSLATE_WAIT_MS);
      let timer;
      await Promise.race([p, new Promise((r) => { timer = setTimeout(r, wait >= 0 ? wait : 8000); })]);
      clearTimeout(timer);
    }
    if (!tour.announcements.some((a) => a.id === ann.id)) return; // bu arada silindi
    pushToTourists(tour, (sub) => ({ body: ann.tr_?.[sub.lang] || ann.text, tag: 'ann-' + ann.id }));
  } catch (e) { console.error('Duyuru bildirimi gönderilemedi:', e.message); }
}
const DEPART_MIN = 9, DEPART_MAX = 11; // buluşmaya 9-11 dk kala (1 dakikalık döngü bir kez yakalar)
const dayNo = (ymd) => Math.floor(Date.parse(ymd + 'T00:00:00Z') / 864e5);
function checkDepartures(at = new Date()) {
  let changed = false;
  for (const tour of store.db.tours) {
    const m = tour.meeting;
    if (!m?.time || !m.date) continue;
    const key = `${m.date} ${m.time}`;
    if (m.pushedFor === key) continue;
    const now = zoneParts(tourZone(tour), at);
    const [h, mi] = m.time.split(':').map(Number);
    const left = (dayNo(m.date) - dayNo(now.date)) * 1440 + h * 60 + mi - now.minutes;
    if (left < DEPART_MIN || left > DEPART_MAX) continue;
    m.pushedFor = key; changed = true;
    pushToTourists(tour, (sub) => ({ body: tx(sub.lang, 'departure', { time: m.time, place: m.name }), tag: 'dep-' + tour.id }));
  }
  if (changed) store.save();
}
// ---------- Akşam gün özeti (20:00) ve yarına hazırlık ----------
const summary = require('./ozet')({ app, store, auth, httpError, getTour, weather, tourZone, pushToTourists, pushToGuides, isLocalRequest });
function runTick(at = new Date()) {
  for (const fn of tickHandlers) { try { fn(at); } catch (e) { console.error('Zamanlayıcı hatası:', e.message); } }
}
// Yalnızca testlerde (TR_OFFLINE=1) ve yalnızca bu bilgisayardan: zamanı ileri alarak zamanlayıcıyı bir kez çalıştırır
app.post('/api/_test/tick', (req, res, next) => {
  if (process.env.TR_OFFLINE !== '1' || !isLocalRequest(req)) return next();
  const raw = req.body?.at;
  const at = raw === undefined ? new Date() : new Date(raw);
  if (Number.isNaN(at.getTime())) throw httpError(400, 'Geçersiz zaman');
  runTick(at);
  res.json({ ok: true });
});

// ---------- Tur Rehberim Business: acente paneli ----------
require('./agency')({
  app, store, auth, wrap, httpError, str, norm, num, newId, sign, bcrypt, isLocalRequest, requireApproved,
  toPublicTour, ratingsOf, localDate, getTour, activeLink, guidePublic, fs, path, requireConsent, liveGuideLocation, lastSeen, ACTIVE_MS, tourToday, guideConflicts,
  loginGuard, registerGuard, readCredentials, checkPassword, pvOf, MIN_PASSWORD, deleteTour, LANGS, nameKey, limiter,
});

// ---------- Hata yakalayıcı ----------
app.use((err, _req, res, _next) => {
  // Gövde ayrıştırma hataları (express): anlaşılır Türkçe mesaj
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Gönderilen veri çok büyük' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'İstek okunamadı' });
  // Beklenmeyen hatalarda iç ayrıntı (dosya yolu, kod satırı) dışarı verilmez; yalnızca sunucu kaydına yazılır
  if (!err.status) console.error(err);
  if (!err.status) return res.status(500).json({ error: 'Sunucuda beklenmeyen bir hata oluştu. Tekrar deneyin.' });
  res.status(err.status).json({ error: err.message || 'Sunucu hatası', ...(typeof err.code === 'string' ? { code: err.code } : {}) });
});

// Hava durumunu arka planda yenile: süren ve yaklaşan turların konumları
function refreshAllWeather() {
  const y = new Date(Date.now() - 864e5);
  const locs = store.db.tours
    .filter((t) => { const e = toPublicTour(t).endDate; return !e || e >= localDate(y); })
    .flatMap(tourLocations);
  weather.refresh(locs, WEATHER_MAX_AGE).then(() => store.db.tours.forEach(syncTimezone)).catch(() => {});
}
setInterval(refreshAllWeather, 15 * 60000).unref();
setInterval(() => runTick(), 15 * 60000).unref();
setInterval(() => { try { checkDepartures(); } catch (e) { console.error('Kalkış denetimi hatası:', e.message); } }, 60e3).unref();
refreshAllWeather();
try { summary.summaryTick(); } catch (e) { console.error('Gün özeti hatası:', e.message); } // açılışta bir kez (gönderilmiş günler tekrar gitmez)

// Bulut sunucusu durdurulurken (docker stop / yeni sürüm) beklemeden kapan: kayıtlar zaten anında diske yazılıyor
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));

// Host belirtilmez: hem IPv4 (127.0.0.1) hem IPv6 (::1) adreslerinden ulaşılır (tünel "localhost"u ::1 olarak arayabiliyor)
app.listen(PORT, () => {
  console.log(`\n  ✅ Tur Rehberim çalışıyor:  http://localhost:${PORT}\n`);
  if (!lkReady()) console.log(`  ⚙️  Canlı yayın için LiveKit bilgilerini girin: http://localhost:${PORT}/#kurulum\n`);
});
