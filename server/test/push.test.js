// Web Push altyapısı (Paket F, görev 1): anahtar, kurulum e-postası, abonelik, temizlik.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer } = require('./helpers');

const PW = 'cok-gizli-sifre-1';
const days = [{ date: '2030-01-01', title: 'G1', items: [{ title: 'Efes', time: '10:00' }] }];
const ok = (r, status = 200) => { assert.equal(r.status, status, `beklenen ${status}, gelen ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };
const EVIL = { headers: { origin: 'https://kotu-site.example' } };
let n = 0;
const sub = (endpoint = `https://fcm.googleapis.com/fcm/send/${++n}`) => ({ endpoint, keys: { p256dh: 'BPubKey' + 'A'.repeat(80), auth: 'AuthKey' + 'B'.repeat(14) } });

let s, admin, G, G2, g2id;
async function mkGuide(email) {
  const g = ok(await s.post('/api/guides/register', { body: { name: 'Rehber ' + email, email, password: PW, phone: '0555', kokartNo: 'K' + email, consent: true } }), 201);
  ok(await s.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  return g;
}
const mkTour = async (title = 'Push Turu') => ok(await s.post('/api/tours', { token: G, body: { title, days } }), 201).tour;
const join = async (t, firstName) => ok(await s.post('/api/join', { body: { code: t.code, firstName, lastName: 'Test', consent: true } }), 201);
const setReady = async () => ok(await s.put('/api/setup/push', { body: { subject: 'mailto:x@ornek.com' } }));
const tick = (at) => s.post('/api/_test/tick', { body: at ? { at } : {} });
const subs = () => JSON.parse(fs.readFileSync(path.join(s.dataDir, 'db.json'), 'utf8')).pushSubs || [];
const subCount = (endpoint) => subs().filter((x) => x.endpoint === endpoint).length;

test.before(async () => {
  s = await startServer();
  admin = ok(await s.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  const g = await mkGuide('pa@x.com');
  G = g.token;
  const g2 = await mkGuide('pb@x.com');
  G2 = g2.token; g2id = g2.guide.id;
});
test.after(() => s.stop());

test('abonelik: ready=false iken 409', async () => {
  const k = ok(await s.get('/api/push/key'));
  assert.equal(k.ready, false);
  const t = await mkTour();
  const tk = (await join(t, 'Ali')).token;
  assert.equal((await s.post('/api/push/subscribe', { token: tk, body: { subscription: sub(), lang: 'tr' } })).status, 409);
  assert.equal(subs().length, 0);
});

test('anahtar: e-posta yokken ready=false, kurulumdan girilince ready=true', async () => {
  const k0 = ok(await s.get('/api/push/key'));
  assert.equal(k0.ready, false);
  assert.match(k0.key, /^[A-Za-z0-9_-]{80,}$/, 'VAPID genel anahtarı hep var');
  assert.ok(fs.existsSync(path.join(s.dataDir, 'vapid.json')), 'ilk açılışta anahtarlar üretilir');
  assert.equal(ok(await s.get('/api/setup/push')).subject, '');
  assert.equal((await s.put('/api/setup/push', { ...EVIL, body: { subject: 'mailto:x@ornek.com' } })).status, 403, 'yerel olmayan istek');
  assert.equal((await s.get('/api/setup/push', EVIL)).status, 403);
  assert.equal((await s.put('/api/setup/push', { body: { subject: 'x@ornek.com' } })).status, 400, 'mailto: yok');
  assert.equal((await s.put('/api/setup/push', { body: { subject: 'mailto:gecersiz' } })).status, 400);
  assert.equal(ok(await s.get('/api/push/key')).ready, false);
  ok(await s.put('/api/setup/push', { body: { subject: 'mailto:ayse@ornek.com' } }));
  const k1 = ok(await s.get('/api/push/key'));
  assert.equal(k1.ready, true);
  assert.equal(k1.key, k0.key, 'anahtar değişmez');
  assert.equal(ok(await s.get('/api/setup/push')).subject, 'a***@o***.com', 'GET maskeli');
  const saved = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'vapid.json'), 'utf8'));
  assert.equal(saved.subject, 'mailto:ayse@ornek.com');
  assert.equal(saved.publicKey, k0.key);
});

test('abonelik: turist ve rehber abone olur; aynı (endpoint, rol, tur) tek kayıt; farklı tur iki kayıt', async () => {
  await setReady();
  const t1 = await mkTour('T1'), t2 = await mkTour('T2');
  const a1 = await join(t1, 'Ayse'), a2 = await join(t2, 'Ayse');
  const ep = 'https://fcm.googleapis.com/fcm/send/send/ortak';
  ok(await s.post('/api/push/subscribe', { token: a1.token, body: { subscription: sub(ep), lang: 'de' } }));
  ok(await s.post('/api/push/subscribe', { token: a1.token, body: { subscription: sub(ep), lang: 'fr' } }));
  assert.equal(subCount(ep), 1);
  assert.equal(subs().find((x) => x.endpoint === ep).lang, 'fr', 'ikinci istek günceller');
  ok(await s.post('/api/push/subscribe', { token: a2.token, body: { subscription: sub(ep), lang: 'en' } }));
  assert.equal(subCount(ep), 2, 'farklı tur');
  ok(await s.post('/api/push/subscribe', { token: G, body: { subscription: sub(ep), lang: 'tr' } }));
  assert.equal(subCount(ep), 3, 'rehber rolü ayrı kayıt');
  const rec = subs().filter((x) => x.endpoint === ep);
  const tourist = rec.find((x) => x.tourId === t1.id), guide = rec.find((x) => x.role === 'guide');
  assert.equal(tourist.role, 'tourist');
  assert.equal(tourist.participantId, a1.participant?.id || tourist.participantId);
  assert.ok(guide.guideId && !guide.tourId);
  assert.equal(guide.keys.auth.startsWith('AuthKey'), true);
  // geçersiz girdiler
  const bad = async (subscription, lang = 'tr') => (await s.post('/api/push/subscribe', { token: G, body: { subscription, lang } })).status;
  assert.equal(await bad({ ...sub(), endpoint: 'http://fcm.googleapis.com/x' }), 400, 'https değil');
  assert.equal(await bad({ ...sub(), endpoint: 'https://fcm.googleapis.com/' + 'a'.repeat(900) }), 400, 'çok uzun');
  assert.equal(await bad({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 5, auth: 'x' } }), 400);
  assert.equal(await bad(null), 400);
  assert.equal((await s.post('/api/push/subscribe', { body: { subscription: sub(), lang: 'tr' } })).status, 401);
  // bilinmeyen dil tr'ye düşer
  const ep2 = 'https://fcm.googleapis.com/fcm/send/send/dil';
  ok(await s.post('/api/push/subscribe', { token: G, body: { subscription: sub(ep2), lang: 'xx' } }));
  assert.equal(subs().find((x) => x.endpoint === ep2).lang, 'tr');
  // abonelikten çık: yalnızca kendi kaydı
  ok(await s.delete('/api/push/subscribe', { token: a1.token, body: { endpoint: ep } }));
  assert.equal(subCount(ep), 2);
  assert.ok(!subs().some((x) => x.endpoint === ep && x.tourId === t1.id));
});

