// Ortak tur albümü (Paket E, görev 7): yükleme, görme, silme, zip, sınırlar, veri silme.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { startServer } = require('./helpers');

const PW = 'cok-gizli-sifre-1';
const days = [{ date: '2030-01-01', title: 'G1', items: [{ title: 'Efes', time: '10:00' }] }];
const ok = (r, status = 200) => { assert.equal(r.status, status, `beklenen ${status}, gelen ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`); return r.data; };

// En küçük "JPEG": SOI + APP0 (JFIF) + SOF0 (16×32) + EOI. Sunucu çözmez; imza ve boyut başlığı yeter.
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  0xff, 0xd9,
]);
const jpegUrl = (buf = JPEG) => 'data:image/jpeg;base64,' + buf.toString('base64');
const PNG_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const photo = (extra = {}) => ({ image: jpegUrl(), thumb: jpegUrl(), consent: true, ...extra });

async function setup(env = {}) {
  const s = await startServer(env);
  const admin = ok(await s.post('/api/admin/setup', { body: { password: 'yonetici-sifresi' } })).token;
  const g = ok(await s.post('/api/guides/register', { body: { name: 'Rehber A', email: 'ga@x.com', password: PW, phone: '0555', kokartNo: 'KA', consent: true } }), 201);
  ok(await s.post(`/api/admin/guides/${g.guide.id}/decision`, { token: admin, body: { status: 'approved' } }));
  const G = g.token;
  const mkTour = async (title = 'Albüm Turu', open = true) => {
    const t = ok(await s.post('/api/tours', { token: G, body: { title, days } }), 201).tour;
    if (open) ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { albumOpen: true } }));
    return t;
  };
  const join = async (t, firstName, lastName = 'Test') => {
    const r = ok(await s.post('/api/join', { body: { code: t.code, firstName, lastName, consent: true } }), 201);
    return r.token;
  };
  return { s, G, mkTour, join };
}
const raw = (s, p, token) => fetch(s.base + p, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
const photoDir = (s, tourId) => path.join(s.dataDir, 'photos', tourId);

let A;
test.before(async () => { A = await setup(); });
test.after(() => A.s.stop());

test('Albüm kapalıyken yükleme reddedilir', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour('Kapalı', false);
  assert.equal(t.albumOpen, false, 'varsayılan kapalı');
  const tk = await join(t, 'Kapali');
  assert.equal(ok(await s.get(`/api/tours/${t.id}`, { token: tk })).tour.albumOpen, false);
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo() })).status, 409);
  assert.equal((await s.put(`/api/tours/${t.id}`, { token: G, body: { albumOpen: 'evet', title: 'Değişmesin' } })).status, 400);
  assert.equal(ok(await s.get(`/api/tours/${t.id}`, { token: G })).tour.title, 'Kapalı', 'hatalı istek turu değiştirmez');
  assert.equal((await s.put(`/api/tours/${t.id}`, { token: tk, body: { albumOpen: true } })).status, 403, 'turist açamaz');
});

test('Turist JPEG yükler, katılımcılar görür, başka tur göremez', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour();
  const t1 = await join(t, 'Ayşe', 'Yılmaz'), t2 = await join(t, 'Mehmet');
  // İlk yüklemede tek seferlik onay zorunlu
  const noConsent = await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo({ consent: undefined }) });
  assert.equal(noConsent.status, 400);
  assert.equal(noConsent.data.code, 'album_consent');
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: t1 })).consentNeeded, true);
  const up = ok(await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo() }), 201).photo;
  assert.equal(up.byName, 'Ayşe Yılmaz');
  assert.deepEqual([up.w, up.h], [32, 16], 'boyut JPEG başlığından');
  assert.equal(up.mine, true);
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: t1 })).consentNeeded, false);
  // Onay bir kez verildi: sonraki yüklemede gerekmez
  ok(await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo({ consent: undefined }) }), 201);
  const db = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'db.json'), 'utf8'));
  assert.ok(db.participants.find((p) => p.firstName === 'Ayşe').albumConsentAt);
  assert.ok(fs.existsSync(path.join(photoDir(s, t.id), up.id + '.jpg')));
  assert.ok(fs.existsSync(path.join(photoDir(s, t.id), up.id + '_k.jpg')));
  assert.ok(!JSON.stringify(db.photos).includes('base64'), 'db.json yalnızca kayıt tutar');

  const l2 = ok(await s.get(`/api/tours/${t.id}/photos`, { token: t2 }));
  assert.equal(l2.photos.length, 2);
  assert.equal(l2.photos.find((p) => p.id === up.id).mine, false);
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: G })).photos.length, 2);
  // Görsel: yetkiyle, aynı baytlar
  const img = await raw(s, `/api/tours/${t.id}/photos/${up.id}/b`, t2);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), JPEG);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos/${up.id}/k`, G)).status, 200);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos/${up.id}/b`)).status, 401);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos/${up.id}/x`, t2)).status, 404);
  // Başka turun turisti göremez
  const other = await mkTour('Başka');
  const tx = await join(other, 'Yabancı');
  assert.equal((await s.get(`/api/tours/${t.id}/photos`, { token: tx })).status, 403);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos/${up.id}/b`, tx)).status, 403);
  assert.equal((await raw(s, `/api/tours/${other.id}/photos/${up.id}/b`, tx)).status, 404, 'başka turun adresinden de açılmaz');
  assert.equal((await s.delete(`/api/tours/${t.id}/photos/${up.id}`, { token: tx })).status, 403);
  // Başka turun turisti bu tura yükleyemez
  const foreign = await s.post(`/api/tours/${t.id}/photos`, { token: tx, body: photo() });
  assert.equal(foreign.status, 403);
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: G })).photos.length, 2, 'yabancı yükleme kaydedilmedi');
});

