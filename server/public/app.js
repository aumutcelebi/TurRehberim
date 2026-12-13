'use strict';
/* Tur Rehberim — web istemcisi (rehber + turist). Çerçevesiz, derleme gerektirmez. */
const LK = window.LivekitClient;
const $app = document.getElementById('app');
const $sink = document.getElementById('audio-sink');
// Sunucu adresi: web'de boş (aynı adres); telefon uygulamasında config.js içindeki sabit adres
const CONFIG = window.TR_CONFIG || {};
const NATIVE = Boolean(CONFIG.native);
// Telefon uygulamasında sunucu adresi uygulamanın içinden değiştirilebilir (deneme tüneli her açılışta değişir).
const SERVER_KEY = 'tr_server_url';
// Uygulama içinden değiştirilen adres yalnızca uygulamanın kendi gömülü adresi aynı kaldıkça geçerlidir:
// sabit alan adına geçen yeni sürüm yüklenince eski (tünel) adres kendiliğinden bırakılır.
const savedServer = () => {
  try {
    if (!NATIVE) return '';
    const v = JSON.parse(localStorage.getItem(SERVER_KEY) || 'null');
    return v && v.builtIn === CONFIG.apiBase && /^https:\/\//.test(v.url) ? v.url : '';
  } catch { return ''; }
};
const API_BASE = String(savedServer() || CONFIG.apiBase || '').replace(/\/$/, '');
// Adres kutusu yalnızca deneme (geçici tünel) sürümlerinde gösterilir; sabit alan adlı sürümde gizlidir
const SERVER_EDITABLE = NATIVE && (!CONFIG.apiBase || /\.trycloudflare\.com$/i.test(new URL(CONFIG.apiBase, location.href).hostname));
/** Sunucudan gelen göreli adresi (logo, QR, aydınlatma metni) tam adrese çevirir */
const srv = (p) => (p && p.startsWith('/') ? API_BASE + p : p);

// ================= Yardımcılar =================
// append / replaceChildren null değerleri "null" yazısına çevirir; koşullu öğeler için bunları ayıkla.
const clean = (a) => a.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);
const _replace = Element.prototype.replaceChildren, _append = Element.prototype.append;
Element.prototype.replaceChildren = function (...c) { return _replace.apply(this, clean(c)); };
Element.prototype.append = function (...c) { return _append.apply(this, clean(c)); };

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'placeholder' || k === 'aria-label') el.setAttribute(k, tx(String(v)));
    else if (['value', 'checked', 'disabled', 'type', 'src', 'href', 'min', 'max', 'step'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(typeof c === 'string' ? tx(c) : String(c)));
  }
  return el;
}
const card = (...c) => h('div', { class: 'card' }, ...c);
const spinner = () => h('div', { class: 'spinner' });
const muted = (t) => h('p', { class: 'muted' }, t);
const field = (label, input) => h('label', {}, label, input);

function button(text, onclick, cls = '') {
  const b = h('button', { class: 'btn ' + cls }, text);
  b.addEventListener('click', async () => {
    if (b.disabled) return;
    const t = b.textContent;
    b.disabled = true;
    b.textContent = '…';
    try {
      await onclick();
    } catch (e) {
      // İşlem başarısız olursa kullanıcı mutlaka görsün (sessizce geri dönen düğme "oldu" sanılmasın)
      console.error(e);
      alert(tx(e?.message || 'İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.'));
    } finally {
      if (b.isConnected) {
        b.disabled = false;
        b.textContent = t;
      }
    }
  });
  return b;
}

function topbar(title, { back, right } = {}) {
  return h(
    'div',
    { class: 'topbar' },
    back ? h('button', { class: 'link', onclick: back }, '‹ Geri') : h('span'),
    h('div', { class: 'title' }, title),
    right || h('span')
  );
}

const sessionStore = {
  get() {
    try { return JSON.parse(localStorage.getItem('tr-session')); } catch { return null; }
  },
  set(s) {
    try { s ? localStorage.setItem('tr-session', JSON.stringify(s)) : localStorage.removeItem('tr-session'); } catch {}
  },
};
let session = sessionStore.get();
function setSession(s) { session = s; sessionStore.set(s); }

async function api(path, { method, body, token } = {}) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method: method || (body !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error(tx('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.')), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(tx(data.error || 'Bir hata oluştu')), { status: res.status, code: data.code });
  return data;
}

/** KVKK onay kutusu: aydınlatma metni bağlantısı + zorunlu işaret */
function ConsentBox(what = 'Kişisel verilerimin') {
  const cb = h('input', { type: 'checkbox' });
  return {
    node: h('label', { class: 'consent' }, cb, h('span', {}, h('a', { href: srv('/kvkk.html'), target: '_blank', rel: 'noopener' }, 'Aydınlatma metnini'), ` okudum; ${what.charAt(0).toLocaleLowerCase('tr') + what.slice(1)} bu metinde anlatıldığı şekilde işlenmesini kabul ediyorum.`)),
    get checked() { return cb.checked; },
  };
}
const forgotNote = () => {
  const box = h('div');
  return h('div', { class: 'stack', style: 'gap:6px' }, h('button', { class: 'link', type: 'button', onclick: () => box.replaceChildren(card(muted('Şifrenizi sıfırlamak için Tur Rehberim yöneticisine hesabınızın e-posta adresini iletin. Size 24 saat geçerli, tek kullanımlık bir sıfırlama bağlantısı gönderilecek.'))) }, 'Şifremi unuttum'), box);
};

/** Yöneticinin gönderdiği tek kullanımlık bağlantıyla yeni şifre belirleme */
function ResetView(token) {
  const p1 = h('input', { type: 'password', placeholder: 'En az 8 karakter', autocomplete: 'new-password' });
  const p2 = h('input', { type: 'password', placeholder: 'Yeni şifre (tekrar)', autocomplete: 'new-password' });
  const err = h('p', { class: 'error' });
  const box = h('div', { class: 'stack' });
  box.replaceChildren(h('h1', {}, 'Yeni şifre belirleyin'), field('Yeni şifre', p1), field('Tekrar', p2), err,
    button('Şifreyi Kaydet', async () => {
      err.textContent = '';
      if (p1.value !== p2.value) { err.textContent = 'İki şifre aynı değil.'; return; }
      try {
        const r = await api('/api/reset-password', { body: { token, password: p1.value } });
        const next = { guide: () => show(GuideAuthView), agency: () => show(AgencyAuthView), traveler: () => show(PassportView) }[r.kind];
        box.replaceChildren(card(h('h2', {}, '✓ Şifreniz değiştirildi'), muted('Yeni şifrenizle giriş yapabilirsiniz.')), h('button', { class: 'btn', onclick: next }, 'Girişe Git'));
      } catch (e) { err.textContent = e.message; }
    }, 'big'));
  $app.append(topbar('Şifre Sıfırlama', { back: home }), box, LangToggle());
}

// ================= Yönlendirme =================
let cleanups = [];
const onLeave = (fn) => cleanups.push(fn);
// Ekran sayacı: bekleme (await) sırasında başka ekrana geçildiyse eski ekran zamanlayıcı / yayın başlatmasın
let viewGen = 0;
function show(view, ...args) {
  viewGen++;
  cleanups.forEach((f) => { try { f(); } catch {} });
  cleanups = [];
  $app.replaceChildren();
  $app.classList.remove('wide');
  resetBrand();
  activeTz = '';
  // Çok dilli arayüz yalnızca turistin gördüğü ekranlarda uygulanır; tur bilinmezken 5 dil de sunulur
  // (turist ekranı turun dillerini kendisi ayarlar). allowedLangs belge dilini (<html lang>) de günceller.
  i18nOn = ['WelcomeView', 'JoinView', 'TouristTourView', 'PassportView', 'ResetView', 'TourEndedView'].includes(view.name);
  allowedLangs(null);
  lastView = [view, args];
  // Tur ekranından başka bir ekrana geçildi: duraklatılmış kilit ekranı kartı kalkar (çalan yayına dokunulmaz)
  if (view.name !== 'TouristTourView' && typeof tLive !== 'undefined' && !tLive.room) clearNarrationSession({ unregister: true });
  window.scrollTo(0, 0);
  view(...args);
}
// Acentenin kurumsal rengi (turist ekranında); başka ekrana geçince varsayılana döner
function resetBrand() { for (const v of ['--navy', '--navy-2', '--navy-soft']) document.documentElement.style.removeProperty(v); }
function applyBrand(brand) {
  resetBrand();
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(brand?.color || '');
  if (!m) return;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  // Çok açık renklerde beyaz yazı okunmaz; o zaman varsayılan lacivert kalır
  if ((0.299 * r + 0.587 * g + 0.114 * b) > 170) return;
  const mix = (t) => `rgb(${[r, g, b].map((c) => Math.round(c + (255 - c) * t)).join(',')})`;
  const st = document.documentElement.style;
  st.setProperty('--navy', brand.color); st.setProperty('--navy-2', mix(0.18)); st.setProperty('--navy-soft', mix(0.9));
}
let formToken = null; // tur formu / konum araması kimin adına çalışıyor (rehber ya da acente)
let lastView = null;
function rerender() { if (lastView) show(lastView[0], ...lastView[1]); }
function home() {
  if (session?.role === 'guide') return show(GuideToursView);
  if (session?.role === 'tourist') return show(TouristTourView);
  show(WelcomeView);
}
function start() {
  const params = new URLSearchParams(location.search);
  const kod = params.get('kod'), sifre = params.get('sifre');
  if (kod || sifre) history.replaceState(null, '', location.pathname + location.hash);
  if (sifre) return show(ResetView, sifre);
  if (location.hash === '#kurulum') return show(SetupView);
  if (location.hash === '#yonetim') return show(AdminView);
  if (location.hash === '#acente') return show(AgencyView);
  if (kod) return show(JoinView, kod);
  home();
}
window.addEventListener('hashchange', () => {
  if (location.hash === '#kurulum') show(SetupView);
  if (location.hash === '#yonetim') show(AdminView);
  if (location.hash === '#acente') show(AgencyView);
});

// ================= Konum / Hava / Wikipedia =================
function getLocation(fallback) {
  const fb = fallback ? { ...fallback, source: 'tour' } : null;
  return new Promise((resolve) => {
    if (!navigator.geolocation || !window.isSecureContext) return resolve(fb);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, source: 'device' }),
      () => resolve(fb),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
    );
  });
}
function distanceKm(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const WEATHER = {
  0: ['Açık', '☀️'], 1: ['Az bulutlu', '🌤️'], 2: ['Parçalı bulutlu', '⛅'], 3: ['Kapalı', '☁️'],
  45: ['Sisli', '🌫️'], 48: ['Kırağılı sis', '🌫️'], 51: ['Hafif çisenti', '🌦️'], 53: ['Çisenti', '🌦️'],
  55: ['Yoğun çisenti', '🌧️'], 61: ['Hafif yağmur', '🌦️'], 63: ['Yağmurlu', '🌧️'], 65: ['Şiddetli yağmur', '🌧️'],
  71: ['Hafif kar', '🌨️'], 73: ['Karlı', '🌨️'], 75: ['Yoğun kar', '❄️'], 80: ['Hafif sağanak', '🌦️'],
  81: ['Sağanak', '🌧️'], 82: ['Şiddetli sağanak', '⛈️'], 95: ['Gök gürültülü fırtına', '⛈️'],
  96: ['Dolulu fırtına', '⛈️'], 99: ['Dolulu fırtına', '⛈️'],
};
const wx = (c) => WEATHER[c] || ['Bilinmiyor', '🌡️'];
const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

async function fetchWeather({ lat, lng }) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=5';
  const r = await fetch(url);
  if (!r.ok) throw new Error('Hava durumu alınamadı');
  return r.json();
}

async function wikiSearch(lang, { lat, lng }) {
  const p = {
    action: 'query', format: 'json', origin: '*', generator: 'geosearch', ggscoord: `${lat}|${lng}`,
    ggsradius: '10000', ggslimit: '20', prop: 'pageimages|extracts|coordinates', piprop: 'thumbnail',
    pithumbsize: '640', exintro: '1', explaintext: '1', exsentences: '4', exlimit: 'max',
  };
  const r = await fetch(`https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams(p));
  if (!r.ok) return [];
  const d = await r.json();
  return Object.values(d?.query?.pages || {})
    .filter((x) => x.extract)
    .map((x) => ({
      id: lang + x.pageid,
      title: x.title,
      extract: x.extract,
      thumb: x.thumbnail?.source,
      dist: x.coordinates?.[0] ? distanceKm({ lat, lng }, { lat: x.coordinates[0].lat, lng: x.coordinates[0].lon }) : null,
      url: `https://${lang}.wikipedia.org/?curid=${x.pageid}`,
    }));
}
async function fetchPlaces(c) {
  // Arayüz diline göre önce o dildeki Wikipedia, azsa İngilizce (İngilizcede Türkçe)
  const l1 = trLang(), l2 = l1 === 'en' ? 'tr' : 'en';
  let list = await wikiSearch(l1, c);
  if (list.length < 5) {
    const en = await wikiSearch(l2, c);
    list = list.concat(en.filter((e) => !list.some((t) => t.title === e.title)));
  }
  return list.sort((a, b) => (!!b.thumb - !!a.thumb) || ((a.dist ?? 99) - (b.dist ?? 99)));
}

// ================= Konum yardımcıları, harita, uyarı sesi =================
const walkMin = (km) => Math.max(1, Math.round(((km * 1.3) / 4.8) * 60)); // kuş uçuşu × 1,3 yol payı, 4,8 km/s
const fmtDist = (km) => (km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m` : `${km.toFixed(1)} km`);
const dirUrl = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;
const mapUrl = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
const telHref = (p) => 'tel:' + String(p).replace(/[^\d+]/g, '');
const hasPos = (p) => p && p.lat !== null && p.lat !== undefined && p.lng !== null && p.lng !== undefined;
function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s} sn önce` : s < 3600 ? `${Math.round(s / 60)} dk önce` : `${Math.round(s / 3600)} sa önce`;
}
const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const flag = (cc) => (/^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '🌍');

function attention() {
  try { navigator.vibrate?.([200, 100, 200]); } catch {}
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15;
    o.connect(g).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.35);
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch {}
}

/** Küçük harita (Leaflet + OpenStreetMap). update([{lat,lng,emoji,label}]) ile işaretler yenilenir. */
let leafletReady = null;
function loadLeaflet() {
  leafletReady = leafletReady || new Promise((resolve, reject) => {
    document.head.append(h('link', { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css' }));
    const s = h('script', { src: '/vendor/leaflet/leaflet.js' });
    s.onload = () => resolve(window.L);
    s.onerror = reject;
    document.head.append(s);
  });
  return leafletReady;
}
function MiniMap() {
  const el = h('div', { class: 'minimap' });
  let map = null, layer = null, lastKey = '', fitted = '';
  return {
    el,
    async update(points, opts = {}) {
      const pts = points.filter(hasPos);
      el.hidden = !pts.length;
      if (!pts.length) return;
      const key = JSON.stringify(pts);
      if (key === lastKey && map) { setTimeout(() => map.invalidateSize(), 50); return; }
      lastKey = key;
      let L;
      try { L = await loadLeaflet(); } catch { L = null; }
      if (!L) { leafletReady = null; lastKey = ''; el.hidden = true; return; }
      if (!map) {
        map = L.map(el, { zoomControl: false, attributionControl: true });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        layer = L.layerGroup().addTo(map);
      }
      layer.clearLayers();
      for (const p of pts) {
        L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'mapicon', html: `<span>${String(p.emoji).replace(/[<>&"']/g, '')}</span>`, iconSize: [36, 36], iconAnchor: [18, 18] }) })
          // Etiket metin olarak verilir: ad / başlık HTML gibi yorumlanmasın
          .bindTooltip(document.createTextNode(String(p.label ?? '')), { direction: 'top', offset: [0, -14] }).addTo(layer);
      }
      // Yalnızca işaret kümesi değişince yeniden ortala (kullanıcı haritayı kaydırdıysa bozma)
      if (opts.line && pts.length > 1) L.polyline(pts.map((p) => [p.lat, p.lng]), { color: '#12265a', weight: 3, dashArray: '6 7' }).addTo(layer);
      const kinds = pts.map((p) => p.emoji).join('');
      map.invalidateSize();
      if (kinds !== fitted) {
        fitted = kinds;
        if (pts.length === 1) map.setView([pts[0].lat, pts[0].lng], 16);
        else map.fitBounds(pts.map((p) => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 17 });
      }
      setTimeout(() => map.invalidateSize(), 80);
    },
  };
}

// ================= Gezgin hesabı ve dijital seyahat pasaportu =================
const travelerStore = {
  get() { try { return JSON.parse(localStorage.getItem('tr-traveler')); } catch { return null; } },
  set(t) { try { t ? localStorage.setItem('tr-traveler', JSON.stringify(t)) : localStorage.removeItem('tr-traveler'); } catch {} },
};
let traveler = travelerStore.get();
function setTraveler(t) { traveler = t; travelerStore.set(t); }

/** Hesap aç / giriş yap formu. onDone: hesap hazır olunca çağrılır. */
function TravelerAuth({ firstName = '', lastName = '', participantToken, onDone }) {
  const box = h('div', { class: 'stack' });
  const render = (mode) => {
    const first = h('input', { placeholder: 'Ad', value: firstName, autocomplete: 'given-name' });
    const last = h('input', { placeholder: 'Soyad', value: lastName, autocomplete: 'family-name' });
    const email = h('input', { type: 'email', placeholder: 'ornek@mail.com', autocomplete: 'email' });
    const pass = h('input', { type: 'password', placeholder: 'En az 8 karakter', autocomplete: mode === 'login' ? 'current-password' : 'new-password' });
    const consent = ConsentBox('E-posta adresimin ve katıldığım turların');
    const err = h('p', { class: 'error' });
    box.replaceChildren(
      mode === 'register' ? h('div', { class: 'grid2' }, field('Ad', first), field('Soyad', last)) : null,
      field('E-posta', email), field('Şifre', pass), mode === 'register' ? consent.node : forgotNote(), err,
      button(mode === 'login' ? 'Giriş Yap' : 'Pasaportumu Oluştur', async () => {
        err.textContent = '';
        if (mode === 'register' && !consent.checked) { err.textContent = 'Devam etmek için onay kutusunu işaretleyin.'; return; }
        try {
          const r = await api(mode === 'login' ? '/api/travelers/login' : '/api/travelers/register', {
            body: { email: email.value, password: pass.value, firstName: first.value, lastName: last.value, participantToken, consent: true },
          });
          setTraveler({ token: r.token, ...r.traveler });
          onDone();
        } catch (e) { err.textContent = e.message; }
      }),
      h('button', { class: 'link primary', onclick: () => render(mode === 'login' ? 'register' : 'login') },
        mode === 'login' ? 'Hesabım yok, oluştur' : 'Zaten hesabım var, giriş yap'));
  };
  render('register');
  return box;
}

function PassportBody(p) {
  const tile = (n, label, icon) => h('div', { class: 'tile' }, h('div', { class: 'tileicon' }, icon), h('div', { class: 'tilenum' }, n), h('div', { class: 'muted' }, label));
  return h('div', { class: 'stack' },
    h('div', { class: 'passport' },
      h('div', { class: 'row' }, h('div', {}, h('div', { class: 'ptitle' }, 'SEYAHAT PASAPORTU'), h('div', { class: 'pname2' }, `${p.traveler.firstName} ${p.traveler.lastName}`)), h('div', { class: 'logo2' }, '🧭')),
      h('div', { class: 'flags' }, p.countries.length ? p.countries.map((c) => h('span', { title: c.name }, flag(c.cc))) : h('span', { class: 'pmuted' }, 'İlk damganız sizi bekliyor'))),
    h('div', { class: 'tiles' }, tile(p.totals.countries, 'ülke', '🌍'), tile(p.totals.cities, 'şehir', '🏙️'), tile(p.totals.tours, 'tur', '🧳'), tile(p.totals.places, 'tarihi yer', '🏛️')),
    h('h2', {}, 'Damgalar'),
    p.stamps.length ? null : muted('Katıldığınız turlar burada damga olarak birikir.'),
    p.stamps.map((s) => card(
      h('div', { class: 'row' }, h('h2', {}, s.title), h('span', { class: 'stampflags' }, s.countries.map((c) => flag(c.cc)).join(' '))),
      muted([[s.startDate, s.endDate].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).map(fmtDate).join(' – '), s.guideName && 'Rehber: ' + s.guideName].filter(Boolean).join(' · ')),
      s.cities.length ? h('p', {}, '🏙️ ' + s.cities.join(' · ')) : muted('Şehirler tur ilerledikçe eklenir.'),
      s.places.length ? h('details', {}, h('summary', {}, `🏛️ ${s.places.length} yer gezildi`), h('ul', { class: 'plist' }, s.places.map((x) => h('li', {}, x)))) : null)),
    muted('Bir şehir ya da yer, turda o güne gelindiğinde ve rehber aktiviteyi tamamlandı işaretlediğinde pasaporta işlenir.'));
}

