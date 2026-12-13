// Döviz kurları (Paket F, görev 7): önbellek dosyası, kur yoksa null, TR_OFFLINE'da ağ isteği yok.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { startServer } = require('./helpers');

const RATES = { base: 'TRY', date: '2030-01-02', rates: { EUR: 0.0231, USD: 0.0245, GBP: 0.0198 } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tr-rates-'));

function mockFrankfurter() {
  return new Promise((resolve) => {
    const hits = [];
    const srv = http.createServer((req, res) => {
      hits.push(req.url);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ amount: 1, base: 'TRY', date: '2031-05-06', rates: { EUR: 0.03, USD: 0.04, GBP: 0.02 } }));
    }).listen(0, '127.0.0.1', () => resolve({ hits, url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() }));
  });
}

test('rates: önbellek dosyası varsa döner (oturumsuz)', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'rates.json'), JSON.stringify(RATES));
  const s = await startServer({}, dir);
  try {
    const r = await s.get('/api/rates');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, RATES);
  } finally { await s.stop(); }
});

test('rates: dosya yoksa rates:null', async () => {
  const s = await startServer();
  try {
    const r = await s.get('/api/rates');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { rates: null });
  } finally { await s.stop(); }
});

test('rates: bozuk önbellek dosyası rates:null verir, sunucu çökmez', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'rates.json'), '{bozuk');
  const s = await startServer({}, dir);
  try { assert.deepEqual((await s.get('/api/rates')).data, { rates: null }); } finally { await s.stop(); }
});

test("rates: TR_OFFLINE=1'de ağ isteği yapılmaz", async () => {
  const m = await mockFrankfurter();
  const s = await startServer({ TR_OFFLINE: '1', RATES_URL: m.url });
  try {
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(m.hits.length, 0);
    assert.deepEqual((await s.get('/api/rates')).data, { rates: null });
  } finally { await s.stop(); m.close(); }
});

test('rates: açılışta kur çekilir, dosyaya yazılır ve istek doğru adrese gider', async () => {
  const m = await mockFrankfurter();
  const s = await startServer({ TR_OFFLINE: '0', RATES_URL: m.url });
  try {
    let d;
    for (let i = 0; i < 40; i++) { d = (await s.get('/api/rates')).data; if (d.rates) break; await new Promise((r) => setTimeout(r, 100)); }
    assert.deepEqual(d, { base: 'TRY', date: '2031-05-06', rates: { EUR: 0.03, USD: 0.04, GBP: 0.02 } });
    assert.ok(fs.existsSync(path.join(s.dataDir, 'rates.json')));
    assert.match(m.hits[0], /from=TRY&to=EUR,USD,GBP/);
  } finally { await s.stop(); m.close(); }
});

test('rates: hata olursa eski kurlar korunur', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'rates.json'), JSON.stringify(RATES));
  const s = await startServer({ TR_OFFLINE: '0', RATES_URL: 'http://127.0.0.1:1/yok' }, dir);
  try {
    await new Promise((r) => setTimeout(r, 800));
    assert.deepEqual((await s.get('/api/rates')).data, RATES);
  } finally { await s.stop(); }
});