test('JPEG olmayan ve 2,5 MB üstü reddedilir', async () => {
  const { s, mkTour, join } = A;
  const t = await mkTour();
  const tk = await join(t, 'Boyut');
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ image: PNG_URL }) })).status, 400);
  // PNG baytları JPEG diye etiketlense de imza tutmaz
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ image: PNG_URL.replace('image/png', 'image/jpeg') }) })).status, 400);
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ thumb: PNG_URL }) })).status, 400, 'önizleme de JPEG olmalı');
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ image: 'bozuk' }) })).status, 400);
  const big = Buffer.alloc(2.6e6, 0x11); JPEG.copy(big, 0, 0, 4);
  const r = await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ image: jpegUrl(big) }) });
  assert.ok([400, 413].includes(r.status), 'büyük fotoğraf: ' + r.status);
  const huge = Buffer.alloc(5e6, 0x11); JPEG.copy(huge, 0, 0, 4);
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ image: jpegUrl(huge) }) })).status, 413, '6 MB gövde sınırı');
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: tk })).photos.length, 0);
});

test('Turist yalnızca kendi fotoğrafını siler, rehber hepsini', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour();
  const t1 = await join(t, 'Bir'), t2 = await join(t, 'İki');
  const p1 = ok(await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo() }), 201).photo;
  const p2 = ok(await s.post(`/api/tours/${t.id}/photos`, { token: t2, body: photo() }), 201).photo;
  assert.equal((await s.delete(`/api/tours/${t.id}/photos/${p1.id}`, { token: t2 })).status, 403);
  ok(await s.delete(`/api/tours/${t.id}/photos/${p2.id}`, { token: t2 }));
  assert.ok(!fs.existsSync(path.join(photoDir(s, t.id), p2.id + '.jpg')));
  assert.ok(!fs.existsSync(path.join(photoDir(s, t.id), p2.id + '_k.jpg')));
  ok(await s.delete(`/api/tours/${t.id}/photos/${p1.id}`, { token: G }));
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: G })).photos.length, 0);
  assert.equal((await s.delete(`/api/tours/${t.id}/photos/${p1.id}`, { token: G })).status, 404);
});