/** Ana sayfadan açılan pasaport ekranı */
async function PassportView() {
  const box = h('div', { class: 'stack' }, spinner());
  $app.append(topbar('Pasaportum', { back: home, right: traveler ? h('button', { class: 'link', onclick: () => { setTraveler(null); show(PassportView); } }, 'Çıkış') : null }), box, LangToggle());
  if (!traveler) {
    box.replaceChildren(h('h1', {}, 'Dijital Seyahat Pasaportu'),
      muted('Gezdiğiniz ülkeleri, şehirleri ve tarihi yerleri tek profilde biriktirin. Hesabınızla katıldığınız her tur pasaportunuza damga olarak eklenir.'),
      TravelerAuth({ onDone: () => show(PassportView) }));
    return;
  }
  try {
    box.replaceChildren(PassportBody(await api('/api/travelers/passport', { token: traveler.token })), DeleteTravelerBox(() => show(PassportView)));
  } catch (e) {
    if (e.status === 401) { setTraveler(null); return show(PassportView); }
    box.replaceChildren(h('p', { class: 'error' }, e.message));
  }
}

// ================= Program bileşenleri =================
const TYPES = {
  flight: ['✈️', 'Uçuş'], transfer: ['🚌', 'Yolculuk'], hotel: ['🏨', 'Konaklama'],
  meal: ['🍽️', 'Yemek'], activity: ['📍', 'Aktivite'], other: ['🕒', 'Diğer'],
};
const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { if (activeTz) return tzNow().date; const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function fmtDate(s) {
  if (!s) return '';
  const d = new Date(s + 'T12:00');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${DAYS[d.getDay()]}`;
}
function fmtDateTime(iso) {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
const stars = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const tourDates = (t) => [t.startDate, t.endDate].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).map(fmtDate).join(' – ');

function select(options, value, onchange) {
  const s = h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value;
  return s;
}

// "Bugün" hangi gün: rehberin seçtiği → tarihi bugüne denk gelen → ilk gün
function currentDay(tour) {
  const ds = tour.days;
  if (!ds.length) return null;
  return ds.find((d) => d.id === tour.currentDayId) || ds.find((d) => d.date === todayStr()) || ds[0];
}
const dayLabel = (d) => d.title + (d.date ? ' · ' + fmtDate(d.date) : '');

/** Rehberin girdiği konumlar için sunucuda hazır tutulan hava durumu */
function TourWeather(tour, w) {
  const cur = currentDay(tour);
  const of = (d) => { const k = w.days.find((x) => x.dayId === d.id)?.key; return k ? w.locations[k] : null; };
  const curDay = (cur && of(cur) && cur) || tour.days.find(of);
  const data = curDay && of(curDay);
  const hhmm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  return h('div', { class: 'stack' },
    data ? WeatherCard(data, `📍 ${curDay.location.name} · güncellendi ${hhmm(data.updatedAt)}`) : null,
    h('h2', {}, 'Tur günleri'),
    tour.days.map((d) => {
      const x = of(d);
      const i = x && d.date ? x.daily.time.indexOf(d.date) : -1;
      return h('div', { class: 'card wday' + (d === cur ? ' current' : '') },
        h('div', { class: 'wicon' }, i >= 0 ? wx(x.daily.weather_code[i])[1] : '🗓️'),
        h('div', { class: 'pname' },
          h('b', {}, dayLabel(d)),
          h('span', { class: 'muted' }, d.location ? '📍 ' + d.location.name : 'Konum girilmemiş'),
          i >= 0
            ? h('span', {}, `${wx(x.daily.weather_code[i])[0]} · ${Math.round(x.daily.temperature_2m_max[i])}° / ${Math.round(x.daily.temperature_2m_min[i])}° · 💧%${x.daily.precipitation_probability_max[i] ?? 0}`)
            : h('span', { class: 'muted' }, !d.location ? '' : !x ? 'Hava verisi hazırlanıyor…' : !d.date ? 'Gün için tarih girilmemiş' : d.date < todayStr() ? 'Geçmiş gün' : 'Tahmin tarihe 16 gün kala görünür')));
    }),
    muted('Hava verisi rehberin girdiği konumlar için hazır tutulur ve yaklaşık yarım saatte bir yenilenir. Kaynak: Open-Meteo'));
}

/** Turun son günü açılan genel tur puanlaması */
function TourRatingCard(mine, opts) {
  if (!opts.drafts.has('tour')) opts.drafts.set('tour', { rating: mine?.rating || 0, comment: mine?.comment || '', anonymous: Boolean(mine?.anonymous) });
  const draft = opts.drafts.get('tour');
  const starBtns = [1, 2, 3, 4, 5].map((n) => h('button', { class: 'star', type: 'button', 'aria-label': n + ' yıldız', onclick: () => { draft.rating = n; paint(); } }, '★'));
  const paint = () => starBtns.forEach((b, i) => b.classList.toggle('on', i < draft.rating));
  paint();
  const text = h('textarea', { placeholder: 'Tur ve rehberiniz hakkında genel görüşünüz (isteğe bağlı)', value: draft.comment, oninput: (e) => (draft.comment = e.target.value) });
  const msg = h('p', { class: 'error' });
  return h('div', { class: 'card ratecard' },
    h('h2', {}, mine ? '⭐ Tur değerlendirmeniz' : '⭐ Turu değerlendirin'),
    muted(mine ? 'Teşekkürler! Dilerseniz puanınızı güncelleyebilirsiniz.' : 'Turun son günündeyiz. Turu genel olarak nasıl buldunuz?'),
    h('div', { class: 'starrow' }, starBtns), text,
    h('label', { class: 'toggle' }, 'Adım görünmesin (anonim)', h('input', { type: 'checkbox', checked: draft.anonymous, onchange: (e) => (draft.anonymous = e.target.checked) })), msg,
    button(mine ? 'Değerlendirmeyi Güncelle' : 'Değerlendirmeyi Gönder', async () => {
      msg.textContent = '';
      if (!draft.rating) { msg.textContent = tx('Lütfen yıldızlardan puan seçin.'); return; }
      try { await opts.onRate(draft); } catch (e) { msg.textContent = e.message; }
    }));
}

/** Genel program: tüm günler ve günün önemli saatleri (uçuş, yolculuk vb.) */
function OverviewProgram(tour) {
  if (!tour.days.length) return muted('Henüz program eklenmemiş.');
  const cur = currentDay(tour);
  return h('div', { class: 'stack' }, tour.days.map((d) => {
    const key = d.items.filter((i) => i.important);
    const doneCount = d.items.filter((i) => i.done).length;
    return h('div', { class: 'card' + (d === cur ? ' current' : '') },
      h('div', { class: 'row' },
        h('h2', {}, d.title),
        d === cur ? h('span', { class: 'pill' }, 'BUGÜN') : null),
      d.date ? h('div', { class: 'time' }, fmtDate(d.date)) : null,
      d.summary ? muted(d.summary) : null,
      key.length
        ? h('div', { class: 'keylist' }, key.map((i) =>
            h('div', { class: 'keyrow' + (i.done ? ' done' : '') },
              h('span', { class: 'keytime' }, i.time || '—'),
              h('span', {}, (TYPES[i.type] || TYPES.activity)[0] + ' ' + i.title),
              i.done ? h('span', { class: 'check' }, '✓') : null)))
        : muted('Bu gün için önemli saat belirtilmemiş.'),
      d.items.length ? muted(`${d.items.length} aktivite · ${doneCount} tamamlandı`) : null
    );
  }));
}

/** Yorumlar: özet + liste; turist tamamlanan aktiviteye puan ve yorum bırakır */
function FeedbackBlock(item, f, opts) {
  const box = h('div', { class: 'fb' });
  if (f && f.count) {
    const det = h('details', {},
      h('summary', {}, h('span', { class: 'stars' }, '★ ' + f.avg.toFixed(1)), ` · ${f.count} yorum`),
      f.list.map((r) => h('div', { class: 'review' },
        h('div', { class: 'row' }, h('b', {}, r.name + (r.mine ? ' (siz)' : '')), h('span', { class: 'stars' }, stars(r.rating))),
        r.comment ? h('p', {}, r.comment) : null,
        muted(fmtDateTime(r.createdAt) + (r.otherTour ? ' · önceki tur: ' + r.tourTitle : '')))));
    det.open = opts.open.has(item.id);
    det.addEventListener('toggle', () => (det.open ? opts.open.add(item.id) : opts.open.delete(item.id)));
    box.append(det);
  } else if (opts.role === 'guide' && item.done) {
    box.append(muted('Henüz yorum yok.'));
  }
  if (opts.role === 'tourist' && item.done) {
    const mine = f?.list.find((r) => r.mine);
    if (!opts.drafts.has(item.id)) opts.drafts.set(item.id, { rating: mine?.rating || 0, comment: mine?.comment || '', anonymous: Boolean(mine?.anonymous) });
    const draft = opts.drafts.get(item.id);
    const starBtns = [1, 2, 3, 4, 5].map((n) => h('button', { class: 'star', type: 'button', 'aria-label': n + ' yıldız', onclick: () => { draft.rating = n; paint(); } }, '★'));
    const paint = () => starBtns.forEach((b, i) => b.classList.toggle('on', i < draft.rating));
    paint();
    const text = h('textarea', { placeholder: 'Bu aktivite nasıldı? Yorumunuzu sonraki turlara katılacaklar da görecek.', value: draft.comment, oninput: (e) => (draft.comment = e.target.value) });
    const msg = h('p', { class: 'error' });
    box.append(h('div', { class: 'fbform' },
      h('b', {}, mine ? 'Değerlendirmeniz (güncelleyebilirsiniz)' : 'Bu aktiviteyi değerlendirin'),
      h('div', { class: 'starrow' }, starBtns), text,
      h('label', { class: 'toggle' }, 'Adım görünmesin (anonim)', h('input', { type: 'checkbox', checked: draft.anonymous, onchange: (e) => (draft.anonymous = e.target.checked) })), msg,
      button(mine ? 'Yorumu Güncelle' : 'Yorumu Gönder', async () => {
        msg.textContent = '';
        if (!draft.rating) { msg.textContent = tx('Lütfen yıldızlardan puan seçin.'); return; }
        try { await opts.onFeedback(item, draft); } catch (e) { msg.textContent = e.message; }
      }, 'secondary')));
  }
  return box.childNodes.length ? box : null;
}

/** Günün ayrıntılı programı. Rehber "bitti" işaretler; turist yorum yapar. */
function DayProgram(day, opts) {
  if (!day) return muted('Henüz program eklenmemiş.');
  if (!day.items.length) return h('div', { class: 'stack' }, day.summary ? card(muted(day.summary)) : null, muted('Bu güne henüz aktivite eklenmemiş.'));
  return h('div', { class: 'stack' },
    day.summary ? card(muted(day.summary)) : null,
    day.items.map((s) =>
      h('div', { class: 'card stop' + (s.done ? ' done' : '') },
        h('div', { class: 'num' }, s.done ? '✓' : (TYPES[s.type] || TYPES.activity)[0]),
        h('div', { class: 'stack', style: 'gap:6px;min-width:0' },
          h('div', { class: 'row' },
            h('div', { class: 'time' }, [s.time, (TYPES[s.type] || TYPES.activity)[1]].filter(Boolean).join(' · ')),
            s.done ? h('span', { class: 'pill ok' }, 'Tamamlandı') : null),
          h('h2', {}, s.title),
          s.description ? muted(s.description) : null,
          opts.role === 'guide' && s.guideNote ? muted('🗒️ ' + s.guideNote) : null,
          s.imageUrl ? h('img', { src: s.imageUrl, alt: s.title, loading: 'lazy' }) : null,
          s.lat !== null && s.lng !== null
            ? h('a', { href: `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`, target: '_blank', rel: 'noopener' }, '📍 Haritada aç')
            : null,
          opts.role === 'guide'
            ? button(s.done ? 'Geri al (bitmedi)' : '✓ Bitti olarak işaretle', () => opts.onDone(s, !s.done), s.done ? 'ghost small' : 'small')
            : null,
          FeedbackBlock(s, opts.fb[s.id], opts)
        )
      ))
  );
}

function WeatherCard(d, label) {
  const [desc, icon] = wx(d.current.weather_code);
  return card(
    muted(label),
    h('div', { class: 'weather-now' },
      h('div', { class: 'icon' }, icon),
      h('div', {}, h('div', { class: 'temp' }, Math.round(d.current.temperature_2m) + '°'), muted(desc))
    ),
    muted(`Hissedilen ${Math.round(d.current.apparent_temperature)}° · Nem %${d.current.relative_humidity_2m} · Rüzgar ${Math.round(d.current.wind_speed_10m)} km/s`),
    h('h2', {}, '5 Günlük'),
    h('div', { class: 'days' }, d.daily.time.slice(0, 5).map((t, i) =>
      h('div', {},
        h('b', {}, i === 0 ? 'Bugün' : DAYS[new Date(t + 'T12:00').getDay()]),
        h('span', { class: 'ic' }, wx(d.daily.weather_code[i])[1]),
        h('span', {}, `${Math.round(d.daily.temperature_2m_max[i])}° / ${Math.round(d.daily.temperature_2m_min[i])}°`),
        h('span', { class: 'muted' }, `💧%${d.daily.precipitation_probability_max[i] ?? 0}`)
      )
    ))
  );
}

function PlaceList(places) {
  if (!places.length) return muted('Yakınınızda kayıtlı tarihi bir yer bulunamadı.');
  return h('div', { class: 'stack' },
    places.map((p) => {
      const text = h('p', { class: 'muted clamp' }, p.extract);
      const more = h('a', { href: p.url, target: '_blank', rel: 'noopener', hidden: true }, "Wikipedia'da devamını oku →");
      return h('div', { class: 'card place clickable', onclick: () => { text.classList.toggle('clamp'); more.hidden = !more.hidden; } },
        p.thumb ? h('img', { src: p.thumb, alt: p.title, loading: 'lazy' }) : null,
        h('div', { class: 'body' },
          h('div', { class: 'row' }, h('h2', {}, p.title),
            p.dist !== null ? h('span', { class: 'dist' }, p.dist < 1 ? Math.round(p.dist * 1000) + ' m' : p.dist.toFixed(1) + ' km') : null),
          text, more)
      );
    }),
    muted('Kaynak: Wikipedia (CC BY-SA)')
  );
}

// ================= Karşılama & Kurulum =================
function WelcomeView() {
  const hint = h('div');
  $app.append(
    h('div', { class: 'hero' },
      h('div', {}, h('div', { class: 'logo' }, '🧭'), h('h1', {}, 'Tur Rehberim'),
        muted('Turunuzu takip edin, rehberinizi kulaklığınızdan canlı dinleyin.')),
      h('div', { class: 'stack' },
        h('button', { class: 'btn big', onclick: () => show(JoinView) }, 'Tura Katıl (Turist)'),
        h('button', { class: 'btn ghost big', onclick: () => show(PassportView) }, '🧭 Seyahat Pasaportum'),
        h('button', { class: 'btn ghost big', onclick: () => show(GuideAuthView) }, 'Rehber Girişi'),
        LangToggle(), hint)
    )
  );
  api('/api/setup').then((s) => {
    if (s.isLocal && !s.livekitReady)
      hint.append(card(h('p', { class: 'error' }, '⚙️ Canlı yayın henüz ayarlanmadı.'),
        h('a', { href: '#kurulum' }, 'LiveKit bilgilerini gir →')));
    if (!NATIVE) hint.append(h('a', { href: '#acente', class: 'adminlink' }, 'Acente girişi — Tur Rehberim Business →')); // acente paneli web'den kullanılır
    if (s.isLocal) hint.append(h('a', { href: '#yonetim', class: 'adminlink' }, 'Yönetim paneli (rehber ve acente başvuruları) →'));
    if (SERVER_EDITABLE) hint.append(ServerAddressBox(false));
  }).catch(() => { if (NATIVE) hint.append(SERVER_EDITABLE ? ServerAddressBox(true) : card(h('p', { class: 'error' }, 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip uygulamayı yeniden açın.'))); });
}

/** Telefon uygulaması: bağlanılan sunucu adresini göster / değiştir */
function ServerAddressBox(failed) {
  const input = h('input', { type: 'url', value: API_BASE, placeholder: 'https://…', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const msg = h('p', { class: 'muted' });
  const form = h('div', { class: 'stack', hidden: !failed },
    failed ? h('p', { class: 'error' }, 'Sunucuya ulaşılamadı. Sunucunun açık olduğundan emin olun; adres değiştiyse yenisini yazın.') : null,
    field('Sunucu adresi', input), msg,
    button('Kaydet ve bağlan', async () => {
      let url = input.value.trim().replace(/\/+$/, '');
      if (url && !/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
      if (!/^https:\/\/[^\s/]+/i.test(url)) { msg.className = 'error'; msg.textContent = tx('Geçerli bir adres yazın (https:// ile başlayan).'); return; }
      msg.className = 'muted'; msg.textContent = tx('Bağlantı deneniyor…');
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10000);
        const r = await fetch(url + '/health', { signal: ctl.signal }); clearTimeout(t);
        if (!r.ok || !(await r.json().catch(() => ({}))).ok) throw new Error();
      } catch {
        msg.className = 'error'; msg.textContent = tx('Bu adresteki sunucuya ulaşılamadı. Adresi ve sunucunun açık olduğunu kontrol edin.'); return;
      }
      try { localStorage.setItem(SERVER_KEY, JSON.stringify({ url, builtIn: CONFIG.apiBase })); } catch {}
      location.reload();
    }));
  const toggle = h('button', { class: 'link', type: 'button', hidden: failed, onclick: () => { form.hidden = !form.hidden; } }, '⚙️ Sunucu adresi');
  return h('div', { class: 'stack', style: 'gap:6px' }, toggle, form);
}

async function SetupView() {
  const leave = () => { history.replaceState(null, '', location.pathname); home(); };
  $app.append(topbar('Kurulum', { back: leave }));
  const box = h('div', { class: 'stack' }, spinner());
  $app.append(box);
  let st;
  try { st = await api('/api/setup'); } catch (e) { box.replaceChildren(card(h('p', { class: 'error' }, e.message), button('Tekrar dene', rerender, 'secondary small'))); return; }
  box.replaceChildren();
  if (!st.isLocal) {
    box.append(card(h('p', { class: 'error' }, 'Bu ayar yalnızca sunucunun çalıştığı bilgisayardan yapılabilir.')));
    return;
  }
  const url = h('input', { placeholder: 'wss://projeniz-xxxx.livekit.cloud', value: st.livekitUrl || '', autocomplete: 'off' });
  const key = h('input', { placeholder: 'API Key (APIxxxx…)', autocomplete: 'off' });
  const secret = h('input', { type: 'password', placeholder: 'API Secret', autocomplete: 'off' });
  const msg = h('p');
  box.append(
    h('h1', {}, 'Canlı yayın ayarı'),
    muted('LiveKit Cloud panelinde projenizi açın → Settings → API Keys → "Create key". Gösterilen WebSocket URL, API Key ve API Secret değerlerini buraya yapıştırın. Bilgiler yalnızca bu bilgisayarda (server/.env) saklanır.'),
    st.livekitReady ? h('p', { class: 'ok' }, '✓ Şu an bağlı: ' + st.livekitUrl) : null,
    field('LiveKit URL', url), field('API Key', key), field('API Secret', secret), msg,
    button('Kaydet ve Doğrula', async () => {
      msg.className = 'muted';
      msg.textContent = 'LiveKit ile doğrulanıyor…';
      try {
        await api('/api/setup/livekit', { body: { url: url.value, key: key.value, secret: secret.value } });
        msg.className = 'ok';
        msg.textContent = '✓ Bağlantı başarılı! Canlı yayın hazır.';
        secret.value = '';
      } catch (e) {
        msg.className = 'error';
        msg.textContent = e.message;
      }
    })
  );
  // Yapay zekâ (OpenAI): seyahat asistanı ve PDF'den tur
  const ais = await api('/api/setup/ai').catch(() => ({ aiReady: false, model: '', pdfModel: '' }));
  const aKey = h('input', { type: 'password', placeholder: ais.aiReady ? 'Kayıtlı (değiştirmek için yenisini yapıştırın)' : 'sk-…', autocomplete: 'off' });
  const aModel = h('input', { value: ais.model, autocomplete: 'off' });
  const aPdf = h('input', { value: ais.pdfModel, autocomplete: 'off' });
  const aMsg = h('p');
  box.append(
    h('h1', {}, 'Yapay zekâ ayarı'),
    muted("Seyahat asistanı ve PDF'den tur oluşturma için OpenAI API anahtarı gerekir: platform.openai.com → API keys → \"Create new secret key\". Kullanım OpenAI hesabınıza ücretlendirilir; hesabınızda bir harcama sınırı tanımlamanızı öneririz. Anahtar yalnızca bu bilgisayarda (server/.env) saklanır."),
    ais.aiReady ? h('p', { class: 'ok' }, '✓ Yapay zekâ etkin') : null,
    field('OpenAI API anahtarı', aKey), h('div', { class: 'grid2' }, field('Asistan modeli', aModel), field('PDF okuma modeli', aPdf)), aMsg,
    button('Kaydet ve Doğrula', async () => {
      aMsg.className = 'muted'; aMsg.textContent = 'OpenAI ile doğrulanıyor…';
      try { await api('/api/setup/ai', { body: { key: aKey.value, model: aModel.value, pdfModel: aPdf.value } }); aMsg.className = 'ok'; aMsg.textContent = '✓ Yapay zekâ etkin.'; aKey.value = ''; }
      catch (e) { aMsg.className = 'error'; aMsg.textContent = e.message; }
    }));
  // Bildirimler (Web Push): Apple/Google bildirim sunucuları iletişim adresi ister
  const ps = await api('/api/setup/push').catch(() => ({ subject: '', fromEnv: false }));
  const pMail = h('input', { type: 'email', placeholder: ps.subject ? 'Kayıtlı: ' + ps.subject + ' (değiştirmek için yenisini yazın)' : 'ornek@eposta.com', autocomplete: 'off', disabled: ps.fromEnv });
  const pMsg = h('p', ps.subject ? { class: 'ok' } : {}, ps.subject ? '✓ Bildirimler açılabilir. Kayıtlı adres: ' + ps.subject : 'Adres girilmeden bildirimler kapalıdır.');
  box.append(
    h('h1', {}, 'Bildirim iletişim e-postası'),
    muted('Bildirimler Apple ve Google bildirim sunucuları üzerinden gider; bu e-posta adresi o sunuculara iletişim adresi olarak gönderilir (sorun olursa size ulaşabilsinler diye). Turistlere ya da rehberlere gösterilmez. Yalnızca bu bilgisayarda saklanır.'),
    ps.fromEnv ? muted('Adres server/.env dosyasındaki VAPID_SUBJECT ile verilmiş; buradan değiştirilemez.') : null,
    field('E-posta adresi', pMail), pMsg,
    ps.fromEnv ? null : button('Kaydet', async () => {
      pMsg.className = 'muted'; pMsg.textContent = 'Kaydediliyor…';
      try {
        const v = pMail.value.trim();
        const r = await api('/api/setup/push', { method: 'PUT', body: { subject: v && !/^mailto:/i.test(v) ? 'mailto:' + v : v } });
        pMsg.className = r.subject ? 'ok' : 'muted'; pMsg.textContent = r.subject ? '✓ Kaydedildi: ' + r.subject : 'Adres silindi; bildirimler kapalı.'; pMail.value = '';
      } catch (e) { pMsg.className = 'error'; pMsg.textContent = e.message; }
    }));
}

// ================= Yönetici: rehber başvuruları =================
let adminToken = null;
try { adminToken = sessionStorage.getItem('tr-admin'); } catch {}
function setAdminToken(t) { adminToken = t; try { t ? sessionStorage.setItem('tr-admin', t) : sessionStorage.removeItem('tr-admin'); } catch {} }

async function AdminView(kind = 'guides') {
  const leave = () => { history.replaceState(null, '', location.pathname); home(); };
  const box = h('div', { class: 'stack' }, spinner());
  $app.append(topbar('Yönetim', { back: leave, right: adminToken ? h('button', { class: 'link', onclick: () => { setAdminToken(null); show(AdminView); } }, 'Çıkış') : null }), box);

  if (!adminToken) {
    let st;
    try { st = await api('/api/admin/status'); } catch (e) { box.replaceChildren(card(h('p', { class: 'error' }, e.message), button('Tekrar dene', rerender, 'secondary small'))); return; }
    const pass = h('input', { type: 'password', placeholder: st.hasPassword ? 'Yönetici şifresi' : 'En az 8 karakter', autocomplete: st.hasPassword ? 'current-password' : 'new-password' });
    const err = h('p', { class: 'error' });
    if (!st.hasPassword && !st.isLocal) {
      box.replaceChildren(card(h('p', { class: 'error' }, 'Yönetici şifresi henüz belirlenmemiş. İlk kurulum yalnızca sunucunun çalıştığı bilgisayardan yapılabilir.')));
      return;
    }
    const submit = button(st.hasPassword ? 'Giriş Yap' : 'Şifreyi Belirle', async () => {
      err.textContent = '';
      try {
        const r = await api(st.hasPassword ? '/api/admin/login' : '/api/admin/setup', { body: { password: pass.value } });
        setAdminToken(r.token);
        show(AdminView);
      } catch (e) { err.textContent = e.message; }
    });
    pass.addEventListener('keydown', (e) => e.key === 'Enter' && submit.click());
    box.replaceChildren(
      h('h1', {}, st.hasPassword ? 'Yönetici Girişi' : 'Yönetici şifresi belirleyin'),
      muted(st.hasPassword ? 'Rehber başvurularını incelemek için giriş yapın.' : 'Bu şifreyle rehber başvurularını onaylayacaksınız. Bir kez belirlenir.'),
      field('Şifre', pass), err, submit);
    return;
  }

  let filter = 'pending';
  const tabs = h('div', { class: 'tabs' });
  const list = h('div', { class: 'stack' });
  const kinds = h('div', { class: 'chips' }, [['guides', 'Rehberler'], ['agencies', 'Acenteler'], ['tools', 'Şifre ve yedek']].map(([k, l]) => h('button', { class: 'chip' + (kind === k ? ' active' : ''), onclick: () => show(AdminView, k) }, l)));
  box.replaceChildren(kinds, h('h1', {}, kind === 'guides' ? 'Rehber Başvuruları' : 'Acente Başvuruları'), tabs, list);
  if (kind === 'tools') {
    let rk = 'guide';
    const email = h('input', { type: 'email', placeholder: 'Hesabın e-posta adresi' });
    const out = h('div', { class: 'stack' });
    const bk = h('div', { class: 'stack' });
    const renderBackups = (list) => bk.replaceChildren(muted(list.length ? `${list.length} yedek var. En yenisi: ${list[0]}` : 'Henüz yedek yok.'), muted('Yedekler bu bilgisayarda server/data/backups klasöründe durur; 6 saatte bir kendiliğinden alınır, son 30 kopya saklanır.'));
    api('/api/admin/backups', { token: adminToken }).then((r) => renderBackups(r.backups)).catch((e) => { if (e.status === 401) { setAdminToken(null); show(AdminView); } });
    box.replaceChildren(kinds, h('h1', {}, 'Şifre ve yedek'),
      card(h('h2', {}, 'Şifre sıfırlama bağlantısı'), muted('Şifresini unutan kullanıcı için 24 saat geçerli, tek kullanımlık bir bağlantı üretin ve kendisine iletin. Bağlantıyı yalnızca hesabın sahibi olduğundan emin olduğunuz kişiye gönderin.'),
        field('Hesap türü', select([['guide', 'Rehber'], ['agency', 'Acente'], ['traveler', 'Gezgin (pasaport hesabı)']], rk, (v) => (rk = v))), field('E-posta', email),
        button('Bağlantı Üret', async () => {
          try {
            const r = await api('/api/admin/reset-link', { token: adminToken, body: { kind: rk, email: email.value } });
            const inp = h('input', { value: r.url, readonly: true });
            out.replaceChildren(h('p', { class: 'ok' }, `✓ ${r.name} için bağlantı hazır (${r.expiresInHours} saat geçerli):`), h('div', { class: 'copy' }, inp, h('button', { class: 'btn secondary', onclick: async (e) => { try { await navigator.clipboard.writeText(r.url); e.target.textContent = 'Kopyalandı'; } catch { inp.select(); } } }, 'Kopyala')));
          } catch (e) { out.replaceChildren(h('p', { class: 'error' }, e.message)); }
        }, 'small'), out),
      card(h('h2', {}, 'Veri yedeği'), bk, button('Şimdi Yedek Al', async () => { const r = await api('/api/admin/backups', { token: adminToken, body: {} }); renderBackups(r.backups); }, 'secondary small')));
    return;
  }
  if (kind === 'agencies') {
    const info2 = (label, value) => (value ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, label), h('b', {}, value)) : null);
    const loadA = async () => {
      let agencies;
      try { ({ agencies } = await api('/api/admin/agencies', { token: adminToken })); } catch (e) {
        if (e.status === 401 || e.status === 403) { setAdminToken(null); return show(AdminView); }
        list.replaceChildren(h('p', { class: 'error' }, e.message)); return;
      }
      const count = (st) => agencies.filter((a) => a.status === st).length;
      tabs.replaceChildren(...[['pending', 'Bekleyen'], ['approved', 'Onaylı'], ['rejected', 'Reddedilen']].map(([k, l]) =>
        h('button', { class: 'tab' + (filter === k ? ' active' : ''), onclick: () => { filter = k; loadA(); } }, `${l} (${count(k)})`)));
      const decideA = async (a, status) => {
        let note = '';
        if (status === 'rejected') { note = prompt('Ret nedeni (acenteye gösterilir):', ''); if (note === null) return; }
        await api(`/api/admin/agencies/${a.id}/decision`, { token: adminToken, body: { status, note } });
        loadA();
      };
      const shown = agencies.filter((a) => a.status === filter);
      list.replaceChildren(shown.length ? null : muted('Bu listede başvuru yok.'), shown.map((a) => card(
        h('div', { class: 'row' }, h('h2', {}, a.name), h('span', { class: 'muted' }, fmtDateTime(a.submittedAt))),
        info2('Yetkili', a.contactName), info2('E-posta', a.email), info2('Telefon', a.phone), info2('TÜRSAB belge no', a.tursabNo), info2('Vergi no', a.taxNo),
        a.status === 'approved' ? info2('Tur / rehber', `${a.tourCount} tur · ${a.guideCount} rehber`) : null,
        a.reviewNote ? h('p', { class: 'error' }, 'Not: ' + a.reviewNote) : null,
        h('div', { class: 'grid2' },
          a.status !== 'approved' ? button('✓ Onayla', () => decideA(a, 'approved'), 'small') : button('Onayı Kaldır', () => decideA(a, 'pending'), 'ghost small'),
          a.status !== 'rejected' ? button('Reddet', () => decideA(a, 'rejected'), 'danger small') : h('span')))));
    };
    loadA();
    return;
  }

  const decide = async (g, status) => {
    let note = '';
    if (status === 'rejected') {
      note = prompt('Ret nedeni (rehbere gösterilir):', '');
      if (note === null) return;
    }
    await api(`/api/admin/guides/${g.id}/decision`, { token: adminToken, body: { status, note } });
    load();
  };

  const info = (label, value) => value ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, label), h('b', {}, value)) : null;

  async function load() {
    let guides;
    try {
      ({ guides } = await api('/api/admin/guides', { token: adminToken }));
    } catch (e) {
      if (e.status === 401 || e.status === 403) { setAdminToken(null); return show(AdminView); }
      list.replaceChildren(h('p', { class: 'error' }, e.message));
      return;
    }
    const count = (s) => guides.filter((g) => g.status === s).length;
    tabs.replaceChildren(...[['pending', 'Bekleyen'], ['approved', 'Onaylı'], ['rejected', 'Reddedilen']].map(([k, l]) =>
      h('button', { class: 'tab' + (filter === k ? ' active' : ''), onclick: () => { filter = k; load(); } }, `${l} (${count(k)})`)));
    const shown = guides.filter((g) => g.status === filter);
    if (filter === 'approved') shown.sort((a, b) => (b.rating.avg ?? -1) - (a.rating.avg ?? -1));
    list.replaceChildren(
      shown.length ? null : muted('Bu listede başvuru yok.'),
      shown.map((g) => {
        const imgBox = h('div');
        const rateBox = h('div', { class: 'stack' });
        return card(
          h('div', { class: 'row' }, h('h2', {}, g.name),
            g.rating.count ? h('span', { class: 'stars big' }, `★ ${g.rating.avg.toFixed(1)}`) : h('span', { class: 'muted' }, fmtDateTime(g.submittedAt))),
          g.rating.count
            ? h('div', { class: 'stack' },
                info('Tur puanı', `${g.rating.avg.toFixed(2)} / 5 · ${g.rating.count} değerlendirme`),
                button('⭐ Değerlendirmeleri göster', async () => {
                  const r = await api(`/api/admin/guides/${g.id}/ratings`, { token: adminToken });
                  rateBox.replaceChildren(r.tours.map((t) => h('div', { class: 'itemform' },
                    h('div', { class: 'row' }, h('b', {}, t.tourTitle), h('span', { class: 'stars' }, `★ ${t.avg.toFixed(1)} (${t.count})`)),
                    t.list.map((x) => h('div', { class: 'review' },
                      h('div', { class: 'row' }, h('b', {}, x.name), h('span', { class: 'stars' }, stars(x.rating))),
                      x.comment ? h('p', {}, x.comment) : null, muted(fmtDateTime(x.createdAt)))))));
                }, 'ghost small'), rateBox)
            : g.status === 'approved' ? muted('Henüz tur puanı almadı.') : null,
          info('E-posta', g.email), info('Telefon', g.phone),
          info('Kokart / çalışma kartı no', g.kokartNo || '— (girilmemiş)'),
          info('Belge türü', g.kokartType), info('Bağlı olduğu oda', g.chamber), info('Diller', g.languages),
          g.status !== 'pending' ? info('Tur sayısı', String(g.tourCount)) : null,
          g.reviewNote ? h('p', { class: 'error' }, 'Not: ' + g.reviewNote) : null,
          g.hasKokartImage
            ? button('🪪 Kokart görselini göster', async () => {
                const { image } = await api(`/api/admin/guides/${g.id}/kokart`, { token: adminToken });
                imgBox.replaceChildren(h('img', { src: image, alt: 'Kokart', class: 'kokart' }));
              }, 'ghost small')
            : muted('Kokart görseli yüklenmemiş.'),
          imgBox,
          h('div', { class: 'grid2' },
            g.status !== 'approved' ? button('✓ Onayla', () => decide(g, 'approved'), 'small') : button('Onayı Kaldır', () => decide(g, 'pending'), 'ghost small'),
            g.status !== 'rejected' ? button('Reddet', () => decide(g, 'rejected'), 'danger small') : h('span'))
        );
      })
    );
  }
  load();
}

// ================= Rehber =================
function fileToDataUrl(file, max = 1400) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Görsel okunamadı. JPG ya da PNG seçin.'));
    img.src = url;
  });
}

/** Kokart (çalışma kartı) bilgileri formu — kayıt ve yeniden başvuruda kullanılır */
function ApplicationFields(g = {}) {
  const phone = h('input', { type: 'tel', placeholder: '05xx xxx xx xx', value: g.phone || '', autocomplete: 'tel' });
  const kokartNo = h('input', { placeholder: 'Kartınızın üzerindeki numara', value: g.kokartNo || '' });
  let kokartType = g.kokartType || 'Ülkesel';
  const type = select([['Ülkesel', 'Ülkesel rehber'], ['Bölgesel', 'Bölgesel rehber']], kokartType, (v) => (kokartType = v));
  const chamber = h('input', { placeholder: 'ör. İstanbul Rehberler Odası (İRO)', value: g.chamber || '' });
  const languages = h('input', { placeholder: 'ör. Türkçe, İngilizce, Almanca', value: g.languages || '' });
  const file = h('input', { type: 'file', accept: 'image/*' });
  return {
    nodes: [
      h('h2', {}, 'Rehberlik belgesi'),
      muted('Gerçekten rehber olduğunuzu doğrulamak için kokart (çalışma kartı) bilgilerinizi istiyoruz. Bilgiler yalnızca başvurunuzu incelemek için kullanılır.'),
      field('Telefon *', phone), field('Kokart / çalışma kartı numarası *', kokartNo), field('Belge türü', type),
      field('Bağlı olduğunuz oda', chamber), field('Rehberlik dilleri', languages),
      field('Kokart fotoğrafı' + (g.hasKokartImage ? ' (yüklü — değiştirmek için seçin)' : ''), file),
    ],
    async values() {
      return {
        phone: phone.value, kokartNo: kokartNo.value, kokartType, chamber: chamber.value, languages: languages.value,
        kokartImage: file.files[0] ? await fileToDataUrl(file.files[0]) : undefined,
      };
    },
  };
}

function GuideAuthView(mode = 'login') {
  const name = h('input', { placeholder: 'Ad Soyad', autocomplete: 'name' });
  const email = h('input', { type: 'email', placeholder: 'ornek@mail.com', autocomplete: 'email' });
  const pass = h('input', { type: 'password', placeholder: 'En az 8 karakter', autocomplete: mode === 'login' ? 'current-password' : 'new-password' });
  const app = mode === 'register' ? ApplicationFields() : null;
  const consent = ConsentBox('Kimlik, iletişim ve kokart bilgilerimin');
  const err = h('p', { class: 'error' });
  $app.append(
    topbar('Rehber', { back: home }),
    h('h1', {}, mode === 'login' ? 'Rehber Girişi' : 'Rehber Başvurusu'),
    muted(mode === 'login'
      ? 'Turlarınızı yönetin, katılım kodlarını paylaşın ve canlı anlatım yapın.'
      : 'Bilgilerinizi gönderin; başvurunuz onaylandıktan sonra tur oluşturabilirsiniz.'),
    mode === 'register' ? field('Ad Soyad *', name) : null,
    field('E-posta *', email), field('Şifre *', pass),
    app ? app.nodes : null, mode === 'register' ? consent.node : forgotNote(), err,
    button(mode === 'login' ? 'Giriş Yap' : 'Başvuruyu Gönder', async () => {
      err.textContent = '';
      if (mode === 'register' && !consent.checked) { err.textContent = 'Devam etmek için onay kutusunu işaretleyin.'; return; }
      try {
        const body = { name: name.value, email: email.value, password: pass.value, consent: true, ...(app ? await app.values() : {}) };
        const r = await api(mode === 'login' ? '/api/guides/login' : '/api/guides/register', { body });
        setSession({ role: 'guide', token: r.token, name: r.guide.name });
        show(GuideToursView);
      } catch (e) { err.textContent = e.message; }
    }, 'big'),
    h('button', { class: 'btn ghost', onclick: () => show(GuideAuthView, mode === 'login' ? 'register' : 'login') },
      mode === 'login' ? 'Hesabın yok mu? Başvur' : 'Zaten hesabın var mı? Giriş yap')
  );
}

/** Onay bekleyen / reddedilen rehberin gördüğü ekran */
function ApplicationStatus(g, reload) {
  const needsInfo = !g.kokartNo;
  if (g.status === 'pending' && !needsInfo) {
    return h('div', { class: 'stack' },
      card(h('div', { class: 'bigicon' }, '⏳'), h('h2', {}, 'Başvurunuz inceleniyor'),
        muted('Kokart bilgileriniz kontrol ediliyor. Onaylandığında bu ekrandan tur oluşturabileceksiniz.'),
        h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Kokart no'), h('b', {}, g.kokartNo)),
        h('div', { class: 'inforow' }, h('span', { class: 'muted' }, 'Gönderim'), h('b', {}, fmtDateTime(g.submittedAt)))),
      button('Durumu Yenile', reload, 'secondary'));
  }
  const app = ApplicationFields(g);
  const err = h('p', { class: 'error' });
  return h('div', { class: 'stack' },
    g.status === 'rejected'
      ? card(h('h2', {}, 'Başvurunuz onaylanmadı'), g.reviewNote ? h('p', { class: 'error' }, g.reviewNote) : null,
          muted('Bilgilerinizi düzeltip yeniden gönderebilirsiniz.'))
      : card(h('h2', {}, 'Rehberlik belgenizi ekleyin'), muted('Tur oluşturabilmek için kokart bilgilerinizi gönderin.')),
    app.nodes, err,
    button('Onaya Gönder', async () => {
      err.textContent = '';
      try {
        await api('/api/guides/me/application', { method: 'PUT', token: session.token, body: await app.values() });
        reload();
      } catch (e) { err.textContent = e.message; }
    }, 'big'));
}

// Onaylı rehberin acentelerin "Rehber bul" aramasında görünme ayarları
function GuideListingCard(g) {
  const listed = h('input', { type: 'checkbox', checked: Boolean(g.listed) });
  const regions = h('input', { placeholder: 'ör. Kapadokya, Ege', maxlength: 200, value: g.regions || '' });
  const bio = h('textarea', { placeholder: 'Kendinizi kısaca tanıtın (en çok 300 karakter)', maxlength: 300 }, g.bio || '');
  bio.value = g.bio || '';
  const codes = new Set(g.langCodes || []);
  const langBox = h('div', { class: 'langpick' }, LANGS_ALL.map((l) => h('label', { class: 'chip' },
    h('input', { type: 'checkbox', checked: codes.has(l), value: l, onchange: (e) => { if (e.target.checked) codes.add(l); else codes.delete(l); } }), LANG_NAMES[l])));
  const msg = h('p', { class: 'muted' });
  return h('details', { class: 'card' }, h('summary', {}, h('b', {}, '🔎 Rehber aramasında görün')),
    muted('Açarsanız acenteler sizi dil ve bölgeye göre bulabilir. Telefon ve e-postanız, davetini kabul edene kadar acenteye gösterilmez.'),
    h('label', { class: 'toggle' }, 'Aramada listelen', listed),
    field('Çalıştığım bölgeler', regions), field('Kısa tanıtım', bio),
    h('div', {}, h('b', {}, 'Konuştuğum diller'), langBox),
    muted('Listede olmayan diller başvurudaki "Diller" alanında kalır.'),
    button('Kaydet', async () => {
      msg.className = 'muted'; msg.textContent = '';
      try {
        const r = await api('/api/guides/me/profile', { token: session.token, method: 'PUT', body: { listed: listed.checked, regions: regions.value, bio: bio.value, langCodes: [...codes] } });
        guideProfile = r.guide; msg.textContent = 'Kaydedildi ✓';
      } catch (e) { msg.className = 'error'; msg.textContent = e.message; }
    }, 'small'), msg);
}

let guideProfile = null, guideAgencies = [];
async function GuideToursView(filter = 'current') {
  const logout = h('button', { class: 'link', onclick: () => { setSession(null); home(); } }, 'Çıkış');
  const body = h('div', { class: 'stack' }, spinner());
  $app.append(topbar('Turlarım', { right: logout }), h('h1', {}, `Merhaba ${session.name.split(' ')[0]} 👋`), body);
  try {
    const { guide, agencies } = await api('/api/guides/me', { token: session.token });
    guideProfile = guide; guideAgencies = agencies || []; formToken = null;
    if (guide.status !== 'approved') {
      body.replaceChildren(ApplicationStatus(guide, () => show(GuideToursView)), DeleteGuideBox());
      return;
    }
    const { tours } = await api('/api/tours', { token: session.token });
    const invites = guideAgencies.filter((a) => a.status === 'invited');
    const answer = (a, action) => async () => { await api(`/api/guides/agency-links/${a.linkId}/${action}`, { token: session.token, body: {} }); show(GuideToursView); };
    body.replaceChildren(
      invites.map((a) => h('div', { class: 'card rollcard' }, h('h2', {}, `🏢 ${a.name} sizi rehber olarak eklemek istiyor`),
        muted('Kabul ederseniz acente size tur görevlendirebilir ve bu turlardaki puanlarınızı görebilir.'),
        h('div', { class: 'grid2' }, button('Kabul Et', answer(a, 'accept'), 'small'), button('Reddet', answer(a, 'decline'), 'ghost small')))),
      PushCard('guide'),
      h('button', { class: 'btn', onclick: () => show(TourFormView) }, '+ Yeni Tur Oluştur'),
      h('button', { class: 'btn ghost', onclick: () => show(PdfTourView) }, "📄 PDF'den tur oluştur"),
      GuideListingCard(guide),
      tours.length ? null : muted('Henüz turunuz yok. İlk turunuzu oluşturun.'),
      tours.some((t) => t.phase === 'past') ? h('div', { class: 'chips' }, [['current', 'Güncel', (t) => t.phase !== 'past'], ['past', 'Geçmiş', (t) => t.phase === 'past']].map(([k, l, f]) =>
        h('button', { class: 'chip' + (filter === k ? ' active' : ''), onclick: () => show(GuideToursView, k) }, `${l} (${tours.filter(f).length})`))) : null,
      tours.filter((t) => (filter === 'past') === (t.phase === 'past')).map((t) => h('div', { class: 'card clickable', onclick: () => show(GuideTourView, t.id) },
        h('div', { class: 'row' }, h('h2', {}, t.title), t.live.active ? h('span', { class: 'badge' }, '● CANLI') : t.phase === 'upcoming' ? h('span', { class: 'pill mutedpill' }, 'YAKLAŞAN') : null),
        t.myRole === 'assistant' ? h('span', { class: 'time' }, '🧑‍🤝‍🧑 Yardımcı rehbersiniz · asıl rehber: ' + t.guideName) : null,
        t.agencyName ? h('span', { class: 'time' }, '🏢 ' + t.agencyName) : null,
        muted(`${tourDates(t) || 'Tarih belirtilmedi'} · ${t.days.length} gün · ${t.participantCount} katılımcı`),
        h('div', { class: 'row' }, h('b', { class: 'codeline' }, 'Kod: ' + t.code),
          h('button', { class: 'link primary', onclick: (e) => { e.stopPropagation(); show(CopyTourView, t); } }, '⧉ Kopyala')))),
      DeleteGuideBox()
    );
  } catch (e) {
    if (e.status === 401) { setSession(null); return home(); }
    body.replaceChildren(h('p', { class: 'error' }, e.message));
  }
}

/** Günün hava durumu konumu: rehber yer adını arar ve listeden seçer */
function LocationPicker(d, label = 'Hava durumu konumu (turistler bu günün havasını hazır görür)') {
  const box = h('div', { class: 'stack', style: 'gap:8px' });
  const render = () => {
    if (d.location) {
      box.replaceChildren(h('div', { class: 'row locchosen' }, h('span', {}, '📍 ' + d.location.name),
        h('button', { class: 'link', type: 'button', onclick: () => { d.location = null; render(); } }, 'Değiştir')));
      return;
    }
    const q = h('input', { placeholder: 'Yer adı yazın (ör. Göreme)', autocomplete: 'off', enterkeyhint: 'search' });
    const results = h('div', { class: 'stack', style: 'gap:6px' });
    const pick = (x) => { d.location = { name: x.name, lat: x.lat, lng: x.lng, country: x.country, cc: x.cc, city: x.city }; render(); };
    const search = button('Ara', async () => {
      const text = q.value.trim();
      if (text.length < 2) { results.replaceChildren(muted('Aramak için bir yer adı yazın.')); return; }
      results.replaceChildren(spinner());
      try {
        const r = await api('/api/geocode?q=' + encodeURIComponent(text), { token: formToken || session.token });
        results.replaceChildren(
          r.results.length ? muted('Listeden doğru konuma dokunun:') : h('p', { class: 'error' }, `"${text}" için sonuç bulunamadı. Yalnızca şehir ya da ilçe adını yazmayı deneyin.`),
          r.results.map((x) => h('button', { class: 'locresult', type: 'button', onclick: () => pick(x) }, '📍 ' + x.name)));
      } catch (e) {
        results.replaceChildren(h('p', { class: 'error' }, e.status === 404
          ? "Uygulama eski sürümle çalışıyor. Terminal penceresini kapatıp baslat.command dosyasını yeniden açın."
          : e.message));
      }
    }, 'secondary small');
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search.click(); } });
    box.replaceChildren(h('div', { class: 'copy' }, q, search), results,
      button('📍 Şu an bulunduğum konumu kullan', async () => {
        const c = await getLocation(null);
        if (!c) { results.replaceChildren(h('p', { class: 'error' }, 'Konum alınamadı. Tarayıcıya konum izni verin ya da yer adını arayın.')); return; }
        pick({ name: 'Rehberin işaretlediği konum', lat: c.lat, lng: c.lng });
      }, 'ghost small'));
  };
  render();
  return h('div', { class: 'stack', style: 'gap:6px' },
    h('span', { class: 'fieldlabel' }, label), box);
}

/** Tur oluşturma / düzenleme: günler ve her günün aktiviteleri */
function TourFormView(tour, ctx = {}) {
  const editing = !!tour;
  const token = ctx.token || session.token;
  formToken = token;
  if (ctx.agency) $app.classList.add('wide');
  const back = () => (ctx.back ? ctx.back(tour) : editing ? show(GuideTourView, tour.id) : show(GuideToursView));
  // Acente rehber görevlendirir; rehber turu bağlı olduğu acente adına açabilir
  const owner = { guideId: tour?.guideId || '', agencyId: tour?.agencyId || '' };
  const ownerBox = h('div');
  if (ctx.agency) {
    api('/api/agency/suppliers', { token }).then((r) => { suppliers = r.suppliers; render(); }).catch(() => {});
    api('/api/agency/guides', { token }).then(({ guides }) => {
      const active = guides.filter((g) => g.status === 'active' && g.guide);
      ownerBox.replaceChildren(field('Görevli rehber', active.length
        ? select([['', '— Sonra atayacağım —'], ...active.map((g) => [g.guide.id, g.guide.name])], owner.guideId, (v) => (owner.guideId = v))
        : h('p', { class: 'muted' }, 'Henüz bağlı rehberiniz yok. Turu oluşturup rehberi sonra atayabilirsiniz.')));
    }).catch(() => {});
  } else if (guideAgencies.some((a) => a.status === 'active') && !(editing && tour.agencyId)) {
    ownerBox.replaceChildren(field('Bu tur kimin adına?', select([['', 'Kendi turum (bağımsız)'], ...guideAgencies.filter((a) => a.status === 'active').map((a) => [a.agencyId, a.name])], owner.agencyId, (v) => (owner.agencyId = v))));
  } else if (editing && tour.agencyName) {
    ownerBox.replaceChildren(muted('🏢 Bu tur ' + tour.agencyName + ' acentesine ait.'));
  }
  const src = tour || ctx.draft || null; // düzenlenen tur ya da PDF'den gelen taslak
  const title = h('input', { placeholder: 'Kapadokya 3 Günlük Tur', value: src?.title || '' });
  const desc = h('textarea', { placeholder: 'Tur hakkında kısa bilgi', value: src?.description || '' });
  const meet = h('input', { placeholder: 'Otel lobisi, 08:30', value: src?.meetingPoint || '' });
  // Turist dilleri: turistin dil seçicisi yalnızca bunları sunar (en az biri)
  const langs = new Set(src?.languages?.length ? src.languages : ['tr', 'en']);
  const langBox = h('div', { class: 'langpick' }, LANGS_ALL.map((l) => h('label', { class: 'chip' },
    h('input', { type: 'checkbox', checked: langs.has(l), value: l, onchange: (e) => {
      if (e.target.checked) langs.add(l);
      else if (langs.size > 1) langs.delete(l);
      else { e.target.checked = true; alert('En az bir dil seçili olmalı.'); }
    } }), LANG_NAMES[l])));
  const info = { hotelName: '', hotelAddress: '', hotelPhone: '', guidePhone: guideProfile?.phone || '', emergency: '112 — Acil çağrı (Türkiye ve AB ülkeleri)', ...(tour?.info || {}) };
  const infoInp = (key, ph, tag = 'input') => h(tag, { placeholder: ph, value: info[key], oninput: (e) => (info[key] = e.target.value) });
  const days = src ? JSON.parse(JSON.stringify(src.days)) : [{ title: '1. Gün', date: '', summary: '', items: [{ type: 'activity' }] }];
  const daysBox = h('div', { class: 'stack' });
  const err = h('p', { class: 'error' });
  const AUTO_IMPORTANT = ['flight', 'transfer', 'hotel'];
  let suppliers = [];

  const render = () => {
    daysBox.replaceChildren(...days.map((d, di) => {
      const inp = (obj, key, ph, attrs = {}, tag = 'input') =>
        h(tag, { ...attrs, placeholder: ph, value: obj[key] ?? '', oninput: (e) => (obj[key] = e.target.value) });
      return h('div', { class: 'card daycard' },
        h('div', { class: 'row' }, h('b', { class: 'daytag' }, `${di + 1}. GÜN`),
          days.length > 1 ? h('button', { class: 'link danger', onclick: () => { if (confirm('Bu gün ve aktiviteleri silinsin mi?')) { days.splice(di, 1); render(); } } }, 'Günü sil') : null),
        h('div', { class: 'grid2' }, field('Gün başlığı', inp(d, 'title', `${di + 1}. Gün`)), field('Tarih', inp(d, 'date', '', { type: 'date' }))),
        field('Günün özeti', inp(d, 'summary', 'ör. Varış ve otele yerleşme')),
        LocationPicker(d),
        d.items.map((s, si) => {
          const imp = h('input', { type: 'checkbox', checked: !!s.important, onchange: (e) => (s.important = e.target.checked) });
          const lat = inp(s, 'lat', 'Enlem', { inputmode: 'decimal' });
          const lng = inp(s, 'lng', 'Boylam', { inputmode: 'decimal' });
          return h('div', { class: 'itemform' },
            h('div', { class: 'row' }, h('b', {}, `Aktivite ${si + 1}` + (s.done ? ' · ✓ tamamlandı' : '')),
              h('button', { class: 'link danger', onclick: () => { d.items.splice(si, 1); render(); } }, 'Sil')),
            h('div', { class: 'grid2' },
              select(Object.entries(TYPES).map(([k, v]) => [k, v[0] + ' ' + v[1]]), s.type || 'activity', (v) => {
                s.type = v;
                s.important = imp.checked = AUTO_IMPORTANT.includes(v) || imp.checked;
              }),
              inp(s, 'time', '', { type: 'time' })),
            suppliers.length ? select([['', '— Tedarikçi (isteğe bağlı) —'], ...suppliers.map((x) => [x.id, ({ hotel: '🏨 ', restaurant: '🍽️ ' }[x.type] || '') + x.name])], s.supplierId || '', (v) => {
              s.supplierId = v;
              const sup = suppliers.find((x) => x.id === v);
              if (sup && !s.title) { s.title = sup.name; render(); }
            }) : null,
            inp(s, 'title', 'Başlık (ör. İstanbul → Kayseri uçuşu, Göreme Açık Hava Müzesi)'),
            inp(s, 'description', 'Açıklama / tarihçe / notlar', {}, 'textarea'),
            inp(s, 'guideNote', 'Rehber notu — turistler görmez', {}, 'textarea'),
            h('label', { class: 'toggle' }, 'Genel programda "önemli saat" olarak göster', imp),
            h('details', {}, h('summary', {}, 'Konum ve görsel ekle'),
              h('div', { class: 'stack', style: 'margin-top:10px' },
                inp(s, 'imageUrl', 'Görsel bağlantısı (https://…)'),
                // Aktivitenin haritadaki yeri: "Günün haritası", yol tarifi ve çevre bilgisi bunu kullanır
                LocationPicker({
                  get location() { return s.lat !== undefined && s.lat !== null && s.lat !== '' ? { name: s.locName || `Seçili konum (${Number(s.lat).toFixed(3)}, ${Number(s.lng).toFixed(3)})`, lat: s.lat, lng: s.lng } : null; },
                  set location(v) { if (v) { s.lat = v.lat; s.lng = v.lng; s.locName = v.name; } else { s.lat = s.lng = ''; s.locName = ''; } },
                }, 'Haritadaki yeri (turistler günün haritasında ve yol tarifinde görür)')))
          );
        }),
        h('button', { class: 'btn secondary small', onclick: () => { d.items.push({ type: 'activity' }); render(); } }, '+ Aktivite ekle')
      );
    }));
  };
  render();

  $app.append(
    topbar(editing ? 'Turu Düzenle' : 'Yeni Tur', { back }),
    ctx.draft ? h('div', { class: 'card rollcard' }, h('h2', {}, "📄 PDF'den okunan taslak — kaydetmeden önce kontrol edin"),
      muted('Tarihleri, saatleri ve konumları belgeyle karşılaştırın. Tur, aşağıdaki "Turu Oluştur" düğmesine basınca oluşur.'),
      (ctx.notes || []).length ? h('ul', { class: 'plist' }, ctx.notes.map((n) => h('li', {}, n))) : null) : null,
    field('Tur adı *', title), ownerBox, field('Açıklama', desc), field('İlk buluşma noktası', meet),
    field('Turist dilleri', h('div', {}, langBox, muted('Turist ekranı bu dillerde gösterilir; turist bunlar arasından seçer. Programı ve duyuruları siz yazdığınız dilde görürler.'))),
    h('details', { class: 'card', open: !editing },
      h('summary', {}, 'İletişim ve acil durum bilgileri'),
      h('div', { class: 'stack', style: 'margin-top:12px' },
        muted('Turistler bu bilgileri "Günüm" ekranında ve internet yokken de görür.'),
        field('Turistlerin sizi arayacağı telefon', infoInp('guidePhone', '05xx xxx xx xx')),
        field('Otel adı', infoInp('hotelName', 'ör. Göreme Kaya Otel')),
        field('Otel adresi', infoInp('hotelAddress', 'Sokak, ilçe, şehir')),
        field('Otel telefonu', infoInp('hotelPhone', '0384 xxx xx xx')),
        field('Yerel acil numaralar', infoInp('emergency', 'ör. 112 Acil · 155 Polis', 'textarea')))),
    h('h2', {}, 'Program'),
    muted('Her gün için aktiviteleri ekleyin. Uçuş, yolculuk gibi önemli saatler "Genel Program"da; günün tüm ayrıntıları "Bugün" ekranında görünür.'),
    daysBox,
    h('button', { class: 'btn secondary', onclick: () => {
      const last = days[days.length - 1];
      let next = '';
      if (last?.date) { const d = new Date(last.date + 'T12:00'); d.setDate(d.getDate() + 1); next = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
      days.push({ title: `${days.length + 1}. Gün`, date: next, summary: '', location: last?.location || null, items: [{ type: 'activity' }] });
      render();
    } }, '+ Gün Ekle'),
    err,
    button(editing ? 'Değişiklikleri Kaydet' : 'Turu Oluştur ve Kod Al', async () => {
      err.textContent = '';
      try {
        const body = { title: title.value, description: desc.value, meetingPoint: meet.value, info, days, languages: LANGS_ALL.filter((l) => langs.has(l)), ...(ctx.agency ? { guideId: owner.guideId || null } : (editing && tour.agencyId) ? {} : { agencyId: owner.agencyId || null }) };
        const r = editing
          ? await api(`/api/tours/${tour.id}`, { method: 'PUT', token, body })
          : await api('/api/tours', { token, body });
        if (r.warnings?.length) alert(r.warnings.join('\n'));
        ctx.done ? ctx.done(r.tour) : show(GuideTourView, r.tour.id);
      } catch (e) { err.textContent = e.message; }
    }, 'big')
  );
}

// ---- Rehber canlı yayını ----
const guideLive = { room: null, muted: false, raf: 0, ctx: null, quality: '' };

function stopGuideLocal() {
  cancelAnimationFrame(guideLive.raf);
  guideLive.ctx?.close().catch(() => {});
  guideLive.ctx = null;
  const r = guideLive.room;
  guideLive.room = null;
  r?.disconnect();
}

function micError(e) {
  if (!window.isSecureContext) return 'Mikrofon için güvenli bağlantı gerekir (https:// veya localhost).';
  if (e?.name === 'NotAllowedError') return 'Mikrofon izni verilmedi. Adres çubuğundaki simgeden izin verip tekrar deneyin.';
  if (e?.name === 'NotFoundError') return 'Mikrofon bulunamadı. Kulaklığınızın bağlı olduğundan emin olun.';
  return e?.message || 'Yayın başlatılamadı';
}

function BroadcastPanel(tourId, onChange) {
  const el = h('div', { class: 'card' });
  const bar = h('div');
  const meter = h('div', { class: 'meter' }, bar);
  const count = h('div', { class: 'big-num' });
  const updateCount = () => {
    const n = guideLive.room ? guideLive.room.remoteParticipants.size : 0;
    count.textContent = `${n} dinleyici`;
  };

  const startMeter = () => {
    const pub = guideLive.room?.localParticipant.getTrackPublication(LK.Track.Source.Microphone);
    const mst = pub?.track?.mediaStreamTrack;
    if (!mst) return;
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(new MediaStream([mst])).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      bar.style.width = guideLive.muted ? '0%' : Math.min(100, (peak / 128) * 220) + '%';
      guideLive.raf = requestAnimationFrame(tick);
    };
    guideLive.ctx = ctx;
    tick();
  };

  const stopServer = () => api(`/api/tours/${tourId}/live/stop`, { method: 'POST', token: session.token }).catch(() => {});

  const begin = async () => {
    try {
      const { url, token } = await api(`/api/tours/${tourId}/live/start`, { method: 'POST', token: session.token });
      if (!el.isConnected) { await stopServer(); return; } // beklerken ekrandan çıkıldı: mikrofonu açma
      const room = new LK.Room({
        dynacast: true,
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        publishDefaults: { audioPreset: LK.AudioPresets.speech, dtx: true, red: true },
      });
      room
        .on(LK.RoomEvent.ParticipantConnected, updateCount)
        .on(LK.RoomEvent.ParticipantDisconnected, updateCount)
        .on(LK.RoomEvent.ConnectionQualityChanged, (q, p) => { if (p.isLocal) { guideLive.quality = q; render(); } })
        .on(LK.RoomEvent.Reconnecting, () => { guideLive.quality = 'lost'; render(); })
        .on(LK.RoomEvent.Disconnected, () => {
          if (guideLive.room === room) { stopGuideLocal(); stopServer(); render('Bağlantı koptu. Yayını yeniden başlatın.'); onChange(); }
        });
      guideLive.room = room;
      await room.connect(url, token);
      if (guideLive.room !== room || !el.isConnected) { room.disconnect(); if (guideLive.room === room) guideLive.room = null; await stopServer(); return; }
      await room.localParticipant.setMicrophoneEnabled(true);
      guideLive.muted = false;
      render();
      startMeter();
      onChange();
    } catch (e) {
      console.error('Yayın hatası:', e);
      stopGuideLocal();
      await stopServer();
      render(micError(e));
    }
  };

  const end = async () => {
    stopGuideLocal();
    await stopServer();
    render();
    onChange();
  };

  const toggleMute = async () => {
    if (!guideLive.room) return;
    await guideLive.room.localParticipant.setMicrophoneEnabled(guideLive.muted);
    guideLive.muted = !guideLive.muted;
    render();
  };

  function render(error) {
    const on = !!guideLive.room;
    el.className = 'card' + (on ? ' live' : '');
    updateCount();
    el.replaceChildren(
      h('div', { class: 'row' }, h('h2', {}, '🎙️ Canlı Anlatım'), on ? h('span', { class: 'badge' }, '● CANLI') : null),
      ...(on
        ? [
            count,
            muted(guideLive.muted ? 'Mikrofon kapalı — turistler sizi duymuyor.' : 'Konuşun; sesiniz turistlerin kulaklığına anlık iletiliyor.'),
            meter,
            QUALITY[guideLive.quality] ? h('p', { class: QUALITY[guideLive.quality][1] }, QUALITY[guideLive.quality][0]) : null,
            button(guideLive.muted ? '🎤 Mikrofonu Aç' : '🔇 Sustur', toggleMute, 'secondary'),
            button('Yayını Bitir', end, 'danger'),
          ]
        : [
            muted('Kulaklığınızı takın ve yayını başlatın; tura katılan herkes sizi kendi kulaklığından anlık duysun.'),
            button('Yayını Başlat', begin, 'big'),
          ]),
      error ? h('p', { class: 'error' }, error) : null
    );
  }
  render();
  onLeave(() => { if (guideLive.room) { stopGuideLocal(); stopServer(); } });
  return el;
}

/** Önceki turu yeni tarihlerle kopyalama */
function CopyTourView(src, ctx = {}) {
  const title = h('input', { value: src.title });
  const date = h('input', { type: 'date', value: '' });
  const err = h('p', { class: 'error' });
  $app.append(
    topbar('Turu Kopyala', { back: () => (ctx.back ? ctx.back(src) : show(GuideToursView)) }),
    h('h1', {}, 'Turu kopyala'),
    muted(`"${src.title}" turunun programı, konumları ve iletişim bilgileri aynen kopyalanır. Yalnızca başlangıç tarihini seçin; diğer günler aynı aralıklarla kaydırılır. Katılımcılar, bitti işaretleri ve duyurular kopyalanmaz.`),
    field('Yeni turun adı', title), field('Yeni başlangıç tarihi', date), err,
    button('Kopyala ve Kontrol Et', async () => {
      err.textContent = '';
      if (!date.value) { err.textContent = 'Başlangıç tarihini seçin.'; return; }
      try {
        const { tour } = await api(`/api/tours/${src.id}/copy`, { token: ctx.token || session.token, body: { title: title.value, startDate: date.value } });
        show(TourFormView, tour, ctx);
      } catch (e) { err.textContent = e.message; }
    }, 'big'));
}

async function GuideTourView(id) {
  const gen = viewGen;
  const box = h('div', { class: 'stack' }, spinner());
  $app.append(topbar('Tur', { back: () => show(GuideToursView) }), box);
  let tour, setup, fb = {}, state = { participants: [], rollCall: null, alerts: [], rating: { count: 0 }, ratingOpen: false };
  const T = { token: session.token };
  formToken = null;
  const gq = GuideQuestions((path, body) => post(path, body), () => poll());
  try {
    [{ tour }, setup, { feedback: fb }] = await Promise.all([api(`/api/tours/${id}`, T), api('/api/setup'), api(`/api/tours/${id}/feedback`, T)]);
  } catch (e) {
    box.replaceChildren(h('p', { class: 'error' }, e.message));
    return;
  }
  if (gen !== viewGen) return; // beklerken başka ekrana geçildi
  const post = (path, body) => api(`/api/tours/${id}${path}`, { ...T, method: 'POST', body: body || {} });
  activeTz = tour.timezone || '';
  const isOwner = !guideProfile || tour.guideId === guideProfile.id;

  // ---- Kayıp turist uyarıları (her sekmede en üstte) ----
  const alertsBox = h('div', { class: 'stack' });
  const knownAlerts = new Set();
  let alertSig = '';
  const renderAlerts = () => {
    const sig = JSON.stringify(state.alerts);
    if (sig === alertSig) return;
    alertSig = sig;
    if (state.alerts.some((a) => !knownAlerts.has(a.id))) attention();
    state.alerts.forEach((a) => knownAlerts.add(a.id));
    alertsBox.replaceChildren(state.alerts.map((a) => h('div', { class: 'card alertcard' },
      h('h2', {}, `🆘 ${a.name} grubu kaybetti`),
      muted(`${hhmm(a.at)} · ${ago(a.at)}`),
      hasPos(a)
        ? h('div', { class: 'grid2' }, h('a', { class: 'btn small', href: dirUrl(a), target: '_blank', rel: 'noopener' }, '🧭 Yanına git'), h('a', { class: 'btn ghost small', href: mapUrl(a), target: '_blank', rel: 'noopener' }, `Haritada gör · ${ago(a.locationAt)}`))
        : muted('Konum paylaşılmadı.'),
      h('div', { class: 'grid2' },
        a.seenAt ? h('span', { class: 'muted' }, '✓ Gördüğünüz bildirildi') : button('Gördüm, haber ver', async () => { await post(`/alerts/${a.id}/seen`); poll(); }, 'secondary small'),
        button('Çözüldü', async () => { await post(`/alerts/${a.id}/resolve`); poll(); }, 'ghost small')))));
  };

  // ---- Yoklama ----
  const rcLabel = h('input', { value: 'Otobüsteyiz — herkes hazır mı?' });
  const rcBody = h('div', { class: 'stack' });
  let rcSig = '';
  const renderRollCall = () => {
    const rc = state.rollCall;
    const sig = JSON.stringify([rc, state.participants.map((p) => [p.id, p.name, p.group, p.room, p.active])]);
    if (sig === rcSig) return;
    rcSig = sig;
    if (!rc || !rc.active) {
      const n = rc ? Object.keys(rc.responses).filter((pid) => state.participants.some((p) => p.id === pid)).length : 0;
      rcBody.replaceChildren(
        muted('Tek tuşla herkese sorun; katılımcılar telefonundan "Hazırım" der. Uygulaması açık olmayanları elle işaretleyebilirsiniz.'),
        field('Soru', rcLabel),
        button('Yoklama Başlat', async () => { await post('/rollcall', { label: rcLabel.value }); poll(); }),
        rc ? muted(`Son yoklama (${hhmm(rc.startedAt)}): ${n} / ${state.participants.length} hazır`) : null);
      return;
    }
    const ready = state.participants.filter((p) => rc.responses[p.id]);
    const missing = state.participants.filter((p) => !rc.responses[p.id]);
    const mark = (p, v) => async () => { await post('/rollcall/mark', { participantId: p.id, ready: v }); poll(); };
    rcBody.replaceChildren(
      h('div', { class: 'row' }, h('div', { class: 'big-num' }, `${ready.length} / ${state.participants.length}`), h('span', { class: 'pill' }, 'YOKLAMA AÇIK')),
      muted(`"${rc.label}" · ${hhmm(rc.startedAt)}`),
      h('div', { class: 'meter' }, h('div', { style: `width:${state.participants.length ? (ready.length / state.participants.length) * 100 : 0}%` })),
      missing.length ? h('b', { class: 'error' }, `Eksikler (${missing.length})`) : h('b', { class: 'ok' }, '✓ Herkes hazır'),
      // Grup / otobüs tanımlıysa eksikler gruba göre listelenir
      [...new Set(missing.map((p) => p.group || ''))].sort().map((g) => [
        missing.some((p) => p.group) ? h('div', { class: 'grouphead' }, `${g || 'Grupsuz'} · ${missing.filter((p) => (p.group || '') === g).length} eksik`) : null,
        missing.filter((p) => (p.group || '') === g).map((p) => h('div', { class: 'participant' }, h('span', { class: 'dot' + (p.active ? ' on' : '') }),
          h('div', { class: 'pname' }, h('b', {}, p.name + (p.room ? ` · oda ${p.room}` : '')), h('span', { class: 'muted' }, p.active ? 'Uygulaması açık, yanıt bekleniyor' : 'Uygulaması açık değil')),
          button('Hazır', mark(p, true), 'secondary small fit')))]),
      ready.length ? h('details', {}, h('summary', {}, `Hazır olanlar (${ready.length})`),
        ready.map((p) => h('div', { class: 'participant' }, h('span', { class: 'check' }, '✓'),
          h('div', { class: 'pname' }, h('b', {}, p.name), h('span', { class: 'muted' }, rc.responses[p.id].by === 'self' ? `Kendisi yanıtladı · ${hhmm(rc.responses[p.id].at)}` : 'Elle işaretlendi')),
          h('button', { class: 'link', onclick: mark(p, false) }, 'Geri al')))) : null,
      button('Yoklamayı Bitir', async () => { await post('/rollcall/end'); poll(); }, 'ghost'));
  };

  // ---- Sıradaki buluşma noktası ----
  const meetBox = h('div', { class: 'stack' });
  const depBox = h('div', {}); // kalkış geri sayımı (küçük); buluşma değişince yenilenir
  const renderMeeting = (editing) => {
    const m = tour.meeting;
    depBox.replaceChildren(...[DepartureCountdown(tour, { compact: true })].filter(Boolean));
    if (!editing) {
      meetBox.replaceChildren(
        m ? h('div', { class: 'stack', style: 'gap:4px' }, h('b', {}, `${m.time ? m.time + ' · ' : ''}${m.name}`), m.note ? muted(m.note) : null,
              muted(hasPos(m) ? '📍 Konumlu: turistler yol tarifi ve yürüyüş süresini görür' : 'Konum eklenmedi: turistler yalnızca adı görür'))
          : muted('Belirlenmedi. Serbest zaman verirken ya da gruptan ayrılanlar için bir buluşma noktası belirleyin.'),
        h('div', { class: 'grid2' },
          button(m ? 'Değiştir' : 'Buluşma Noktası Belirle', () => renderMeeting(true), 'secondary small'),
          m ? button('Kaldır', async () => { ({ tour } = await api(`/api/tours/${id}/meeting`, { ...T, method: 'PUT', body: { meeting: null } })); renderMeeting(); }, 'ghost small') : h('span')));
      return;
    }
    const draft = { location: m && hasPos(m) ? { name: m.name, lat: m.lat, lng: m.lng } : null };
    const name = h('input', { placeholder: 'ör. Kolezyum ana giriş kapısı', value: m?.name || '' });
    const time = h('input', { type: 'time', value: m?.time || '' });
    const note = h('input', { placeholder: 'Not (ör. bayraklı direğin altı)', value: m?.note || '' });
    const err = h('p', { class: 'error' });
    meetBox.replaceChildren(
      h('div', { class: 'grid2' }, field('Buluşma yeri', name), field('Saat', time)), note, LocationPicker(draft, 'Haritadaki yeri (yol tarifi için)'), err,
      h('div', { class: 'grid2' },
        button('Kaydet', async () => {
          err.textContent = '';
          if (!name.value.trim()) { err.textContent = 'Buluşma yerinin adını yazın.'; return; }
          ({ tour } = await api(`/api/tours/${id}/meeting`, { ...T, method: 'PUT', body: { meeting: { name: name.value, time: time.value, note: note.value, lat: draft.location?.lat, lng: draft.location?.lng } } }));
          renderMeeting();
        }, 'small'),
        button('Vazgeç', () => renderMeeting(), 'ghost small')));
  };

  // ---- Canlı konum paylaşımı ----
  const locBox = h('div', { class: 'stack' });
  const share = { watch: null, lastSent: 0, at: null, error: null };
  const stopShare = (tell = true) => {
    if (share.watch !== null) navigator.geolocation.clearWatch(share.watch);
    share.watch = null; share.at = null;
    if (tell) api(`/api/tours/${id}/guide-location`, { ...T, method: 'DELETE' }).catch(() => {});
  };
  const renderShare = () => {
    const on = share.watch !== null;
    locBox.replaceChildren(
      muted(on
        ? (share.at ? `🟢 Konumunuz turistlerle paylaşılıyor · son gönderim ${hhmm(share.at)}` : 'Konum alınıyor…')
        : 'Kapalı. Açtığınızda turistler konumunuzu haritada görür; istediğiniz an kapatabilirsiniz. Paylaşım bu sayfa açıkken sürer.'),
      share.error ? h('p', { class: 'error' }, share.error) : null,
      on ? button('Konum Paylaşımını Durdur', () => { stopShare(); renderShare(); }, 'ghost small')
         : button('📍 Konumumu Paylaş', () => {
             share.error = null;
             if (!navigator.geolocation || !window.isSecureContext) { share.error = 'Konum için güvenli bağlantı (https ya da localhost) gerekir.'; return renderShare(); }
             share.watch = navigator.geolocation.watchPosition((pos) => {
               if (Date.now() - share.lastSent < 8000) return;
               share.lastSent = Date.now();
               post('/guide-location', { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy })
                 .then(() => { share.at = new Date().toISOString(); renderShare(); }).catch(() => {});
             }, (e) => { stopShare(); share.error = e.code === 1 ? 'Konum izni verilmedi. Tarayıcı ayarlarından izin verin.' : 'Konum alınamadı.'; renderShare(); },
             { enableHighAccuracy: true, maximumAge: 5000 });
             renderShare();
           }, 'secondary small'));
  };
  onLeave(() => { if (share.watch !== null) stopShare(); });

  // ---- Duyurular ----
  const annText = h('textarea', { placeholder: 'ör. Akşam yemeği 19:30\'da otel restoranında. Yarın valizler 07:00\'de kapı önünde olsun.' });
  const annList = h('div', { class: 'stack' });
  const renderAnnouncements = () => annList.replaceChildren(tour.announcements.map((a) => {
    const joined = state.participants.filter((p) => p.joined);
    const unseen = joined.filter((p) => (p.annSeenAt || '') < a.at);
    return h('div', { class: 'review' }, h('p', {}, a.text),
      joined.length ? h('details', {}, h('summary', {}, `👁 ${joined.length - unseen.length} / ${joined.length} kişi gördü`),
        muted(unseen.length ? 'Henüz görmeyenler: ' + unseen.map((p) => p.name).join(', ') : 'Uygulamaya giren herkes gördü.')) : null,
      h('div', { class: 'row' }, muted(`${fmtDateTime(a.at)} ${hhmm(a.at)}`),
      h('button', { class: 'link danger', onclick: async () => { ({ tour } = await api(`/api/tours/${id}/announcements/${a.id}`, { ...T, method: 'DELETE' })); renderAnnouncements(); } }, 'Sil')));
  }));

  // ---- Akşam özeti (rehber denetimi): önizleme, "yarın için not", kapatma anahtarı, "Şimdi gönder" ----
  const sumState = { lines: [], sentAt: null, off: false };
  const sumLines = h('div', { class: 'stack', style: 'gap:4px' });
  const sumStatus = h('p', { class: 'muted' });
  const sumNote = h('textarea', { maxlength: '500', placeholder: 'ör. Yarın 07:00\'de kahvaltı, valizler kapıda olsun.' });
  const sumNoteBox = h('div', { class: 'stack' });
  const sumOff = h('input', { type: 'checkbox' });
  const sumSend = h('button', { class: 'btn small', type: 'button' }, 'Şimdi gönder');
  const sumErr = h('p', { class: 'error' });
  const dayAfter = (ds) => { const [y, m, d] = ds.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10); };
  const tomorrowDay = () => tour.days.find((d) => d.date && d.date === dayAfter(todayStr()));
  const renderSummary = () => {
    sumLines.replaceChildren(sumState.lines.length ? sumState.lines.map((l) => h('p', {}, l)) : muted('Bugün bu turun günü değil; gösterilecek özet yok.'));
    sumStatus.textContent = sumState.off ? 'Bu tur için akşam özeti kapalı.'
      : sumState.sentAt ? `Gönderildi ${hhmm(sumState.sentAt)}` : 'Turistlere bugün saat 20:00\'de otomatik gönderilir.';
    sumOff.checked = sumState.off;
    sumSend.disabled = sumState.off || Boolean(sumState.sentAt) || !sumState.lines.length;
    const tmr = tomorrowDay();
    sumNoteBox.hidden = !tmr;
    if (tmr && document.activeElement !== sumNote && sumNote.dataset.day !== tmr.id) { sumNote.value = tmr.prepNote || ''; sumNote.dataset.day = tmr.id; }
  };
  const refreshSummary = async () => {
    try { Object.assign(sumState, await api(`/api/tours/${id}/summary`, T)); renderSummary(); } catch {}
  };
  sumOff.addEventListener('change', async () => {
    sumErr.textContent = '';
    try { ({ tour } = await api(`/api/tours/${id}`, { ...T, method: 'PUT', body: { summaryOff: sumOff.checked } })); } catch (e) { sumErr.textContent = tx(e.message); }
    await refreshSummary();
  });
  sumSend.addEventListener('click', async () => {
    sumErr.textContent = '';
    sumSend.disabled = true;
    try { await post('/summary/send'); } catch (e) { sumErr.textContent = tx(e.message); }
    await refreshSummary();
  });
  const sumCard = h('div', { class: 'card sumcard' },
    h('h2', {}, '🌙 Akşam özeti'),
    muted('Her akşam 20:00\'de turistlere gider. Aşağıda Türkçe önizlemesi var; turistler kendi dillerinde görür.'),
    sumLines, sumStatus,
    sumNoteBox,
    h('label', { class: 'row', style: 'justify-content:flex-start;gap:8px' }, sumOff, h('span', {}, 'Bu tur için akşam özetini gönderme')),
    sumSend, sumErr);
  sumNoteBox.append(h('b', {}, 'Yarın için not'), muted('Özetin sonuna olduğu gibi eklenir (en fazla 500 karakter).'), sumNote,
    button('Notu kaydet', async () => {
      const tmr = tomorrowDay();
      if (!tmr) return;
      sumErr.textContent = '';
      try {
        // yalnız notu değiştiren uç: tarayıcıdaki (eski olabilecek) program kopyası sunucuya gönderilmez
        const r = await api(`/api/tours/${id}/days/${tmr.id}/prep-note`, { ...T, method: 'PUT', body: { text: sumNote.value } });
        tmr.prepNote = r.prepNote;
      } catch (e) { sumErr.textContent = tx(e.message); return; }
      sumNote.dataset.day = '';
      await refreshSummary();
    }, 'secondary small'));
  renderSummary();
  refreshSummary();

  // ---- Katılımcılar ----
  const pSummary = h('p', { class: 'muted' });
  const pList = h('div', { class: 'card' });
  const rateLine = h('div');
  let lastP = '', editing = null;
  const listening = () => new Set(guideLive.room ? [...guideLive.room.remoteParticipants.values()].map((p) => p.identity.replace('tourist-', '')) : []);
  const renderParticipants = () => {
    const participants = state.participants, ears = listening();
    const sig = JSON.stringify([participants, [...ears], state.rating, state.ratingOpen, editing]);
    if (sig === lastP) return;
    if (pList.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; // yazarken yenileme
    lastP = sig;
    const active = participants.filter((p) => p.active).length;
    tabLabels.people = `Kişiler (${participants.length})`;
    renderTabs();
    pSummary.textContent = participants.length ? `🟢 ${active} aktif · ⚪ ${participants.length - active} aktif değil` + (guideLive.room ? ` · 🎧 ${ears.size} dinliyor` : '') : '';
    rateLine.replaceChildren(state.rating.count
      ? card(h('div', { class: 'row' }, h('b', {}, 'Genel tur puanı'), h('span', { class: 'stars big' }, `★ ${state.rating.avg.toFixed(1)}`)), muted(`${state.rating.count} / ${participants.length} katılımcı değerlendirdi`),
          (state.ratingComments || []).length ? h('details', {}, h('summary', {}, `Yorumlar (${state.ratingComments.length}) — isimsiz gösterilir`),
            state.ratingComments.map((r) => h('div', { class: 'review' }, h('span', { class: 'stars' }, stars(r.rating)), h('p', {}, r.comment), muted(fmtDateTime(r.createdAt))))) : null)
      : state.ratingOpen ? muted('⭐ Tur değerlendirmesi katılımcılara açıldı; henüz puan veren yok.') : null);
    pList.replaceChildren(
      participants.length ? null : muted('Henüz kimse katılmadı. Kodu paylaşın ya da aşağıdan elle ekleyin.'),
      participants.map((p) => editing === p.id
        ? ParticipantEditor(p, { tourId: id, token: session.token, onSaved: () => { editing = null; lastP = ''; poll(); }, onCancel: () => { editing = null; lastP = ''; renderParticipants(); } })
        : h('div', { class: 'participant' },
        h('span', { class: 'dot' + (p.active ? ' on' : ''), title: p.active ? 'Aktif' : 'Aktif değil' }),
        h('div', { class: 'pname' }, h('b', {}, p.name),
          p.room || p.group ? h('span', { class: 'time' }, [p.group, p.room && 'Oda ' + p.room].filter(Boolean).join(' · ')) : null,
          p.note ? h('span', { class: 'muted' }, '🗒 ' + p.note) : null,
          h('span', { class: 'muted' }, !p.joined ? 'Elle eklendi · henüz uygulamaya girmedi' : p.active ? (ears.has(p.id) ? 'Aktif · 🎧 dinliyor' : 'Aktif') : 'Aktif değil'),
          p.request ? h('span', { class: 'reqtag' }, '📝 ' + p.request) : null,
          p.selfRequest ? h('span', { class: 'reqtag' }, '🙋 Turistin talebi: ' + p.selfRequest) : null,
          p.phone ? h('a', { href: telHref(p.phone), class: 'muted' }, '📞 ' + p.phone) : null,
          p.pin ? h('span', { class: 'muted' }, '🔑 Kişisel kod: ' + p.pin + ' · ', h('button', { class: 'link primary', style: 'padding:6px 4px;min-height:32px', onclick: async () => {
            if (!confirm(`${p.name} için yeni kişisel kod üretilsin mi? Eski kod geçersiz olur.`)) return;
            await api(`/api/tours/${id}/participants/${p.id}/pin`, { ...T, body: {} }); poll();
          } }, 'yenile')) : null),
        h('div', { class: 'pactions' },
          h('button', { class: 'link primary', onclick: () => { editing = p.id; lastP = ''; renderParticipants(); } }, 'Düzenle'),
          h('button', { class: 'link', onclick: async () => {
            if (!confirm(`${p.name} turdan çıkarılsın mı?`)) return;
            await api(`/api/tours/${id}/participants/${p.id}`, { ...T, method: 'DELETE' });
            poll();
          } }, 'Çıkar')))));
  };
  const first = h('input', { placeholder: 'Ad' });
  const last = h('input', { placeholder: 'Soyad' });
  const addErr = h('p', { class: 'error' });
  const addBtn = button('+ Katılımcı Ekle', async () => {
    addErr.textContent = '';
    try {
      await post('/participants', { firstName: first.value, lastName: last.value });
      first.value = last.value = '';
      poll();
    } catch (e) { addErr.textContent = e.message; }
  }, 'secondary small');
  last.addEventListener('keydown', (e) => e.key === 'Enter' && addBtn.click());

  // ---- Program ----
  let viewDay = currentDay(tour)?.id || 'overview';
  const dayTabs = h('div', { class: 'chips' });
  const program = h('div', { class: 'stack' });
  const fbState = { role: 'guide', open: new Set(), drafts: new Map() };
  const renderProgram = () => {
    const cur = currentDay(tour);
    dayTabs.replaceChildren(
      h('button', { class: 'chip' + (viewDay === 'overview' ? ' active' : ''), onclick: () => { viewDay = 'overview'; renderProgram(); } }, 'Genel'),
      tour.days.map((d) => h('button', { class: 'chip' + (viewDay === d.id ? ' active' : ''), onclick: () => { viewDay = d.id; renderProgram(); } },
        d.title + (d === cur ? ' • bugün' : ''))));
    const day = tour.days.find((d) => d.id === viewDay);
    if (!day) { program.replaceChildren(OverviewProgram(tour)); return; }
    program.replaceChildren(
      h('div', { class: 'row' },
        h('div', {}, h('b', {}, dayLabel(day)), day === cur ? h('span', { class: 'pill', style: 'margin-left:8px' }, 'BUGÜN') : null),
        day !== cur
          ? h('button', { class: 'link primary', onclick: async () => { ({ tour } = await post('/current-day', { dayId: day.id })); renderProgram(); } }, 'Bugün olarak göster')
          : tour.currentDayId
            ? h('button', { class: 'link', onclick: async () => { ({ tour } = await post('/current-day', { dayId: null })); renderProgram(); } }, 'Tarihe göre otomatik')
            : null),
      day.items.some((i) => i.time && !i.done) ? ShiftBox(day, post, (t2, moved) => { tour = t2; renderProgram(); renderAnnouncements(); alert(`${moved} aktivitenin saati güncellendi.`); }) : null,
      DayProgram(day, { ...fbState, fb, onDone: async (item, done) => { ({ tour } = await post(`/items/${item.id}/done`, { done })); renderProgram(); } }));
  };

  // ---- Kod & ayarlar ----
  const codeEl = h('div', { class: 'code' }, tour.code);
  const base = setup.publicUrl || API_BASE || location.origin;
  const joinUrl = () => `${base}/?kod=${tour.code}`;
  const qrImg = h('img', { src: srv('/api/qr?text=') + encodeURIComponent(joinUrl()), alt: 'Katılım QR kodu' });
  const urlInput = h('input', { value: joinUrl(), readonly: true });
  const reachNote = /localhost|127\.0\.0\.1/.test(base)
    ? h('p', { class: 'error' }, 'Bu bağlantı sadece bu bilgisayarda açılır. Telefonlar için baslat.command ile açılan paylaşım adresini kullanın.')
    : base.startsWith('https://')
      ? muted('🌍 Bu bağlantı internete açık: turistler her yerden telefonla katılabilir.')
      : muted('📶 Telefonlar bu bilgisayarla aynı Wi-Fi ağında olmalı.');

  // ---- Sekmeler: bölümler bir kez kurulur, yalnızca gizlenip gösterilir (yayın kesilmesin) ----
  const tabLabels = { live: 'Canlı', people: 'Kişiler', program: 'Program', extras: 'Ekstra', album: 'Albüm', share: 'Kod' };
  let tab = tour.participantCount === 0 ? 'share' : 'live';
  const tabs = h('div', { class: 'tabs' });
  const sections = {
    live: h('div', { class: 'stack' },
      depBox,
      BroadcastPanel(id, () => { lastP = ''; poll(); }),
      card(h('h2', {}, '🙋 Grup Yoklaması'), rcBody),
      card(h('h2', {}, '📌 Sıradaki Buluşma Noktası'), meetBox),
      card(h('h2', {}, '📍 Canlı Konumum'), locBox),
      card(h('h2', {}, '💬 Katılımcı Soruları'), gq.el),
      sumCard,
      card(h('h2', {}, '📣 Duyurular'), muted('Yazdığınız duyuru tüm katılımcıların "Günüm" ekranında görünür.'), annText,
        button('Duyuruyu Gönder', async () => {
          if (!annText.value.trim()) return;
          ({ tour } = await post('/announcements', { text: annText.value }));
          annText.value = '';
          renderAnnouncements();
        }, 'small'), annList)),
    people: h('div', { class: 'stack' }, rateLine, pSummary, pList, PrintMenu(() => ({ tour, participants: state.participants, brand: tour.brand })),
      card(h('b', {}, 'Elle katılımcı ekle'), muted('Eklediğiniz kişi aynı ad soyadla tur kodunu girdiğinde bu kayıtla eşleşir.'), h('div', { class: 'grid2' }, first, last), addErr, addBtn),
      BulkAddBox({ tourId: id, token: session.token, onDone: () => poll() })),
    program: h('div', { class: 'stack' },
      h('div', { class: 'row' }, h('h2', {}, 'Program'), h('button', { class: 'link primary', onclick: () => show(TourFormView, tour) }, '✎ Turu düzenle')),
      tour.meetingPoint ? muted('📌 İlk buluşma: ' + tour.meetingPoint) : null, dayTabs, program),
    extras: h('div', { class: 'stack' }, h('h2', {}, '🎟️ Ekstra turlar'),
      muted('Programa dahil olmayan, isteğe bağlı turlar. Kimlerin katılacağını önceden görürsünüz.'), ExtrasManager(id, session.token)),
    // Ortak albüm: sekme açılınca yüklenir (önizlemeler yetkiyle indirilir, blob: adresleri ekrandan çıkınca bırakılır)
    album: AlbumSection(tour, { role: 'guide', token: session.token, onTour: (t2) => { tour.albumOpen = t2.albumOpen; } }),
    share: h('div', { class: 'stack' },
      card(h('p', { class: 'muted', style: 'text-align:center' }, 'Turistlere verilecek katılım kodu'), codeEl,
        h('div', { class: 'qr' }, qrImg),
        h('p', { class: 'muted', style: 'text-align:center' }, 'Telefon kamerasıyla okutunca doğrudan katılım ekranı açılır'),
        h('div', { class: 'copy' }, urlInput, h('button', { class: 'btn secondary', onclick: async (e) => {
          try { await navigator.clipboard.writeText(urlInput.value); e.target.textContent = 'Kopyalandı'; } catch { urlInput.select(); }
        } }, 'Kopyala')),
        reachNote,
        button('Yeni Kod Üret', async () => {
          if (!confirm('Eski kod geçersiz olacak. Devam edilsin mi?')) return;
          ({ tour } = await post('/regenerate-code'));
          codeEl.textContent = tour.code;
          qrImg.src = srv('/api/qr?text=') + encodeURIComponent(joinUrl());
          urlInput.value = joinUrl();
        }, 'ghost small')),
      AssistantsBox(() => tour, session.token, isOwner && !tour.agencyId, (t2) => { tour = t2; }),
      button('⧉ Bu turu yeni tarihlerle kopyala', () => show(CopyTourView, tour), 'secondary'),
      tour.agencyId ? muted('Bu tur acenteye ait olduğu için yalnızca acente silebilir.') : button('Turu Sil', async () => {
        if (!confirm('Bu tur ve tüm katılımcıları silinecek. Emin misiniz?')) return;
        await api(`/api/tours/${id}`, { ...T, method: 'DELETE' });
        show(GuideToursView);
      }, 'ghost')),
  };
  function renderTabs() {
    tabs.replaceChildren(...Object.entries(tabLabels).map(([k, l]) =>
      h('button', { class: 'tab' + (tab === k ? ' active' : ''), onclick: () => { tab = k; renderTabs(); } }, l)));
    for (const [k, el] of Object.entries(sections)) el.hidden = k !== tab;
    if (tab === 'album') sections.album.refresh();
  }

  let lastAnnSig = '', sumN = 0;
  async function poll() {
    if (sumN++ % 5 === 4 && sumSend !== document.activeElement) refreshSummary();
    try {
      state = await api(`/api/tours/${id}/guide-state`, T);
      renderAlerts(); renderRollCall(); renderParticipants();
      const openQ = gq.update(state.questions || []);
      const annSig = JSON.stringify([state.announcements, state.participants.map((p) => p.annSeenAt)]);
      if (annSig !== lastAnnSig && !annList.querySelector('details[open]')) { lastAnnSig = annSig; tour.announcements = state.announcements || tour.announcements; renderAnnouncements(); }
      if (openQ !== undefined) { tabLabels.live = openQ ? `Canlı (${openQ})` : 'Canlı'; renderTabs(); }
    } catch {}
  }
  let n = 0;
  const timer = setInterval(async () => {
    poll();
    if (++n % 3) return;
    try {
      const r = await api(`/api/tours/${id}/feedback`, T);
      if (JSON.stringify(r.feedback) !== JSON.stringify(fb)) { fb = r.feedback; renderProgram(); }
    } catch {}
  }, 4000);
  onLeave(() => clearInterval(timer));

  renderTabs(); renderProgram(); renderMeeting(); renderShare(); renderAnnouncements(); renderRollCall();
  box.replaceChildren(h('h1', {}, tour.title), tour.agencyName ? h('span', { class: 'time' }, '🏢 ' + tour.agencyName) : null, tour.description ? muted(tour.description) : null, alertsBox, tabs, Object.values(sections));
  poll();
}

// ================= Turist =================
function TourEndedView(message) {
  $app.append(topbar('Turum'), card(h('h2', {}, 'Tur sona erdi'), muted(message || ''), h('button', { class: 'btn', onclick: home }, 'Ana sayfa')), LangToggle());
}

function JoinView(prefill = '') {
  const code = h('input', { class: 'code-input', maxlength: '6', placeholder: 'ABC123', value: prefill.toUpperCase(), autocomplete: 'off' });
  const first = h('input', { placeholder: 'Adınız', autocomplete: 'given-name', value: traveler?.firstName || '' });
  const last = h('input', { placeholder: 'Soyadınız', autocomplete: 'family-name', value: traveler?.lastName || '' });
  const err = h('p', { class: 'error' });
  code.addEventListener('input', () => (code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
  const consent = ConsentBox('Ad soyadımın, tur sırasında paylaşmayı seçtiğim konumun ve yazdığım taleplerin');
  const pin = h('input', { placeholder: '4 haneli kişisel kod', inputmode: 'numeric', maxlength: '4', autocomplete: 'off' });
  const pinBox = h('div', { hidden: true }, field('Kişisel kodunuz', pin), muted('Bu ad soyadla tura daha önce girilmiş. İlk girişte size verilen 4 haneli kodu yazın; bilmiyorsanız rehberiniz katılımcı listesinden söyleyebilir.'));
  const submit = button('Katıl', async () => {
    err.textContent = '';
    if (!consent.checked) { err.textContent = tx('Devam etmek için onay kutusunu işaretleyin.'); return; }
    try {
      const r = await api('/api/join', { body: { code: code.value, firstName: first.value, lastName: last.value, travelerToken: traveler?.token, consent: true, pin: pinBox.hidden ? undefined : pin.value } });
      tLeave();
      setSession({ role: 'tourist', token: r.token, name: r.participant.name, tourId: r.tour.id });
      show(TouristTourView);
    } catch (e) {
      if (e.code === 'pin_required') { const first = pinBox.hidden; pinBox.hidden = false; pin.focus(); if (first) return; }
      err.textContent = e.message;
    }
  }, 'big');
  last.addEventListener('keydown', (e) => e.key === 'Enter' && submit.click());
  pin.addEventListener('keydown', (e) => e.key === 'Enter' && submit.click());
  $app.append(
    topbar('Tura Katıl', { back: home }),
    h('h1', {}, 'Tura Katıl'),
    muted('Rehberinizin verdiği 6 haneli kodu ve ad soyadınızı girin.'),
    field('Tur kodu', code), h('div', { class: 'grid2' }, field('Ad', first), field('Soyad', last)), pinBox, consent.node, err, submit,
    traveler ? muted(`🧭 ${traveler.email} hesabıyla katılıyorsunuz; bu tur pasaportunuza işlenecek.`) : null,
    LangToggle()
  );
  setTimeout(() => (prefill ? first : code).focus(), 50);
}

// ---- Turist dinleme ----
const tLive = { room: null, connecting: false, auto: true, speaking: false, blocked: false, error: null, volume: 1, quality: '', reconnecting: false, retryAt: 0, rerender: () => {} };
const QUALITY = { excellent: ['📶 Bağlantı çok iyi', 'ok'], good: ['📶 Bağlantı iyi', 'ok'], poor: ['⚠️ Bağlantı zayıf — ses kesilebilir', 'error'], lost: ['⚠️ Bağlantı koptu', 'error'] };

// Kilit ekranı / denetim merkezi: dinleme sürerken "Canlı anlatım" kartı ve duraklat/oynat düğmeleri (Media Session)
const NARRATION_ICON = '/icon-512.png';
function setNarrationSession(info, onPause, onPlay) {
  const ms = navigator.mediaSession;
  if (!ms || typeof MediaMetadata === 'undefined') return;
  try {
    ms.metadata = new MediaMetadata({
      title: tx('Canlı anlatım'), artist: info?.guide || '', album: info?.tour || '',
      artwork: [{ src: NARRATION_ICON, sizes: '512x512', type: 'image/png' }],
    });
    ms.playbackState = 'playing';
    ms.setActionHandler('pause', onPause);
    ms.setActionHandler('play', onPlay);
  } catch {}
}
function clearNarrationSession({ unregister = false } = {}) {
  const ms = navigator.mediaSession;
  if (!ms) return;
  try { ms.metadata = null; ms.playbackState = 'none'; } catch {}
  if (unregister) for (const act of ['pause', 'play']) { try { ms.setActionHandler(act, null); } catch {} }
}

// keepSession: kilit ekranından "duraklat" ile ayrılırken kart kalır (playbackState 'paused'), "oynat" yeniden katılır
function tLeave({ keepSession = false } = {}) {
  if (keepSession) { try { if (navigator.mediaSession?.metadata) navigator.mediaSession.playbackState = 'paused'; } catch {} }
  else clearNarrationSession();
  tLive.gen = (tLive.gen || 0) + 1; // süren bağlanma denemesi varsa iptal edilir
  const r = tLive.room;
  tLive.room = null;
  r?.disconnect();
  $sink.replaceChildren();
  tLive.speaking = false;
  tLive.blocked = false;
  tLive.reconnecting = false;
  tLive.quality = '';
}

async function tJoin(tourId) {
  if (tLive.room || tLive.connecting) return;
  tLive.connecting = true;
  tLive.error = null;
  tLive.rerender();
  const g = tLive.gen || 0;
  try {
    const { url, token } = await api(`/api/tours/${tourId}/live/token`, { method: 'POST', token: session.token });
    if (g !== (tLive.gen || 0)) return; // beklerken "Ayrıl" denildi
    const room = new LK.Room({ adaptiveStream: true });
    const rr = () => tLive.rerender();
    room
      .on(LK.RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== 'audio') return;
        const el = track.attach();
        el.setAttribute('playsinline', '');
        el.volume = tLive.volume;
        $sink.append(el);
      })
      .on(LK.RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((e) => e.remove()))
      .on(LK.RoomEvent.ActiveSpeakersChanged, (sp) => { tLive.speaking = sp.length > 0; rr(); })
      .on(LK.RoomEvent.AudioPlaybackStatusChanged, () => { tLive.blocked = !room.canPlaybackAudio; rr(); })
      .on(LK.RoomEvent.ParticipantConnected, rr)
      .on(LK.RoomEvent.ParticipantDisconnected, rr)
      // Kısa kesintilerde LiveKit kendisi yeniden bağlanır; tamamen koparsa aşağıda update() yeniden dener
      .on(LK.RoomEvent.Reconnecting, () => { tLive.reconnecting = true; rr(); })
      .on(LK.RoomEvent.Reconnected, () => { tLive.reconnecting = false; rr(); })
      .on(LK.RoomEvent.ConnectionQualityChanged, (q, p) => { if (p.isLocal) { tLive.quality = q; rr(); } })
      .on(LK.RoomEvent.Disconnected, () => { if (tLive.room === room) { tLeave(); tLive.retryAt = Date.now() + 3000; rr(); } });
    await room.connect(url, token);
    if (g !== (tLive.gen || 0)) { room.disconnect(); return; }
    tLive.room = room;
    try { await room.startAudio(); } catch {}
    tLive.blocked = !room.canPlaybackAudio;
    setNarrationSession(tLive.info?.(), () => {
      tLive.auto = false;
      // Tur ekranı kapandıktan sonra (çalan yayın açık kalmıştı) duraklatılırsa kart bırakılmaz
      if (!tLive.viewOn) { tLeave(); clearNarrationSession({ unregister: true }); return; }
      tLeave({ keepSession: true }); tLive.rerender();
    }, () => { if (!tLive.viewOn) return; tLive.auto = true; tJoin(tourId); });
  } catch (e) {
    tLive.error = e.message;
    tLive.retryAt = Date.now() + 6000; // otomatik bağlanma açıksa birazdan yeniden denenir
  } finally {
    tLive.connecting = false;
    tLive.rerender();
  }
}

function ListenerPanel(tourId, info) {
  const el = h('div', { class: 'card' });
  let live = false, lastSig = '';
  const guideHere = () => !!tLive.room && [...tLive.room.remoteParticipants.values()].some((p) => p.identity.startsWith('guide-'));

  // Ekran kilitliyken ses: uygulamada sürer; iPhone/iPad tarayıcısında durabilir; diğer tarayıcılarda not yok
  const lockNote = NATIVE ? 'Ekranı kilitleyebilirsiniz, anlatım sürer'
    : /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'Ekran kilitlenince ses durabilir; ekranı açık tutun' : '';

  const render = () => {
    const on = !!tLive.room;
    if (tLive.room) { const q = tLive.room.localParticipant.connectionQuality; if (q && q !== 'unknown') tLive.quality = q; }
    const sig = JSON.stringify([live, on, tLive.connecting, tLive.speaking, tLive.blocked, tLive.error, tLive.auto, guideHere(), tLive.quality, tLive.reconnecting]);
    if (sig === lastSig) return;
    lastSig = sig;
    el.className = 'card' + (live ? ' live' : '');
    const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: tLive.volume, oninput: (e) => {
      tLive.volume = Number(e.target.value);
      $sink.querySelectorAll('audio').forEach((a) => (a.volume = tLive.volume));
    } });
    const auto = h('input', { type: 'checkbox', checked: tLive.auto, onchange: (e) => { tLive.auto = e.target.checked; render(); } });
    el.replaceChildren(
      h('div', { class: 'row' }, h('h2', {}, '🎧 Rehber Anlatımı'), live ? h('span', { class: 'badge' }, '● CANLI') : null),
      !live ? muted('Rehberiniz şu anda yayın yapmıyor. Yayın başladığında burada görünecek.') : null,
      live && !on ? muted('Rehberiniz yayında. Kulaklığınızı takıp dinlemeye başlayın.') : null,
      live && !on ? button(tLive.connecting ? 'Bağlanıyor…' : '▶ Dinlemeye Başla', () => { tLive.auto = true; return tJoin(tourId); }, 'big') : null,
      on && tLive.blocked ? button('🔊 Sesi Aç', async () => { await tLive.room.startAudio(); tLive.blocked = !tLive.room.canPlaybackAudio; render(); }, 'big') : null,
      on && tLive.reconnecting ? h('p', { class: 'error', style: 'font-weight:700' }, '🔄 Bağlantı kesildi, yeniden bağlanılıyor…') : null,
      on && !tLive.reconnecting && QUALITY[tLive.quality] ? h('p', { class: QUALITY[tLive.quality][1] }, QUALITY[tLive.quality][0]) : null,
      on && !tLive.blocked && !tLive.reconnecting
        ? h('p', { style: 'font-weight:700;font-size:17px' },
            !guideHere() ? '⏳ Rehberin bağlanması bekleniyor…' : tLive.speaking ? '🔊 Rehberiniz konuşuyor…' : '🔈 Bağlısınız, rehber şu an sessiz')
        : null,
      on ? field('Ses seviyesi', vol) : null,
      on && lockNote ? h('p', { class: 'muted', id: 'ses-notu' }, lockNote) : null,
      on ? button('Dinlemeyi Durdur', () => { tLive.auto = false; tLeave(); render(); }, 'secondary') : null,
      h('label', { class: 'toggle' }, 'Yayın başlayınca otomatik bağlan', auto),
      tLive.error ? h('p', { class: 'error' }, tLive.error + (live && tLive.auto ? ' Yeniden deneniyor…' : '')) : null
    );
  };
  tLive.rerender = render;
  tLive.info = info;
  // viewOn: tur ekranı açık mı. Kapanınca play işleyicisi etkisizleşir; duraklatılmış kart yalnızca başka bir ekrana
  // geçilirse (show) kalkar, aynı ekranın yeniden çizilmesinde (dil değişimi) kart ve işleyiciler olduğu gibi kalır.
  tLive.viewOn = true;
  onLeave(() => { tLive.viewOn = false; });

  return {
    el,
    update(isLive) {
      live = isLive;
      if (live && tLive.auto && !tLive.room && !tLive.connecting && Date.now() >= tLive.retryAt) tJoin(tourId);
      if (!live && tLive.room) tLeave();
      if (!live) { tLive.error = null; if (!tLive.room) clearNarrationSession(); } // yayın bitti: duraklatılmış kart da kalkar
      render();
    },
  };
}

/** Acil durum bilgileri — internet yokken de (son kaydedilen hâliyle) görünür */
function EmergencyCard(tour) {
  const i = tour.info || {};
  const line = (icon, label, value, href) => value ? h('div', { class: 'inforow' }, h('span', { class: 'muted' }, `${icon} ${label}`), href ? h('a', { href }, value) : h('b', {}, value)) : null;
  return h('details', { class: 'card' }, h('summary', {}, '🚑 Acil durum bilgileri (internetsiz de açılır)'),
    h('div', { class: 'stack', style: 'margin-top:12px;gap:8px' },
      line('🧑‍✈️', 'Rehber', tour.guideName), line('📞', 'Rehber telefonu', i.guidePhone, i.guidePhone && telHref(i.guidePhone)),
      line('🏨', 'Otel', i.hotelName), line('📍', 'Otel adresi', i.hotelAddress, i.hotelAddress && 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${i.hotelName} ${i.hotelAddress}`)),
      line('☎️', 'Otel telefonu', i.hotelPhone, i.hotelPhone && telHref(i.hotelPhone)),
      tour.meeting ? line('📌', 'Buluşma noktası', `${tour.meeting.time ? tour.meeting.time + ' · ' : ''}${tour.meeting.name}`, hasPos(tour.meeting) && dirUrl(tour.meeting)) : null,
      i.emergency ? h('div', {}, h('span', { class: 'muted' }, '🚨 Yerel acil numaralar'), h('p', { style: 'white-space:pre-line;font-weight:700' }, i.emergency)) : null,
      !i.guidePhone && !i.hotelName && !i.emergency ? muted('Rehberiniz henüz acil durum bilgisi eklemedi.') : null));
}

