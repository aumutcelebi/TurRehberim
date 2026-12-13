// Gün özeti (Paket F, görev 4): saf özet üretimi, 20:00 zamanlayıcısı, rehber denetimi ve uçlar.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer } = require('./helpers');
const { buildSummary } = require('../src/ozet');
const { zoneParts } = require('../src/zaman');

const NOW = new Date('2030-01-01T17:00:00Z'); // Europe/Istanbul 20:00, 2030-01-01
const noWeather = () => null;
const it = (title, o = {}) => ({ type: 'activity', title, time: '', done: false, description: '', ...o });
const mkTour = (days, extra = {}) => ({ id: 't1', title: 'Ege Turu', languages: ['tr', 'en', 'de', 'fr', 'es'], days, meeting: null, ...extra });
const D1 = (items, extra = {}) => ({ id: 'd1', date: '2030-01-01', title: 'Efes Günü', items, ...extra });
const D2 = (items, extra = {}) => ({ id: 'd2', date: '2030-01-02', title: 'Pamukkale', items, ...extra });
const sum = (tour, lang = 'tr', o = {}) => buildSummary(tour, lang, { now: NOW, forecastFor: noWeather, ...o });

test('bugün: bitmiş etkinlikler varsa yalnız onlar; yoksa günün etkinlik+yemekleri; transfer/otel yok; en fazla 5', () => {
  const a = sum(mkTour([D1([it('Efes', { done: true }), it('Meryem Ana'), it('Öğle', { type: 'meal', done: true }), it('Transfer', { type: 'transfer', done: true }), it('Otel', { type: 'hotel', done: true })])]));
  assert.equal(a.lines[0], 'Bugün: Efes · Öğle');
  const b = sum(mkTour([D1([it('Efes'), it('Meryem Ana'), it('Öğle', { type: 'meal' }), it('Transfer', { type: 'transfer' }), it('Otel', { type: 'hotel' })])]));
  assert.equal(b.lines[0], 'Bugün: Efes · Meryem Ana · Öğle');
  const six = sum(mkTour([D1(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((x) => it(x)))]));
  assert.equal(six.lines[0], 'Bugün: A · B · C · D · E');
});

test('bugün tur günü değilse null', () => {
  assert.equal(sum(mkTour([{ ...D1([it('X')]), date: '2030-01-05' }])), null);
  assert.equal(sum(mkTour([{ ...D1([it('X')]), date: '' }])), null);
  assert.equal(sum(mkTour([D1([it('X')])]), 'tr', { now: new Date('2030-01-03T17:00:00Z') }), null); // tur bitti
});

test('yarın: gün başlığı + ilk program; buluşma yarına ayarlıysa buluşma satırı', () => {
  const tour = mkTour([D1([it('Efes')]), D2([it('Hierapolis', { time: '09:30' }), it('Havuz', { time: '14:00' })])], { meeting: { name: 'Otel lobisi', time: '08:45', date: '2030-01-02' } });
  const s = sum(tour);
  assert.equal(s.lines[1], 'Yarın: Pamukkale — ilk program 09:30 Hierapolis');
  assert.ok(s.lines.includes('Buluşma 08:45, Otel lobisi'));
  // buluşma bugüne aitse eklenmez
  const t2 = mkTour([D1([it('Efes')]), D2([it('Hierapolis')])], { meeting: { name: 'Lobi', time: '08:45', date: '2030-01-01' } });
  assert.ok(!sum(t2).lines.some((l) => l.startsWith('Buluşma')));
  // saati olmayan ilk program yalnız başlık
  assert.equal(sum(mkTour([D1([it('Efes')]), D2([it('Hierapolis')])])).lines[1], 'Yarın: Pamukkale — ilk program Hierapolis');
  assert.equal(sum(mkTour([D1([it('Efes')]), D2([it('Hierapolis', { time: '09:30' })])]), 'de').lines[1], 'Morgen: Pamukkale — erster Programmpunkt um 09:30: Hierapolis');
  assert.equal(sum(mkTour([D1([it('Efes')]), D2([it('Hierapolis')])]), 'es').lines[1], 'Mañana: Pamukkale — primera actividad: Hierapolis');
  assert.equal(sum(mkTour([D1([it('Efes')]), D2([it('Hierapolis', { time: '09:30' })])]), 'fr').lines[1], 'Demain : Pamukkale — première activité à 09:30 : Hierapolis');
  assert.match(sum(mkTour([D1([it('Efes')]), D2([it('x')], { prepNote: 'n', title: 'Camii' })]), 'es').lines.join('\n'), /No olvides:/);
  // push gövdesi: 1. ve 2. satır
  assert.equal(s.push.body, s.lines.slice(0, 2).join('\n'));
  assert.equal(s.push.title, 'Ege Turu');
});