test('Albüm kapanınca turist göremez, rehber görür', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour();
  const tk = await join(t, 'Gizli');
  const p = ok(await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo() }), 201).photo;
  ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { albumOpen: false } }));
  const l = ok(await s.get(`/api/tours/${t.id}/photos`, { token: tk }));
  assert.equal(l.albumOpen, false);
  assert.equal(l.photos.length, 0);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos/${p.id}/k`, tk)).status, 403);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos.zip`, tk)).status, 403);
  assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo() })).status, 409);
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: G })).photos.length, 1);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos/${p.id}/b`, G)).status, 200);
  assert.equal((await raw(s, `/api/tours/${t.id}/photos.zip`, G)).status, 200, 'rehber kapalıyken de indirir');
  // Yeniden açılınca geri gelir
  ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { albumOpen: true } }));
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: tk })).photos.length, 1);
});

test('Zip: içinde yüklenen dosyalar var', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour();
  const tk = await join(t, 'Zeynep', 'Kaya');
  ok(await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo() }), 201);
  ok(await s.post(`/api/tours/${t.id}/photos`, { token: G, body: photo() }), 201);
  const r = await raw(s, `/api/tours/${t.id}/photos.zip`, tk);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/zip');
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.subarray(0, 4).toString('latin1'), 'PK\x03\x04');
  assert.ok(buf.includes('zeynep-kaya'), 'turistin dosya adı');
  assert.ok(buf.includes('rehber-a'), 'rehberin dosya adı');
  // Python'un zipfile modülü de açabilmeli (merkez dizin + CRC doğru)
  const py = spawnSync('python3', ['--version']);
  if (py.status === 0) {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), 'a.zip');
    fs.writeFileSync(f, buf);
    const out = spawnSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("|".join(z.namelist())); print(len(z.read(z.namelist()[0])))', f], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    const [names, size] = out.stdout.trim().split('\n');
    assert.equal(names.split('|').length, 2);
    assert.equal(Number(size), JPEG.length);
  }
  assert.equal((await raw(s, `/api/tours/${t.id}/photos.zip`)).status, 401);
});

test('zipStore: CRC ve merkez dizin', () => {
  const { zipStore } = require('../src/zip');
  const z = zipStore([{ name: 'a.txt', data: Buffer.from('merhaba') }, { name: 'b/ç.jpg', data: JPEG }]);
  assert.equal(z.subarray(0, 4).toString('latin1'), 'PK\x03\x04');
  // Merkez dizin sonu: 2 kayıt
  const eocd = z.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd > 0);
  assert.equal(z.readUInt16LE(eocd + 10), 2);
  // "merhaba" CRC32 = 0x...: zlib ile karşılaştır
  const crc = require('node:zlib').crc32 ? require('node:zlib').crc32(Buffer.from('merhaba')) : null;
  if (crc !== null) assert.equal(z.readUInt32LE(14), crc);
  assert.equal(zipStore([]).length, 22, 'boş arşiv yalnızca merkez dizin sonu');
});

test('Tur silinince ve kişi verisini silince dosyalar kalkar', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour();
  const t1 = await join(t, 'Kvkk'), t2 = await join(t, 'Kalan'), t3 = await join(t, 'Cikarilan');
  const p1 = ok(await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo() }), 201).photo;
  const p2 = ok(await s.post(`/api/tours/${t.id}/photos`, { token: t2, body: photo() }), 201).photo;
  const p3 = ok(await s.post(`/api/tours/${t.id}/photos`, { token: t3, body: photo() }), 201).photo;
  const file = (id, k = '') => path.join(photoDir(s, t.id), id + k + '.jpg');
  // KVKK: turdan ayrıl ve verilerimi sil → kişinin fotoğrafları da silinir
  ok(await s.delete(`/api/tours/${t.id}/me`, { token: t1 }));
  assert.equal(fs.existsSync(file(p1.id)), false);
  assert.equal(fs.existsSync(file(p1.id, '_k')), false);
  assert.equal(fs.existsSync(file(p2.id)), true);
  // Rehber kişiyi turdan çıkarınca fotoğrafları kalır (rehber silebilir)
  const parts = ok(await s.get(`/api/tours/${t.id}/participants`, { token: G })).participants;
  ok(await s.delete(`/api/tours/${t.id}/participants/${parts.find((p) => p.firstName === 'Cikarilan').id}`, { token: G }));
  assert.equal(fs.existsSync(file(p3.id)), true);
  const list = ok(await s.get(`/api/tours/${t.id}/photos`, { token: G })).photos;
  assert.deepEqual(list.map((p) => p.id).sort(), [p2.id, p3.id].sort());
  assert.equal(list.find((p) => p.id === p3.id).byName, 'Cikarilan Test');
  // Tur silinince klasör ve kayıtlar gider
  ok(await s.delete(`/api/tours/${t.id}`, { token: G }));
  assert.equal(fs.existsSync(photoDir(s, t.id)), false);
  const db = JSON.parse(fs.readFileSync(path.join(s.dataDir, 'db.json'), 'utf8'));
  assert.equal(db.photos.filter((p) => p.tourId === t.id).length, 0);
});

test('Tur başına 400 ve kişi başına günde 60 sınırı', async () => {
  const L = await setup({ ALBUM_MAX: '3', ALBUM_DAILY: '2' });
  try {
    const { s, mkTour, join } = L;
    const t = await mkTour();
    const t1 = await join(t, 'Cok'), t2 = await join(t, 'Ikinci');
    ok(await L.s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo() }), 201);
    ok(await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo() }), 201);
    assert.equal((await s.post(`/api/tours/${t.id}/photos`, { token: t1, body: photo() })).status, 429, 'kişi başına günlük sınır');
    ok(await s.post(`/api/tours/${t.id}/photos`, { token: t2, body: photo() }), 201);
    const full = await s.post(`/api/tours/${t.id}/photos`, { token: t2, body: photo() });
    assert.equal(full.status, 409, 'tur başına sınır');
    assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: t2 })).max, 3);
  } finally { await L.s.stop(); }
  const B = await setup({ ALBUM_BYTES: '30' });
  try {
    const t = await B.mkTour();
    const tk = await B.join(t, 'Bayt');
    assert.equal((await B.s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo() })).status, 400, 'ALBUM_BYTES');
  } finally { await B.s.stop(); }
});

test('Önizleme en fazla ~300 KB olabilir', async () => {
  const { s, mkTour, join } = A;
  const t = await mkTour('Önizleme');
  const tk = await join(t, 'Onizleme');
  const fat = Buffer.concat([JPEG, Buffer.alloc(310e3)]); // imza doğru, boyut 300 KB üstü
  const r = await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ thumb: jpegUrl(fat) }) });
  assert.equal(r.status, 400, 'büyük önizleme reddedilir');
  assert.equal(ok(await s.get(`/api/tours/${t.id}/photos`, { token: tk })).photos.length, 0);
  // aynı boyut büyük fotoğrafta sorun değil (2,5 MB sınırı)
  ok(await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo({ image: jpegUrl(fat) }) }), 201);
});

test('Zip indirme bağlantısı: kısa ömürlü, tek kullanımlık, tura bağlı (iPhone uygulaması)', async () => {
  const { s, G, mkTour, join } = A;
  const t = await mkTour('Bağlantı');
  const other = await mkTour('Başka');
  const tk = await join(t, 'Baglanti');
  ok(await s.post(`/api/tours/${t.id}/photos`, { token: tk, body: photo() }), 201);
  assert.equal((await s.post(`/api/tours/${t.id}/photos.zip/link`, {})).status, 401, 'oturumsuz bağlantı yok');
  const l = ok(await s.post(`/api/tours/${t.id}/photos.zip/link`, { token: tk }));
  assert.match(l.url, new RegExp(`^/api/tours/${t.id}/photos\\.zip\\?dl=[A-Za-z0-9_-]{20,}$`));
  assert.ok(!l.url.includes(tk) && !/baglanti|test/i.test(l.url), 'adreste kişisel veri / oturum yok');
  assert.ok(l.expiresIn > 0 && l.expiresIn <= 300);
  const r1 = await raw(s, l.url); // başlıksız: sistem tarayıcısı açar
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('content-type'), 'application/zip');
  assert.equal(Buffer.from(await r1.arrayBuffer()).subarray(0, 4).toString('latin1'), 'PK\x03\x04');
  assert.equal((await raw(s, l.url)).status, 401, 'ikinci kullanım reddedilir');
  assert.equal((await raw(s, `/api/tours/${t.id}/photos.zip?dl=uydurma`)).status, 401);
  // başka turun adresinde kullanılamaz
  const l2 = ok(await s.post(`/api/tours/${t.id}/photos.zip/link`, { token: tk }));
  assert.equal((await raw(s, l2.url.replace(t.id, other.id))).status, 401, 'başka tur');
  // turist albüm kapalıyken bağlantı alamaz; alınmış bağlantı da kapanınca işe yaramaz
  const l3 = ok(await s.post(`/api/tours/${t.id}/photos.zip/link`, { token: tk }));
  ok(await s.put(`/api/tours/${t.id}`, { token: G, body: { albumOpen: false } }));
  assert.equal((await s.post(`/api/tours/${t.id}/photos.zip/link`, { token: tk })).status, 403);
  assert.equal((await raw(s, l3.url)).status, 403);
  // rehber kapalıyken de alır
  const lg = ok(await s.post(`/api/tours/${t.id}/photos.zip/link`, { token: G }));
  assert.equal((await raw(s, lg.url)).status, 200);
  // süresi dolan bağlantı
  const E = await setup({ ALBUM_DL_TTL_MS: '300' });
  try {
    const te = await E.mkTour('Süre');
    const le = ok(await E.s.post(`/api/tours/${te.id}/photos.zip/link`, { token: E.G }));
    await new Promise((r) => setTimeout(r, 600));
    assert.equal((await raw(E.s, le.url)).status, 401, 'süresi doldu');
  } finally { await E.s.stop(); }
});