// Turun son bilinen dilleri (bellekte): yeniden çizimde önbelleğe (localStorage) bağlı kalınmaz; önbellek yazılamazsa
// (depolama dolu / kısıtlı) dil her yüklemede "değişti" sayılıp ekran sonsuz döngüde yeniden çizilmesin
let touristLangs = { tid: null, list: null };
// ================= İnternetsiz tur paketi =================
// Tur bilgisi ve hava durumu localStorage'da; aktivite görselleri ve bakılan harita parçaları servis çalışanının
// önbelleğinde (sw.js: tr-images, tr-tiles). iPhone uygulamasında servis çalışanı yok: orada durum "kısmen" der.
const swActive = () => !NATIVE && 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);
/** İnternetsiz kullanım durumu: ready = görseller ve harita da saklanıyor; at = son eşitleme saati (SS:DD) */
function offlineStatus(syncedAt) {
  return { ready: swActive(), at: syncedAt ? hhmm(syncedAt) : '' };
}
/** Turun aktivite görsellerini servis çalışanına önbelleğe aldırır (yalnızca https, en fazla 60) */
let precached = '';
function precacheImages(tour) {
  if (NATIVE || !('serviceWorker' in navigator)) return;
  const urls = [...new Set(tour.days.flatMap((d) => d.items.map((i) => i.imageUrl)).filter((u) => typeof u === 'string' && /^https:\/\//.test(u)))].slice(0, 60);
  const key = tour.id + '|' + urls.join(' ');
  if (!urls.length || key === precached) return;
  precached = key;
  navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: 'precache-images', urls })).catch(() => { precached = ''; });
}

