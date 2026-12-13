'use strict';
// Akşam gün özeti ve yarına hazırlık (Paket F, görev 4). Özet kalıp metinlerden üretilir, saklanmaz; istenince yeniden üretilir.
// Turist metinleri beş dilde (metinler.js); yer/etkinlik adları ve rehberin "yarın için not"u olduğu gibi gelir.
const { t: tx } = require('./metinler');
const { zoneParts, addDays } = require('./zaman');

const SEND_MIN = 20 * 60; // turun yerel saati 20:00
const HEADS_MIN = 19 * 60 + 30; // rehbere haber 19:30
const TODAY_ITEM_TYPES = ['activity', 'meal'];
const MAX_TODAY = 5, MAX_PREP = 4;

/** Küçük harf, Türkçe karakter ve aksan duyarsız (İ/ı → i, ş → s ...). */
const fold = (s) => String(s || '').replace(/İ/g, 'i').toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
const hasAny = (text, words) => words.some((w) => text.includes(w));
// Kelime başı eşleşmesi (camino, camiseta, Camille eşleşmez); cami yalnız Türkçe ek almış biçimleriyle.
const DRESS_RE = /(?:^|[^a-z])(?:cami(?:i|ler|leri|si|sini|de|den|ye|yi|nin|ni)?(?![a-z])|mosque|kilise|church|ayasofya|suleymaniye|hagia sophia)/;
const BOAT_WORDS = ['tekne', 'boat', 'bogaz turu', 'vapur'];

// İstemcideki varsayılan gün başlığı çevirisiyle aynı biçimler (public/i18n.js PHRASES.day)
const DAY_WORD = { en: 'Day', de: 'Tag', fr: 'Jour', es: 'Día' };
const dayTitle = (title, lang) => {
  const m = /^(\d+)\. Gün$/.exec(String(title || ''));
  return m && DAY_WORD[lang] ? `${DAY_WORD[lang]} ${m[1]}` : title;
};

const sameLang = (lang) => (['tr', 'en', 'de', 'fr', 'es'].includes(lang) ? lang : 'tr');

/** Özetin hangi güne ait olduğu: gönderilmiş özetin ertesi sabahı (kart 12:00'ye kadar görünür) o günün özeti gösterilir. */
function summaryDate(tour, today, minutes = 24 * 60) {
  // Yalnız ertesi sabah (yerel 12:00'ye kadar); öğleden sonra bugünün özeti
  return tour.summarySentFor && today === addDays(tour.summarySentFor, 1) && minutes < 12 * 60 ? tour.summarySentFor : today;
}

function prepItems(tomorrow, fc) {
  const text = fold([tomorrow.title, tomorrow.summary, tomorrow.description, ...tomorrow.items.flatMap((i) => [i.title, i.description])].join(' \n '));
  const out = [];
  if (DRESS_RE.test(text)) out.push('prepDress');
  if (tomorrow.items.some((i) => i.type === 'flight')) out.push('prepPassport');
  if (tomorrow.items.filter((i) => i.type === 'activity').length >= 4) out.push('prepShoes');
  if (fc && Number(fc.precip) >= 50) out.push('prepUmbrella');
  if (fc && fc.tmax !== null && fc.tmax !== undefined && Number(fc.tmax) <= 10) out.push('prepCoat');
  if (fc && fc.tmax !== null && fc.tmax !== undefined && Number(fc.tmax) >= 30) out.push('prepHat');
  if (hasAny(text, BOAT_WORDS)) out.push('prepWind');
  return out.slice(0, MAX_PREP);
}

/**
 * buildSummary(tour, lang, { now, forecastFor(date, tour, day), zone, date }) →
 *   { lines, push: { title, body } } | null (verilen gün tur günü değilse).
 * date: özetin günü (yoksa turun yerel saatine göre bugün).
 */
