// Test yardımcıları: sunucuyu geçici bir veri klasörüyle ayrı bir süreçte başlatır.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.join(__dirname, '..');

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function startServer(extraEnv = {}, dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-test-'))) {
  const port = await freePort();
  const env = {
    ...process.env, PORT: String(port), DATA_DIR: dataDir, JWT_SECRET: 'test-secret-'.repeat(4), TR_OFFLINE: '1', REGISTER_LIMIT: '1000',
    LIVEKIT_URL: 'wss://test.livekit.invalid', LIVEKIT_API_KEY: 'APItestkey', LIVEKIT_API_SECRET: 'secret-'.repeat(6),
    OPENAI_API_KEY: '', PUBLIC_URL: '', TRUST_PROXY: '', ...extraEnv,
  };
  const child = spawn(process.execPath, ['src/index.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Sunucu başlamadı:\n' + log);
    try { if ((await fetch(base + '/health')).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  const call = async (method, p, { token, body, headers } = {}) => {
    const res = await fetch(base + p, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  };
  const api = { base, port, dataDir, child, log: () => log, stop: () => new Promise((r) => { child.once('exit', r); child.kill(); }) };
  for (const m of ['GET', 'POST', 'PUT', 'DELETE']) api[m.toLowerCase()] = (p, o) => call(m, p, o);
  return api;
}

// OpenAI'yi taklit eden küçük sunucu (gerçek anahtar gerektirmeden yapay zekâ uçlarını sınar)
// opts.reply(istek) -> metin (varsayılanı geçersiz kılar), opts.delay -> ms gecikme
function startMockOpenAI(opts = {}) {
  return new Promise((resolve) => {
    const seen = [];
    const srv = http.createServer((req, res) => {
      let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
        const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
        if (req.headers.authorization !== 'Bearer sk-test') return send(401, { error: { message: 'Incorrect API key' } });
        if (req.url === '/v1/models') return send(200, { data: [{ id: 'gpt-6-luna' }, { id: 'gpt-6.1-sol' }] });
        if (req.url === '/v1/responses') {
          const j = JSON.parse(b); seen.push(j);
          const send200 = (text) => send(200, { output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });
          if (opts.reply) { const t = opts.reply(j); return opts.delay ? setTimeout(() => send200(t), opts.delay) : send200(t); }
          const text = j.text?.format
            ? JSON.stringify({ title: 'Ege Turu', description: 'Efes', meetingPoint: 'Havalimanı', days: [{ title: '1. Gün', date: '2026-12-05', summary: '', city: 'İzmir', items: [{ type: 'flight', time: '7:30', title: 'Uçuş', description: '', important: true }, { type: 'uydurma', time: 'öğlen', title: 'Efes', description: '', important: false }] }], notes: ['Saat belirsiz'] })
            : 'Merhaba, buluşma 14:00.';
          return send(200, { output: [{ type: 'message', content: [{ type: 'output_text', text }] }] });
        }
        send(404, {});
      });
    }).listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${srv.address().port}/v1`, seen, stop: () => new Promise((r) => srv.close(r)) }));
  });
}

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const decodeJwt = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString());

module.exports = { startServer, startMockOpenAI, PNG, decodeJwt, ROOT };