test('temizlik: turist DELETE /api/tours/:id/me, rehber katılımcıyı silince, tur silinince, rehber hesabını silince abonelikler gider', async () => {
  await setReady();
  const t = await mkTour('Temizlik');
  const a = await join(t, 'Ali'), b = await join(t, 'Veli'), c = await join(t, 'Can');
  const eps = ['a', 'b', 'c'].map((x) => `https://fcm.googleapis.com/fcm/send/t/${x}-${++n}`);
  for (const [who, ep] of [[a, eps[0]], [b, eps[1]], [c, eps[2]]]) ok(await s.post('/api/push/subscribe', { token: who.token, body: { subscription: sub(ep), lang: 'tr' } }));
  // turist kendi verisini silince
  ok(await s.delete(`/api/tours/${t.id}/me`, { token: a.token }));
  assert.equal(subCount(eps[0]), 0);
  assert.equal(subCount(eps[1]), 1);
  // rehber katılımcıyı silince
  const pid = subs().find((x) => x.endpoint === eps[1]).participantId;
  ok(await s.delete(`/api/tours/${t.id}/participants/${pid}`, { token: G }));
  assert.equal(subCount(eps[1]), 0);
  // tur silinince
  assert.equal(subCount(eps[2]), 1);
  ok(await s.delete(`/api/tours/${t.id}`, { token: G }));
  assert.equal(subCount(eps[2]), 0);
  // rehber hesabını silince yalnızca onunkiler gider
  const epG = `https://fcm.googleapis.com/fcm/send/t/g-${++n}`, epH = `https://fcm.googleapis.com/fcm/send/t/h-${++n}`;
  ok(await s.post('/api/push/subscribe', { token: G2, body: { subscription: sub(epG), lang: 'tr' } }));
  ok(await s.post('/api/push/subscribe', { token: G, body: { subscription: sub(epH), lang: 'tr' } }));
  ok(await s.delete('/api/guides/me', { token: G2, body: { password: PW } }));
  assert.equal(subCount(epG), 0);
  assert.equal(subCount(epH), 1);
  assert.ok(!subs().some((x) => x.guideId === g2id));
});

