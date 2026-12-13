// Web Push (Paket F): VAPID anahtarı, abonelik kayıtları, gönderim kuyruğu, temizlik.
// Abonelikler store.db.pushSubs'ta: { id, endpoint, keys:{p256dh,auth}, role:'tourist'|'guide', tourId?, participantId?, guideId?, lang, createdAt, lastOkAt }
// Tekillik: (endpoint, rol, tourId | guideId) — aynı üçlü tekrar gelirse kayıt güncellenir.
// Bildirim metnine PIN, telefon, oda numarası girmez (çağıranların sorumluluğu: build(sub) yalnızca güvenli metin döndürür).
// TR_OFFLINE=1'de gerçek gönderim yoktur: satırlar data/push-outbox.jsonl'a yazılır (testler buradan okur).
const webpush = require('web-push');

const TTL = 3600; // saniye: telefon kapalıysa 1 saat içinde ulaşmayan bildirim düşer
const MAX_PER_OWNER = 20; // tek kişi / tek tur için en fazla abonelik (kötüye kullanıma karşı)
const KEEP_DAYS = 3; // tur bitiminden sonra turist aboneliklerinin ömrü
const DEFAULT_TZ = 'Europe/Istanbul';

const NET_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ESOCKETTIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNABORTED', 'EPIPE', 'EHOSTUNREACH', 'ENETUNREACH']);
/** Gönderim hatası sınıfı: 'status' (HTTP yanıtı var), 'invalid' (yalnızca aboneliğin kendi anahtar/adres sorunu: abonelik silinir), 'network' (başka her şey: TLS, vekil, ağ, VAPID ayarı... aboneliğe dokunulmaz, yalnızca günlüğe yazılır). */
function classifySendError(e) {
  if (!e) return 'network';
  if (e.statusCode) return 'status';
  const m = String(e.message || '');
  if (!/vapid/i.test(m) && /p256dh|keys\.auth|auth secret|subscription|endpoint/i.test(m) && !NET_CODES.has(e.code)) return 'invalid';
  return 'network';
}

