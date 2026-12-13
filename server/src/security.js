// Güvenlikle ilgili ortak parçalar: istek adresi, deneme sınırları, güvenlik başlıkları, gövde boyutu sınırı.
const crypto = require('crypto');
const express = require('express');

const stripV4 = (ip) => String(ip || '').replace(/^::ffff:/, '');
const isLoopback = (ip) => { const a = stripV4(ip); return a === '127.0.0.1' || a === '::1'; };

// TRUST_PROXY=1: uygulama bir ters vekilin (bulut sağlayıcısı) arkasında çalışıyor demektir.
const trustProxy = () => /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || '');

/**
 * İsteği yapanın adresi. "x-forwarded-for" gibi başlıkları isteyen herkes uydurabileceği için
 * yalnızca istek gerçekten bir vekilden geliyorsa (aynı bilgisayardaki tünel ya da TRUST_PROXY) dikkate alınır.
 */
function clientIp(req) {
  const sock = stripV4(req.socket.remoteAddress);
  const local = isLoopback(sock);
  if (local || trustProxy()) {
    // Cloudflare'in eklediği başlık yalnızca bilgisayardaki Cloudflare tünelinden ya da açıkça
    // TRUST_CF=1 denmişse dikkate alınır; başka vekiller bu başlığı silmez, istemci uydurabilir.
    if (local || /^(1|true|yes)$/i.test(process.env.TRUST_CF || '')) {
      const cf = String(req.headers['cf-connecting-ip'] || '').trim();
      if (cf) return cf;
    }
    // Vekilin eklediği adres listenin sonundadır; baştakiler istemci tarafından uydurulmuş olabilir
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];
  }
  return sock;
}

// Tarayıcı isteğinin geldiği sayfa bu bilgisayardaki uygulamanın kendisi mi?
// (Açık başka bir web sitesi tarayıcı üzerinden localhost'a istek gönderebilir; Origin başlığı bunu ele verir.)
function sameMachineOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // tarayıcı dışı ya da aynı sayfadan GET
  try {
    const u = new URL(origin);
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch { return false; }
}

// Yalnızca bu bilgisayardan (tünel/ağ üzerinden değil) ve uygulamanın kendi sayfasından gelen istekler
function isLocalRequest(req) {
  if (trustProxy()) return false; // bulut sunucusunda "yerel" istek yoktur
  const proxied = req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers['x-forwarded-host'];
  // Adres çubuğunda da bu bilgisayar yazmalı (başka bir alan adını 127.0.0.1'e yönlendiren sitelere karşı)
  const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  const localHost = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  return isLoopback(req.socket.remoteAddress) && !proxied && localHost && sameMachineOrigin(req);
}

// Başka sitelerden tarayıcı istekleri: yalnızca telefon uygulamasının (Capacitor) kendi kaynağına izin verilir.
// Web sürümü aynı adresten çalıştığı için CORS'a ihtiyaç duymaz.
const APP_ORIGINS = ['capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost'];
const corsOptions = {
  origin: (origin, cb) => cb(null, Boolean(origin) && APP_ORIGINS.includes(origin)),
  allowedHeaders: ['Content-Type', 'Authorization'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  maxAge: 600,
};

/** Basit sayaç: aynı anahtar için `max` kayıttan sonra `windowMs` boyunca "blocked" döner. */
function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (t - v.at > windowMs) hits.delete(k); }, 60000).unref();
  const live = (key) => { const h = hits.get(key); return h && Date.now() - h.at < windowMs ? h : null; };
  return {
    blocked: (key) => { const h = live(key); return Boolean(h && h.count >= max); },
    fail: (key) => { const h = live(key); hits.set(key, h ? { count: h.count + 1, at: h.at } : { count: 1, at: Date.now() }); },
    clear: (key) => hits.delete(key),
  };
}

// Sabit süreli karşılaştırma (kod / anahtar karşılaştırmalarında zamanlama sızıntısı olmasın)
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' blob:",
  "connect-src 'self' https: wss: ws:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin', // şifre sıfırlama bağlantısı dış sitelere sızmasın
    'Permissions-Policy': 'microphone=(self), geolocation=(self), camera=(), payment=()',
    'Content-Security-Policy': CSP,
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.set('Strict-Transport-Security', 'max-age=15552000');
  // Kişisel veri içeren yanıtlar tarayıcıda / ara sunucularda saklanmasın
  if (req.path.startsWith('/api/') && !/^\/api\/(qr|agencies\/[^/]+\/logo)$/.test(req.path)) res.set('Cache-Control', 'no-store');
  next();
}

/** Gövde boyutu: varsayılan küçük; yalnızca dosya taşıyan uçlarda büyük. */
function bodyParser(bigRoutes) {
  const small = express.json({ limit: '200kb' });
  const parsers = bigRoutes.map(([re, limit]) => [re, express.json({ limit })]);
  return (req, res, next) => {
    const hit = parsers.find(([re]) => re.test(req.path));
    // Büyük gövde yalnızca oturumu olan (ya da kayıt olan) kullanıcıdan okunur
    if (hit && !req.headers.authorization && !/\/register$/.test(req.path)) return res.status(401).json({ error: 'Oturum gerekli' });
    (hit ? hit[1] : small)(req, res, next);
  };
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const validEmail = (e) => EMAIL_RE.test(e) && e.length <= 200;

module.exports = { clientIp, isLocalRequest, corsOptions, isLoopback, limiter, safeEqual, securityHeaders, bodyParser, validEmail };