async function TouristTourView() {
  const gen = viewGen;
  const tid = session.tourId, T = { token: session.token };
  // Duyuru kartı: turistin dilinde çeviri varsa onu göster; "Orijinali göster" ile metne dön
  const annOrig = new Set();
  const annItem = (a) => {
    const t = a.tr_?.[trLang()];
    const translated = Boolean(t) && t !== a.text;
    const p = h('p', {}, translated && !annOrig.has(a.id) ? t : a.text);
    const toggle = translated ? h('button', { class: 'link', onclick: () => {
      if (annOrig.has(a.id)) annOrig.delete(a.id); else annOrig.add(a.id);
      const showOrig = annOrig.has(a.id);
      p.textContent = showOrig ? a.text : t;
      toggle.textContent = tx(showOrig ? 'Çeviriyi göster' : 'Orijinali göster');
    } }, annOrig.has(a.id) ? 'Çeviriyi göster' : 'Orijinali göster') : null;
    return h('div', { class: 'review' }, p, toggle, muted(`${fmtDate(a.at.slice(0, 10))} ${hhmm(a.at)}`));
  };
  // Ekran çizilmeden önce turun dilleri: dil seçici yalnızca bunları sunar (ilk çizimde son kaydedilen tur bilgisinden)
  let langs = touristLangs.tid === tid ? touristLangs.list : null;
  if (!langs) try { langs = JSON.parse(localStorage.getItem('tr-tour-' + tid))?.t?.tour?.languages; } catch {}
  allowedLangs(langs);
  const leaveBtn = h('button', { class: 'link', onclick: () => {
    if (!confirm(tx('Turdan ayrılmak istiyor musunuz? Tekrar katılmak için kod gerekecek.'))) return;
    tLeave(); setSession(null); home();
  } }, 'Ayrıl');
  // Turdan ayrıl ve bu turdaki kişisel verileri sil (yorumlar isimsiz olarak kalır)
  const leaveBox = () => h('details', { class: 'dangerbox' }, h('summary', {}, 'Turdan ayrıl ve verilerimi sil'),
    muted('Adınız, telefonunuz, özel talebiniz, sorularınız ve albüme yüklediğiniz fotoğraflar bu turdan silinir. Yazdığınız yorum ve puanlar isimsiz olarak kalır. Bu işlem geri alınamaz.'),
    button('Verilerimi Sil ve Ayrıl', async () => {
      if (!confirm(tx('Bu turdaki kişisel verileriniz silinecek. Emin misiniz?'))) return;
      try { await api(`/api/tours/${tid}/me`, { ...T, method: 'DELETE' }); tLeave(); setSession(null); home(); } catch (e) { alert(e.message); }
    }, 'danger small'));
  const header = h('div', { class: 'stack', style: 'gap:4px' }, spinner());
  const offlineBar = h('div', { class: 'offline', hidden: true }, '📴 İnternet bağlantısı yok — son kaydedilen bilgiler gösteriliyor');
  const listener = ListenerPanel(tid, () => ({ guide: tour?.guideName, tour: tour?.title }));
  let tab = 'today';
  const tabs = h('div', { class: 'tabs' });
  const content = h('div', { class: 'stack' });
  const depWatch = DepartureWatcher(() => tour);
  $app.append(topbar('Turum', { right: leaveBtn }), offlineBar, depWatch.el, header, listener.el, tabs, content);

  let tour = null, fb = {}, myRating = null, me = { firstName: session.name.split(' ')[0] }, myAlert = null;
  let lastSig = '', locPromise = null, weatherCache = null, placesCache = null;
  let extras = [], pollN = 0, syncedAt = null;
  // "📥 İnternetsiz kullanıma hazır · SS:DD": ekran baştan çizilmeden, her eşitlemede yerinde güncellenir
  const offlineLine = h('div', { class: 'offlinestatus muted' });
  const updateOfflineLine = () => {
    const st = offlineStatus(syncedAt);
    offlineLine.textContent = tx([st.ready ? '📥 İnternetsiz kullanıma hazır' : '📥 İnternetsiz kullanıma kısmen hazır', st.at].filter(Boolean).join(' · '));
  };
  if (!NATIVE && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', updateOfflineLine);
    onLeave(() => navigator.serviceWorker.removeEventListener('controllerchange', updateOfflineLine));
  }
  let daySummary = null; // { lines, sentAt } — sunucudan, turistin dilinde hazır gelir
  let summaryLang = '';
  const loadSummary = async () => {
    summaryLang = trLang();
    try { const r = await api(`/api/tours/${tid}/summary?lang=${encodeURIComponent(trLang())}`, T); daySummary = r.sentAt && r.lines.length ? { lines: r.lines, sentAt: r.sentAt } : null; } catch {}
  };
  const loadExtras = async () => { try { ({ extras } = await api(`/api/tours/${tid}/extras`, T)); } catch {} };
  const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const cacheSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // Sunucuda hazır hava durumu: girişte hemen gelir, 5 dakikada bir arka planda tazelenir
  let serverWeather = cacheGet('tr-weather-' + tid);
  const loadWeather = async () => {
    try {
      serverWeather = await api(`/api/tours/${tid}/weather`, T);
      cacheSet('tr-weather-' + tid, serverWeather);
      if ((tab === 'weather' || tab === 'today') && tour) { lastSig = ''; renderContent(); }
    } catch {}
  };
  loadWeather();
  const wTimer = setInterval(loadWeather, 5 * 60000);
  onLeave(() => clearInterval(wTimer));

  // Kendi konumum: mesafe ve yürüyüş süresi için (yalnızca izin verildiyse)
  let myLoc = null, locAllowed = false, shareLost = false;
  const refreshMyLoc = async () => {
    const c = await getLocation(null);
    if (c) { myLoc = c; locAllowed = true; if (tab === 'today' && tour) { lastSig = ''; renderContent(); } }
    if (c && shareLost && myAlert) api(`/api/tours/${tid}/lost`, { ...T, body: { lat: c.lat, lng: c.lng } }).catch(() => {});
    return c;
  };
  try { navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') refreshMyLoc(); }).catch(() => {}); } catch {}
  const locTimer = setInterval(() => { if (locAllowed) refreshMyLoc(); }, 30000);
  onLeave(() => clearInterval(locTimer));

  const map = MiniMap(), dayMap = MiniMap();
  const installHint = InstallHint();
  const pushCard = PushCard('tourist', () => tid);
  let myQuestions = [], seenPosted = '';
  const aiMsgs = [];
  const fbState = { role: 'tourist', open: new Set(), drafts: new Map() };
  let lostOpen = false, emOpen = false, reqOpen = false, seenRollCall = null, seenAnn = cacheGet('tr-ann-' + tid) || '';

  const fallbackLoc = () => {
    const withLoc = (d) => d?.items.find((x) => x.lat !== null && x.lng !== null);
    const s = withLoc(currentDay(tour)) || tour.days.map(withLoc).find(Boolean);
    return s ? { lat: s.lat, lng: s.lng } : null;
  };
  const location$ = (force) => {
    if (force || !locPromise) { locPromise = getLocation(fallbackLoc()); weatherCache = placesCache = null; }
    return locPromise;
  };
  const locLabel = (c) => (c.source === 'device' ? '📍 Bulunduğunuz konum' : '📍 Tur programındaki konum (cihaz konumu alınamadı)');
  const noLoc = () => card(h('p', { class: 'error' }, 'Konum alınamadı. Tarayıcıya konum izni verin.'),
    button('Tekrar dene', () => { location$(true); renderContent(); }, 'secondary'));

  // "📷 Albüm" sekmesi yalnızca rehber ortak albümü açtıysa görünür
  let albumEl = null, albumShown = false;
  const renderTabs = () => tabs.replaceChildren(...[['today', 'Günüm'], ['overview', 'Program'], ['weather', 'Hava'], ['nearby', 'Çevre'], tour?.albumOpen ? ['album', '📷 Albüm'] : null, ['passport', 'Pasaport']].filter(Boolean).map(([k, l]) =>
    h('button', { class: 'tab' + (tab === k ? ' active' : ''), onclick: () => { tab = k; renderTabs(); renderContent(); } }, l)));

  // Bana uzaklık + yaklaşık yürüyüş süresi
  const distLine = (p) => {
    if (!hasPos(p)) return null;
    if (!myLoc) return h('button', { class: 'link primary', onclick: async () => { if (!(await refreshMyLoc())) alert(tx('Konum alınamadı. Tarayıcıya konum izni verin.')); } }, '📍 Bana uzaklığını ve yürüyüş süresini göster');
    const km = distanceKm(myLoc, p);
    return h('p', { class: 'distline' }, `🚶 ${fmtDist(km)} · yürüyerek yaklaşık ${walkMin(km)} dk`);
  };

  /** Günüm: o güne dair her şey tek ekranda */
  function TodayScreen() {
    const day = currentDay(tour);
    const hr = tzNow().hour;
    const greet = hr < 5 ? 'İyi geceler' : hr < 12 ? 'Günaydın' : hr < 18 ? 'İyi günler' : 'İyi akşamlar';
    const isToday = day && (!day.date || day.date === todayStr());
    // Bugünün hava özeti
    let wLine = null;
    const wk = day && serverWeather?.days.find((x) => x.dayId === day.id)?.key;
    const wd = wk && serverWeather.locations[wk];
    if (wd) {
      const i = day.date ? wd.daily.time.indexOf(day.date) : 0;
      if (i >= 0) wLine = `${wx(wd.daily.weather_code[i])[1]} ${wx(wd.daily.weather_code[i])[0]} · ${Math.round(wd.daily.temperature_2m_max[i])}° / ${Math.round(wd.daily.temperature_2m_min[i])}° · 💧%${wd.daily.precipitation_probability_max[i] ?? 0}`;
    }
    // Sıradaki aktivite
    const next = day?.items.find((i) => !i.done);
    let nextWhen = '';
    if (next?.time && day.date === todayStr()) {
      const [H, M] = next.time.split(':').map(Number);
      const diff = H * 60 + M - tzNow().minutes;
      nextWhen = diff > 90 ? `${Math.floor(diff / 60)} sa ${diff % 60} dk sonra` : diff > 0 ? `${diff} dk sonra` : diff > -30 ? 'şimdi' : '';
    }
    const doneCount = day ? day.items.filter((i) => i.done).length : 0;
    const dayPts = (day?.items || []).filter(hasPos).map((i, n) => ({ lat: i.lat, lng: i.lng, emoji: String(n + 1), label: (i.time ? i.time + ' · ' : '') + i.title }));
    dayMap.update(dayPts, { line: true });
    const rc = tour.rollCall, m = tour.meeting, g = tour.guideLocation, phone = tour.info?.guidePhone;
    map.update([
      hasPos(g) ? { ...g, emoji: '🧑‍✈️', label: 'Rehber' } : null,
      hasPos(m) ? { lat: m.lat, lng: m.lng, emoji: '📌', label: m.name } : null,
      myLoc ? { ...myLoc, emoji: '🔵', label: 'Siz' } : null,
    ].filter(Boolean));

    const dep = DepartureCountdown(tour, { band: false });
    return [
      h('div', { class: 'hello' },
        h('div', { class: 'hello1' }, `${greet}, ${me.firstName} 👋`),
        day ? h('div', { class: 'hello2' }, dayLabel(day) + (day.location ? ' · ' + (day.location.city || day.location.name) : '')) : null,
        day?.summary ? h('div', { class: 'hello3' }, day.summary) : null,
        wLine ? h('div', { class: 'hello3' }, wLine) : null,
        day?.items.length ? h('div', { class: 'hello3' }, `${day.items.length} aktivite · ${doneCount} tamamlandı`) : null),
      daySummary ? h('div', { class: 'card sumtourist' }, h('h2', {}, '🌙 Gün özeti'),
        daySummary.lines.map((l) => h('p', {}, document.createTextNode(l)))) : null, // satırlar sunucuda turistin dilinde yazılır: çeviri sözlüğünden geçmesin
      offlineLine,
      installHint,
      dep,
      memoryCardDue(tour) ? MemoryCard(tour) : null,

      rc ? h('div', { class: 'card rollcard' },
        h('h2', {}, '🙋 Yoklama: ' + rc.label),
        rc.mine ? h('p', { class: 'ok', style: 'font-size:16px;font-weight:700' }, '✓ Yanıtınız rehberinize iletildi')
                : button('✓ Hazırım / Buradayım', async () => { await api(`/api/tours/${tid}/rollcall/respond`, { ...T, body: {} }); lastSig = ''; await load(); }, 'big')) : null,

      myAlert ? h('div', { class: 'card alertcard' },
        h('h2', {}, '🆘 Rehberinize haber verildi'),
        muted(myAlert.seenAt ? '✓ Rehberiniz bildiriminizi gördü. Bulunduğunuz yerde kalın ya da buluşma noktasına gidin.' : 'Rehberinizin görmesi bekleniyor. Aşağıdaki buluşma noktasına gidebilir ya da rehberi arayabilirsiniz.'),
        shareLost ? muted('📍 Konumunuz rehberinizle paylaşılıyor.') : null,
        button('Grubu buldum', async () => { shareLost = false; await api(`/api/tours/${tid}/lost/cancel`, { ...T, body: {} }); lastSig = ''; await load(); }, 'secondary')) : null,

      tour.announcements.length ? h('div', { class: 'card' }, h('h2', {}, '📣 Rehberinizden'),
        tour.announcements.slice(0, 2).map(annItem),
        tour.announcements.length > 2 ? h('details', {}, h('summary', {}, `Önceki duyurular (${tour.announcements.length - 2})`),
          tour.announcements.slice(2).map(annItem)) : null) : null,

      next ? h('div', { class: 'card nextcard' },
        h('div', { class: 'row' }, h('span', { class: 'time' }, 'SIRADAKİ'), nextWhen && isToday ? h('span', { class: 'pill' }, nextWhen) : null),
        h('h2', {}, `${(TYPES[next.type] || TYPES.activity)[0]} ${next.time ? next.time + ' · ' : ''}${next.title}`),
        next.description ? h('p', { class: 'muted clamp' }, next.description) : null,
        hasPos(next) ? h('a', { href: dirUrl(next), target: '_blank', rel: 'noopener' }, '🧭 Yol tarifi') : null)
        : day?.items.length ? card(h('b', { class: 'ok' }, '✓ Bugünün programı tamamlandı')) : null,

      h('div', { class: 'card' },
        h('h2', {}, '📌 Buluşma Noktası'),
        m ? h('div', { class: 'stack', style: 'gap:6px' },
              h('div', { class: 'meetname' }, `${m.time ? m.time + ' · ' : ''}${m.name}`), m.note ? muted(m.note) : null, distLine(m),
              hasPos(m) ? h('a', { class: 'btn small', href: dirUrl(m), target: '_blank', rel: 'noopener' }, '🧭 Buluşma noktasına yol tarifi') : null)
          : muted(tour.meetingPoint ? 'İlk buluşma: ' + tour.meetingPoint : 'Rehberiniz henüz bir buluşma noktası belirlemedi.')),

      h('div', { class: 'card' },
        h('h2', {}, '🧑‍✈️ Rehberiniz: ' + tour.guideName),
        hasPos(g) ? h('div', { class: 'stack', style: 'gap:6px' }, h('p', { class: 'ok' }, `🟢 Canlı konum paylaşıyor · ${ago(g.at)}`), distLine(g)) : muted('Rehberiniz şu anda konum paylaşmıyor.'),
        map.el,
        h('div', { class: 'grid2' },
          hasPos(g) ? h('a', { class: 'btn small', href: dirUrl(g), target: '_blank', rel: 'noopener' }, '🧭 Rehbere git') : h('span'),
          phone ? h('a', { class: 'btn secondary small', href: telHref(phone) }, '📞 Rehberi ara') : h('span')),
        phone ? muted('Rehber telefonu: ' + phone) : null),

      AskGuideCard(tid, T, myQuestions, fbState.drafts, async () => { lastSig = ''; await load(); }),

      tour.aiReady ? h('div', { class: 'card aicard' }, h('h2', {}, '✨ Seyahat asistanı'),
        muted('Serbest zamanınızda nereyi gezeceğinizi, ne yiyeceğinizi ya da bulunduğunuz yerin hikâyesini sorun. Tur programınıza göre yanıt verir.'),
        h('button', { class: 'btn small', onclick: () => { tab = 'ai'; renderTabs(); renderContent(); window.scrollTo(0, 0); } }, aiMsgs.length ? 'Konuşmaya dön' : 'Asistana sor')) : null,

      tour.ratingOpen ? TourRatingCard(myRating, { ...fbState, onRate: async (draft) => {
        await api(`/api/tours/${tour.id}/rating`, { ...T, body: draft });
        fbState.drafts.delete('tour'); lastSig = ''; await load();
      } }) : null,

      extras.length ? h('div', { class: 'card' }, h('h2', {}, '🎟️ Ekstra turlar'), muted('Programa dahil olmayan, isteğe bağlı turlar. Ödeme rehberinize yapılır.'),
        extras.map((e) => {
          let count = e.mine?.count || 1;
          const act = async (path, body) => { try { await api(`/api/extras/${e.id}/${path}`, { ...T, body: body || {} }); } catch (er) { alert(er.message); } await loadExtras(); lastSig = ''; await load(); };
          return h('div', { class: 'extra' },
            h('div', { class: 'row' }, h('b', {}, e.title), h('span', { class: 'price' }, new Intl.NumberFormat('tr-TR', { style: 'currency', currency: e.currency }).format(e.price))),
            muted([e.date && fmtDate(e.date), e.time, e.left !== null ? (e.left > 0 ? `${e.left} kişilik yer kaldı` : 'Kontenjan doldu') : null].filter(Boolean).join(' · ')),
            e.description ? muted(e.description) : null,
            e.mine
              ? h('div', { class: 'row' }, h('span', { class: 'ok', style: 'font-weight:700' }, `✓ ${e.mine.count} kişilik yeriniz ayrıldı` + (e.mine.paid ? ' · ödendi' : '')),
                  e.mine.paid ? null : h('button', { class: 'link danger', onclick: () => act('cancel') }, 'Vazgeç'))
              : e.open && (e.left === null || e.left > 0)
                ? h('div', { class: 'copy' }, select([1, 2, 3, 4, 5, 6].filter((n) => e.left === null || n <= e.left).map((n) => [String(n), `${n} kişi`]), '1', (v) => (count = Number(v))),
                    button('Katılmak istiyorum', () => act('reserve', { count }), 'small'))
                : muted('Kayıtlar kapalı.'));
        })) : null,

      dayPts.length ? h('div', { class: 'card' }, h('h2', {}, '🗺️ Günün haritası'), muted('Bugünün durakları, program sırasıyla.'), dayMap.el,
        h('div', { class: 'stack', style: 'gap:2px' }, dayPts.map((p) => h('a', { href: dirUrl(p), target: '_blank', rel: 'noopener' }, `${p.emoji}. ${p.label}`)))) : null,
      day ? h('h2', {}, 'Günün programı') : null,
      DayProgram(day, { ...fbState, fb, onFeedback: async (item, draft) => {
        await api(`/api/tours/${tour.id}/items/${item.id}/feedback`, { ...T, body: draft });
        fbState.drafts.delete(item.id); fbState.open.add(item.id); lastSig = ''; await load();
      } }),

      (() => {
        const ta = h('textarea', { placeholder: 'ör. Vejetaryen menü, glütensiz, tekerlekli sandalye, yan yana oda…', value: fbState.drafts.get('req') ?? me.request ?? '', oninput: (e) => fbState.drafts.set('req', e.target.value) });
        const ok = h('span', { class: 'ok' });
        const d = h('details', { class: 'card' }, h('summary', {}, '📝 Özel talebim' + (me.request ? ' (iletildi)' : '')),
          h('div', { class: 'stack', style: 'margin-top:12px' }, muted('Rehberiniz ve tur acenteniz görür. Yazmak isteğe bağlıdır.'), ta,
            button('Talebi Kaydet', async () => { await api(`/api/tours/${tid}/my-request`, { ...T, method: 'PUT', body: { request: ta.value } }); me.request = ta.value; fbState.drafts.delete('req'); ok.textContent = tx('✓ İletildi'); }, 'secondary small'), ok));
        d.open = reqOpen; d.addEventListener('toggle', () => (reqOpen = d.open));
        return d;
      })(),
      (() => { const em = EmergencyCard(tour); em.open = emOpen; em.addEventListener('toggle', () => (emOpen = em.open)); return em; })(),
      myAlert ? null : lostOpen
        ? h('div', { class: 'card alertcard' }, (() => {
            const cb = h('input', { type: 'checkbox', checked: true });
            return [h('h2', {}, 'Grubunuzu mu kaybettiniz?'),
              muted('Rehberinize hemen bildirim gönderilir. İzin verirseniz konumunuz da paylaşılır; "Grubu buldum" dediğinizde paylaşım durur.'),
              h('label', { class: 'toggle' }, 'Konumumu rehberimle paylaş', cb),
              h('div', { class: 'grid2' },
                button('Rehbere Bildir', async () => {
                  let c = null;
                  if (cb.checked) { c = await refreshMyLoc(); shareLost = Boolean(c); }
                  await api(`/api/tours/${tid}/lost`, { ...T, body: c ? { lat: c.lat, lng: c.lng } : {} });
                  lostOpen = false; lastSig = ''; await load(); window.scrollTo(0, 0);
                }, 'danger small'),
                button('Vazgeç', () => { lostOpen = false; lastSig = ''; renderContent(); }, 'ghost small'))];
          })())
        : h('button', { class: 'btn lostbtn', onclick: () => { lostOpen = true; lastSig = ''; renderContent(); } }, '🆘 Grubumu kaybettim'),
      pushCard,
      PocketCard({ onOpen: () => { tab = 'pocket'; renderTabs(); renderContent(); window.scrollTo(0, 0); } }),
      LangToggle(),
      me.pin ? h('p', { class: 'muted', style: 'text-align:center' }, `🔑 Kişisel kodunuz: ${me.pin} — başka bir telefondan girerseniz sorulur.`) : null,
    ];
  }

  async function renderContent() {
    const current = tab;
    // Albümden çıkınca (ya da yeniden açılınca) önceki bölümün blob: adresleri bırakılır
    if (albumEl) { albumEl.dispose(); albumEl = null; }
    if (tab === 'album') {
      albumEl = AlbumSection(tour, { role: 'tourist', token: session.token });
      content.replaceChildren(albumEl);
      albumEl.refresh();
      return;
    }
    if (tab === 'ai') {
      content.replaceChildren(AssistantChat({ tourId: tid, T, msgs: aiMsgs, getLoc: () => myLoc, onBack: () => { tab = 'today'; renderTabs(); lastSig = ''; renderContent(); } }));
      return;
    }
    if (tab === 'pocket') {
      content.replaceChildren(PocketView({ onBack: () => { tab = 'today'; renderTabs(); lastSig = ''; renderContent(); window.scrollTo(0, 0); } }));
      return;
    }
    if (tab === 'today') { content.replaceChildren(TodayScreen()); return; }
    if (tab === 'overview') {
      content.replaceChildren(tour.description ? card(muted(tour.description)) : null,
        muted('Tüm günler ve önemli saatler (uçuş, yolculuk, konaklama…)'), OverviewProgram(tour));
      return;
    }
    if (tab === 'passport') {
      if (!traveler) {
        content.replaceChildren(h('h2', {}, '🧭 Dijital Seyahat Pasaportu'),
          muted('Gezdiğiniz ülkeleri, şehirleri ve tarihi yerleri biriktirin. Ücretsiz bir hesap açın; bu tur ve sonraki turlarınız pasaportunuza damga olarak işlensin.'),
          TravelerAuth({ firstName: me.firstName, lastName: session.name.split(' ').slice(1).join(' '), participantToken: session.token, onDone: renderContent }), leaveBox());
        return;
      }
      content.replaceChildren(spinner());
      try {
        if (!me.hasAccount) { await api('/api/travelers/login-link', { ...T, body: { travelerToken: traveler.token } }).catch(() => {}); me.hasAccount = true; }
        const p = await api('/api/travelers/passport', { token: traveler.token });
        if (tab === current) content.replaceChildren(PassportBody(p), h('button', { class: 'link', onclick: () => { setTraveler(null); renderContent(); } }, 'Pasaport hesabından çık'), DeleteTravelerBox(renderContent), leaveBox());
      } catch (e) {
        if (e.status === 401) { setTraveler(null); return renderContent(); }
        if (tab === current) content.replaceChildren(h('p', { class: 'error' }, e.message));
      }
      return;
    }
    if (tab === 'weather' && tour.days.some((d) => d.location)) {
      content.replaceChildren(serverWeather && Object.keys(serverWeather.locations).length ? TourWeather(tour, serverWeather) : spinner());
      return;
    }
    content.replaceChildren(spinner());
    const c = await location$();
    if (tab !== current) return;
    if (!c) return content.replaceChildren(noLoc());
    try {
      if (tab === 'weather') {
        weatherCache = weatherCache || (await fetchWeather(c));
        if (tab === current) content.replaceChildren(WeatherCard(weatherCache, locLabel(c)));
      } else {
        placesCache = placesCache || (await fetchPlaces(c));
        if (tab === current) content.replaceChildren(muted(locLabel(c) + ' çevresindeki tarihi ve kültürel yerler'), PlaceList(placesCache),
          button('Konumu yenile', () => { location$(true); renderContent(); }, 'ghost'));
      }
    } catch (e) {
      if (tab === current) content.replaceChildren(h('p', { class: 'error' }, e.message || 'Bilgi alınamadı'));
    }
  }

  function apply(t, f) {
    const locBefore = tour && JSON.stringify(tour.days.map((d) => d.location));
    tour = t.tour;
    // Turun dilleri değiştiyse ve ekrandaki dil listede kalmadıysa ekranı yeni dille baştan çiz
    touristLangs = { tid, list: tour.languages };
    if (allowedLangs(tour.languages)) { rerender(); return; }
    activeTz = tour.timezone || '';
    // Rehber albümü açtı / kapattı: sekme eklenir ya da kalkar; kapandıysa albüm ekranından Günüm'e dönülür
    if (Boolean(tour.albumOpen) !== albumShown) {
      albumShown = Boolean(tour.albumOpen);
      if (!albumShown && tab === 'album') { tab = 'today'; lastSig = ''; }
      renderTabs();
    }
    myQuestions = t.myQuestions || myQuestions;
    // Duyuruyu gördüğünü rehbere bildir (yalnızca Günüm ekranı açıkken)
    const newestAnn = tour.announcements[0];
    if (newestAnn && tab === 'today' && document.visibilityState === 'visible' && seenPosted !== newestAnn.id && (t.me?.annSeenAt || '') < newestAnn.at) {
      seenPosted = newestAnn.id;
      api(`/api/tours/${tid}/announcements/seen`, { ...T, body: {} }).catch(() => { seenPosted = ''; });
    }
    if (locBefore && locBefore !== JSON.stringify(tour.days.map((d) => d.location))) loadWeather();
    // Yeni yoklama ya da duyuru gelince dikkat çek
    if (tour.rollCall && !tour.rollCall.mine && tour.rollCall.id !== seenRollCall) { seenRollCall = tour.rollCall.id; attention(); if (tab !== 'today') { tab = 'today'; renderTabs(); } window.scrollTo(0, 0); }
    const latestAnn = tour.announcements[0]?.id || '';
    if (latestAnn && latestAnn !== seenAnn) { if (seenAnn !== '' || !cacheGet('tr-ann-' + tid)) attention(); seenAnn = latestAnn; cacheSet('tr-ann-' + tid, latestAnn); }
    // Yazı yazılırken ekranı yenileme (yazılan metin kaybolmasın)
    const typing = content.contains(document.activeElement) && ['TEXTAREA', 'INPUT'].includes(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
    const gl = tour.guideLocation;
    applyBrand(tour.brand);
    const sig = JSON.stringify([myQuestions, LANG, extras, daySummary, { ...tour, live: null, participantCount: 0, guideLocation: gl && [gl.lat.toFixed(4), gl.lng.toFixed(4), Math.floor((Date.now() - new Date(gl.at)) / 30000)] }, f, t.myRating, t.myAlert, new Date().getHours(), Math.floor(Date.now() / 300000)]);
    if (sig !== lastSig && !typing) {
      lastSig = sig;
      fb = f; myRating = t.myRating ?? myRating; myAlert = t.myAlert ?? null; me = t.me || me;
      header.replaceChildren(
        tour.brand ? h('div', { class: 'brandbar' }, tour.brand.logo ? h('img', { src: srv(tour.brand.logo), alt: '' }) : null, h('span', {}, tour.brand.name)) : null,
        h('h1', {}, tour.title), muted(`Rehber: ${tour.guideName || 'henüz atanmadı'}${tourDates(tour) ? ' · ' + tourDates(tour) : ''}`));
      if (tab === 'today' || tab === 'overview') renderContent();
    }
  }

  let loading = false;
  const load = async () => {
    if (loading) return; // önceki yenileme sürerken ikincisi başlamasın (eski yanıt yenisinin üstüne yazılmasın)
    loading = true;
    try {
      if (pollN++ % 3 === 0 || summaryLang !== trLang()) await Promise.all([loadExtras(), loadSummary()]);
      const [t, f] = await Promise.all([api(`/api/tours/${tid}`, T), api(`/api/tours/${tid}/feedback`, T)]);
      offlineBar.hidden = true;
      syncedAt = new Date().toISOString();
      cacheSet('tr-tour-' + tid, { t, f: f.feedback, at: syncedAt });
      apply(t, f.feedback);
      if (gen === viewGen && tour) { precacheImages(tour); updateOfflineLine(); }
      depWatch.tick();
      if (gen !== viewGen) return; // dil değişti, ekran yeniden çizildi
      listener.update(tour.live.active);
    } catch (e) {
      // Yalnızca oturum gerçekten geçersizse (turdan çıkarıldı / tur silindi) ayrıl. Tünel ya da vekil kapalıyken
      // gelen 404'ler oturumu silmesin; o durumda internet yokmuş gibi son bilgilerle devam edilir.
      if (gen !== viewGen) return;
      if (e.status === 401) {
        tLeave(); setSession(null);
        show(TourEndedView, e.message);
      } else if (e.status === 0 || e.status === 404 || e.status >= 500) {
        // İnternet yok: son kaydedilen tur bilgisiyle devam et
        offlineBar.hidden = false;
        const c = !tour && cacheGet('tr-tour-' + tid);
        if (c) { syncedAt = c.at || null; apply(c.t, c.f); }
        updateOfflineLine();
      }
    } finally {
      loading = false;
    }
  };
  renderTabs();
  await load();
  if (gen !== viewGen) return; // beklerken başka ekrana geçildi
  const timer = setInterval(load, 4000);
  onLeave(() => clearInterval(timer));
}

start();

// Uygulama kabuğunu çevrimdışı açılabilsin diye önbelleğe al (https ya da localhost'ta çalışır)
if (!NATIVE && 'serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