function registerPush(ctx) {
  const { app, store, auth, wrap, httpError, isLocalRequest, validEmail, newId, fs, path, toPublicTour, dateIn, LANGS } = ctx;
  const getParticipant = (id) => store.db.participants.find((x) => x.id === id);
  const VAPID_FILE = path.join(store.dir, 'vapid.json');
  const OUTBOX = path.join(store.dir, 'push-outbox.jsonl');
  const offline = () => process.env.TR_OFFLINE === '1';
  const all = () => (store.db.pushSubs ||= []);

  // ---------- VAPID anahtarı ve iletişim adresi ----------
  function readVapid() { try { return JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')); } catch { return null; } }
  function writeVapid(v) {
    fs.mkdirSync(path.dirname(VAPID_FILE), { recursive: true });
    const tmp = VAPID_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(v), { mode: 0o600 });
    fs.renameSync(tmp, VAPID_FILE);
  }
  let vapid = readVapid();
  if (!vapid?.publicKey || !vapid?.privateKey) { // ilk açılış: anahtarları üret (e-posta olmasa da)
    vapid = { ...webpush.generateVAPIDKeys(), subject: vapid?.subject || '' };
    writeVapid(vapid);
  }
  const validSubject = (s) => typeof s === 'string' && /^mailto:/.test(s) && validEmail(s.slice(7));
  /** .env VAPID_SUBJECT öncelikli; yoksa kurulum sayfasından girilen. */
  const subject = () => (validSubject(process.env.VAPID_SUBJECT) ? process.env.VAPID_SUBJECT : validSubject(vapid.subject) ? vapid.subject : '');
  const pushReady = () => Boolean(subject());
  /** mailto:ayse@ornek.com → a***@o***.com */
  function mask(s) {
    if (!s) return '';
    const [local, domain = ''] = s.replace(/^mailto:/, '').split('@');
    const parts = domain.split('.');
    const tld = parts.length > 1 ? '.' + parts[parts.length - 1] : '';
    return `${local.slice(0, 1)}***@${domain.slice(0, 1)}***${tld}`;
  }

  // ---------- Kayıt işlemleri ----------
  function removeSubs(pred) {
    const before = all().length;
    store.db.pushSubs = all().filter((x) => !pred(x));
    const n = before - store.db.pushSubs.length;
    if (n) store.save();
    return n;
  }
  /** role 'tourist': { tourId }; role 'guide': { guideIds } */
  function subsFor({ role, tourId, guideIds } = {}) {
    return all().filter((x) => x.role === role && (role === 'tourist' ? x.tourId === tourId : (guideIds || []).includes(x.guideId)));
  }

  // ---------- Gönderim kuyruğu: sıralı, eşzamanlı ≤ 10, isteği beklemez ----------
  const queue = [];
  let running = 0, dirty = false;
  async function deliver(sub, payload) {
    if (offline()) {
      const status = Number(process.env.PUSH_FAKE_STATUS) || 201;
      fs.appendFileSync(OUTBOX, JSON.stringify({ endpoint: sub.endpoint, ...payload, at: new Date().toISOString() }) + '\n');
      return status;
    }
    try {
      const r = await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), {
        TTL, urgency: 'high', timeout: 15000, // takılan bağlantı 10'luk kuyruğu sonsuza dek tutmasın
        vapidDetails: { subject: subject(), publicKey: vapid.publicKey, privateKey: vapid.privateKey },
      });
      return r.statusCode;
    } catch (e) {
      const kind = classifySendError(e);
      if (kind === 'invalid') { console.error('Bildirim anahtarı bozuk, abonelik siliniyor:', e.message); return -1; }
      if (kind === 'network') console.error('Bildirim gönderilemedi:', e.message);
      return e.statusCode || 0;
    }
  }
  function pump() {
    while (running < 10 && queue.length) {
      const { sub, payload } = queue.shift();
      running++;
      deliver(sub, payload).then((status) => {
        if (status === 404 || status === 410 || status === -1) removeSubs((x) => x.id === sub.id); // abonelik ölmüş
        else if (status >= 200 && status < 300) { sub.lastOkAt = new Date().toISOString(); dirty = true; }
        else if (status) console.error(`Bildirim reddedildi (${status})`);
      }).catch((e) => console.error('Bildirim hatası:', e.message)).finally(() => {
        running--;
        if (!running && !queue.length && dirty) { dirty = false; store.save(); }
        pump();
      });
    }
  }
  /** build(sub) → { title, body, tag, url } | null (null: bu aboneye gönderme). Hemen döner; gönderim sonra yapılır. */
  function sendPush(targets, build) {
    if (!pushReady()) return 0;
    let n = 0;
    for (const sub of targets) {
      let m; try { m = build(sub); } catch (e) { console.error('Bildirim metni üretilemedi:', e.message); continue; }
      if (!m) continue;
      queue.push({ sub, payload: { title: String(m.title || '').slice(0, 120), body: String(m.body || '').slice(0, 300), tag: String(m.tag || ''), url: String(m.url || '') } });
      n++;
    }
    if (n) setImmediate(pump);
    return n;
  }

  // ---------- Temizlik: tur bitiminden 3 gün sonra turist abonelikleri ----------
  const addDays = (ymd, d) => { const t = new Date(ymd + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  /** Turun yerel saati: tour.timezone, yoksa Europe/Istanbul. */
  function cleanupPushSubs(now = new Date()) {
    const at = now instanceof Date ? now : new Date(now);
    return removeSubs((x) => {
      if (x.role !== 'tourist') return false;
      const t = store.db.tours.find((y) => y.id === x.tourId);
      if (!t) return true; // tur yok
      const end = toPublicTour(t).endDate;
      return Boolean(end) && dateIn(t.timezone || DEFAULT_TZ, at) >= addDays(end, KEEP_DAYS);
    });
  }

  // ---------- HTTP ----------
  app.get('/api/push/key', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ key: vapid.publicKey, ready: pushReady() }); });

  const localOnly = (req) => { if (!isLocalRequest(req)) throw httpError(403, 'Bu ayar yalnızca sunucunun çalıştığı bilgisayardan yapılabilir'); };
  app.get('/api/setup/push', (req, res) => { localOnly(req); res.json({ subject: mask(subject()), fromEnv: validSubject(process.env.VAPID_SUBJECT) }); });
  app.put('/api/setup/push', (req, res) => {
    localOnly(req);
    const s = String(req.body?.subject ?? '').trim();
    if (s && !validSubject(s)) throw httpError(400, 'Geçerli bir e-posta adresi yazın (mailto: ile başlayan biçim)');
    vapid.subject = s;
    writeVapid(vapid);
    res.json({ ok: true, subject: mask(subject()) });
  });

  // Yalnızca bilinen bildirim servisleri: sunucu bu adreslere istek atar, rastgele adres (yerel ağ, IP) kabul edilmez
  const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
  function allowedEndpoint(raw) {
    let u; try { u = new URL(raw); } catch { return false; }
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    const host = u.hostname.toLowerCase();
    // Test ana bilgisayarları yalnızca TR_OFFLINE=1'de geçerlidir; üretimde asla
    const extra = process.env.TR_OFFLINE === '1' ? String(process.env.PUSH_TEST_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) : [];
    return PUSH_HOSTS.some((re) => re.test(host)) || extra.includes(host);
  }
  /** Origin başlığı → 'https://ana.bilgisayar[:port]' ; yoksa/bozuksa '' */
  function normOrigin(raw) { try { return new URL(String(raw || '')).origin.replace(/^null$/, ''); } catch { return ''; } }
  function isLocalOrigin(o) { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(o).hostname); } catch { return false; } }
  const okStr = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max;
  app.post('/api/push/subscribe', auth('tourist', 'guide'), wrap((req, res) => {
    if (!pushReady()) throw httpError(409, 'Bildirimler henüz kurulmadı');
    const s = req.body?.subscription;
    if (!okStr(s?.endpoint, 12, 800) || !allowedEndpoint(s.endpoint)) throw httpError(400, 'Bildirim adresi geçersiz');
    const endpoint = new URL(s.endpoint).href; // doğrulanan biçim saklanır: gönderici farklı ayrıştırılmış metin görmez
    if (!okStr(s.keys?.p256dh, 16, 200) || !okStr(s.keys?.auth, 8, 100)) throw httpError(400, 'Bildirim anahtarı geçersiz');
    const lang = LANGS.includes(req.body.lang) ? req.body.lang : 'tr';
    const owner = req.user.role === 'tourist'
      ? { role: 'tourist', tourId: getParticipant(req.user.sub)?.tourId, participantId: req.user.sub }
      : { role: 'guide', guideId: req.user.sub };
    if (owner.role === 'tourist' && !owner.tourId) throw httpError(401, 'Turdan çıkarıldınız ya da tur silindi');
    const same = (x) => x.role === owner.role && (owner.role === 'tourist' ? x.tourId === owner.tourId : x.guideId === owner.guideId);
    let rec = all().find((x) => x.endpoint === endpoint && same(x));
    // Geçici tünel adresi değişince eski adresin servis çalışanı abone kalır: aynı kişi için yalnızca en yeni kayıt tutulur
    const origin = normOrigin(req.headers.origin);
    if (!rec) {
      if (all().filter((x) => same(x) && (owner.role === 'guide' || x.participantId === owner.participantId)).length >= MAX_PER_OWNER) throw httpError(429, 'Çok fazla bildirim kaydı');
      rec = { id: newId(), endpoint, ...owner, createdAt: new Date().toISOString() };
      all().push(rec);
    }
    if (owner.role === 'tourist') {
      rec.participantId = owner.participantId; // ortak telefon: kayıt son abone olana geçer
      removeSubs((x) => x !== rec && x.role === 'tourist' && x.tourId === owner.tourId && x.participantId === owner.participantId);
    } else {
      rec.origin = origin;
      if (origin && !isLocalOrigin(origin)) removeSubs((x) => x !== rec && x.role === 'guide' && x.guideId === owner.guideId && x.origin && !isLocalOrigin(x.origin) && x.origin !== origin);
    }
    Object.assign(rec, { keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, lang, lastOkAt: rec.lastOkAt || null });
    store.save();
    res.json({ ok: true });
  }));

  app.delete('/api/push/subscribe', auth('tourist', 'guide'), (req, res) => {
    let endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string') throw httpError(400, 'Bildirim adresi gerekli');
    try { endpoint = new URL(endpoint).href; } catch {}
    const tid = req.user.role === 'tourist' ? getParticipant(req.user.sub)?.tourId : null;
    removeSubs((x) => x.endpoint === endpoint && x.role === req.user.role && (req.user.role === 'tourist' ? x.participantId === req.user.sub && x.tourId === tid : x.guideId === req.user.sub));
    res.json({ ok: true });
  });

  return { sendPush, subsFor, removeSubs, pushReady, cleanupPushSubs };
}
module.exports = registerPush;
module.exports.classifySendError = classifySendError;
