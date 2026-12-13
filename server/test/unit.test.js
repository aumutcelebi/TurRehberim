// Sunucu açmadan sınanan parçalar: adres tespiti, sayaç, veri dosyası kurtarma.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const sec = require('../src/security');
const { startServer, ROOT } = require('./helpers');

const req = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers: { host: 'localhost:4000', ...headers } });

test('İstek adresi: uydurma başlıklara güvenilmez', () => {
  delete process.env.TRUST_PROXY;
  assert.equal(sec.clientIp(req('198.51.100.7', { 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '1.2.3.4' })), '198.51.100.7');
  assert.equal(sec.clientIp(req('::ffff:192.168.1.20', { 'x-forwarded-for': '1.2.3.4' })), '192.168.1.20');
  // Aynı bilgisayardaki tünelden gelen istekte gerçek adres başlıktadır
  assert.equal(sec.clientIp(req('127.0.0.1', { 'cf-connecting-ip': '203.0.113.5' })), '203.0.113.5');
  assert.equal(sec.clientIp(req('::1', { 'x-forwarded-for': '6.6.6.6, 203.0.113.5' })), '203.0.113.5');
  assert.equal(sec.isLocalRequest(req('127.0.0.1')), true);
  assert.equal(sec.isLocalRequest(req('127.0.0.1', { 'x-forwarded-for': '203.0.113.5' })), false);
  assert.equal(sec.isLocalRequest(req('192.168.1.20')), false);
  // Başka bir alan adını bu bilgisayara yönlendiren site (DNS yeniden bağlama) ve başka sitelerden tarayıcı istekleri
  assert.equal(sec.isLocalRequest(req('127.0.0.1', { host: 'kotu-site.example:4000' })), false);
  assert.equal(sec.isLocalRequest(req('127.0.0.1', { origin: 'https://kotu-site.example' })), false);
  assert.equal(sec.isLocalRequest(req('127.0.0.1', { origin: 'http://localhost:4000' })), true);
  process.env.TRUST_PROXY = '1';
  assert.equal(sec.clientIp(req('10.0.0.3', { 'x-forwarded-for': '6.6.6.6, 203.0.113.5' })), '203.0.113.5');
  assert.equal(sec.isLocalRequest(req('127.0.0.1')), false);
  delete process.env.TRUST_PROXY;
});

test('Deneme sayacı ve yardımcılar', () => {
  const l = sec.limiter(2, 60000);
  assert.equal(l.blocked('a'), false);
  l.fail('a'); l.fail('a');
  assert.equal(l.blocked('a'), true); assert.equal(l.blocked('b'), false);
  l.clear('a'); assert.equal(l.blocked('a'), false);
  assert.equal(sec.safeEqual('1234', '1234'), true); assert.equal(sec.safeEqual('1234', '12345'), false);
  for (const e of ['a@b.co', 'ad.soyad@firma.com.tr']) assert.equal(sec.validEmail(e), true, e);
  for (const e of ['a@b', '@b.com', 'a b@c.com', 'a@@b.com', '']) assert.equal(sec.validEmail(e), false, e);
});

test('Veri dosyası bozulursa silinmez, yedekten geri yüklenir', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-bozuk-'));
  fs.mkdirSync(path.join(dir, 'backups'));
  fs.writeFileSync(path.join(dir, 'backups', 'db-2026-01-01-00-00.json'), JSON.stringify({ guides: [{ id: 'g', email: 'eski@ornek.com', status: 'approved' }] }));
  fs.writeFileSync(path.join(dir, 'db.json'), '{"guides": [{"id": "yarim kal');
  const s = await startServer({}, dir);
  await s.stop();
  const db = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.equal(db.guides[0].email, 'eski@ornek.com');
  assert.ok(fs.readdirSync(dir).some((f) => /bozuk/.test(f)), 'bozuk dosyanın kopyası saklanır');
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).length >= 1);
  assert.match(s.log(), /yedekten geri yüklendi/);
});

test('Bozuk veri ve yedek yoksa sunucu veriyi ezmek yerine durur', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-bozuk2-'));
  fs.writeFileSync(path.join(dir, 'db.json'), 'bozuk');
  const r = spawnSync(process.execPath, ['src/index.js'], { cwd: ROOT, env: { ...process.env, DATA_DIR: dir, PORT: '0', JWT_SECRET: 'x'.repeat(40), TR_OFFLINE: '1' }, timeout: 8000, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.equal(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'), 'bozuk');
});