function buildSummary(tour, lang, { now = new Date(), forecastFor, zone, date } = {}) {
  lang = sameLang(lang);
  const today = date || zoneParts(zone || tour.timezone || 'Europe/Istanbul', now).date;
  const days = (tour.days || []).filter((d) => d.date);
  const day = days.find((d) => d.date === today);
  if (!day) return null;
  const lines = [];
  const items = (day.items || []).filter((i) => TODAY_ITEM_TYPES.includes(i.type || 'activity') && i.title);
  const done = items.filter((i) => i.done);
  const names = (done.length ? done : items).slice(0, MAX_TODAY).map((i) => i.title);
  if (names.length) lines.push(tx(lang, 'sumToday', { text: names.join(' · ') }));

  const lastDate = days.reduce((m, d) => (d.date > m ? d.date : m), '');
  if (today === lastDate) {
    lines.push(tx(lang, 'sumEnd'));
  } else {
    const tmrDate = addDays(today, 1);
    const tomorrow = days.find((d) => d.date === tmrDate);
    if (tomorrow) {
      const first = (tomorrow.items || []).filter((i) => i.title).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))[0];
      let l = tx(lang, 'sumTomorrow', { title: dayTitle(tomorrow.title, lang) });
      if (first) l += ' — ' + tx(lang, first.time ? 'sumFirst' : 'sumFirstNoTime', { time: first.time, title: first.title });
      lines.push(l);
    }
    const m = tour.meeting;
    if (m?.time && m.date === tmrDate) lines.push(tx(lang, 'sumMeeting', { time: m.time, place: m.name }));
    if (tomorrow) {
      // Yarının konumu, yoksa bugünün konumu için tahmin
      const dayForFc = tomorrow.location ? tomorrow : { ...tomorrow, location: day.location };
      let fc = null;
      try { fc = forecastFor ? forecastFor(tmrDate, tour, dayForFc) : null; } catch { fc = null; }
      const prep = prepItems(tomorrow, fc);
      if (prep.length) lines.push(tx(lang, 'sumPrep', { text: prep.map((k) => tx(lang, k)).join(' · ') }));
      if (tomorrow.prepNote) lines.push(tomorrow.prepNote);
    }
  }
  return { lines, push: { title: tour.title, body: lines.slice(0, 2).join('\n') } };
}

