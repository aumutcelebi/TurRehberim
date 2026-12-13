// Ortak tur albümü: turun katılımcıları ve tur ekibi fotoğraf yükler, görür, indirir.
// Dosyalar store.dir/photos/<tourId>/<id>.jpg (büyük) ve <id>_k.jpg (400 px önizleme, istemcide üretilir) olarak
// saklanır; db.photos yalnızca kaydı tutar. Görseller yetki ister: istemci fetch + blob: URL ile gösterir.
// Albüm kapalıyken yeni yükleme olmaz ve turist fotoğrafları göremez; rehber / acente görmeye ve silmeye devam eder.
const { once } = require('events');
const crypto = require('crypto');
const { zipParts } = require('./zip');

module.exports = function registerAlbum(ctx) {
  const { app, store, auth, wrap, httpError, getTour, limiterFactory, newId, fs, path } = ctx;
  const MAX = Number(process.env.ALBUM_MAX) || 400; // tur başına fotoğraf
  const DAILY = Number(process.env.ALBUM_DAILY) || 60; // kişi başına günde yükleme
  const BYTES = Number(process.env.ALBUM_BYTES) || 2.5e6; // fotoğraf başına bayt
  const THUMB_BYTES = Number(process.env.ALBUM_THUMB_BYTES) || 300e3; // önizleme başına bayt (istemci 400 px üretir: ~30-60 KB)
  const DL_TTL = Number(process.env.ALBUM_DL_TTL_MS) || 5 * 60e3; // zip indirme bağlantısının ömrü
  const daily = limiterFactory(DAILY, 24 * 3600e3);
  const ROOT = path.join(store.dir, 'photos');
  const dirOf = (tourId) => path.join(ROOT, String(tourId));
  const fileOf = (p, size) => path.join(dirOf(p.tourId), `${p.id}${size === 'k' ? '_k' : ''}.jpg`);
  const photos = () => (store.db.photos ||= []);
  const isStaff = (req) => req.user.role === 'guide' || req.user.role === 'agency';
  const participantOf = (req) => (req.user.role === 'tourist' ? store.db.participants.find((x) => x.id === req.user.sub) : null);
  const fullName = (p) => String(p.name || [p.firstName, p.lastName].filter(Boolean).join(' ')).trim().slice(0, 80) || 'Katılımcı';
  const uploaderKey = (req) => `${req.user.role}:${req.user.staffId || req.user.sub}`;
  const removeFiles = (p) => { for (const s of ['b', 'k']) try { fs.unlinkSync(fileOf(p, s)); } catch {} };

  /** Yalnızca JPEG kabul edilir (imza FF D8 FF). data: adresi ya da düz base64. */
  // Hata metinleri sabit: turist ekranında sözlükten çevrilir (i18n.js)
  function decodeJpeg(v, max = BYTES) {
    const s = typeof v === 'string' ? v.replace(/^data:[\w/+.-]*;base64,/, '') : '';
    const buf = s && /^[A-Za-z0-9+/=\s]+$/.test(s) ? Buffer.from(s, 'base64') : Buffer.alloc(0);
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw httpError(400, 'Fotoğraf JPEG biçiminde olmalı');
    if (buf.length > max) throw httpError(400, 'Fotoğraf çok büyük');
    return buf;
  }
  /** JPEG başlığından genişlik / yükseklik (SOF işaretçisi); bulunamazsa null. */
  function jpegSize(buf) {
    let i = 2;
    while (i + 4 <= buf.length) {
      if (buf[i] !== 0xff) return null;
      const m = buf[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m === 0xd9 || m === 0xda) return null;
      const len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m) && i + 9 <= buf.length) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      i += 2 + len;
    }
    return null;
  }
  const dim = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) <= 20000 ? Number(v) : 0);

  // Turist albüm kapalıyken fotoğrafları göremez
  const touristHidden = (req, tour) => req.user.role === 'tourist' && !tour.albumOpen;
  const photoOf = (tour, pid) => {
    const p = photos().find((x) => x.tourId === tour.id && x.id === pid);
    if (!p) throw httpError(404, 'Fotoğraf bulunamadı');
    return p;
  };
  const toPublic = (req) => (p) => {
    const mine = req.user.role === 'tourist' && p.participantId === req.user.sub;
    return { id: p.id, byName: p.byName, at: p.at, w: p.w, h: p.h, bytes: p.bytes, mine, canDelete: mine || isStaff(req) };
  };

  app.get('/api/tours/:id/photos', auth('guide', 'tourist', 'agency'), (req, res) => {
    const tour = getTour(req);
    const me = participantOf(req);
    const list = touristHidden(req, tour) ? [] : photos().filter((p) => p.tourId === tour.id).sort((a, b) => b.at.localeCompare(a.at));
    res.json({
      photos: list.map(toPublic(req)), albumOpen: Boolean(tour.albumOpen), max: MAX,
      count: touristHidden(req, tour) ? 0 : list.length, consentNeeded: me ? !me.albumConsentAt : false,
    });
  });

  app.post('/api/tours/:id/photos', auth('guide', 'tourist', 'agency'), (req, res) => {
    const tour = getTour(req);
    if (!tour.albumOpen) throw httpError(409, 'Albüm şu anda kapalı');
    const me = participantOf(req);
    // Turistin ilk yüklemesinde tek seferlik bilgilendirme ve onay
    if (me && !me.albumConsentAt && req.body.consent !== true) {
      throw Object.assign(httpError(400, 'Devam etmek için albüm bilgilendirmesini onaylayın'), { code: 'album_consent' });
    }
    if (photos().filter((p) => p.tourId === tour.id).length >= MAX) throw httpError(409, 'Albüm dolu: daha fazla fotoğraf eklenemiyor');
    const key = uploaderKey(req);
    if (daily.blocked(key)) throw httpError(429, 'Bugünkü fotoğraf yükleme sınırına ulaştınız');
    const image = decodeJpeg(req.body.image);
    const thumb = req.body.thumb !== undefined ? decodeJpeg(req.body.thumb, THUMB_BYTES) : image;
    const size = jpegSize(image) || { w: dim(req.body.w), h: dim(req.body.h) };
    const byName = me ? fullName(me) : req.user.role === 'guide' ? req.guide.name : (req.staff?.name || req.agency.name);
    const photo = { id: newId(), tourId: tour.id, participantId: me ? me.id : null, byName: String(byName || '').slice(0, 80), at: new Date().toISOString(), w: size.w, h: size.h, bytes: image.length };
    fs.mkdirSync(dirOf(tour.id), { recursive: true });
    try {
      fs.writeFileSync(fileOf(photo, 'b'), image);
      fs.writeFileSync(fileOf(photo, 'k'), thumb);
    } catch (e) { removeFiles(photo); throw e; }
    daily.fail(key);
    if (me && !me.albumConsentAt) me.albumConsentAt = new Date().toISOString();
    photos().push(photo);
    store.save();
    res.status(201).json({ photo: toPublic(req)(photo) });
  });

  // Görsel: k = önizleme, b = büyük
  app.get('/api/tours/:id/photos/:pid/:size(k|b)', auth('guide', 'tourist', 'agency'), (req, res) => {
    const tour = getTour(req);
    if (touristHidden(req, tour)) throw httpError(403, 'Albüm şu anda kapalı');
    const p = photoOf(tour, req.params.pid);
    let data;
    try { data = fs.readFileSync(fileOf(p, req.params.size)); } catch { throw httpError(404, 'Fotoğraf bulunamadı'); }
    res.type('image/jpeg').send(data);
  });

  app.delete('/api/tours/:id/photos/:pid', auth('guide', 'tourist', 'agency'), (req, res) => {
    const tour = getTour(req);
    const p = photoOf(tour, req.params.pid);
    // Turist yalnızca kendi fotoğrafını siler (albüm kapalıyken de: "istediğin zaman silebilirsin")
    if (!isStaff(req) && p.participantId !== req.user.sub) throw httpError(403, 'Yalnızca kendi fotoğrafınızı silebilirsiniz');
    removeFiles(p);
    store.db.photos = photos().filter((x) => x !== p);
    store.save();
    res.json({ ok: true });
  });

  const slug = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  // iPhone uygulaması blob: adresini indiremez (Capacitor sisteme devreder): zip, sistem tarayıcısında açılan kısa ömürlü,
  // tek kullanımlık bir bağlantıyla indirilir. Adreste yalnızca rastgele bir anahtar var (kişisel veri / oturum yok);
  // anahtar tura ve isteyen oturuma bağlıdır: kullanılırken o oturumun yetkileri (albüm kapalı mı, hesap duruyor mu) yeniden denetlenir.
  const dlTokens = new Map(); // anahtar → { tourId, jwt, exp } (bellekte; sunucu yeniden başlarsa geçersiz olur)
  app.post('/api/tours/:id/photos.zip/link', auth('guide', 'tourist', 'agency'), (req, res) => {
    const tour = getTour(req);
    if (touristHidden(req, tour)) throw httpError(403, 'Albüm şu anda kapalı');
    const t = Date.now();
    for (const [k, v] of dlTokens) if (v.exp <= t) dlTokens.delete(k);
    if (dlTokens.size >= 10000) throw httpError(429, 'Çok fazla deneme. Daha sonra tekrar deneyin.');
    const key = crypto.randomBytes(24).toString('base64url');
    dlTokens.set(key, { tourId: tour.id, jwt: req.headers.authorization.slice(7), exp: t + DL_TTL });
    res.json({ url: `/api/tours/${tour.id}/photos.zip?dl=${key}`, expiresIn: Math.floor(DL_TTL / 1000) });
  });
  const dlAuth = (req, res, next) => {
    if (req.query.dl === undefined) return next();
    const e = typeof req.query.dl === 'string' ? dlTokens.get(req.query.dl) : null;
    if (e) dlTokens.delete(req.query.dl); // tek kullanımlık (yanlış turda denense de harcanır)
    if (!e || e.exp <= Date.now() || e.tourId !== req.params.id) return res.status(401).json({ error: 'İndirme bağlantısının süresi doldu. Uygulamada yeniden deneyin.' });
    req.headers.authorization = 'Bearer ' + e.jwt;
    next();
  };

  // Albümün tamamı tek dosya: turist yalnızca albüm açıkken indirir. Dosyalar teker teker okunup akışla gönderilir.
  app.get('/api/tours/:id/photos.zip', dlAuth, auth('guide', 'tourist', 'agency'), wrap(async (req, res) => {
    const tour = getTour(req);
    if (touristHidden(req, tour)) throw httpError(403, 'Albüm şu anda kapalı');
    const list = photos().filter((p) => p.tourId === tour.id && fs.existsSync(fileOf(p, 'b'))).sort((a, b) => a.at.localeCompare(b.at));
    const name = `${slug(tour.title) || 'tur'}-albumu.zip`;
    res.status(200).set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"` });
    const files = list.map((p, i) => ({ name: `${String(i + 1).padStart(3, '0')}-${slug(p.byName) || 'foto'}.jpg`, date: new Date(p.at), read: () => fs.readFileSync(fileOf(p, 'b')) }));
    try {
      for (const part of zipParts(files)) {
        if (res.destroyed) return;
        if (!res.write(part)) await Promise.race([once(res, 'drain'), once(res, 'close')]);
      }
      res.end();
    } catch (e) {
      // Başlıklar gitti: hata yanıtı yazılamaz; yarım arşiv yerine bağlantı kesilir (ör. dosya bu arada silindi)
      console.error('Albüm arşivi yazılamadı:', e.message);
      res.destroy();
    }
  }));

  // ---- Silme yardımcıları (index.js çağırır; kaydetmez, çağıran store.save() yapar) ----
  /** Turun bütün fotoğrafları: kayıtlar ve klasör. */
  ctx.deleteTourPhotos = (tourId) => {
    store.db.photos = photos().filter((p) => p.tourId !== tourId);
    try { fs.rmSync(dirOf(tourId), { recursive: true, force: true }); } catch (e) { console.error('Albüm klasörü silinemedi:', e.message); }
  };
  /** Kişinin kendi isteğiyle (KVKK) verisini silmesi: yüklediği fotoğraflar da silinir. */
  ctx.deleteParticipantPhotos = (participantId) => {
    for (const p of photos()) if (p.participantId === participantId) removeFiles(p);
    store.db.photos = photos().filter((p) => p.participantId !== participantId);
  };
  /** Rehber kişiyi turdan çıkarınca fotoğrafları kalır (adıyla); rehber / acente isterse siler. */
  ctx.detachParticipantPhotos = (participantId) => {
    for (const p of photos()) if (p.participantId === participantId) p.participantId = null;
  };
};