test('temizlik: tur bitiminden 3 gün sonra (zamanlayıcı çağrılarak) turist abonelikleri silinir, rehberinki kalır', async () => {
  await setReady();
  const t = await mkTour('Bitiş'); // son gün 2030-01-01
  const a = await join(t, 'Zeynep');
  const epT = `https://fcm.googleapis.com/fcm/send/b/t-${++n}`, epG = `https://fcm.googleapis.com/fcm/send/b/g-${++n}`;
  ok(await s.post('/api/push/subscribe', { token: a.token, body: { subscription: sub(epT), lang: 'tr' } }));
  ok(await s.post('/api/push/subscribe', { token: G, body: { subscription: sub(epG), lang: 'tr' } }));
  ok(await tick('2030-01-03T12:00:00Z')); // bitişten 2 gün sonra
  assert.equal(subCount(epT), 1, 'henüz 3 gün dolmadı');
  ok(await tick('2030-01-04T00:30:00Z')); // 3. gün başladı
  assert.equal(subCount(epT), 0);
  assert.equal(subCount(epG), 1, 'rehberin aboneliği kalır');
  ok(await tick()); // varsayılan: şimdi
});

test('abonelik: adres yalnızca bilinen bildirim servislerinden', async () => {
  await setReady();
  const st = async (endpoint) => (await s.post('/api/push/subscribe', { token: G, body: { subscription: { ...sub(), endpoint }, lang: 'tr' } })).status;
  for (const bad of ['https://127.0.0.1/x', 'https://169.254.169.254/x', 'https://[::1]/x', 'https://localhost/x', 'https://user:pw@fcm.googleapis.com/x', 'https://user@fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x', 'https://ornek.example.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evilpush.apple.com.example/x', 'https://notpush.apple.com/x', 'ftp://fcm.googleapis.com/x']) assert.equal(await st(bad), 400, bad);
  for (const good of ['https://fcm.googleapis.com/fcm/send/abc', 'https://web.push.apple.com/QAbc', 'https://api.sandbox.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://fra01.notify.windows.com/?token=x', 'https://fcm.googleapis.com:443/fcm/send/def']) assert.equal(await st(good), 200, good);
  assert.equal(await st('https://test-push.example.com/x'), 400, 'PUSH_TEST_HOSTS yokken kabul edilmez');
});