const prep = (tomorrowItems, dayExtra = {}, fc = noWeather) => {
  const s = sum(mkTour([D1([it('Efes')]), D2(tomorrowItems, dayExtra)]), 'tr', { forecastFor: fc });
  return s.lines.find((l) => l.startsWith('Hazırlık:')) || '';
};
test('hazırlık: cami → kıyafet; kilise/church/mosque; büyük-küçük ve Türkçe karakter duyarsız', () => {
  for (const w of ['Sultanahmet CAMİİ', 'Cami gezisi', 'Blue Mosque', 'Meryem Ana KİLİSE', 'old church', 'Selimiye Camii']) {
    assert.match(prep([it(w)]), /omuzları ve dizleri örten/, w);
  }
  assert.match(prep([it('x')], { title: 'Camii turu' }), /omuzları/);
  assert.match(prep([it('x')], { description: 'mosque' }), /omuzları/);
  assert.equal(prep([it('Çarşı')]), '');
  for (const w of ['Camino de Santiago', 'Camiseta pazarı', 'Camille ile akşam']) assert.equal(prep([it(w)]), '', w);
  for (const w of ['Süleymaniye', 'Ayasofya', 'Hagia Sophia', 'Mosquée bleue', 'Camiler', 'Cami\'de namaz', 'Sultanahmet Cami']) assert.match(prep([it(w)]), /omuzları/, w);
});
test('hazırlık: flight → pasaport; ≥4 etkinlik → rahat ayakkabı', () => {
  assert.match(prep([it('Uçuş', { type: 'flight' })]), /pasaport ve bagaj/);
  assert.match(prep([it('a'), it('b'), it('c'), it('d')]), /rahat ayakkabı/);
  assert.doesNotMatch(prep([it('a'), it('b'), it('c'), it('Yemek', { type: 'meal' })]), /rahat ayakkabı/);
});
test('hazırlık: hava kuralları (yağış ≥50 şemsiye, ≤10 mont, ≥30 şapka)', () => {
  const fc = (o) => () => o;
  assert.match(prep([it('a')], {}, fc({ precip: 50, tmax: 20 })), /şemsiye/);
  assert.doesNotMatch(prep([it('a')], {}, fc({ precip: 49, tmax: 20 })), /şemsiye/);
  assert.match(prep([it('a')], {}, fc({ precip: 0, tmax: 10 })), /kalın mont/);
  assert.doesNotMatch(prep([it('a')], {}, fc({ precip: 0, tmax: 11 })), /mont/);
  assert.match(prep([it('a')], {}, fc({ precip: 0, tmax: 30 })), /şapka, güneş kremi, su/);
  assert.doesNotMatch(prep([it('a')], {}, fc({ precip: 0, tmax: 29 })), /şapka/);
  // tahmin yarının tarihi ve yeri için istenir
  let asked;
  sum(mkTour([D1([it('Efes')], { location: { name: 'Bugün', lat: 1, lng: 1 } }), D2([it('a')], { location: { name: 'Yarın', lat: 2, lng: 2 } })]), 'tr', { forecastFor: (d, tour, day) => { asked = [d, day.location.name]; return null; } });
  assert.deepEqual(asked, ['2030-01-02', 'Yarın']);
});
test('hazırlık: tekne/Boğaz turu/vapur → rüzgârlık; en fazla 4', () => {
  for (const w of ['Tekne turu', 'Boat trip', 'BOĞAZ TURU', 'Bogaz turu', 'Vapur ile geçiş']) assert.match(prep([it(w)]), /rüzgârlık/, w);
  const p = prep([it('Camii'), it('Uçuş', { type: 'flight' }), it('c'), it('d'), it('Tekne')], {}, () => ({ precip: 80, tmax: 5 }));
  const items = p.replace('Hazırlık: ', '').split(', ');
  // cami(1 madde, içinde virgül yok ama ';' var), pasaport, ayakkabı, şemsiye → 4 ile sınırlı
  assert.equal(p.split(' · ').length, 4);
  assert.doesNotMatch(p, /rüzgârlık|mont/);
  assert.ok(items.length >= 1);
});

test('rehber notu sona olduğu gibi eklenir (yarının günü); çevrilmez', () => {
  const note = 'Sabah 07:00 kahvaltı <b>kaçırmayın</b>!';
  const tour = mkTour([D1([it('Efes')]), D2([it('Hierapolis')], { prepNote: note })]);
  for (const lang of ['tr', 'de']) {
    const s = sum(tour, lang);
    assert.equal(s.lines[s.lines.length - 1], note);
  }
});

