// Bildirim olayları (Paket F, görev 2): duyuru, yoklama, kayıp, soru, kalkış. Gönderimler data/push-outbox.jsonl'dan okunur.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer, startMockOpenAI } = require('./helpers');
const { t, KEYS } = require('../src/metinler');

const PW = 'cok-gizli-sifre-1';
const days = [{ date: '2030-01-01', title: 'G1', items: [{ title: 'Efes', time: '10:00' }] }];
const ok = (r, status = 200) => { assert.equal(r.status, status, `beklenen ${status}, gelen ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch {} await sleep(40); } throw new Error('waitFor zaman aşımı'); };
let n = 0;
const subBody = (endpoint) => ({ endpoint, keys: { p256dh: 'BPubKey' + 'A'.repeat(80), auth: 'AuthKey' + 'B'.repeat(14) } });
const ep = () => `https://fcm.googleapis.com/fcm/send/olay-${++n}`;
const outbox = (s) => { try { return fs.readFileSync(path.join(s.dataDir, 'push-outbox.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const to = (s, endpoint) => outbox(s).filter((x) => x.endpoint === endpoint);

let guideSeq = 0;
async function mkGuide(s, admin, label) {
  const i = ++guideSeq;
  const g = ok(await s.post('/api/guides/register', { body: { name: `Rehber ${label}`, email: `g${i}-${label}@x.com`.toLowerCase(), password: PW, phone: '0555', kokartNo: `KK${i}`, consent: true } }), 201);
  ok(await s.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  return g;
}
/** Sunucu + rehber + tur + turistler (her biri abone). langs: turist abonelik dilleri */
async function setup(extraEnv = {}, { langs = ['tr', 'de', 'en'], dataDir, tz } = {}) {
  const s = await startServer(extraEnv, dataDir);
  const admin = ok(await s.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  ok(await s.put('/api/setup/push', { body: { subject: 'mailto:x@ornek.com' } }));
  const g = await mkGuide(s, admin, 'a');
  const G = g.token;
  const mkTour = async (title) => ok(await s.post('/api/tours', { token: G, body: { title, days } }), 201).tour;
  const T = await mkTour('Ege Turu');
  ok(await s.put(`/api/tours/${T.id}`, { token: G, body: { languages: ['tr', 'de', 'en'] } }));
  const tourists = [];
  for (const [i, lang] of langs.entries()) {
    const j = ok(await s.post('/api/join', { body: { code: T.code, firstName: 'Turist' + i, lastName: 'Soyad' + i, consent: true } }), 201);
    const e = ep();
    ok(await s.post('/api/push/subscribe', { token: j.token, body: { subscription: subBody(e), lang } }));
    tourists.push({ token: j.token, endpoint: e, lang, name: `Turist${i} Soyad${i}` });
  }
  const guideEp = ep();
  ok(await s.post('/api/push/subscribe', { token: G, body: { subscription: subBody(guideEp), lang: 'tr' } }));
  const x = { s, admin, G, g, T, tourists, guideEp, mkTour, tz };
  if (tz) { // turun saat dilimini diske yazıp sunucuyu yeniden başlat (API'den ayarlanamıyor)
    await s.stop();
    const f = path.join(s.dataDir, 'db.json');
    const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours.find((q) => q.id === T.id).timezone = tz;
    fs.writeFileSync(f, JSON.stringify(db));
    x.s = await startServer(extraEnv, s.dataDir);
  }
  return x;
}

/** Şu an turun yerel saati ≈ 12:xx olan Etc/GMT dilimi: gece yarısı geçişinden bağımsız testler için (Etc/GMT işareti ters: Etc/GMT-3 = UTC+3). */
const gmtZone = (n) => (n === 0 ? 'Etc/GMT' : n > 0 ? `Etc/GMT-${n}` : `Etc/GMT+${-n}`); // n: UTC'den saat farkı
const middayOffset = (now = new Date()) => 12 - now.getUTCHours(); // -11..12
function middayZone(now = new Date()) { return gmtZone(middayOffset(now)); }

test('metinler: her anahtar beş dilde dolu, eksik dilde tr\'ye düşer', () => {
  assert.ok(KEYS.length >= 4);
  for (const k of ['rollcall', 'departure', 'alertGuide', 'questionGuide']) assert.ok(KEYS.includes(k), k);
  for (const k of KEYS) for (const l of ['tr', 'en', 'de', 'fr', 'es']) assert.ok(String(t(l, k, { label: 'x', time: '1', place: 'p', name: 'n', text: 't' })).length > 0, `${k}/${l}`);
  assert.equal(t('tr', 'rollcall', { label: 'Otobüs' }), 'Yoklama: Otobüs');
  assert.equal(t('xx', 'rollcall', { label: 'Otobüs' }), 'Yoklama: Otobüs');
  assert.equal(t('de', 'rollcall', { label: 'Bus' }).includes('Bus'), true);
});

test('abonelik: endpoint normalize edilip kaydedilir, büyük harfli ana bilgisayar tekrarı çoğaltmaz (Karar E)', async () => {
  const x = await setup({}, { langs: [] });
  try {
    const j = ok(await x.s.post('/api/join', { body: { code: x.T.code, firstName: 'Norm', lastName: 'Al', consent: true } }), 201);
    ok(await x.s.post('/api/push/subscribe', { token: j.token, body: { subscription: subBody('https://FCM.GoogleAPIs.com/fcm/send/Norm1'), lang: 'tr' } }));
    ok(await x.s.post('/api/push/subscribe', { token: j.token, body: { subscription: subBody('https://fcm.googleapis.com/fcm/send/Norm1'), lang: 'en' } }));
    const db = JSON.parse(fs.readFileSync(path.join(x.s.dataDir, 'db.json'), 'utf8'));
    const mine = db.pushSubs.filter((p) => p.participantId && p.endpoint.endsWith('/Norm1'));
    assert.equal(mine.length, 1);
    assert.equal(mine[0].endpoint, 'https://fcm.googleapis.com/fcm/send/Norm1');
    ok(await x.s.delete('/api/push/subscribe', { token: j.token, body: { endpoint: 'https://FCM.googleapis.com/fcm/send/Norm1' } }));
    const db2 = JSON.parse(fs.readFileSync(path.join(x.s.dataDir, 'db.json'), 'utf8'));
    assert.equal(db2.pushSubs.filter((p) => p.endpoint.endsWith('/Norm1')).length, 0);
  } finally { await x.s.stop(); }
});

test('duyuru (çeviri hazır): her turist kendi dilinde; başka tur ve rehbere gitmez', async () => {
  const mock = await startMockOpenAI({ reply: () => '{"tr":"Merhaba","de":"Hallo","en":"Hello"}' });
  const x = await setup({ OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: mock.url });
  try {
    const T2 = await x.mkTour('Baska Tur');
    const j2 = ok(await x.s.post('/api/join', { body: { code: T2.code, firstName: 'Dis', lastName: 'Kisi', consent: true } }), 201);
    const otherEp = ep();
    ok(await x.s.post('/api/push/subscribe', { token: j2.token, body: { subscription: subBody(otherEp), lang: 'tr' } }));
    ok(await x.s.post(`/api/tours/${x.T.id}/announcements`, { token: x.G, body: { text: 'Merhaba' } }));
    await waitFor(() => x.tourists.every((tt) => to(x.s, tt.endpoint).length === 1));
    const want = { tr: 'Merhaba', de: 'Hallo', en: 'Hello' };
    for (const tt of x.tourists) {
      const m = to(x.s, tt.endpoint)[0];
      assert.equal(m.body, want[tt.lang]);
      assert.equal(m.title, 'Ege Turu');
      assert.match(m.tag, /^ann-/);
      assert.equal(m.url, '/');
    }
    await sleep(150);
    assert.equal(to(x.s, otherEp).length, 0, 'başka tur');
    assert.equal(to(x.s, x.guideEp).length, 0, 'rehber');
  } finally { await x.s.stop(); await mock.stop(); }
});

test('duyuru (çeviri gecikti): bekleme süresi sonunda orijinal metin gider', async () => {
  const mock = await startMockOpenAI({ reply: () => '{"tr":"Merhaba","de":"Hallo","en":"Hello"}', delay: 1500 });
  const x = await setup({ OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: mock.url, ANNOUNCE_TRANSLATE_WAIT_MS: '300' });
  try {
    const t0 = Date.now();
    ok(await x.s.post(`/api/tours/${x.T.id}/announcements`, { token: x.G, body: { text: 'Merhaba' } }));
    assert.ok(Date.now() - t0 < 250, 'yanıt beklemez');
    await waitFor(() => x.tourists.every((tt) => to(x.s, tt.endpoint).length === 1));
    assert.ok(Date.now() - t0 < 1400, 'çeviri gelmeden gönderildi');
    for (const tt of x.tourists) assert.equal(to(x.s, tt.endpoint)[0].body, 'Merhaba');
  } finally { await x.s.stop(); await mock.stop(); }
});

test('duyuru (yapay zekâ yok): beklemeden gider; 410 gelirse abonelik silinir, istek 200 döner (Karar C)', async () => {
  const x = await setup({ PUSH_FAKE_STATUS: '410' }, { langs: ['tr'] });
  try {
    const r = await x.s.post(`/api/tours/${x.T.id}/announcements`, { token: x.G, body: { text: 'Selam' } });
    assert.equal(r.status, 200);
    await waitFor(() => to(x.s, x.tourists[0].endpoint).length === 1);
    assert.equal(to(x.s, x.tourists[0].endpoint)[0].body, 'Selam');
    await waitFor(() => !(JSON.parse(fs.readFileSync(path.join(x.s.dataDir, 'db.json'), 'utf8')).pushSubs || []).some((p) => p.endpoint === x.tourists[0].endpoint));
  } finally { await x.s.stop(); }
});

test('program kaydırma duyurusu turistlere bildirilir', async () => {
  const x = await setup({}, { langs: ['tr'] });
  try {
    const tour = ok(await x.s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour;
    ok(await x.s.post(`/api/tours/${x.T.id}/shift`, { token: x.G, body: { dayId: tour.days[0].id, minutes: 15, announce: true } }));
    await waitFor(() => to(x.s, x.tourists[0].endpoint).length === 1);
    assert.match(to(x.s, x.tourists[0].endpoint)[0].body, /Program güncellendi/);
    assert.equal(to(x.s, x.guideEp).length, 0);
  } finally { await x.s.stop(); }
});

test('yoklama: turistlere "Yoklama: <etiket>" dil karşılığıyla, tag rollcall-<id>', async () => {
  const x = await setup();
  try {
    const r = ok(await x.s.post(`/api/tours/${x.T.id}/rollcall`, { token: x.G, body: { label: 'Otobüs' } }));
    const id = r.tour.rollCall.id;
    await waitFor(() => x.tourists.every((tt) => to(x.s, tt.endpoint).length === 1));
    for (const tt of x.tourists) {
      const m = to(x.s, tt.endpoint)[0];
      assert.equal(m.body, t(tt.lang, 'rollcall', { label: 'Otobüs' }));
      assert.equal(m.tag, 'rollcall-' + id);
    }
    assert.equal(to(x.s, x.tourists[0].endpoint)[0].body, 'Yoklama: Otobüs');
    assert.notEqual(to(x.s, x.tourists[1].endpoint)[0].body, 'Yoklama: Otobüs');
    assert.equal(to(x.s, x.guideEp).length, 0);
  } finally { await x.s.stop(); }
});

test('kayıp uyarısı: rehbere ve yardımcı rehbere ad soyadla; turistlere ve ilgisiz rehbere gitmez', async () => {
  const x = await setup();
  try {
    const g2 = await mkGuide(x.s, x.admin, 'yardimci');
    const g3 = await mkGuide(x.s, x.admin, 'ilgisiz');
    const ep2 = ep(), ep3 = ep();
    ok(await x.s.post('/api/push/subscribe', { token: g2.token, body: { subscription: subBody(ep2), lang: 'tr' } }));
    ok(await x.s.post('/api/push/subscribe', { token: g3.token, body: { subscription: subBody(ep3), lang: 'tr' } }));
    ok(await x.s.post(`/api/tours/${x.T.id}/assistants`, { token: x.G, body: { email: g2.guide.email } }));
    ok(await x.s.post(`/api/tours/${x.T.id}/lost`, { token: x.tourists[0].token, body: { phone: '0532 111 22 33' } }));
    await waitFor(() => to(x.s, x.guideEp).length === 1 && to(x.s, ep2).length === 1);
    for (const e of [x.guideEp, ep2]) {
      const m = to(x.s, e)[0];
      assert.equal(m.body, `${x.tourists[0].name} grubu kaybetti`);
      assert.equal(m.title, 'Ege Turu');
      assert.match(m.tag, /^alert-/);
    }
    // aynı uyarı tekrar basılınca yeni bildirim yok
    ok(await x.s.post(`/api/tours/${x.T.id}/lost`, { token: x.tourists[0].token, body: {} }));
    await sleep(150);
    assert.equal(to(x.s, x.guideEp).length, 1);
    assert.equal(to(x.s, ep3).length, 0);
    for (const tt of x.tourists) assert.equal(to(x.s, tt.endpoint).length, 0);
    assert.ok(!JSON.stringify(outbox(x.s)).includes('0532'));
  } finally { await x.s.stop(); }
});

test('soru: rehbere ilk 120 karakter; turistlere gitmez', async () => {
  const x = await setup();
  try {
    const long = 'Soru ' + 'a'.repeat(300);
    ok(await x.s.post(`/api/tours/${x.T.id}/questions`, { token: x.tourists[1].token, body: { text: long } }), 201);
    await waitFor(() => to(x.s, x.guideEp).length === 1);
    const m = to(x.s, x.guideEp)[0];
    assert.match(m.tag, /^q-/);
    assert.ok(m.body.includes('Soru ' + 'a'.repeat(115)));
    assert.ok(!m.body.includes('a'.repeat(116)), 'ilk 120 karakter');
    await sleep(100);
    for (const tt of x.tourists) assert.equal(to(x.s, tt.endpoint).length, 0);
  } finally { await x.s.stop(); }
});

// Turun yerel saatiyle "şimdi + dk" -> HH:MM
function hhmm(dk, tz = 'Europe/Istanbul', from = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(from.getTime() + dk * 60000)).map((q) => [q.type, q.value]));
  return `${p.hour}:${p.minute}`;
}

test('kalkış: 10 dk kala bir kez; saat değişince tekrar; yeniden başlatınca tekrar yok; gizlilik', async () => {
  const now = new Date(); // tek an: tüm saatler ve tick bu andan türetilir
  const tz = middayZone(now); // yerel saat ≈ 12:00: gece yarısında kırılmaz
  const x = await setup({}, { langs: ['tr', 'de'], tz });
  let s2;
  try {
    const put = (time, s = x.s) => s.put(`/api/tours/${x.T.id}/meeting`, { token: x.G, body: { meeting: { name: 'Otel Lobisi', time, note: 'Oda 412 PIN' } } });
    const t10 = hhmm(10, tz, now), t11 = hhmm(11, tz, now);
    const doTick = async (s = x.s) => ok(await s.post('/api/_test/tick', { body: { at: now.toISOString() } }));
    ok(await put(hhmm(30, tz, now)));
    await doTick(); await sleep(200);
    assert.equal(to(x.s, x.tourists[0].endpoint).length, 0, '30 dk kala yok');
    ok(await put(t10));
    await doTick();
    await waitFor(() => x.tourists.every((tt) => to(x.s, tt.endpoint).length === 1));
    const m0 = to(x.s, x.tourists[0].endpoint)[0], m1 = to(x.s, x.tourists[1].endpoint)[0];
    assert.equal(m0.body, t('tr', 'departure', { time: t10, place: 'Otel Lobisi' }));
    assert.equal(m1.body, t('de', 'departure', { time: t10, place: 'Otel Lobisi' }));
    assert.match(m0.tag, /^dep-/);
    assert.equal(to(x.s, x.guideEp).length, 0);
    await doTick(); await sleep(200);
    assert.equal(to(x.s, x.tourists[0].endpoint).length, 1, 'ikinci çağrıda yok');
    // yeniden başlatma: kayıt diskte, tekrar gönderilmez
    const dir = x.s.dataDir;
    await x.s.stop();
    s2 = await startServer({}, dir);
    await doTick(s2); await sleep(200);
    assert.equal(to(s2, x.tourists[0].endpoint).length, 1, 'yeniden başlatınca tekrar yok');
    // buluşma saati değişti (hala 9-11 dk penceresinde)
    ok(await put(t11, s2));
    await doTick(s2);
    await waitFor(() => to(s2, x.tourists[0].endpoint).length === 2);
    // gizlilik: turist bildirimlerinde PIN, oda, telefon yok
    const db = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
    const tourist = outbox(s2).filter((o) => x.tourists.some((tt) => tt.endpoint === o.endpoint));
    const text = tourist.map((o) => `${o.title} ${o.body}`).join('\n');
    assert.ok(tourist.length >= 3 && db.participants.some((p) => p.pin));
    for (const p of db.participants) assert.ok(!new RegExp(`\\b${p.pin}\\b`).test(text), 'pin');
    assert.ok(!/oda|412|room/i.test(text));
    assert.ok(!/\b05\d{2}\b/.test(text));
  } finally { await (s2 || x.s).stop().catch(() => {}); }
});

test('kalkış: pencere dışı: 7 ve 14 dk kala gönderilmez', async () => {
  const now = new Date();
  const tz = middayZone(now);
  const x = await setup({}, { langs: ['tr'], tz });
  try {
    for (const dk of [7, 14]) {
      ok(await x.s.put(`/api/tours/${x.T.id}/meeting`, { token: x.G, body: { meeting: { name: 'Meydan', time: hhmm(dk, tz, now) } } }));
      ok(await x.s.post('/api/_test/tick', { body: { at: now.toISOString() } }));
    }
    await sleep(200);
    assert.equal(to(x.s, x.tourists[0].endpoint).length, 0);
  } finally { await x.s.stop(); }
});

test('kalkış: turun kendi saat diliminde 9-11 dk kala gider; başka dilimin saatiyle gitmez', async () => {
  const now = new Date();
  const tz = middayZone(now);
  const x = await setup({}, { langs: ['tr'], tz });
  try {
    const n = middayOffset(now);
    const otherZone = gmtZone(n + 5 <= 14 ? n + 5 : n - 5); // yerel saat ≈ 17:xx ya da 07:xx
    const put = (time) => x.s.put(`/api/tours/${x.T.id}/meeting`, { token: x.G, body: { meeting: { name: 'Iskele', time } } });
    const tick = () => x.s.post('/api/_test/tick', { body: { at: now.toISOString() } });
    const wrong = hhmm(10, otherZone, now), right = hhmm(10, tz, now);
    assert.notEqual(wrong, right);
    ok(await put(wrong));
    ok(await tick()); await sleep(200);
    assert.equal(to(x.s, x.tourists[0].endpoint).length, 0, 'yanlış dilim');
    ok(await put(right));
    ok(await tick());
    await waitFor(() => to(x.s, x.tourists[0].endpoint).length === 1);
    assert.equal(to(x.s, x.tourists[0].endpoint)[0].body, t('tr', 'departure', { time: right, place: 'Iskele' }));
  } finally { await x.s.stop().catch(() => {}); }
});

test('kalkış: saat dilimi yoksa Europe/Istanbul varsayılır (gece yarısına yakın saatlerde doğrulanmaz)', async () => {
  const now = new Date();
  const local = hhmm(0, 'Europe/Istanbul', now);
  const mins = Number(local.slice(0, 2)) * 60 + Number(local.slice(3));
  if (mins < 20 || mins > 23 * 60 + 40) { console.log('not: İstanbul yerel saati gece yarısına yakın, varsayılan dilim testi atlandı'); return; }
  const x = await setup({}, { langs: ['tr'] });
  try {
    const time = hhmm(10, 'Europe/Istanbul', now);
    ok(await x.s.put(`/api/tours/${x.T.id}/meeting`, { token: x.G, body: { meeting: { name: 'Meydan', time } } }));
    ok(await x.s.post('/api/_test/tick', { body: { at: now.toISOString() } }));
    await waitFor(() => to(x.s, x.tourists[0].endpoint).length === 1);
  } finally { await x.s.stop(); }
});
