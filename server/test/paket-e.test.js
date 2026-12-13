// Paket E (Aralık 2026) özelliklerinin sunucu testleri.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer } = require('./helpers');

const PW = 'cok-gizli-sifre-1';
let s, G, tourist;
const ok = (r, status = 200) => { assert.equal(r.status, status, `beklenen ${status}, gelen ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };
const days = [{ date: '2030-01-01', title: 'G1', items: [{ title: 'Efes Antik Kenti', time: '10:00' }] }];

test.before(async () => {
  s = await startServer();
  const admin = ok(await s.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  const g = ok(await s.post('/api/guides/register', { body: { name: 'Rehber E', email: 'ge@x.com', password: PW, phone: '0555', kokartNo: 'KE', consent: true } }), 201);
  ok(await s.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  G = g.token;
});
test.after(() => s.stop());

test('Tur dilleri: varsayılan, doğrulama, kopyalama', async () => {
  const t = ok(await s.post('/api/tours', { token: G, body: { title: 'T', days } }), 201).tour;
  assert.deepEqual(t.languages, ['tr', 'en']);
  tourist = ok(await s.post('/api/join', { body: { code: t.code, firstName: 'Dil', lastName: 'Test', consent: true } }), 201).token;
  const u = ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { languages: ['de', 'xx', 'de', 'fr'] } })).tour;
  assert.deepEqual(u.languages, ['de', 'fr']);
  // dil verilmeyen düzenleme dilleri değiştirmez
  assert.deepEqual(ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { title: 'T2' } })).tour.languages, ['de', 'fr']);
  const c1 = ok(await s.post(`/api/tours/${t.id}/copy`, { token: G, body: { startDate: '2031-01-01' } }), 201).tour;
  assert.deepEqual(c1.languages, ['de', 'fr']);
  assert.deepEqual(ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { languages: [] } })).tour.languages, ['tr', 'en']);
  assert.deepEqual(ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { languages: 'de' } })).tour.languages, ['tr', 'en']);
  const c = ok(await s.post(`/api/tours/${t.id}/copy`, { token: G, body: { startDate: '2031-01-01' } }), 201).tour;
  assert.deepEqual(c.languages, ['tr', 'en']);
  // turist görünümünde de var
  assert.ok(Array.isArray(ok(await s.get(`/api/tours/${t.id}`, { token: tourist })).tour.languages));
  const p = ok(await s.post(`/api/tours`, { token: G, body: { title: 'D', days, languages: ['es', 'TR'] } }), 201).tour;
  assert.deepEqual(p.languages, ['es']);
});

test('Tur dilleri: eski turlara açılışta varsayılan eklenir', async () => {
  const s2 = await startServer();
  const admin = ok(await s2.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  const g = ok(await s2.post('/api/guides/register', { body: { name: 'Rehber F', email: 'gf@x.com', password: PW, phone: '0555', kokartNo: 'KF', consent: true } }), 201);
  ok(await s2.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  const t = ok(await s2.post('/api/tours', { token: g.token, body: { title: 'Eski', days } }), 201).tour;
  await s2.stop();
  const file = path.join(s2.dataDir, 'db.json');
  const db = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const x of db.tours) delete x.languages;
  fs.writeFileSync(file, JSON.stringify(db));
  const s3 = await startServer({}, s2.dataDir);
  try {
    assert.deepEqual(ok(await s3.get(`/api/tours/${t.id}`, { token: g.token })).tour.languages, ['tr', 'en']);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).tours[0].languages, ['tr', 'en']);
  } finally { await s3.stop(); }
});

// ---- Görev 2: çok dilli duyuru ----
const { startMockOpenAI } = require('./helpers');
const waitFor = async (fn, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch {} await new Promise((r) => setTimeout(r, 50)); } throw new Error('waitFor zaman aşımı'); };

async function annSetup(srv, email, kokart) {
  const admin = ok(await srv.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  const g = ok(await srv.post('/api/guides/register', { body: { name: 'Rehber Kişi', email, password: PW, phone: '0555', kokartNo: kokart, consent: true } }), 201);
  ok(await srv.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  const t = ok(await srv.post('/api/tours', { token: g.token, body: { title: 'D', days } }), 201).tour;
  const tok = ok(await srv.post('/api/join', { body: { code: t.code, firstName: 'Ayşe', lastName: 'Test', consent: true } }), 201).token;
  return { G: g.token, T: t.id, tourist: async () => ok(await srv.get(`/api/tours/${t.id}`, { token: tok })).tour };
}

test('Duyuru turun dillerine çevrilir; sınır ve gecikmeli silme', async () => {
  const mock = await startMockOpenAI({ reply: () => '{"de":"Hallo","fr":"Bonjour"}' });
  const s2 = await startServer({ OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: mock.url });
  try {
    const { G: g, T, tourist: tr } = await annSetup(s2, 'a1@x.com', 'K1');
    ok(await s2.put(`/api/tours/${T}`, { token: g, body: { languages: ['tr', 'de', 'fr'] } }));
    ok(await s2.post(`/api/tours/${T}/announcements`, { token: g, body: { text: 'Merhaba' } }));
    await waitFor(async () => (await tr()).announcements[0].tr_?.de === 'Hallo');
    const a = (await tr()).announcements[0];
    assert.equal(a.text, 'Merhaba');
    assert.equal(a.tr_.fr, 'Bonjour');
    const fmt = mock.seen.at(-1).text.format;
    assert.equal(fmt.type, 'json_schema'); assert.equal(fmt.strict, true);
    assert.deepEqual(Object.keys(fmt.schema.properties).sort(), ['de', 'fr', 'tr']);
    // /shift otomatik duyurusu da çevrilir
    const shiftN = mock.seen.length;
    ok(await s2.post(`/api/tours/${T}/shift`, { token: g, body: { dayId: (await tr()).days[0].id, minutes: 15, announce: true } }));
    await waitFor(() => mock.seen.length > shiftN);
  } finally { await s2.stop(); await mock.stop(); }
});

test('Çeviri gelmeden duyuru silinirse çeviri yazılmaz', async () => {
  const mock = await startMockOpenAI({ reply: () => '{"en":"Hello","tr":"Merhaba"}', delay: 300 });
  const s2 = await startServer({ OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: mock.url });
  try {
    const { G: g, T, tourist: tr } = await annSetup(s2, 'a2@x.com', 'K2');
    const r = ok(await s2.post(`/api/tours/${T}/announcements`, { token: g, body: { text: 'Hello' } }));
    ok(await s2.delete(`/api/tours/${T}/announcements/${r.tour.announcements[0].id}`, { token: g }));
    await waitFor(() => mock.seen.length === 1);
    await new Promise((r2) => setTimeout(r2, 600));
    assert.equal((await tr()).announcements.length, 0);
    ok(await s2.post(`/api/tours/${T}/announcements`, { token: g, body: { text: 'Yeni' } }));
    assert.equal((await tr()).announcements.length, 1);
  } finally { await s2.stop(); await mock.stop(); }
});

test('Yapay zekâ yokken duyuru çalışır; çeviri hatası rehbere yansımaz', async () => {
  const s2 = await startServer();
  const bad = await startMockOpenAI({ reply: () => 'json değil' });
  const s3 = await startServer({ OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: bad.url });
  try {
    const x = await annSetup(s2, 'a3@x.com', 'K3');
    const r = ok(await s2.post(`/api/tours/${x.T}/announcements`, { token: x.G, body: { text: 'Merhaba' } }));
    assert.equal(r.tour.announcements[0].tr_, undefined);
    const y = await annSetup(s3, 'a4@x.com', 'K4');
    ok(await s3.post(`/api/tours/${y.T}/announcements`, { token: y.G, body: { text: 'Merhaba' } }));
    await waitFor(() => bad.seen.length === 1);
    assert.equal((await y.tourist()).announcements[0].tr_, undefined);
  } finally { await s2.stop(); await s3.stop(); await bad.stop(); }
});

test('Duyuru çevirisi tur başına günlük sınırı aşınca istenmez; duyuru yine kaydedilir', async () => {
  const mock = await startMockOpenAI({ reply: () => '{"tr":"x","en":"y"}' });
  const s2 = await startServer({ OPENAI_API_KEY: 'sk-test', OPENAI_BASE_URL: mock.url, ANNOUNCE_TRANSLATE_DAILY: '2' });
  try {
    const { G: g, T, tourist: tr } = await annSetup(s2, 'a5@x.com', 'K5');
    for (const t of ['Bir', 'İki']) ok(await s2.post(`/api/tours/${T}/announcements`, { token: g, body: { text: t } }));
    await waitFor(async () => (await tr()).announcements.filter((a) => a.tr_).length === 2);
    const r = ok(await s2.post(`/api/tours/${T}/announcements`, { token: g, body: { text: 'Üç' } }));
    assert.equal(r.tour.announcements.length, 3);
    await new Promise((r2) => setTimeout(r2, 500));
    assert.equal(mock.seen.length, 2);
    const list = (await tr()).announcements;
    assert.equal(list.length, 3);
    assert.equal(list[0].text, 'Üç'); assert.equal(list[0].tr_, undefined);
  } finally { await s2.stop(); await mock.stop(); }
});

test('Kalkış geri sayımı: meetingDate saat geçtiyse ertesi güne yazar', () => {
  const { meetingDate } = require('../src/zaman');
  const at = (iso) => new Date(iso);
  // İstanbul UTC+3: 10:00Z = 13:00 yerel
  const now = at('2030-06-10T10:00:00Z');
  assert.equal(meetingDate('Europe/Istanbul', '14:30', now), '2030-06-10');
  assert.equal(meetingDate('Europe/Istanbul', '08:30', now), '2030-06-11');
  assert.equal(meetingDate('Europe/Istanbul', '13:00', now), '2030-06-10', 'tam şimdi: henüz geçmedi');
  assert.equal(meetingDate('Europe/Istanbul', '', now), '');
  assert.equal(meetingDate('Europe/Istanbul', undefined, now), '');
  // gece yarısı: yerel 23:50, 00:10 → ertesi gün (ay sonu da doğru)
  assert.equal(meetingDate('Europe/Istanbul', '00:10', at('2030-06-30T20:50:00Z')), '2030-07-01');
  // saat dilimi farkı: aynı an Tokyo'da ertesi gündür (19:00 yerel, 10:00Z → 19:00 JST)
  assert.equal(meetingDate('Asia/Tokyo', '20:00', now), '2030-06-10');
  assert.equal(meetingDate('Asia/Tokyo', '18:00', now), '2030-06-11');
  // saat dilimi yoksa/bozuksa çökmez
  assert.match(meetingDate('', '14:30', now), /^\d{4}-\d\d-\d\d$/);
  assert.match(meetingDate('Yok/Boyle', '14:30', now), /^\d{4}-\d\d-\d\d$/);
});

test('Kalkış geri sayımı: buluşma kaydında meeting.date yazılır', async () => {
  const t = ok(await s.post('/api/tours', { token: G, body: { title: 'Sayaç', days } }), 201).tour;
  const m = ok(await s.put(`/api/tours/${t.id}/meeting`, { token: G, body: { meeting: { name: 'Otel lobisi', time: '14:30' } } })).tour.meeting;
  assert.match(m.date, /^\d{4}-\d\d-\d\d$/);
  const m2 = ok(await s.put(`/api/tours/${t.id}/meeting`, { token: G, body: { meeting: { name: 'Otel lobisi' } } })).tour.meeting;
  assert.equal(m2.time, ''); assert.equal(m2.date, '');
});

test('Rehber notu turiste gitmez, ekip görür, kopyalanır', async () => {
  const T0 = ok(await s.post('/api/tours', { token: G, body: { title: 'Not', days } }), 201).tour;
  const T = T0.id;
  const tr = ok(await s.post('/api/join', { body: { code: T0.code, firstName: 'Not', lastName: 'Turist', consent: true } }), 201);
  const t = ok(await s.put(`/api/tours/${T}`, { token: G, body: { days: [{ title: 'G', items: [{ title: 'Efes', guideNote: 'GIZLI-NOT' }] }] } })).tour;
  assert.equal(t.days[0].items[0].guideNote, 'GIZLI-NOT');
  assert.equal(ok(await s.get(`/api/tours/${T}`, { token: G })).tour.days[0].items[0].guideNote, 'GIZLI-NOT');
  const leak = (x) => JSON.stringify(x).includes('GIZLI-NOT');
  assert.ok(!leak(ok(await s.get(`/api/tours/${T}`, { token: tr.token }))));
  assert.ok(!leak(tr.tour), 'katılma yanıtı');
  assert.equal((await s.get(`/api/tours/${T}/guide-state`, { token: tr.token })).status, 403);
  assert.ok(!leak(ok(await s.get(`/api/tours/${T}/feedback`, { token: tr.token }))));
  const c = ok(await s.post(`/api/tours/${T}/copy`, { token: G, body: { startDate: '2031-02-01' } }), 201).tour;
  assert.equal(c.days[0].items[0].guideNote, 'GIZLI-NOT');
  // sınır ve tür
  const long = ok(await s.put(`/api/tours/${T}`, { token: G, body: { days: [{ title: 'G', items: [{ title: 'Efes', guideNote: 'x'.repeat(2500) }, { title: 'B', guideNote: null }] }] } })).tour;
  assert.equal(long.days[0].items[0].guideNote.length, 2000);
  assert.equal(long.days[0].items[1].guideNote, '');
});

test('Rehber notu: alanı göndermeyen düzenleme notu silmez, boş metin siler', async () => {
  const T = ok(await s.post('/api/tours', { token: G, body: { title: 'Not Koru', days } }), 201).tour.id;
  const t1 = ok(await s.put(`/api/tours/${T}`, { token: G, body: { days: [{ title: 'G', items: [{ title: 'Efes', guideNote: 'KALSIN' }] }] } })).tour;
  const d = t1.days[0], it = d.items[0];
  // eski istemci (0.9.2): guideNote alanını hiç göndermez
  const t2 = ok(await s.put(`/api/tours/${T}`, { token: G, body: { days: [{ id: d.id, title: 'G', items: [{ id: it.id, title: 'Efes Antik Kenti' }] }] } })).tour;
  assert.equal(t2.days[0].items[0].guideNote, 'KALSIN');
  // boş metin bilerek siler
  const t3 = ok(await s.put(`/api/tours/${T}`, { token: G, body: { days: [{ id: d.id, title: 'G', items: [{ id: it.id, title: 'Efes', guideNote: '' }] }] } })).tour;
  assert.equal(t3.days[0].items[0].guideNote, '');
});

// ---- Görev 9: rehber bulma ----
const agencyBody9 = (n) => ({ name: `Bulma Acente ${n}`, contactName: 'Yetkili Kişi', email: `bulma${n}@ornek.com`, password: PW, phone: '0212 000 00 0' + n, tursabNo: 'B-' + n, consent: true });
async function newAgency9(srv, adminToken, n) {
  const a = ok(await srv.post('/api/agencies/register', { body: agencyBody9(n) }), 201);
  ok(await srv.post(`/api/admin/agencies/${a.agency.id}/decision`, { token: adminToken, body: { status: 'approved' } }));
  return a.token;
}
async function newGuide9(srv, adminToken, n, extra = {}, approve = true) {
  const g = ok(await srv.post('/api/guides/register', { body: { name: `Aranan Rehber${n} Soyad`, email: `ar${n}@x.com`, password: PW, phone: '0555 000 00 0' + n, kokartNo: 'K9' + n, kokartType: 'Ülkesel', consent: true, ...extra } }), 201);
  if (approve) ok(await srv.post(`/api/admin/guides/${g.guide.id}/decision`, { token: adminToken, body: { status: 'approved' } }));
  return g;
}
const adminOf = async (srv) => ok(await srv.post('/api/admin/login', { body: { password: 'yonetici-sifresi' } })).token;

test('Rehber bulma: yalnızca onaylı ve listelenmiş rehberler, iletişim bilgisi yok', async () => {
  const admin = await adminOf(s);
  const A = await newAgency9(s, admin, 1);
  const g1 = await newGuide9(s, admin, 1);
  const g2 = await newGuide9(s, admin, 2);
  const g3 = await newGuide9(s, admin, 3, {}, false); // onaysız
  // profil güncelle: onaylı olmayan 403/400
  const bad = await s.put('/api/guides/me/profile', { token: g3.token, body: { listed: true } });
  assert.ok(bad.status >= 400);
  ok(await s.put('/api/guides/me/profile', { token: g1.token, body: { listed: true, regions: 'Kapadokya', bio: 'Merhaba', langCodes: ['de'] } }));
  ok(await s.put('/api/guides/me/profile', { token: g2.token, body: { listed: false, langCodes: ['de'] } }));
  const r = ok(await s.get('/api/agency/guide-search', { token: A })).guides;
  assert.deepEqual(r.map((x) => x.guideId), [g1.guide.id]);
  assert.equal(r[0].name, g1.guide.name);
  assert.equal(r[0].kokartType, 'Ülkesel');
  assert.deepEqual(Object.keys(r[0].rating).sort(), ['avg', 'count']);
  const txt = JSON.stringify(r);
  assert.ok(!/email|phone|@x\.com|0555/.test(txt), 'iletişim bilgisi sızmamalı');
  // acente olmayan erişemez
  assert.equal((await s.get('/api/agency/guide-search', { token: g1.token })).status, 403);
});

test('Rehber bulma: dil ve bölge süzgeci, müsaitlik', async () => {
  const admin = await adminOf(s);
  const A = await newAgency9(s, admin, 2);
  const a = ok(await s.get('/api/agency/guide-search?lang=de', { token: A })).guides;
  assert.equal(a.length, 1); assert.equal(a[0].name, 'Aranan Rehber1 Soyad');
  assert.equal(ok(await s.get('/api/agency/guide-search?lang=fr', { token: A })).guides.length, 0);
  assert.equal(ok(await s.get('/api/agency/guide-search?region=kapadokya', { token: A })).guides.length, 1);
  assert.equal(ok(await s.get('/api/agency/guide-search?region=Ege', { token: A })).guides.length, 0);
  // serbest metin yedeği: langCodes yoksa languages metni (TR/EN/yerel ad)
  const g4 = await newGuide9(s, admin, 4, { languages: 'Almanca, İngilizce' });
  ok(await s.put('/api/guides/me/profile', { token: g4.token, body: { listed: true, regions: 'Ege', langCodes: [] } }));
  const de = ok(await s.get('/api/agency/guide-search?lang=de', { token: A })).guides.map((x) => x.guideId);
  assert.ok(de.includes(g4.guide.id));
  assert.ok(ok(await s.get('/api/agency/guide-search?lang=en', { token: A })).guides.some((x) => x.guideId === g4.guide.id));
  assert.ok(!ok(await s.get('/api/agency/guide-search?lang=fr', { token: A })).guides.some((x) => x.guideId === g4.guide.id));
  // müsaitlik: asıl rehber olduğu çakışan tur
  const g1 = ok(await s.post('/api/guides/login', { body: { email: 'ar1@x.com', password: PW } }));
  ok(await s.post('/api/tours', { token: g1.token, body: { title: 'Meşgul', days: [{ date: '2031-06-10', title: 'G1', items: [] }, { date: '2031-06-12', title: 'G3', items: [] }] } }), 201);
  const find = async (q) => ok(await s.get('/api/agency/guide-search?' + q, { token: A })).guides.find((x) => x.guideId === g1.guide.id);
  assert.equal((await find('from=2031-06-11&to=2031-06-20')).available, false);
  assert.equal((await find('from=2031-06-13&to=2031-06-20')).available, true);
  assert.equal((await find('')).available, true);
  // ters aralık (from > to) yer değiştirilir; yalnızca "to" tek gün sayılır
  assert.equal((await find('from=2031-06-20&to=2031-06-11')).available, false);
  assert.equal((await find('from=2031-06-20&to=2031-06-13')).available, true);
  assert.equal((await find('to=2031-06-12')).available, false);
  assert.equal((await find('to=2031-06-13')).available, true);
});

test('Aramadan davet: rehber kabul edene kadar telefon/e-posta gizli', async () => {
  const admin = await adminOf(s);
  const A = await newAgency9(s, admin, 3);
  const g1 = ok(await s.post('/api/guides/login', { body: { email: 'ar1@x.com', password: PW } }));
  ok(await s.post('/api/agency/guides/invite-listed', { token: A, body: { guideId: g1.guide.id } }), 201);
  assert.equal((await s.post('/api/agency/guides/invite-listed', { token: A, body: { guideId: g1.guide.id } })).status, 409);
  // listelenmemiş rehber davet edilemez
  const g2 = ok(await s.post('/api/guides/login', { body: { email: 'ar2@x.com', password: PW } }));
  assert.equal((await s.post('/api/agency/guides/invite-listed', { token: A, body: { guideId: g2.guide.id } })).status, 404);
  const link = async () => ok(await s.get('/api/agency/guides', { token: A }));
  let l = (await link()).guides[0];
  assert.equal(l.status, 'invited'); assert.ok(!l.email); assert.ok(!l.guide.phone);
  assert.ok(!/ar1@x\.com|0555 000 00 01/.test(JSON.stringify(l)));
  const inv = ok(await s.get('/api/guides/me', { token: g1.token })).agencies.find((x) => x.status === 'invited');
  ok(await s.post(`/api/guides/agency-links/${inv.linkId}/accept`, { token: g1.token, body: {} }));
  l = (await link()).guides[0];
  assert.equal(l.status, 'active'); assert.equal(l.email, 'ar1@x.com'); assert.equal(l.guide.phone, '0555 000 00 01');
  // e-postayla davette telefon yine kabule kadar gizli
  const g5 = await newGuide9(s, admin, 5);
  ok(await s.post('/api/agency/guides', { token: A, body: { email: 'ar5@x.com' } }), 201);
  const l5 = ok(await s.get('/api/agency/guides', { token: A })).guides.find((x) => x.guide?.id === g5.guide.id);
  assert.equal(l5.email, 'ar5@x.com'); assert.ok(!l5.guide.phone);
});

test('Onaylı rehber profilini düzenler ama başvuru bilgilerini değiştiremez', async () => {
  const admin = await adminOf(s);
  const g = await newGuide9(s, admin, 6);
  const r = ok(await s.put('/api/guides/me/profile', { token: g.token, body: { listed: true, regions: 'x'.repeat(300), bio: 'b'.repeat(400), langCodes: ['en', 'xx', 'en', 'es'], kokartNo: 'DEGISTI', name: 'Hack Hack' } })).guide;
  assert.equal(r.kokartNo, 'K96'); assert.equal(r.name, 'Aranan Rehber6 Soyad');
  assert.equal(r.listed, true); assert.equal(r.regions.length, 200); assert.equal(r.bio.length, 300);
  assert.deepEqual(r.langCodes, ['en', 'es']);
  assert.deepEqual(ok(await s.get('/api/guides/me', { token: g.token })).guide.langCodes, ['en', 'es']);
});

test('Rehber arama sınırı: dakikada 30', async () => {
  const s2 = await startServer();
  try {
    const admin = ok(await s2.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
    const A = await newAgency9(s2, admin, 9);
    for (let i = 0; i < 30; i++) assert.equal((await s2.get('/api/agency/guide-search', { token: A })).status, 200);
    assert.equal((await s2.get('/api/agency/guide-search', { token: A })).status, 429);
  } finally { await s2.stop(); }
});

// ---- Son inceleme: statik metinler ----
test('Aydınlatma metni: duyuru çevirisi OpenAI aktarımında; rehber puanı turistlerden', async () => {
  const k = await (await fetch(s.base + '/kvkk.html')).text();
  const sec4 = k.slice(k.indexOf('4. Verilerin aktarıldığı taraflar'), k.indexOf('4a. Ortak tur albümü'));
  assert.match(sec4, /duyuru çevirisi \(OpenAI\) — rehberin yazdığı duyuru metni/);
  const sec4b = k.slice(k.indexOf('4b. Rehber aramasında'), k.indexOf('5. Saklama süresi'));
  assert.doesNotMatch(sec4b, /acentelerin verdiği puan/);
  assert.match(sec4b, /turistlerin .*verdiği puan/);
});

test('Servis çalışanı dinleyicisi olmayan mesaj göndermez', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
  assert.doesNotMatch(sw, /precache-done/);
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.doesNotMatch(app, /precache-done/);
});