test('son gün: "Turumuz bugün sona erdi", yarın/hazırlık/not yok', () => {
  const tour = mkTour([D1([it('Efes', { done: true })])], { meeting: { name: 'L', time: '08:00', date: '2030-01-02' } });
  tour.days[0].prepNote = 'x';
  const s = sum(tour);
  assert.deepEqual(s.lines, ['Bugün: Efes', "Turumuz bugün sona erdi — hatıra kartınız Günüm'de"]);
  assert.ok(!s.lines.some((l) => /^(Yarın|Hazırlık|Buluşma)/.test(l)));
});

test('beş dilde üretilir; Türkçe kalıp kalmaz, yer adları olduğu gibi', () => {
  const tour = mkTour([D1([it('Efes Antik Kenti', { done: true })]), D2([it('Sultanahmet Camii', { time: '09:00' }), it('Uçuş', { type: 'flight' })], { title: 'İstanbul Günü', prepNote: 'Not' })], { meeting: { name: 'Otel Lobisi', time: '08:00', date: '2030-01-02' } });
  const tr = sum(tour, 'tr').lines;
  for (const lang of ['en', 'de', 'fr', 'es']) {
    const s = sum(tour, lang);
    assert.equal(s.lines.length, tr.length, lang);
    const text = s.lines.slice(0, -1).join('\n');
    for (const w of ['Bugün', 'Yarın', 'Buluşma', 'Hazırlık', 'ilk program', 've bagaj', 'örten', 'sona erdi']) assert.ok(!text.includes(w), `${lang}: ${w}`);
    assert.ok(text.includes('Efes Antik Kenti') && text.includes('İstanbul Günü') && text.includes('Otel Lobisi') && text.includes('Sultanahmet Camii'), lang);
  }
  const end = sum(mkTour([D1([it('Efes')])]), 'de').lines;
  assert.ok(!end.join(' ').includes('sona erdi'));
  assert.equal(sum(tour, 'xx').lines[0], tr[0]); // bilinmeyen dil → tr
});

// ---------- Sunucu: zamanlayıcı, rehber denetimi, uçlar ----------
const PW = 'cok-gizli-sifre-1';
const ok = (r, status = 200) => { assert.equal(r.status, status, `beklenen ${status}, gelen ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch {} await sleep(40); } throw new Error('waitFor zaman aşımı'); };
let n = 0;
const subBody = (endpoint) => ({ endpoint, keys: { p256dh: 'BPubKey' + 'A'.repeat(80), auth: 'AuthKey' + 'B'.repeat(14) } });
const outbox = (s) => { try { return fs.readFileSync(path.join(s.dataDir, 'push-outbox.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const to = (s, endpoint) => outbox(s).filter((x) => x.endpoint === endpoint);
const readDb = (s) => JSON.parse(fs.readFileSync(path.join(s.dataDir, 'db.json'), 'utf8'));
const AT = (hhmm, date = '2030-01-01') => { const [h, m] = hhmm.split(':').map(Number); return new Date(Date.parse(`${date}T00:00:00Z`) + ((h - 3) * 60 + m) * 60000).toISOString(); }; // Istanbul yerel saati → UTC

async function setup(days) {
  const s = await startServer();
  const admin = ok(await s.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  ok(await s.put('/api/setup/push', { body: { subject: 'mailto:x@ornek.com' } }));
  const g = ok(await s.post('/api/guides/register', { body: { name: 'Rehber Bir', email: 'g@x.com', password: PW, phone: '0555', kokartNo: 'KK1', consent: true } }), 201);
  ok(await s.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  const G = g.token;
  const T = ok(await s.post('/api/tours', { token: G, body: { title: 'Ege Turu', days } }), 201).tour;
  ok(await s.put(`/api/tours/${T.id}`, { token: G, body: { languages: ['tr', 'de', 'en'] } }));
  const tourists = [];
  for (const lang of ['tr', 'de']) {
    const j = ok(await s.post('/api/join', { body: { code: T.code, firstName: 'Turist', lastName: 'Soyad' + lang, consent: true } }), 201);
    const e = `https://fcm.googleapis.com/fcm/send/ozet-${++n}`;
    ok(await s.post('/api/push/subscribe', { token: j.token, body: { subscription: subBody(e), lang } }));
    tourists.push({ token: j.token, endpoint: e, lang });
  }
  const guideEp = `https://fcm.googleapis.com/fcm/send/ozet-${++n}`;
  ok(await s.post('/api/push/subscribe', { token: G, body: { subscription: subBody(guideEp), lang: 'tr' } }));
  return { s, G, T, tourists, guideEp, admin };
}
const tick = async (s, at) => ok(await s.post('/api/_test/tick', { body: { at } }));
const DAYS = [
  { date: '2030-01-01', title: 'Efes Günü', items: [{ title: 'Efes Antik Kenti', time: '10:00' }] },
  { date: '2030-01-02', title: 'Pamukkale', items: [{ title: 'Hierapolis', time: '09:30' }] },
];
const sumTags = (s, ep) => to(s, ep).filter((x) => /^sum-/.test(x.tag));

