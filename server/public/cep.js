'use strict';
/* Tur Rehberim — Turist cep kartı: temel Türkçe ifadeler (okunuşlu), kısa ipuçları ve ₺ ↔ döviz çevirici.
   İçerik (ifadeler/ipuçları) DICT'e değil buraya yazılır; her ifade ve ipucu beş dilde de dolu olmalı (test/i18n.test.js denetler).
   Okunuş: büyük harf = vurgulu hece. Her dilde, o dili konuşan birinin Türkçe sözcüğü yaklaşık doğru söylemesi için yazıldı
   (ş = sh/sch/ch/sh (en/de/fr/es), ç = ch/tsch/tch/ch, ı ≈ "uh"/"e"/"eu"/"e", ü ≈ ö-ü arası yuvarlak "u"). Arayüz kısa metinleri DICT'tedir.
   Kur: GET /api/rates (sunucu Avrupa Merkez Bankası kurlarını önbelleğe alır); son kur localStorage "tr-rates"te kalır, internet
   yokken oradan okunur. Kur hiç yoksa çevirici gizlenir. */

// say: okunuş (en, de, fr, es); mean: anlam. Türkçe turistte okunuş gösterilmez.
const PHRASES = [
  { tr: 'Merhaba',
    mean: { en: 'Hello', de: 'Hallo', fr: 'Bonjour', es: 'Hola' },
    say: { en: 'MEHR-hah-bah', de: 'MER-ha-ba', fr: 'MÈR-ha-ba', es: 'MER-ja-ba' } },
  { tr: 'Günaydın',
    mean: { en: 'Good morning', de: 'Guten Morgen', fr: 'Bonjour (le matin)', es: 'Buenos días' },
    say: { en: 'goo-nigh-DUHN', de: 'gü-nai-DEN', fr: 'gu-naï-DEUNE', es: 'guiu-nai-DEN' } },
  { tr: 'Teşekkür ederim',
    mean: { en: 'Thank you', de: 'Danke (schön)', fr: 'Merci (beaucoup)', es: 'Gracias' },
    say: { en: 'teh-shek-KOOR eh-deh-rim', de: 'te-schek-KÜR e-de-rim', fr: 'té-chèk-KUR é-dé-rime', es: 'te-shek-KIUR e-de-rim' } },
  { tr: 'Lütfen',
    mean: { en: 'Please', de: 'Bitte', fr: "S'il vous plaît", es: 'Por favor' },
    say: { en: 'LOOT-fen', de: 'LÜT-fen', fr: 'LUT-fène', es: 'LIUT-fen' } },
  { tr: 'Evet / Hayır',
    mean: { en: 'Yes / No', de: 'Ja / Nein', fr: 'Oui / Non', es: 'Sí / No' },
    say: { en: 'EH-vet / HAH-yuhr', de: 'E-wet / HA-jer', fr: 'É-vète / HA-yeur', es: 'E-vet / JA-yir' } },
  { tr: 'Ne kadar?',
    mean: { en: 'How much is it?', de: 'Wie viel kostet das?', fr: "C'est combien ?", es: '¿Cuánto cuesta?' },
    say: { en: 'NEH kah-dahr', de: 'NE ka-dar', fr: 'NÉ ka-dar', es: 'NE ka-dar' } },
  { tr: 'Hesap, lütfen',
    mean: { en: 'The bill, please', de: 'Die Rechnung, bitte', fr: "L'addition, s'il vous plaît", es: 'La cuenta, por favor' },
    say: { en: 'heh-SAHP LOOT-fen', de: 'he-ßAP LÜT-fen', fr: 'hé-SAP LUT-fène', es: 'je-SAP LIUT-fen' } },
  { tr: 'Tuvalet nerede?',
    mean: { en: 'Where is the toilet?', de: 'Wo ist die Toilette?', fr: 'Où sont les toilettes ?', es: '¿Dónde está el baño?' },
    say: { en: 'too-vah-LET NEH-reh-deh', de: 'tu-wa-LET NE-re-de', fr: 'tou-va-LÈT NÉ-ré-dé', es: 'tu-va-LET NE-re-de' } },
  { tr: 'Su',
    mean: { en: 'Water', de: 'Wasser', fr: 'Eau', es: 'Agua' },
    say: { en: 'soo', de: 'ßu', fr: 'sou', es: 'su' } },
  { tr: 'İndirim var mı?',
    mean: { en: 'Is there a discount?', de: 'Gibt es einen Rabatt?', fr: 'Y a-t-il une réduction ?', es: '¿Hay descuento?' },
    say: { en: 'in-dee-reem VAHR muh', de: 'in-di-rim WAR me', fr: 'ine-di-rime VAR meu', es: 'in-di-rim VAR me' } },
  { tr: 'Afiyet olsun',
    mean: { en: 'Enjoy your meal!', de: 'Guten Appetit!', fr: 'Bon appétit !', es: '¡Buen provecho!' },
    say: { en: 'ah-fee-YET ol-SOON', de: 'a-fi-JET ol-ßUN', fr: 'a-fi-YÈT ol-SOUN', es: 'a-fi-YET ol-SUN' } },
  { tr: 'Çok güzel!',
    mean: { en: 'Very beautiful!', de: 'Sehr schön!', fr: "C'est très beau !", es: '¡Qué bonito!' },
    say: { en: 'chok goo-ZEL', de: 'tschok gü-SEL', fr: 'tchok gu-ZÈL', es: 'chok guiu-SEL' } },
  { tr: 'Anlamadım',
    mean: { en: "I don't understand", de: 'Ich verstehe nicht', fr: 'Je ne comprends pas', es: 'No entiendo' },
    say: { en: 'an-LAH-mah-duhm', de: 'an-LA-ma-dem', fr: 'ane-LA-ma-deume', es: 'an-LA-ma-dem' } },
  { tr: 'Yardım edin!',
    mean: { en: 'Help!', de: 'Hilfe!', fr: 'Au secours !', es: '¡Ayuda!' },
    say: { en: 'yar-DUHM EH-deen', de: 'jar-DEM E-din', fr: 'yar-DEUME É-dine', es: 'yar-DEM E-din' } },
];

