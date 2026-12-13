// Kod incelemesinde (Aralık 2026) bulunan hataların tekrar etmemesi için testler.
// Her test, düzeltmeden önce başarısız olan bir durumu yeniden üretir.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer, decodeJwt } = require('./helpers');

const PW = 'cok-gizli-sifre-1';
let s;
const S = {};
const ok = (r, status = 200) => { assert.equal(r.status, status, `beklenen ${status}, gelen ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };
const days = () => [{ date: '2030-01-01', title: 'G1', items: [{ title: 'Efes Antik Kenti', time: '10:00' }] }];

async function agency(n) {
  const a = ok(await s.post('/api/agencies/register', { body: { name: 'Acente ' + n, contactName: 'Y K', email: `a${n}@x.com`, password: PW, phone: '1', tursabNo: 'T' + n, consent: true } }), 201);
  ok(await s.post(`/api/admin/agencies/${a.agency.id}/decision`, { token: S.admin, body: { status: 'approved' } }));
  return a;
}

test.before(async () => {
  s = await startServer();
  S.admin = ok(await s.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  const g = ok(await s.post('/api/guides/register', { body: { name: 'Rehber Bir', email: 'g1@x.com', password: PW, phone: '0555', kokartNo: 'K1', consent: true } }), 201);
  ok(await s.post(`/api/admin/guides/${g.guide.id}/decision`, { token: S.admin, body: { status: 'approved' } }));
  S.guide = g.token; S.guideId = g.guide.id;
  S.A = await agency(1); S.B = await agency(2);
  for (const X of [S.A, S.B]) ok(await s.post('/api/agency/guides', { token: X.token, body: { email: 'g1@x.com' } }), 201);
  for (const l of ok(await s.get('/api/guides/me', { token: S.guide })).agencies) ok(await s.post(`/api/guides/agency-links/${l.linkId}/accept`, { token: S.guide }));
  S.tA = ok(await s.post('/api/tours', { token: S.A.token, body: { title: 'GIZLI A Turu', guideId: S.guideId, price: 1000, days: days() } }), 201).tour;
  S.tB = ok(await s.post('/api/tours', { token: S.B.token, body: { title: 'B Turu', guideId: S.guideId, days: days() } }), 201).tour;
  ok(await s.post('/api/agency/staff', { token: S.A.token, body: { name: 'Op', email: 'op@x.com', password: PW, role: 'operations' } }), 201);
  S.ops = ok(await s.post('/api/agencies/login', { body: { email: 'op@x.com', password: PW } })).token;
});
test.after(() => s.stop());

test('Operasyon çalışanı adresin harf büyüklüğünü değiştirerek finansa erişemez', async () => {
  assert.equal((await s.get('/api/agency/finance', { token: S.ops })).status, 403);
  for (const p of ['/api/Agency/finance', '/api/AGENCY/FINANCE', '/api/agency/finance/']) {
    assert.notEqual((await s.get(p, { token: S.ops })).status, 200, p);
    assert.notEqual((await s.post(p, { token: S.ops, body: { kind: 'income', amount: 99999 } })).status, 201, p);
  }
  assert.notEqual((await s.put('/api/Agencies/me/brand', { token: S.ops, body: { color: '#ff0000' } })).status, 200);
  const fin = ok(await s.get('/api/agency/finance', { token: S.A.token }));
  assert.equal(fin.totals.income, 0, 'operasyon çalışanı sahte gelir kaydı ekleyememeli');
});

test('Operasyon çalışanı para bilgisini göremez ve tahsilat işaretleyemez', async () => {
  const j = ok(await s.post('/api/join', { body: { code: S.tA.code, firstName: 'Para', lastName: 'Test', consent: true } }), 201);
  ok(await s.put(`/api/tours/${S.tA.id}/participants/${j.participant.id}`, { token: S.A.token, body: { paid: 777 } }));
  const rep = ok(await s.get('/api/agency/reports', { token: S.ops }));
  assert.equal(rep.totals.hideMoney, true);
  assert.ok(!rep.totals.income, 'rapor toplamında gelir görünmemeli');
  assert.equal(ok(await s.get(`/api/tours/${S.tA.id}`, { token: S.ops })).tour.price, undefined, 'tur fiyatı görünmemeli');
  const list = ok(await s.get('/api/tours', { token: S.ops })).tours;
  assert.ok(list.every((t) => t.price === undefined), 'tur listesinde fiyat görünmemeli');
  const put = await s.put(`/api/tours/${S.tA.id}`, { token: S.ops, body: { price: 1 } });
  assert.equal(put.data.tour?.price, undefined);
  assert.equal(ok(await s.get(`/api/tours/${S.tA.id}`, { token: S.A.token })).tour.price, 1000, 'operasyon çalışanı fiyatı değiştirememeli');
  assert.ok(ok(await s.get('/api/tours', { token: S.guide })).tours.every((t) => t.price === undefined), 'rehber de satış fiyatını görmez');
  const e = ok(await s.post(`/api/tours/${S.tA.id}/extras`, { token: S.A.token, body: { title: 'Balon', price: 100 } }), 201).extra;
  ok(await s.post(`/api/extras/${e.id}/reserve`, { token: j.token, body: { count: 1 } }));
  const r = ok(await s.get(`/api/tours/${S.tA.id}/extras`, { token: S.A.token })).extras[0].reservations[0];
  assert.equal((await s.post(`/api/reservations/${r.id}/paid`, { token: S.ops, body: { paid: true } })).status, 403);
  const ex = ok(await s.get(`/api/tours/${S.tA.id}/extras`, { token: S.ops })).extras[0];
  assert.equal(ex.paidTotal, undefined); assert.equal(ex.expectedTotal, undefined);
  assert.ok(ex.reservations.every((x) => x.paid === undefined), 'tahsilat bilgisi görünmemeli');
});

test('Elle eklenen katılımcının adını yazan kişi rehberin özel notlarını ve telefonu göremez', async () => {
  ok(await s.post(`/api/tours/${S.tA.id}/participants`, { token: S.guide, body: { firstName: 'Mehmet', lastName: 'Demir', phone: '+90 532 111 2233', request: 'diyabet' } }), 201);
  const md = ok(await s.get(`/api/tours/${S.tA.id}/participants`, { token: S.guide })).participants.find((p) => p.name === 'Mehmet Demir');
  ok(await s.put(`/api/tours/${S.tA.id}/participants/${md.id}`, { token: S.guide, body: { note: 'IC NOT: odeme yapmadi' } }));
  const claim = ok(await s.post('/api/join', { body: { code: S.tA.code, firstName: 'Mehmet', lastName: 'Demir', consent: true } }), 201);
  const raw = JSON.stringify(claim);
  for (const secret of ['IC NOT', '532 111', 'diyabet']) assert.ok(!raw.includes(secret), `katılım yanıtında "${secret}" olmamalı`);
  assert.match(claim.participant.pin, /^\d{4}$/, 'kişisel kod turiste verilmeli');
  const view = JSON.stringify(ok(await s.get(`/api/tours/${S.tA.id}`, { token: claim.token })));
  for (const secret of ['IC NOT', '532 111', 'diyabet']) assert.ok(!view.includes(secret), `turist tur görünümünde "${secret}" olmamalı`);
  // Turistin kendi yazdığı talep ise kendisine görünür
  ok(await s.put(`/api/tours/${S.tA.id}/my-request`, { token: claim.token, body: { request: 'vejetaryen' } }));
  assert.ok(JSON.stringify(ok(await s.get(`/api/tours/${S.tA.id}`, { token: claim.token }))).includes('vejetaryen'));
  // Rehberin yazdığı talep turistin kaydetmesiyle silinmez; rehber ikisini de görür
  const seen = ok(await s.get(`/api/tours/${S.tA.id}/participants`, { token: S.guide })).participants.find((p) => p.id === md.id);
  assert.equal(seen.request, 'diyabet');
  assert.equal(seen.selfRequest, 'vejetaryen');
  S.claim = { token: claim.token, id: md.id };
});

test('Rehber kişisel kodu yenileyince eski turist oturumu kapanır', async () => {
  ok(await s.get(`/api/tours/${S.tA.id}`, { token: S.claim.token }));
  ok(await s.post(`/api/tours/${S.tA.id}/participants/${S.claim.id}/pin`, { token: S.guide }));
  assert.equal((await s.get(`/api/tours/${S.tA.id}`, { token: S.claim.token })).status, 401);
  // İptal edilmiş oturum, pasaport hesabına bağlanarak kodsuz geri girişe dönüştürülemez
  const tr = ok(await s.post('/api/travelers/register', { body: { firstName: 'Mehmet', lastName: 'Demir', email: 'kotu@x.com', password: PW, consent: true, participantToken: S.claim.token } }), 201);
  const r = await s.post('/api/join', { body: { code: S.tA.code, firstName: 'Mehmet', lastName: 'Demir', consent: true, travelerToken: tr.token } });
  assert.notEqual(r.status, 201, 'kişisel kod olmadan girilmemeli');
});

test('Büyük I ile yazılan ad, elle eklenen kayıtla eşleşir (çift kayıt oluşmaz)', async () => {
  ok(await s.post(`/api/tours/${S.tB.id}/participants`, { token: S.guide, body: { firstName: 'Ali', lastName: 'Yildiz' } }), 201);
  ok(await s.post('/api/join', { body: { code: S.tB.code, firstName: 'ALI', lastName: 'YILDIZ', consent: true } }), 201);
  const list = ok(await s.get(`/api/tours/${S.tB.id}/participants`, { token: S.guide })).participants.filter((p) => /yildiz/i.test(p.name));
  assert.equal(list.length, 1, JSON.stringify(list.map((p) => p.name)));
});

test('Bir acentenin turundaki yorum, aynı rehberin başka acentedeki turunda görünmez', async () => {
  const j = ok(await s.post('/api/join', { body: { code: S.tA.code, firstName: 'Ayse', lastName: 'Kaya', consent: true } }), 201);
  const item = S.tA.days[0].items[0];
  ok(await s.post(`/api/tours/${S.tA.id}/items/${item.id}/done`, { token: S.guide, body: { done: true } }));
  ok(await s.post(`/api/tours/${S.tA.id}/items/${item.id}/feedback`, { token: j.token, body: { rating: 2, comment: 'A acentesinin oteli kotuydu' } }));
  assert.ok(JSON.stringify(ok(await s.get(`/api/tours/${S.tA.id}/feedback`, { token: S.A.token }))).includes('kotuydu'), 'kendi turunda görünmeli');
  const other = JSON.stringify(ok(await s.get(`/api/tours/${S.tB.id}/feedback`, { token: S.B.token })));
  assert.ok(!other.includes('kotuydu') && !other.includes('GIZLI'), 'B acentesi A’nın yorumunu görmemeli');
});

test('Tur düzenlemede bozuk program gönderilirse başka alanlar da değişmez', async () => {
  const r = await s.put(`/api/tours/${S.tB.id}`, { token: S.B.token, body: { title: 'DEGISTI', days: [null, 'x', { title: 'Tamam', items: [null, { title: 'Aktivite' }] }] } });
  assert.ok(r.status < 500, 'sunucu hatası vermemeli: ' + r.status);
  const t = ok(await s.get(`/api/tours/${S.tB.id}`, { token: S.B.token })).tour;
  if (r.status === 200) assert.equal(t.days.length, 1);
  else assert.equal(t.title, 'B Turu');
});

test('Tur bilgisi bozuk gönderilirse ad ve program da değişmez', async () => {
  const before = ok(await s.get(`/api/tours/${S.tB.id}`, { token: S.B.token })).tour;
  const r = await s.put(`/api/tours/${S.tB.id}`, { token: S.B.token, body: { title: 'YARIM', info: null } });
  assert.ok(r.status < 500, 'sunucu hatası vermemeli: ' + r.status);
  if (r.status !== 200) assert.equal(ok(await s.get(`/api/tours/${S.tB.id}`, { token: S.B.token })).tour.title, before.title);
});

test('Yeni kayıt sınırı tur başınadır: aynı otelde iki grup birbirini engellemez', async () => {
  const mk = async (n) => ok(await s.post('/api/tours', { token: S.B.token, body: { title: 'Otel Grubu ' + n, days: days() } }), 201).tour;
  const [t1, t2] = [await mk(1), await mk(2)];
  const hdr = { 'x-forwarded-for': '198.51.100.99' };
  for (let i = 0; i < 70; i++) ok(await s.post('/api/join', { headers: hdr, body: { code: t1.code, firstName: 'Bir' + i, lastName: 'X', consent: true } }), 201);
  ok(await s.post('/api/join', { headers: hdr, body: { code: t2.code, firstName: 'Iki', lastName: 'Y', consent: true } }), 201);
});

test('Görsel adresi yalnızca https olabilir', async () => {
  const t = ok(await s.put(`/api/tours/${S.tB.id}`, { token: S.B.token, body: { days: [{ title: 'G', items: [{ title: 'a', imageUrl: 'http://izleyici.example/p.gif' }, { title: 'b', imageUrl: 'https://upload.wikimedia.org/a.jpg' }] }] } })).tour;
  assert.equal(t.days[0].items[0].imageUrl, '');
  assert.equal(t.days[0].items[1].imageUrl, 'https://upload.wikimedia.org/a.jpg');
});

test('Aynı e-postayla aynı anda yapılan kayıtlar tek hesap açar', async () => {
  const body = { name: 'Yaris Rehber', email: 'yaris@x.com', password: PW, phone: '0555', kokartNo: 'K9', consent: true };
  const rs = await Promise.all([1, 2, 3].map(() => s.post('/api/guides/register', { body })));
  assert.equal(rs.filter((r) => r.status === 201).length, 1, rs.map((r) => r.status).join(','));
  const ab = { name: 'Yaris Acente', contactName: 'Y K', email: 'yarisa@x.com', password: PW, phone: '1', tursabNo: 'T9', consent: true };
  const ra = await Promise.all([1, 2, 3].map(() => s.post('/api/agencies/register', { body: ab })));
  assert.equal(ra.filter((r) => r.status === 201).length, 1, ra.map((r) => r.status).join(','));
});

test('Sıfırlama bağlantısı aynı anda iki kez kullanılamaz', async () => {
  const link = ok(await s.post('/api/admin/reset-link', { token: S.admin, body: { kind: 'guide', email: 'g1@x.com' } }));
  const token = new URL(link.url || link.link).searchParams.get('sifre');
  const rs = await Promise.all(['yeni-sifre-111', 'yeni-sifre-222'].map((password) => s.post('/api/reset-password', { body: { token, password } })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status).join(','));
  const pw = rs[0].status === 200 ? 'yeni-sifre-111' : 'yeni-sifre-222';
  S.guide = ok(await s.post('/api/guides/login', { body: { email: 'g1@x.com', password: pw } })).token;
});

test('Acente rehberi listeden çıkarınca rehber acentenin turlarına erişemez', async () => {
  const t = ok(await s.post('/api/tours', { token: S.A.token, body: { title: 'Ayrilik Turu', guideId: S.guideId, days: days() } }), 201).tour;
  ok(await s.get(`/api/tours/${t.id}/participants`, { token: S.guide }));
  const link = ok(await s.get('/api/agency/guides', { token: S.A.token })).guides.find((x) => x.guideId === S.guideId || x.email === 'g1@x.com');
  ok(await s.delete(`/api/agency/guides/${link.linkId}`, { token: S.A.token }));
  assert.equal((await s.get(`/api/tours/${t.id}/participants`, { token: S.guide })).status, 403);
  assert.equal(ok(await s.get(`/api/tours/${t.id}`, { token: S.A.token })).tour.guideId, null, 'tur acentede kalmalı, rehbersiz');
});

test('Tahsilatı olan tur silinince finans toplamları kaybolmaz', async () => {
  const t = ok(await s.post('/api/tours', { token: S.A.token, body: { title: 'Silinecek Tur', price: 500, days: days() } }), 201).tour;
  const j = ok(await s.post('/api/join', { body: { code: t.code, firstName: 'Odeyen', lastName: 'Kisi', consent: true } }), 201);
  ok(await s.put(`/api/tours/${t.id}/participants/${j.participant.id}`, { token: S.A.token, body: { paid: 500 } }));
  const e = ok(await s.post(`/api/tours/${t.id}/extras`, { token: S.A.token, body: { title: 'Tekne', price: 80 } }), 201).extra;
  ok(await s.post(`/api/extras/${e.id}/reserve`, { token: j.token, body: { count: 1 } }));
  const r = ok(await s.get(`/api/tours/${t.id}/extras`, { token: S.A.token })).extras[0].reservations[0];
  ok(await s.post(`/api/reservations/${r.id}/paid`, { token: S.A.token, body: { paid: true } }));
  ok(await s.post('/api/agency/finance', { token: S.A.token, body: { kind: 'expense', amount: 50, tourId: t.id } }), 201);
  const before = ok(await s.get('/api/agency/finance', { token: S.A.token })).totals;
  ok(await s.delete(`/api/tours/${t.id}`, { token: S.A.token }));
  const after = ok(await s.get('/api/agency/finance', { token: S.A.token }));
  assert.equal(after.totals.net, before.net, 'net tutar değişmemeli');
  assert.ok(after.entries.some((x) => /Silinecek Tur/.test(x.tourTitle || x.description)), 'kayıtlarda turun adı kalmalı');
});

test('Bir tura sınırsız sayıda sahte katılımcı eklenemez', async () => {
  const t = ok(await s.post('/api/tours', { token: S.B.token, body: { title: 'Spam Turu', days: days() } }), 201).tour;
  let created = 0;
  // Gerçek bir grup (ör. aynı otel Wi-Fi'ı) 100 kişiye kadar aynı adresten katılabilmeli
  for (let i = 0; i < 110; i++) if ((await s.post('/api/join', { headers: { 'x-forwarded-for': '198.51.100.7' }, body: { code: t.code, firstName: 'Spam' + i, lastName: 'X', consent: true } })).status === 201) created++;
  assert.equal(created, 100, `aynı adresten ${created} yeni katılımcı açılabildi`);
});

test('Şifre sürümü (pv) olmayan rehber jetonu kabul edilmez', async () => {
  const jwt = require('jsonwebtoken');
  const forged = jwt.sign({ role: 'guide', sub: S.guideId }, 'test-secret-'.repeat(4), { expiresIn: '1h' });
  assert.equal((await s.get('/api/guides/me', { token: forged })).status, 401);
});

test('Başka bir web sitesi tarayıcı üzerinden kurulum uçlarını çağıramaz', async () => {
  const evil = { headers: { origin: 'https://kotu-site.example' } };
  const pre = await fetch(s.base + '/api/setup/livekit', { method: 'OPTIONS', headers: { origin: 'https://kotu-site.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.notEqual(pre.headers.get('access-control-allow-origin'), '*');
  assert.notEqual(pre.headers.get('access-control-allow-origin'), 'https://kotu-site.example');
  assert.equal((await s.post('/api/setup/livekit', { ...evil, body: { url: 'wss://x.livekit.cloud', key: 'a', secret: 'b' } })).status, 403);
  assert.equal(ok(await s.get('/api/setup', evil)).isLocal, false);
  // iPhone uygulaması (Capacitor) izinli kalmalı
  const app = await fetch(s.base + '/api/setup', { headers: { origin: 'capacitor://localhost' } });
  assert.equal(app.headers.get('access-control-allow-origin'), 'capacitor://localhost');
});

test('Yedek alınırken bozuk veri dosyası sağlam yedeklerin yerine geçmez', () => {
  // store.backup() bozuk dosyayı yedek klasörüne bırakmamalı
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'tr-bk-'));
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ guides: [] }));
  const { execFileSync } = require('node:child_process');
  const out = execFileSync(process.execPath, ['-e', `
    const store = require(${JSON.stringify(path.join(__dirname, '..', 'src', 'store.js'))});
    require('fs').writeFileSync(${JSON.stringify(path.join(dir, 'db.json'))}, '{bozuk');
    console.log(JSON.stringify({ r: store.backup(), list: store.listBackups() }));
    process.exit(0);
  `], { env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' });
  const { r, list } = JSON.parse(out.trim().split('\n').pop());
  assert.equal(r, null);
  for (const f of list) JSON.parse(fs.readFileSync(path.join(dir, 'backups', f), 'utf8'));
});

test('Bulut sunucusunda (production) zayıf ya da örnek JWT anahtarıyla başlamaz', async () => {
  for (const secret of ['buraya-uzun-rastgele-bir-anahtar-yazin', 'kisa', '']) {
    let srv = null;
    try { srv = await startServer({ NODE_ENV: 'production', JWT_SECRET: secret }); } catch (e) { assert.match(e.message, /JWT/); }
    if (srv) { await srv.stop(); assert.fail(`zayıf anahtarla başladı: "${secret}"`); }
  }
  const good = await startServer({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40) });
  await good.stop();
});