test('zamanlayıcı: 19:59 göndermez, 20:00 bir kez, tekrar tick ve yeniden başlatmada göndermez', async () => {
  const x = await setup(DAYS);
  let s = x.s;
  try {
    await s.stop();
    const f = path.join(s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours[0].timezone = 'Europe/Istanbul'; fs.writeFileSync(f, JSON.stringify(db));
    s = await startServer({}, s.dataDir);
    await tick(s, AT('19:59'));
    await sleep(150);
    assert.equal(sumTags(s, x.tourists[0].endpoint).length, 0);
    await tick(s, AT('20:00'));
    await waitFor(() => x.tourists.every((tt) => sumTags(s, tt.endpoint).length === 1));
    const m = sumTags(s, x.tourists[0].endpoint)[0];
    assert.equal(m.title, 'Ege Turu');
    assert.equal(m.tag, `sum-${x.T.id}-2030-01-01`);
    assert.equal(m.body, 'Bugün: Efes Antik Kenti\nYarın: Pamukkale — ilk program 09:30 Hierapolis');
    assert.match(sumTags(s, x.tourists[1].endpoint)[0].body, /^Heute: Efes Antik Kenti\nMorgen: Pamukkale — erster Programmpunkt um 09:30: Hierapolis$/);
    assert.equal(to(s, x.guideEp).filter((o) => /^sum-/.test(o.tag)).length, 0, 'rehber özeti almaz');
    assert.equal(readDb(s).tours[0].summarySentFor, '2030-01-01');
    await tick(s, AT('20:15')); await sleep(150);
    assert.equal(sumTags(s, x.tourists[0].endpoint).length, 1);
    await s.stop(); s = await startServer({}, s.dataDir);
    await tick(s, AT('20:30')); await sleep(150);
    assert.equal(sumTags(s, x.tourists[0].endpoint).length, 1, 'yeniden başlatmada tekrar yok');
  } finally { await s.stop(); }
});

test('zamanlayıcı: 00:10 önceki günü göndermez; summaryOff ve tur günü olmayan gün göndermez', async () => {
  const x = await setup(DAYS);
  let s = x.s;
  try {
    await s.stop();
    const f = path.join(s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours[0].timezone = 'Europe/Istanbul'; fs.writeFileSync(f, JSON.stringify(db));
    s = await startServer({}, s.dataDir);
    // sunucu 20:00-23:59 kapalıydı: 00:10'da (2030-01-02) 1 Ocak özeti gitmez; 2 Ocak henüz 20:00 değil
    await tick(s, AT('00:10', '2030-01-02')); await sleep(150);
    assert.equal(outbox(s).filter((o) => /^sum-/.test(o.tag)).length, 0);
    // tur günü değil (tur öncesi ve sonrası)
    await tick(s, AT('20:05', '2029-12-31')); await tick(s, AT('20:05', '2030-01-03')); await sleep(150);
    assert.equal(outbox(s).filter((o) => /^sum-/.test(o.tag)).length, 0);
    // summaryOff
    const r = ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { summaryOff: true } }));
    assert.equal(r.tour.summaryOff, true);
    await tick(s, AT('19:30')); await tick(s, AT('20:05')); await sleep(150);
    assert.equal(outbox(s).filter((o) => /^sum/.test(o.tag)).length, 0);
    assert.equal(readDb(s).tours[0].summarySentFor || '', '');
    // tekrar açılınca gider
    ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { summaryOff: false } }));
    await tick(s, AT('20:05'));
    await waitFor(() => sumTags(s, x.tourists[0].endpoint).length === 1);
    // yanlış tip reddedilir
    assert.equal((await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { summaryOff: 'evet' } })).status, 400);
  } finally { await s.stop(); }
});