// Kısa ve yanlış anlaşılmayacak ipuçları; fiyat verilmez.
const TIPS = {
  tr: [
    'Bahşiş: restoranda hesabın yaklaşık %5–10\'u yaygındır; taksilerde ücreti yukarı yuvarlamak yeterlidir.',
    'Pazarlık: çarşı ve pazarlarda olağandır; fiyat etiketli mağazalarda yapılmaz.',
    'Camiler: ayakkabılarınızı çıkarın, omuz ve dizlerinizi örtün (kadınlar genelde saçı da örter). Namaz vakitlerinde ziyarete kapalı olabilir; vakitleri önceden öğrenin.',
    'Çay: satıcıların ve esnafın çay ikramı bir nezaket işaretidir; kabul etmek alışveriş yapmak zorunda olduğunuz anlamına gelmez.',
    'Su: çoğu yerde şişe su içilir; musluk suyu genellikle içilmez.',
    'Acil durum: ambulans, polis ve itfaiye için 112\'yi arayın.',
  ],
  en: [
    'Tipping: about 5–10% is usual in restaurants; for taxis, just round the fare up.',
    'Bargaining: normal in bazaars and markets, but not in shops with price tags.',
    'Mosques: take your shoes off and cover your shoulders and knees (women usually cover their hair too). Mosques may be closed to visitors during prayer times, so check them beforehand.',
    'Tea: being offered tea by a shopkeeper is a courtesy; accepting does not oblige you to buy anything.',
    'Water: most people drink bottled water; tap water is usually not drunk.',
    'Emergency: call 112 for ambulance, police and fire brigade.',
  ],
  de: [
    'Trinkgeld: In Restaurants sind etwa 5–10 % üblich; im Taxi genügt es, den Fahrpreis aufzurunden.',
    'Handeln: In Basaren und auf Märkten ist es normal, in Geschäften mit Preisschildern nicht.',
    'Moscheen: Schuhe ausziehen, Schultern und Knie bedecken (Frauen bedecken meist auch das Haar). Während der Gebetszeiten sind Moscheen für Besucher oft geschlossen; informieren Sie sich vorher.',
    'Tee: Wenn ein Händler Ihnen Tee anbietet, ist das eine Höflichkeit; Annehmen verpflichtet Sie nicht zum Kauf.',
    'Wasser: Die meisten trinken Wasser aus Flaschen; Leitungswasser wird meist nicht getrunken.',
    'Notfall: Rufen Sie die 112 für Krankenwagen, Polizei und Feuerwehr.',
  ],
  fr: [
    'Pourboire : environ 5 à 10 % est courant au restaurant ; en taxi, il suffit d\'arrondir le prix à la hausse.',
    'Marchandage : normal dans les bazars et les marchés, mais pas dans les magasins aux prix affichés.',
    'Mosquées : retirez vos chaussures et couvrez épaules et genoux (les femmes se couvrent généralement aussi les cheveux). Les mosquées peuvent être fermées aux visiteurs pendant les heures de prière ; renseignez-vous avant.',
    'Thé : quand un commerçant vous offre du thé, c\'est une marque de politesse ; l\'accepter ne vous oblige pas à acheter.',
    'Eau : la plupart des gens boivent de l\'eau en bouteille ; l\'eau du robinet ne se boit généralement pas.',
    'Urgences : appelez le 112 pour l\'ambulance, la police et les pompiers.',
  ],
  es: [
    'Propinas: en los restaurantes es habitual dejar entre un 5 y un 10 %; en el taxi basta con redondear la tarifa hacia arriba.',
    'Regateo: es normal en bazares y mercados, pero no en tiendas con precios marcados.',
    'Mezquitas: quítate los zapatos y cúbrete los hombros y las rodillas (las mujeres suelen cubrirse también el pelo). Durante las horas de oración pueden estar cerradas a los visitantes, así que consulta los horarios antes.',
    'Té: que un comerciante te ofrezca té es una muestra de cortesía; aceptarlo no te obliga a comprar nada.',
    'Agua: la mayoría de la gente bebe agua embotellada; el agua del grifo normalmente no se bebe.',
    'Emergencias: llama al 112 para ambulancia, policía y bomberos.',
  ],
};