/** index.js bağlantısı: zamanlayıcı ve uçlar. ctx: { app, store, auth, wrap, httpError, getTour, weather, tourZone, pushToTourists, pushToGuides } */
module.exports = function setup(ctx) {
  const { app, store, auth, httpError, getTour, weather, tourZone, pushToTourists, pushToGuides, isLocalRequest } = ctx;

  /** Yarının hava tahmini: tarih eşleşen günün yağış olasılığı ve en yüksek sıcaklığı (önbellekte yoksa null). */
  function forecastFor(date, _tour, day) {
    const w = day?.location && weather.get(day.location);
    const i = w?.daily?.time?.indexOf(date);
    if (!w || i === undefined || i < 0) return null;
    return { precip: w.daily.precipitation_probability_max?.[i] ?? null, tmax: w.daily.temperature_2m_max?.[i] ?? null };
  }
  const nowOf = (req) => {
    // Test ucu: TR_OFFLINE=1 ve yalnız bu bilgisayardan ?at= ile zaman verilebilir
    const testAt = process.env.TR_OFFLINE === '1' && isLocalRequest(req) && req.query.at ? new Date(String(req.query.at)) : null;
    return testAt && !Number.isNaN(testAt.getTime()) ? testAt : new Date();
  };
  const build = (tour, lang, at, date) => buildSummary(tour, lang, { now: at, forecastFor, zone: tourZone(tour), date });

  function sendSummary(tour, at, today) {
    tour.summarySentFor = today; tour.summarySentAt = at.toISOString();
    store.save(); // gönderimden önce kaydet: yeniden başlatmada ikinci kez gitmesin
    pushToTourists(tour, (sub) => {
      const s = build(tour, sub.lang, at, today);
      return s && s.push.body ? { body: s.push.body, tag: `sum-${tour.id}-${today}` } : null;
    });
  }

  /** Zamanlayıcı: tur yerel saati 20:00-23:59 arasında bir kez özet; 19:30-19:59 arasında rehbere bir kez haber. */
  function summaryTick(at = new Date()) {
    for (const tour of store.db.tours) {
      if (tour.summaryOff) continue;
      const { date: today, minutes } = zoneParts(tourZone(tour), at);
      if (tour.summarySentFor === today) continue;
      if (minutes >= SEND_MIN) {
        const s = build(tour, 'tr', at, today);
        if (s?.lines.length) sendSummary(tour, at, today);
      } else if (minutes >= HEADS_MIN && tour.summaryHeadsFor !== today && build(tour, 'tr', at, today)) {
        tour.summaryHeadsFor = today;
        store.save();
        pushToGuides(tour, { body: tx('tr', 'sumHeadsUp'), tag: `sumh-${tour.id}-${today}` });
      }
    }
  }

  app.get('/api/tours/:id/summary', auth('guide', 'tourist', 'agency'), (req, res) => {
    const tour = getTour(req);
    const at = nowOf(req);
    const { date: today, minutes } = zoneParts(tourZone(tour), at);
    // Turist: ?lang= yalnızca tur dillerinden biriyse; değilse ilk tur dili. Rehber/acente: Türkçe önizleme.
    let lang = 'tr';
    if (req.user.role === 'tourist') {
      const langs = tour.languages?.length ? tour.languages : ['tr'];
      lang = langs.includes(req.query.lang) ? req.query.lang : langs[0];
    }
    // Öğleden önce "dünkü gönderilmiş özet" kuralı yalnız turist kartı içindir; rehber/acente her zaman bugünün özetini önizler
    const day = req.user.role === 'tourist' ? summaryDate(tour, today, minutes) : today;
    const s = build(tour, lang, at, day);
    res.json({ lines: s ? s.lines : [], sentAt: tour.summarySentFor === day ? tour.summarySentAt || null : null, off: Boolean(tour.summaryOff) });
  });

  app.post('/api/tours/:id/summary/send', auth('guide'), (req, res) => {
    const tour = getTour(req);
    const at = nowOf(req);
    const { date: today, minutes } = zoneParts(tourZone(tour), at);
    if (minutes < 5 * 60) throw httpError(400, "Gece yarısından sonra özet gönderilemez; akşam 20:00'de kendiliğinden gider");
    if (tour.summaryOff) throw httpError(400, 'Bu tur için akşam özeti kapalı');
    const s = build(tour, 'tr', at, today);
    if (!s || !s.lines.length) throw httpError(400, 'Bugün bu turun günü değil');
    if (tour.summarySentFor === today) throw httpError(409, 'Bugünün özeti zaten gönderildi');
    sendSummary(tour, at, today);
    res.json({ ok: true, sentAt: tour.summarySentAt });
  });

  // Yalnız "yarın için not": programın geri kalanına dokunmaz (eski istemci kopyası eş rehber/acente düzenlemelerini ezmesin)
  app.put('/api/tours/:id/days/:dayId/prep-note', auth('guide'), (req, res) => {
    const tour = getTour(req);
    const day = (tour.days || []).find((d) => d.id === req.params.dayId);
    if (!day) throw httpError(404, 'Gün bulunamadı');
    const text = req.body?.text;
    if (typeof text !== 'string') throw httpError(400, 'Not okunamadı');
    if (text.length > 500) throw httpError(400, 'Not en fazla 500 karakter olabilir');
    day.prepNote = text.trim();
    store.save();
    res.json({ ok: true, prepNote: day.prepNote });
  });

  return { summaryTick };
};
module.exports.buildSummary = buildSummary;
module.exports.summaryDate = summaryDate;