test('zamanlayıcı: 19:30 rehbere haber bir kez; send-now yapıldıysa haber de özet de gitmez', async () => {
  const x = await setup(DAYS);
  let s = x.s;
  try {
    await s.stop();
    const f = path.join(s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours[0].timezone = 'Europe/Istanbul'; fs.writeFileSync(f, JSON.stringify(db));
    s = await startServer({}, s.dataDir);
    await tick(s, AT('19:29')); await sleep(120);
    assert.equal(to(s, x.guideEp).length, 0);
    await tick(s, AT('19:30'));
    await waitFor(() => to(s, x.guideEp).length === 1);
    const m = to(s, x.guideEp)[0];
    assert.equal(m.body, 'Akşam özeti 20:00\'de gidecek — önizle ya da kapat');
    assert.equal(m.tag, `sumh-${x.T.id}-2030-01-01`);
    assert.equal(m.title, 'Ege Turu');
    await tick(s, AT('19:45')); await sleep(150);
    assert.equal(to(s, x.guideEp).length, 1);
    assert.equal(readDb(s).tours[0].summaryHeadsFor, '2030-01-01');
    for (const tt of x.tourists) assert.equal(to(s, tt.endpoint).length, 0, 'turiste haber gitmez');
    await s.stop(); s = await startServer({}, s.dataDir);
    await tick(s, AT('19:50')); await sleep(150);
    assert.equal(to(s, x.guideEp).length, 1, 'yeniden başlatmada tekrar yok');
  } finally { await s.stop(); }
});

// Uç testleri gerçek saati kullanır: tur günü "şu an" turun saat diliminde bugün olacak şekilde kurulur.
async function setupToday() {
  const tz = 'Europe/Istanbul';
  const today = zoneParts(tz, new Date()).date;
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
  const days = [{ date: today, title: 'Bugünkü', items: [{ title: 'Efes', time: '10:00' }] }, { date: tomorrow, title: 'Yarınki', items: [{ title: 'Pamukkale', time: '09:30' }] }];
  const x = await setup(days);
  await x.s.stop();
  const f = path.join(x.s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
  db.tours[0].timezone = tz; fs.writeFileSync(f, JSON.stringify(db));
  x.s = await startServer({}, x.s.dataDir);
  x.today = today; x.tomorrow = tomorrow;
  return x;
}

// Gönderim ucu 00:00-05:00 arasında reddeder; gerçek saatten bağımsız olmak için turun yerel öğlesini (10:00) ?at= ile veririz.
const noon = (x) => `?at=${encodeURIComponent(x.today + 'T07:00:00Z')}`;

test('send-now: şimdi gider, aynı akşam 20:00 tekrar gitmez; ikinci send 409', async () => {
  const x = await setupToday();
  const s = x.s;
  try {
    const r = ok(await s.post(`/api/tours/${x.T.id}/summary/send${noon(x)}`, { token: x.G }));
    assert.ok(r.sentAt);
    await waitFor(() => x.tourists.every((tt) => sumTags(s, tt.endpoint).length === 1));
    assert.equal(readDb(s).tours[0].summarySentFor, x.today);
    const again = await s.post(`/api/tours/${x.T.id}/summary/send${noon(x)}`, { token: x.G });
    assert.equal(again.status, 409);
    await tick(s, new Date(Date.parse(x.today + 'T17:00:00Z')).toISOString()); await sleep(200);
    assert.equal(sumTags(s, x.tourists[0].endpoint).length, 1);
    assert.equal(to(s, x.guideEp).length, 0, 'gönderildiyse rehbere haber gitmez');
    // tourist send yapamaz
    assert.equal((await s.post(`/api/tours/${x.T.id}/summary/send${noon(x)}`, { token: x.tourists[0].token })).status, 403);
  } finally { await s.stop(); }
});

test('send-now: tur günü değilse 400, summaryOff ise 400', async () => {
  const x = await setup(DAYS); // 2030 günleri: bugün tur günü değil
  try {
    assert.equal((await x.s.post(`/api/tours/${x.T.id}/summary/send`, { token: x.G })).status, 400);
  } finally { await x.s.stop(); }
  const y = await setupToday();
  try {
    ok(await y.s.put(`/api/tours/${y.T.id}`, { token: y.G, body: { summaryOff: true } }));
    assert.equal((await y.s.post(`/api/tours/${y.T.id}/summary/send${noon(y)}`, { token: y.G })).status, 400);
  } finally { await y.s.stop(); }
});

test('GET summary: rehber Türkçe önizleme; turist ?lang= (tur dillerinden) ile; sentAt; prepNote düzeltmesi karta yansır', async () => {
  const x = await setupToday();
  const s = x.s;
  try {
    const g = ok(await s.get(`/api/tours/${x.T.id}/summary`, { token: x.G }));
    assert.deepEqual(Object.keys(g).sort(), ['lines', 'off', 'sentAt']);
    assert.equal(g.sentAt, null); assert.equal(g.off, false);
    assert.equal(g.lines[0], 'Bugün: Efes');
    assert.equal((await s.get(`/api/tours/${x.T.id}/summary?lang=de`, { token: x.G })).data.lines[0], 'Bugün: Efes', 'rehber hep Türkçe');
    const de = ok(await s.get(`/api/tours/${x.T.id}/summary?lang=de`, { token: x.tourists[0].token }));
    assert.equal(de.lines[0], 'Heute: Efes');
    assert.equal(ok(await s.get(`/api/tours/${x.T.id}/summary?lang=fr`, { token: x.tourists[0].token })).lines[0], 'Bugün: Efes', 'tur dillerinde olmayan → ilk tur dili');
    assert.equal(ok(await s.get(`/api/tours/${x.T.id}/summary`, { token: x.tourists[1].token })).lines[0], 'Bugün: Efes');
    // rehber notu: günün prepNote'u, 500 ile sınırlı; sonradan düzeltilirse GET güncel
    const tour = ok(await s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour;
    const days = tour.days.map((d, i) => (i === 1 ? { ...d, prepNote: 'Kahvaltı 07:00' } : d));
    ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { days } }));
    const withNote = ok(await s.get(`/api/tours/${x.T.id}/summary`, { token: x.G }));
    assert.equal(withNote.lines.at(-1), 'Kahvaltı 07:00');
    const long = days.map((d, i) => (i === 1 ? { ...d, prepNote: 'a'.repeat(900) } : d));
    const t2 = ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { days: long } }));
    assert.equal(t2.tour.days[1].prepNote.length, 500);
    ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { days } }));
    // gönder → sentAt; not düzeltilirse kart güncellenir, giden bildirim aynı kalır
    ok(await s.post(`/api/tours/${x.T.id}/summary/send${noon(x)}`, { token: x.G }));
    await waitFor(() => sumTags(s, x.tourists[0].endpoint).length === 1);
    ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { days: days.map((d, i) => (i === 1 ? { ...d, prepNote: 'Yeni not' } : d)) } }));
    const after = ok(await s.get(`/api/tours/${x.T.id}/summary`, { token: x.tourists[0].token }));
    assert.ok(after.sentAt);
    assert.equal(after.lines.at(-1), 'Yeni not');
    assert.ok(!sumTags(s, x.tourists[0].endpoint)[0].body.includes('Yeni not'));
    // başka turun turisti ve oturumsuz erişemez
    assert.equal((await s.get(`/api/tours/${x.T.id}/summary`)).status, 401);
  } finally { await s.stop(); }
});