/** Tutar metni → sayı. İki ayraç da varsa SONUNCUSU ondalık, diğeri binliktir ("1,234.50" ve "1.234,50" → 1234.5);
    tek virgül ondalık sayılır ("12,5", "1,234" → 1.234); birden çok aynı ayraç binliktir ("1,234,567"). Geçersizse NaN. */
function pocketParse(str) {
  let t = String(str).trim().replace(/\s/g, '');
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  const count = (ch) => t.split(ch).length - 1;
  if (lc >= 0 && ld >= 0) { const dec = lc > ld ? ',' : '.', th = dec === ',' ? '.' : ','; t = t.split(th).join('').replace(dec, '.'); }
  else if (lc >= 0) t = count(',') === 1 ? t.replace(',', '.') : t.split(',').join('');
  else if (ld >= 0 && count('.') > 1) t = t.split('.').join('');
  if (!/^\d*\.?\d*$/.test(t) || t === '' || t === '.') return NaN;
  return parseFloat(t);
}
const POCKET_CURS = ['EUR', 'USD', 'GBP'];
const CUR_KEY = 'tr-pocket-cur', RATES_KEY = 'tr-rates';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

/** localStorage'daki son kur: { date, rates:{EUR,USD,GBP} } ya da null */
function pocketStoredRates() {
  try {
    const r = JSON.parse(lsGet(RATES_KEY) || 'null');
    return r && r.rates && POCKET_CURS.every((c) => Number(r.rates[c]) > 0) ? r : null;
  } catch { return null; }
}
/** Sunucudan güncel kuru alıp saklar; ağ yoksa sessizce eskisini bırakır. Eldeki en iyi kuru döndürür. */
let pocketLastOk = 0, pocketLastTry = 0;
async function pocketRefreshRates() {
  const now = Date.now();
  // Başarılı çekimden sonra saatte bir, başarısızsa (ya da hiç kur yokken) en çok 5 dakikada bir denenir
  if ((pocketStoredRates() && now - pocketLastOk < 3600e3) || now - pocketLastTry < 300e3) return pocketStoredRates();
  pocketLastTry = now;
  try {
    const url = typeof srv === 'function' ? srv('/api/rates') : '/api/rates';
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const d = await res.json();
      if (d && d.rates && POCKET_CURS.every((c) => Number(d.rates[c]) > 0)) { lsSet(RATES_KEY, JSON.stringify({ date: d.date || '', rates: { EUR: d.rates.EUR, USD: d.rates.USD, GBP: d.rates.GBP } })); pocketLastOk = Date.now(); }
    }
  } catch {}
  return pocketStoredRates();
}