test('abonelik: PUSH_TEST_HOSTS yalnızca TR_OFFLINE=1 iken geçerli', async () => {
  const body = { subscription: { ...sub(), endpoint: 'https://test-push.example.com/x' }, lang: 'tr' };
  for (const [off, want] of [['1', 200], ['0', 400]]) {
    const s2 = await startServer({ VAPID_SUBJECT: 'mailto:env@ornek.com', PUSH_TEST_HOSTS: 'test-push.example.com, baska.example.com', TR_OFFLINE: off });
    try {
      const adm = ok(await s2.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
      const g = ok(await s2.post('/api/guides/register', { body: { name: 'Rehber Cc', email: 'pc@x.com', password: PW, phone: '0555', kokartNo: 'KC', consent: true } }), 201);
      ok(await s2.post(`/api/admin/guides/${g.guide.id}/decision`, { token: adm, body: { status: 'approved' } }));
      assert.equal((await s2.post('/api/push/subscribe', { token: g.token, body })).status, want);
    } finally { await s2.stop(); }
  }
});

test('tick: yerel olmayan istekte 404; TR_OFFLINE dışında yok', async () => {
  assert.equal((await s.post('/api/_test/tick', { ...EVIL, body: {} })).status, 404);
  const s2 = await startServer({ TR_OFFLINE: '0' });
  try { assert.equal((await s2.post('/api/_test/tick', { body: {} })).status, 404); } finally { await s2.stop(); }
});

test('kurulum e-postası: .env VAPID_SUBJECT öncelikli; GET maskeli', async () => {
  const s3 = await startServer({ VAPID_SUBJECT: 'mailto:env@ornek.com' });
  try {
    assert.equal(ok(await s3.get('/api/push/key')).ready, true);
    assert.equal(ok(await s3.get('/api/setup/push')).subject, 'e***@o***.com');
  } finally { await s3.stop(); }
});

test('turist: yeni uç noktaya geçince eski kayıt silinir (en yenisi kalır); duyuru bir kez gider', async () => {
  await setReady();
  const t = await mkTour('Tek Kayit');
  const a = await join(t, 'Eski');
  const A = `https://fcm.googleapis.com/fcm/send/yeni-a-${++n}`, B = `https://fcm.googleapis.com/fcm/send/yeni-b-${++n}`;
  ok(await s.post('/api/push/subscribe', { token: a.token, body: { subscription: sub(A), lang: 'tr' } }));
  ok(await s.post('/api/push/subscribe', { token: a.token, body: { subscription: sub(B), lang: 'tr' } }));
  assert.equal(subCount(A), 0);
  assert.equal(subCount(B), 1);
  const outFile = path.join(s.dataDir, 'push-outbox.jsonl');
  ok(await s.post(`/api/tours/${t.id}/announcements`, { token: G, body: { text: 'Merhaba' } }));
  await new Promise((r) => setTimeout(r, 400));
  const lines = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  assert.equal(lines.filter((x) => x.endpoint === A).length, 0);
  assert.equal(lines.filter((x) => x.endpoint === B).length, 1);
});

test('turist: aynı uç nokta ikinci katılımcıya geçer; ilkinin çıkışı silmez, ikincinin çıkışı siler', async () => {
  await setReady();
  const t = await mkTour('Ortak Telefon');
  const p1 = await join(t, 'Birinci'), p2 = await join(t, 'Ikinci');
  const E = `https://fcm.googleapis.com/fcm/send/ortak-tel-${++n}`;
  ok(await s.post('/api/push/subscribe', { token: p1.token, body: { subscription: sub(E), lang: 'tr' } }));
  ok(await s.post('/api/push/subscribe', { token: p2.token, body: { subscription: sub(E), lang: 'tr' } }));
  const recs = subs().filter((x) => x.endpoint === E);
  assert.equal(recs.length, 1);
  assert.notEqual(recs[0].participantId, undefined);
  ok(await s.delete('/api/push/subscribe', { token: p1.token, body: { endpoint: E } }));
  assert.equal(subCount(E), 1, 'ilk katılımcının çıkışı silmez');
  ok(await s.delete('/api/push/subscribe', { token: p2.token, body: { endpoint: E } }));
  assert.equal(subCount(E), 0);
});

test('rehber: farklı yerel olmayan adresten abone olunca eski adresin kaydı gider; localhost kalır', async () => {
  await setReady();
  const GX = (await mkGuide('pg-' + (++n) + '@x.com')).token;
  const gh = (o) => ({ headers: { origin: o } });
  const LX = `https://fcm.googleapis.com/fcm/send/rg-lokal-${++n}`, X = `https://fcm.googleapis.com/fcm/send/rg-x-${++n}`, Y = `https://fcm.googleapis.com/fcm/send/rg-y-${++n}`;
  ok(await s.post('/api/push/subscribe', { token: GX, ...gh('http://localhost:4000'), body: { subscription: sub(LX), lang: 'tr' } }));
  ok(await s.post('/api/push/subscribe', { token: GX, ...gh('https://eski-adres.example'), body: { subscription: sub(X), lang: 'tr' } }));
  assert.equal(subs().find((x) => x.endpoint === X).origin, 'https://eski-adres.example');
  ok(await s.post('/api/push/subscribe', { token: GX, ...gh('https://yeni-adres.example/'), body: { subscription: sub(Y), lang: 'tr' } }));
  assert.equal(subCount(X), 0, 'eski adres');
  assert.equal(subCount(Y), 1);
  assert.equal(subCount(LX), 1, 'localhost kalır');
  // localhost'tan abone olmak hiçbir şeyi silmez
  ok(await s.post('/api/push/subscribe', { token: GX, ...gh('http://127.0.0.1:4000'), body: { subscription: sub(`https://fcm.googleapis.com/fcm/send/rg-l2-${++n}`), lang: 'tr' } }));
  assert.equal(subCount(Y), 1);
});