test('GET summary: gece yarısından sonra gönderilen günün özeti (ertesi gün) yeniden üretilir', async () => {
  // Gönderilmiş özet için kart ertesi gün 12:00'ye kadar görünür: dünün özeti dünün tarihine göre üretilmeli
  const { addDays } = require('../src/zaman');
  const { summaryDate } = require('../src/ozet');
  assert.equal(summaryDate({ summarySentFor: '2030-01-01' }, '2030-01-02', 9 * 60), '2030-01-01');
  assert.equal(summaryDate({ summarySentFor: '2030-01-01' }, '2030-01-02', 12 * 60 + 30), '2030-01-02');
  assert.equal(summaryDate({ summarySentFor: '2030-01-01' }, '2030-01-02', 19 * 60 + 45), '2030-01-02');
  assert.equal(summaryDate({ summarySentFor: '2030-01-01' }, '2030-01-01'), '2030-01-01');
  assert.equal(summaryDate({ summarySentFor: '2029-12-30' }, '2030-01-02'), '2030-01-02');
  assert.equal(summaryDate({}, '2030-01-02'), '2030-01-02');
  assert.equal(addDays('2030-01-01', 1), '2030-01-02');
});

test('GET summary: 2. günde 19:45 ve 12:30 o günün özeti (sentAt null); 09:00 dünün özeti sentAt ile (turist)', async () => {
  const x = await setup(DAYS);
  let s = x.s;
  try {
    await s.stop();
    const f = path.join(s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours[0].timezone = 'Europe/Istanbul'; fs.writeFileSync(f, JSON.stringify(db));
    s = await startServer({}, s.dataDir);
    await tick(s, AT('20:00'));
    await waitFor(() => sumTags(s, x.tourists[0].endpoint).length === 1);
    const get = async (hhmm, token = x.G) => ok(await s.get(`/api/tours/${x.T.id}/summary?at=${encodeURIComponent(AT(hhmm, '2030-01-02'))}`, { token }));
    const morning = await get('09:00', x.tourists[0].token);
    assert.equal(morning.lines[0], 'Bugün: Efes Antik Kenti');
    assert.ok(morning.sentAt);
    const noon = await get('12:30');
    assert.equal(noon.lines[0], 'Bugün: Hierapolis'); assert.equal(noon.sentAt, null);
    const eve = await get('19:45'); assert.equal(eve.lines[0], 'Bugün: Hierapolis'); assert.equal(eve.sentAt, null);
    assert.equal((await get('19:45', x.tourists[0].token)).lines[0], 'Bugün: Hierapolis');
  } finally { await s.stop(); }
});

test('turist tur yanıtında prepNote ve özet denetim alanları yok; rehber görür', async () => {
  const x = await setupToday();
  try {
    const tour = ok(await x.s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour;
    ok(await x.s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { summaryOff: true, days: tour.days.map((d) => ({ ...d, prepNote: 'gizli not' })) } }));
    const g = ok(await x.s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour;
    assert.equal(g.days[0].prepNote, 'gizli not'); assert.equal(g.summaryOff, true);
    const r = await x.s.get(`/api/tours/${x.T.id}`, { token: x.tourists[0].token });
    const txt = JSON.stringify(r.data);
    assert.ok(!txt.includes('prepNote') && !txt.includes('gizli not'));
    for (const k of ['summaryOff', 'summarySentFor', 'summaryHeadsFor', 'summarySentAt']) assert.ok(!txt.includes(k), k);
  } finally { await x.s.stop(); }
});

test('metinler: sumEnd sekme adını istemci sözlüğündeki gibi anar (Heute / Aujourd\'hui / My Day / Mi día)', () => {
  const dict = fs.readFileSync(path.join(__dirname, '../public/i18n.js'), 'utf8');
  const { t } = require('../src/metinler');
  const label = { en: 'My Day', de: 'Heute', fr: "Aujourd'hui", es: 'Mi día' };
  const lines = dict.split('\n').filter((l) => l.includes("'Günüm': "));
  for (const [lang, lab] of Object.entries(label)) {
    assert.ok(lines.some((l) => l.includes(`'Günüm': ${lab.includes("'") ? `"${lab}"` : `'${lab}'`}`)), `sözlük ${lang}`);
    assert.ok(t(lang, 'sumEnd').includes(lab), lang);
  }
  assert.ok(!t('de', 'sumEnd').includes('Mein Tag') && !t('fr', 'sumEnd').includes('Ma journée'));
});

test('metinler: ifade düzeltmeleri', () => {
  const { t } = require('../src/metinler');
  assert.equal(t('de', 'sumPrep', { text: 'x' }), 'Bitte denken Sie an: x');
  assert.equal(t('es', 'sumPrep', { text: 'x' }), 'No olvides: x');
  assert.equal(t('de', 'prepCoat'), 'warme Jacke');
  assert.equal(t('es', 'sumMeeting', { time: '08:00', place: 'L' }), 'Encuentro a las 08:00, L');
  assert.equal(t('en', 'sumMeeting', { time: '08:00', place: 'L' }), 'Meet at 08:00, L');
  assert.equal(t('fr', 'sumFirst', { time: '09:30', title: 'X' }), 'première activité à 09:30 : X');
});

test('varsayılan "N. Gün" başlığı turist diline çevrilir (istemciyle aynı biçimler); özel başlık olduğu gibi', () => {
  const tour = mkTour([D1([it('Efes')]), D2([it('x')], { title: '2. Gün' })]);
  assert.equal(sum(tour, 'tr').lines[1], 'Yarın: 2. Gün — ilk program x');
  assert.match(sum(tour, 'en').lines[1], /^Tomorrow: Day 2 /);
  assert.match(sum(tour, 'de').lines[1], /^Morgen: Tag 2 /);
  assert.match(sum(tour, 'fr').lines[1], /^Demain : Jour 2 /);
  assert.match(sum(tour, 'es').lines[1], /^Mañana: Día 2 /);
  assert.match(sum(mkTour([D1([it('Efes')]), D2([it('x')], { title: '2. Gün Pamukkale' })]), 'de').lines[1], /^Morgen: 2\. Gün Pamukkale /);
});

test('send-now: tur yerel 00:00-05:00 arasında 400; 05:00 ve sonrası serbest; akşam gönderimi engellenmez', async () => {
  const x = await setup(DAYS);
  let s = x.s;
  try {
    await s.stop();
    const f = path.join(s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours[0].timezone = 'Europe/Istanbul'; fs.writeFileSync(f, JSON.stringify(db));
    s = await startServer({}, s.dataDir);
    const send = (hhmm, date) => s.post(`/api/tours/${x.T.id}/summary/send?at=${encodeURIComponent(AT(hhmm, date))}`, { token: x.G });
    const r = await send('00:30', '2030-01-02');
    assert.equal(r.status, 400); assert.match(r.data.error, /Gece yarısından sonra/);
    assert.equal((await send('04:59', '2030-01-02')).status, 400);
    assert.equal(readDb(s).tours[0].summarySentFor || '', '');
    ok(await send('10:00', '2030-01-02')); // 05:00 sonrası serbest
    assert.equal(readDb(s).tours[0].summarySentFor, '2030-01-02');
  } finally { await s.stop(); }
});

test('GET summary: rehber öğleden önce de bugünün özetini önizler; turist dünkü gönderilmiş özeti görür', async () => {
  const x = await setup(DAYS);
  let s = x.s;
  try {
    await s.stop();
    const f = path.join(s.dataDir, 'db.json'); const db = JSON.parse(fs.readFileSync(f, 'utf8'));
    db.tours[0].timezone = 'Europe/Istanbul'; fs.writeFileSync(f, JSON.stringify(db));
    s = await startServer({}, s.dataDir);
    await tick(s, AT('20:00'));
    await waitFor(() => sumTags(s, x.tourists[0].endpoint).length === 1);
    const get = async (hhmm, token) => ok(await s.get(`/api/tours/${x.T.id}/summary?at=${encodeURIComponent(AT(hhmm, '2030-01-02'))}`, { token }));
    const g = await get('09:00', x.G);
    assert.equal(g.lines[0], 'Bugün: Hierapolis'); assert.equal(g.sentAt, null);
    const t = await get('09:00', x.tourists[0].token);
    assert.equal(t.lines[0], 'Bugün: Efes Antik Kenti'); assert.ok(t.sentAt);
  } finally { await s.stop(); }
});

test('prep-note ucu: yalnız notu değiştirir; eş düzenlemeleri ezmez; 500 sınırı; 404; yetki; turist notu görmez', async () => {
  const x = await setupToday();
  const s = x.s;
  try {
    const tour = ok(await s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour;
    const tmr = tour.days[1];
    // "eski kopya" alınmış; sonra başka bir düzenleme tomorrow'a etkinlik ekler
    const days = tour.days.map((d, i) => (i === 1 ? { ...d, items: [...d.items, { type: 'activity', title: 'Sonradan', time: '16:00' }] } : d));
    ok(await s.put(`/api/tours/${x.T.id}`, { token: x.G, body: { days } }));
    const r = ok(await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { token: x.G, body: { text: 'Valizler kapıda' } }));
    assert.deepEqual(r, { ok: true, prepNote: 'Valizler kapıda' });
    const after = ok(await s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour;
    assert.equal(after.days[1].prepNote, 'Valizler kapıda');
    assert.ok(after.days[1].items.some((i) => i.title === 'Sonradan'), 'eş düzenleme korunur');
    assert.equal(after.days[1].id, tmr.id);
    assert.equal((await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { token: x.G, body: { text: 'a'.repeat(501) } })).status, 400);
    assert.equal((await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { token: x.G, body: { text: 5 } })).status, 400);
    assert.equal((await s.put(`/api/tours/${x.T.id}/days/yok/prep-note`, { token: x.G, body: { text: 'x' } })).status, 404);
    assert.equal((await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { token: x.tourists[0].token, body: { text: 'x' } })).status, 403);
    assert.equal((await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { body: { text: 'x' } })).status, 401);
    ok(await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { token: x.G, body: { text: '' } }));
    assert.equal(ok(await s.get(`/api/tours/${x.T.id}`, { token: x.G })).tour.days[1].prepNote || '', '');
    ok(await s.put(`/api/tours/${x.T.id}/days/${tmr.id}/prep-note`, { token: x.G, body: { text: 'gizli not' } }));
    const tr = await s.get(`/api/tours/${x.T.id}`, { token: x.tourists[0].token });
    assert.ok(!JSON.stringify(tr.data).includes('prepNote') && !JSON.stringify(tr.data).includes('gizli not'));
    assert.equal(ok(await s.get(`/api/tours/${x.T.id}/summary`, { token: x.G })).lines.at(-1), 'gizli not');
  } finally { await s.stop(); }
});