const pocketLang = () => (typeof trLang === 'function' ? trLang() : 'tr');
const pocketCur = () => { const c = lsGet(CUR_KEY); return POCKET_CURS.includes(c) ? c : pocketLang() === 'en' ? 'USD' : 'EUR'; };
const pel = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const pocketDate = (iso) => {
  const d = new Date(String(iso || '') + 'T12:00:00');
  if (isNaN(d)) return String(iso || '');
  try { return d.toLocaleDateString(pocketLang() === 'tr' ? 'tr-TR' : pocketLang(), { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return String(iso); }
};
let pocketSpeakBtns = [];
const pocketUpdateVoices = () => pocketSpeakBtns.forEach((b) => { b.hidden = !hasTurkishVoice(); }); // hasTurkishVoice aşağıda tanımlı (çağrılınca hazır)
try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.addEventListener?.('voiceschanged', pocketUpdateVoices); } catch {}
const hasTurkishVoice = () => {
  try { return typeof speechSynthesis !== 'undefined' && speechSynthesis.getVoices().some((v) => /^tr([-_]|$)/i.test(v.lang)); } catch { return false; }
};
function speakTurkish(text) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    const v = speechSynthesis.getVoices().find((x) => /^tr([-_]|$)/i.test(x.lang));
    if (v) { try { u.voice = v; } catch {} }
    speechSynthesis.speak(u);
  } catch {}
}

/** Günüm'ün altındaki kart: cep kartını açar. Açılırken kur arka planda yenilenir (internet yokken de çevirici çalışsın). */
function PocketCard({ onOpen }) {
  pocketRefreshRates();
  return h('div', { class: 'card pocketcard' },
    h('h2', {}, '🧳 Cep kartı'),
    h('p', { class: 'muted' }, 'Türkçe ifadeler, ipuçları ve döviz çevirici. İnternet olmadan da çalışır.'),
    h('button', { class: 'btn small', onclick: onOpen }, 'Cep kartını aç'));
}

/** Tam ekran cep kartı: Geri + çevirici + ifadeler + ipuçları. Alt sekmeler yerinde kalır. */
function PocketView({ onBack }) {
  const L = pocketLang();
  const root = h('div', { class: 'stack pocket' });

  // --- Çevirici ---
  const conv = h('div', { class: 'card pocketconv', hidden: true });
  let rates = pocketStoredRates(), cur = pocketCur(), lastEdited = 'try';
  const fmt = (n) => new Intl.NumberFormat(L === 'tr' ? 'tr-TR' : L, { maximumFractionDigits: 2, useGrouping: false }).format(n);
    const inTry = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: '100', 'aria-label': 'Türk lirası', name: 'pocket-try' });
  const inCur = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: '', 'aria-label': 'Yabancı para', name: 'pocket-cur' });
  const curBtns = h('div', { class: 'row', style: 'gap:8px;justify-content:flex-start;flex-wrap:wrap' });
  const note = h('p', { class: 'muted pocketnote' });
  const curLabel = pel('span', '', cur);
  const compute = () => {
    if (!rates) return;
    const r = Number(rates.rates[cur]);
    if (lastEdited === 'try') { const n = pocketParse(inTry.value); inCur.value = isNaN(n) ? '' : fmt(n * r); }
    else { const n = pocketParse(inCur.value); inTry.value = isNaN(n) ? '' : fmt(n / r); }
  };
  const renderConv = () => {
    rates = pocketStoredRates();
    conv.hidden = !rates;
    if (!rates) return;
    curLabel.textContent = cur;
    curBtns.replaceChildren(...POCKET_CURS.map((c) => h('button', { class: 'chip' + (c === cur ? ' active' : ''), type: 'button', 'data-cur': c, onclick: () => { cur = c; lsSet(CUR_KEY, c); renderConv(); } }, c)));
    note.textContent = `${tx('Avrupa Merkez Bankası')}, ${pocketDate(rates.date)}`;
    compute();
  };
  inTry.addEventListener('input', () => { lastEdited = 'try'; compute(); });
  inCur.addEventListener('input', () => { lastEdited = 'cur'; compute(); });
  conv.append(h('h2', {}, '💱 Döviz çevirici'),
    h('div', { class: 'grid2' }, h('label', {}, '₺ Türk lirası', inTry), h('label', {}, curLabel, inCur)),
    curBtns, note);
  renderConv();
  pocketRefreshRates().then(renderConv);

  // --- İfadeler ---
  const canSpeak = () => hasTurkishVoice();
  const phraseList = h('div', { class: 'stack', style: 'gap:10px' });
  const speakBtns = [];
  for (const p of PHRASES) {
    const row = pel('div', 'pocketphrase');
    row.style.cssText = 'border-top:1px solid var(--border);padding-top:10px';
    const top = pel('div', 'row');
    const trEl = pel('div', 'pocket-tr', p.tr); trEl.style.cssText = 'font-size:22px;font-weight:700;color:var(--navy)';
    top.append(trEl);
    const sp = h('button', { class: 'chip', type: 'button', 'aria-label': 'Türkçe telaffuzu dinle', onclick: () => speakTurkish(p.tr), hidden: true }, '▶');
    sp.hidden = !canSpeak(); speakBtns.push(sp);
    top.append(sp);
    row.append(top);
    if (L !== 'tr' && p.mean[L]) {
      row.append(pel('div', 'pocket-mean', p.mean[L]));
      const say = pel('div', 'muted pocket-say', p.say[L]); say.style.fontStyle = 'italic';
      row.append(say);
    }
    phraseList.append(row);
  }
  // Türkçe ses listesi bazı tarayıcılarda geç yüklenir
  pocketSpeakBtns = speakBtns; // tek (modül düzeyinde) dinleyici bunları günceller
  setTimeout(pocketUpdateVoices, 300);
  const phrases = h('div', { class: 'card pocketphrases' }, h('h2', {}, '💬 Kullanışlı ifadeler'),
    L !== 'tr' ? h('p', { class: 'muted' }, 'BÜYÜK HARF = vurgulu hece') : null, phraseList);

  // --- İpuçları ---
  const tips = h('div', { class: 'card pockettips' }, h('h2', {}, '💡 İpuçları'),
    h('ul', { style: 'margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px' }, (TIPS[L] || TIPS.tr).map((t) => pel('li', '', t))));

  root.append(
    h('div', { class: 'row' }, h('h2', {}, '🧳 Cep kartı'), h('button', { class: 'link primary pocketback', onclick: onBack }, '‹ Geri')),
    conv, phrases, tips);
  return root;
}
