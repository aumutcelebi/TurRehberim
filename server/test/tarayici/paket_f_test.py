"""Tarayıcı testi: Paket F (Web Push istemcisi). Kullanım: python3 paket_f_test.py [public klasörü, varsayılan server/public]
Sunucu verilen public klasörüyle başlatılır (TR_OFFLINE=1, PUSH_TEST_HOSTS=push.test.invalid); gönderimler data/push-outbox.jsonl'dan okunur.
Başsız Chromium gerçek bir bildirim servisi olmadan abonelik oluşturamaz: PushManager.subscribe/getSubscription add_init_script ile
sahte bir abonelikle (endpoint https://push.test.invalid/..., toJSON anahtarları) değiştirilir; sınanan şey kart akışı, sunucu kaydı ve outbox'tır.
1) Turist kartı: "🔔 Bildirimleri aç" → kayıt (turist dili de kaydedilir) → rehber duyuru yazar → outbox'ta turistin endpoint'i; kart "Bildirimler açık".
2) Kapat → sunucu kaydı silinir, kart yine "aç" der.
3) İzin reddedilmiş: "Tarayıcı ayarlarından".   4) iPhone UA + PushManager yok: "Ana Ekrana Ekle" adımları.
5) Uygulama (TR_CONFIG.native): "yakında" notu, düğme yok.
6) Sunucu hazır değil (e-posta yok): turist kartı yok; rehber localhost'ta uyarı + /#kurulum bağlantısı görür.
7) Rehber kartı: açılır, sunucuda rehber kaydı oluşur (lang tr); kapatılır.
8) Servis çalışanı: push olayı showNotification'ı doğru başlık/gövde/etiket/adresle çağırır; bildirime tıklama sayfayı açar.
9) sw.js önbellek adı v16 (cep.js kabukta).
10) Gün özeti (görev 5): rehber önizleme + not; Şimdi gönder → turist kartı (Almanca turistte Almanca); anahtar kapalı → pasif + "kapalı"; gönderilmeden turist kartı yok.
11) Kilit ekranı (görev 6): LiveKit sahte (window.LivekitClient, /vendor/livekit-client.js yolu yönlendirilir). Bağlanınca navigator.mediaSession.metadata
    (başlık "Canlı anlatım", sanatçı rehber, albüm tur, simge /icon-512.png) + playbackState=playing; pause → ayrılır ama kart kalır (paused), play → yeniden katıl (playing); "Dinlemeyi Durdur" → metadata null.
    Token hatasında metadata ayarlanmaz. Not: uygulamada "kilitleyebilirsiniz", iPhone tarayıcısında "ses durabilir", masaüstünde not yok; Almanca turistte başlık çevrilir.
12) Cep kartı (görev 7): Günüm altında kart → tam ekran görünüm (alt sekmeler kalır); Almanca turistte "Danke" anlamı + okunuş; 14 ifade, 6 ipucu;
    100 ₺ → EUR (sunucu kur önbelleğinden) / USD'ye geçiş hatırlanır; ağ kesikken localStorage'daki son kur; kur hiç yoksa çevirici gizli;
    Türkçe sesli ▶ yalnızca Türkçe ses varsa görünür, tıklayınca tr-TR okunur; Türkçe turistte anlam/okunuş yok; Geri ile Günüm."""
import json, os, sys, subprocess, time, urllib.request, tempfile, shutil
from playwright.sync_api import sync_playwright

ROOT = '/home/claude/tur-app/server'
PUB = sys.argv[1] if len(sys.argv) > 1 else ROOT + '/public'
work = tempfile.mkdtemp()
shutil.copytree(ROOT + '/src', work + '/src'); shutil.copytree(PUB, work + '/public')
os.symlink(ROOT + '/node_modules', work + '/node_modules'); shutil.copy(ROOT + '/package.json', work)
base_env = {k: v for k, v in os.environ.items() if k != 'VAPID_SUBJECT'}
procs = []
def start(port, ready):
    data = tempfile.mkdtemp()
    if ready: open(data + '/rates.json', 'w').write(json.dumps({'base': 'TRY', 'date': '2030-01-02', 'rates': {'EUR': 0.0231, 'USD': 0.0245, 'GBP': 0.0198}}))  # görev 7: kur önbelleği
    env = {**base_env, 'PORT': str(port), 'DATA_DIR': data, 'TR_OFFLINE': '1', 'JWT_SECRET': 'f2e-' * 10, 'REGISTER_LIMIT': '1000',
           'PUSH_TEST_HOSTS': 'push.test.invalid', 'OPENAI_API_KEY': '', 'LIVEKIT_URL': 'wss://x.livekit.invalid', 'LIVEKIT_API_KEY': 'APIx', 'LIVEKIT_API_SECRET': 'y' * 40}
    p = subprocess.Popen(['node', 'src/index.js'], cwd=work, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    procs.append(p)
    B = f'http://localhost:{port}'
    for _ in range(50):
        try: urllib.request.urlopen(B + '/health'); break
        except Exception: time.sleep(0.2)
    def call(path, body=None, token=None, method=None):
        d = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(B + path, data=d, method=method or ('POST' if d else 'GET'), headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
        try:
            with urllib.request.urlopen(req) as r: return json.load(r)
        except urllib.error.HTTPError as e: return {'_err': e.code, **json.load(e)}
    at = call('/api/admin/setup', {'password': 'adminpass123'})['token']
    g = call('/api/guides/register', {'name': 'Ayşe Rehber', 'email': 'g@x.com', 'password': 'guidepass1', 'consent': True, 'phone': '0555', 'kokartNo': 'K1'})
    call(f"/api/admin/guides/{g['guide']['id']}/decision", {'status': 'approved'}, at)
    if ready: call('/api/setup/push', {'subject': 'mailto:x@ornek.com'}, method='PUT')
    tour = call('/api/tours', {'title': 'Bildirim Turu', 'days': [{'title': '1. Gün', 'date': '2030-01-01', 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, g['token'])['tour']
    call(f"/api/tours/{tour['id']}", {'languages': ['tr', 'en']}, g['token'], 'PUT')
    return dict(B=B, call=call, gt=g['token'], tour=tour, data=data)
S = start(4192, True)    # bildirimler hazır
N = start(4193, False)   # e-posta yok
B, call, gt, tour = S['B'], S['call'], S['gt'], S['tour']

def outbox():
    try: return [json.loads(l) for l in open(S['data'] + '/push-outbox.jsonl') if l.strip()]
    except Exception: return []
def subs():
    for _ in range(10):
        try: return json.load(open(S['data'] + '/db.json')).get('pushSubs', [])
        except Exception: time.sleep(0.2)
    return []
def wait(fn, ms=6000):
    t = time.time()
    while time.time() - t < ms / 1000:
        if fn(): return True
        time.sleep(0.1)
    return False

# Sahte abonelik: oturumlar arası localStorage'da kalır (yenilemede getSubscription aynı kaydı verir)
FAKE = """
(() => {
  if (!window.PushManager) return;
  const mk = () => { const o = JSON.parse(localStorage.getItem('__fakesub') || 'null'); if (!o) return null;
    return { endpoint: o.endpoint, toJSON: () => ({ endpoint: o.endpoint, keys: { p256dh: 'BPubKey' + 'A'.repeat(80), auth: 'AuthKey' + 'B'.repeat(14) } }),
             unsubscribe: async () => { localStorage.removeItem('__fakesub'); return true; } }; };
  PushManager.prototype.getSubscription = async function () { return mk(); };
  PushManager.prototype.subscribe = async function (opts) {
    window.__subOpts = { userVisibleOnly: opts && opts.userVisibleOnly, keyLen: opts && opts.applicationServerKey && opts.applicationServerKey.length };
    if (!mk()) localStorage.setItem('__fakesub', JSON.stringify({ endpoint: 'https://push.test.invalid/' + Math.random().toString(36).slice(2) }));
    return mk();
  };
})();
"""
results, errors = {}, []
def safe(name, fn):
    try: results[name] = bool(fn())
    except Exception as e: results[name] = False; errors.append(f"{name}: {str(e)[:300]}")
def join(ctx, base, code, first, btn='Katıl', tab='Günüm'):
    pg = ctx.new_page()
    pg.goto(base + '/?kod=' + code); pg.wait_for_selector('.code-input')
    pg.fill('input[autocomplete=given-name]', first); pg.fill('input[autocomplete=family-name]', 'Bildirim')
    pg.check('.consent input'); pg.click(f'button.btn:has-text("{btn}")')
    pg.wait_for_selector(f'button.tab:has-text("{tab}")', timeout=10000)
    return pg
def tctx(b, **kw):
    ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844}, **kw)
    return ctx

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-proxy-server'])
    # 1) aç → kayıt → duyuru → outbox
    ctx = tctx(b, permissions=['notifications']); ctx.add_init_script(FAKE)
    pg = join(ctx, B, tour['code'], 'Ali')
    def open_flow():
        pg.wait_for_selector('.pushcard button:has-text("Bildirimleri aç")', timeout=8000)
        pg.click('.pushcard button:has-text("Bildirimleri aç")')
        pg.wait_for_selector('.pushcard:has-text("Bildirimler açık")', timeout=8000)
        if not wait(lambda: len(subs()) == 1): return False
        s = subs()[0]
        opts = pg.evaluate('window.__subOpts')
        call(f"/api/tours/{tour['id']}/announcements", {'text': 'Otobüs 10:00'}, gt)
        got = wait(lambda: any(o['endpoint'] == s['endpoint'] for o in outbox()))
        o = next((o for o in outbox() if o['endpoint'] == s['endpoint']), {})
        ok = got and s['role'] == 'tourist' and s['tourId'] == tour['id'] and s['endpoint'].startswith('https://push.test.invalid/') and s['lang'] == 'tr' \
            and opts['userVisibleOnly'] is True and opts['keyLen'] == 65 and o.get('body') and 'PIN' not in json.dumps(o)
        if not ok: print('  1:', got, s, opts, o)
        return ok
    safe('1_turist_acar_kayit_ve_outbox', open_flow)
    def persists():
        pg.reload(); pg.wait_for_selector('button.tab:has-text("Günüm")')
        pg.wait_for_selector('.pushcard:has-text("Bildirimler açık")', timeout=8000)
        key = pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('tr-push-tourist-'))")
        return len(key) == 1 and key[0] == 'tr-push-tourist-' + tour['id']
    safe('1b_yenilemede_acik_kalir_ve_anahtar', persists)
    def close_flow():
        pg.click('.pushcard button:has-text("Kapat")')
        pg.wait_for_selector('.pushcard button:has-text("Bildirimleri aç")', timeout=8000)
        return wait(lambda: len(subs()) == 0)
    safe('2_kapat_abonelik_silinir', close_flow)
    ctx.close()

    # 3) izin reddedilmiş
    def denied():
        ctx = tctx(b); ctx.add_init_script(FAKE)
        ctx.add_init_script("Object.defineProperty(Notification, 'permission', { get: () => 'denied' });")
        pg = join(ctx, B, tour['code'], 'Den')
        pg.wait_for_selector('.pushcard:has-text("Tarayıcı ayarlarından")', timeout=8000)
        ok = pg.locator('.pushcard button:has-text("Bildirimleri aç")').count() == 0
        ctx.close(); return ok
    safe('3_izin_reddedilmis', denied)

    # 4) iPhone: PushManager yok
    def iphone():
        ctx = tctx(b, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
        ctx.add_init_script("delete window.PushManager;")
        pg = join(ctx, B, tour['code'], 'Iph')
        pg.wait_for_selector('.pushcard:has-text("Ana Ekrana Ekle")', timeout=8000)
        ok = 'Paylaş' in pg.inner_text('.pushcard') and pg.locator('.pushcard button:has-text("Bildirimleri aç")').count() == 0
        ctx.close(); return ok
    safe('4_iphone_ana_ekrana_ekle', iphone)

    # 5) uygulama (native)
    def native():
        ctx = tctx(b)
        ctx.route('**/config.js', lambda r: r.fulfill(status=200, body="window.TR_CONFIG = { native: true, apiBase: '" + B + "' };", headers={'content-type': 'application/javascript'}))
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + tour['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Nat'); pg.fill('input[autocomplete=family-name]', 'Iv')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000)
        pg.wait_for_selector('.pushcard:has-text("yakında")', timeout=8000)
        ok = pg.locator('.pushcard button').count() == 0
        ctx.close(); return ok
    safe('5_uygulamada_yakinda_notu', native)

    # 6) hazır değil
    def not_ready():
        ctx = tctx(b, permissions=['notifications']); ctx.add_init_script(FAKE)
        pg = join(ctx, N['B'], N['tour']['code'], 'Haz')
        pg.wait_for_timeout(2000)
        ok = pg.locator('.pushcard:visible').count() == 0 and 'Bildirimleri aç' not in pg.inner_text('body')
        ctx.close(); return ok
    safe('6a_hazir_degil_turist_karti_yok', not_ready)
    def guide_warn():
        ctx = tctx(b, permissions=['notifications']); ctx.add_init_script(FAKE)
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(N['gt'])}, name:'Ayşe Rehber'}}))")
        pg.goto(N['B'] + '/')
        pg.wait_for_selector('.pushcard:has-text("Bildirimler için kurulumda e-posta girin")', timeout=8000)
        href = pg.get_attribute('.pushcard a[href="/#kurulum"], .pushcard a[href="#kurulum"]', 'href')
        ctx.close(); return href is not None
    safe('6b_rehber_localhostta_uyari', guide_warn)

    # 7) rehber kartı
    def guide_card():
        ctx = tctx(b, permissions=['notifications']); ctx.add_init_script(FAKE)
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/')
        pg.wait_for_selector('.pushcard button:has-text("Bildirimleri aç")', timeout=8000)
        top = pg.evaluate("document.querySelector('.pushcard').getBoundingClientRect().top < document.querySelector('.card.clickable').getBoundingClientRect().top")
        pg.click('.pushcard button:has-text("Bildirimleri aç")')
        pg.wait_for_selector('.pushcard:has-text("Bildirimler açık")', timeout=8000)
        if not wait(lambda: any(s['role'] == 'guide' and s['lang'] == 'tr' for s in subs())): return False
        pg.click('.pushcard button:has-text("Kapat")')
        pg.wait_for_selector('.pushcard button:has-text("Bildirimleri aç")', timeout=8000)
        ok = top and wait(lambda: not any(s['role'] == 'guide' for s in subs()))
        ctx.close(); return ok
    safe('7_rehber_karti_ustte_acar_kapatir', guide_card)

    # 8) servis çalışanı
    def sw_push():
        ctx = tctx(b)
        pg = ctx.new_page(); pg.goto(B + '/')
        pg.wait_for_function("navigator.serviceWorker.ready.then(() => true)", timeout=8000)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker', timeout=8000)
        sw.evaluate("""() => { self.__shown = []; self.__opened = [];
          self.registration.showNotification = (t, o) => { self.__shown.push([t, o]); return Promise.resolve(); };
          self.clients.openWindow = (u) => { self.__opened.push(u); return Promise.resolve(null); }; }""")
        r = sw.evaluate("""async () => {
          let waits = [];
          const ev = new Event('push'); ev.data = { json: () => ({ title: 'Duyuru', body: 'Otobüs 10:00', tag: 'ann-1', url: '/?x=1' }) };
          ev.waitUntil = (p) => waits.push(p);
          self.dispatchEvent(ev); await Promise.all(waits);
          const shown = self.__shown.slice();
          const n = { close() { this.closed = true; }, data: { url: '/?x=1' }, closed: false }; waits = [];
          const cl = new Event('notificationclick'); cl.notification = n; cl.waitUntil = (p) => waits.push(p);
          self.dispatchEvent(cl); await Promise.all(waits);
          return { shown, closed: n.closed, opened: self.__opened };
        }""")
        s = r['shown']
        ok = len(s) == 1 and s[0][0] == 'Duyuru' and s[0][1]['body'] == 'Otobüs 10:00' and s[0][1]['tag'] == 'ann-1' and s[0][1]['data']['url'] == '/?x=1' \
            and s[0][1]['icon'] == '/icon-192.png' and r['closed']
        if not ok: print('  8:', r)
        ctx.close(); return ok
    safe('8_sw_push_showNotification', sw_push)
    def sw_evil_url():
        ctx = tctx(b)
        pg = ctx.new_page(); pg.goto(B + '/')
        pg.wait_for_function("navigator.serviceWorker.ready.then(() => true)", timeout=8000)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker', timeout=8000)
        r = sw.evaluate("""async () => {
          self.__shown = []; self.__opened = [];
          self.registration.showNotification = (t, o) => { self.__shown.push(o.data.url); return Promise.resolve(); };
          self.clients.openWindow = (u) => { self.__opened.push(u); return Promise.resolve(null); };
          const bad = ['//evil.example/x', '/\\\\evil.example', 'https://evil.example/', 'javascript:alert(1)'];
          for (const u of bad) {
            let w = [];
            const ev = new Event('push'); ev.data = { json: () => ({ title: 'T', body: 'B', url: u }) }; ev.waitUntil = (p) => w.push(p);
            self.dispatchEvent(ev); await Promise.all(w);
            w = [];
            const cl = new Event('notificationclick'); cl.notification = { close() {}, data: { url: u } }; cl.waitUntil = (p) => w.push(p);
            self.dispatchEvent(cl); await Promise.all(w);
          }
          return { shown: self.__shown, opened: self.__opened, origin: self.location.origin };
        }""")
        ok = all(u == '/' for u in r['shown']) and len(r['shown']) == 4 and all(u == r['origin'] + '/' for u in r['opened']) and len(r['opened']) == 4
        if not ok: print('  8b:', r)
        ctx.close(); return ok
    safe('8b_sw_baska_site_adresi_kok_olur', sw_evil_url)
    def sw_version():
        sw = open(PUB + '/sw.js').read(); return "tur-rehberim-v16" in sw and "'/cep.js'" in sw and '<script src="/cep.js">' in open(PUB + '/index.html').read()
    safe('9_sw_onbellek_v16', sw_version)

    # 10) Gün özeti (görev 5): turun günleri Europe/Istanbul'a göre bugün ve yarın
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo
    ist_now = datetime.now(ZoneInfo('Europe/Istanbul'))
    TODAY = ist_now.strftime('%Y-%m-%d'); TMR = (ist_now + timedelta(days=1)).strftime('%Y-%m-%d')
    def mk_tour(title):
        t = call('/api/tours', {'title': title, 'days': [
            {'title': 'Efes Günü', 'date': TODAY, 'items': [{'type': 'activity', 'title': 'Efes Antik Kenti', 'time': '10:00', 'description': 'Gezi'}]},
            {'title': 'Pamukkale', 'date': TMR, 'items': [{'type': 'activity', 'title': 'Travertenler', 'time': '09:00'}]}]}, gt)['tour']
        call(f"/api/tours/{t['id']}", {'languages': ['tr', 'en', 'de']}, gt, 'PUT')
        return t
    def gpage(ctx, t):
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.wait_for_selector('.card.clickable', timeout=8000)
        pg.click(f".card.clickable:has-text(\"{t['title']}\")")
        pg.click('button.tab:has-text("Canlı")')
        pg.wait_for_selector('.sumcard', timeout=8000)
        return pg
    def sctx(lang='tr-TR', pref=None):
        ctx = b.new_context(locale=lang, timezone_id='Europe/Istanbul', viewport={'width': 390, 'height': 844})
        if pref: ctx.add_init_script(f"localStorage.setItem('tr-lang', '{pref}')")
        return ctx
    T1 = mk_tour('Özet Turu')
    def sum_preview_note():
        ctx = sctx(); pg = gpage(ctx, T1)
        pg.wait_for_selector('.sumcard:has-text("Bugün: Efes Antik Kenti")', timeout=8000)
        txt = pg.inner_text('.sumcard')
        ok1 = 'Yarın' in txt and 'Travertenler' in txt and 'Akşam özeti' in txt
        pg.fill('.sumcard textarea', 'Yarın 07:00 kahvaltı, valizler kapıda')
        # sayfa yüklendikten sonra başka biri programa etkinlik ekler: not kaydı onu ezmemeli
        cur = call(f"/api/tours/{T1['id']}", token=gt)['tour']['days']
        call(f"/api/tours/{T1['id']}", {'days': [dict(d, items=d['items'] + [{'type': 'activity', 'title': 'Sonradan eklenen', 'time': '15:00'}]) if d['date'] == TMR else d for d in cur]}, gt, 'PUT')
        pg.click('.sumcard button:has-text("Notu kaydet")')
        pg.wait_for_selector('.sumcard:has-text("valizler kapıda")', timeout=8000)
        saved = next(d for d in call(f"/api/tours/{T1['id']}", token=gt)['tour']['days'] if d['date'] == TMR)
        # kayıt diğer alanları bozmadı
        intact = saved['prepNote'] == 'Yarın 07:00 kahvaltı, valizler kapıda' and saved['items'][0]['title'] == 'Travertenler' and saved['items'][0]['time'] == '09:00' and any(i['title'] == 'Sonradan eklenen' for i in saved['items'])
        ctx.close()
        if not (ok1 and intact): print('  10a:', ok1, intact, txt)
        return ok1 and intact
    safe('10a_rehber_onizleme_not_yazar_onizlemede_gorunur', sum_preview_note)
    def tourist_none_before():
        ctx = sctx(pref='de')
        pg = ctx.new_page(); pg.goto(B + '/?kod=' + T1['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Hans'); pg.fill('input[autocomplete=family-name]', 'Müller')
        pg.check('.consent input'); pg.click('button.btn >> text=/^(Katıl|Join|Beitreten)$/')
        pg.wait_for_selector('button.tab', timeout=10000)
        pg.wait_for_timeout(1500)
        ok = pg.locator('.sumtourist').count() == 0
        ctx.close(); return ok
    safe('10b_gonderilmeden_turist_karti_yok', tourist_none_before)
    def send_now_flow():
        ctx = sctx()
        # Saatten bağımsız: gönderim ucu 00:00-05:00 arası reddeder; isteğe ?at= (bugün 10:00 İstanbul) eklenir
        ctx.route('**/summary/send', lambda route: route.continue_(url=route.request.url + '?at=' + TODAY + 'T07:00:00Z'))
        pg = gpage(ctx, T1)
        pg.wait_for_selector('.sumcard button:has-text("Şimdi gönder"):not([disabled])', timeout=8000)
        pg.click('.sumcard button:has-text("Şimdi gönder")')
        pg.wait_for_selector('.sumcard:has-text("Gönderildi")', timeout=8000)
        import re
        txt = pg.inner_text('.sumcard')
        stamped = re.search(r'Gönderildi \d\d:\d\d', txt) is not None
        disabled = pg.locator('.sumcard button:has-text("Şimdi gönder")').is_disabled()
        pg = gpage(ctx, T1); pg.wait_for_selector('.sumcard:has-text("Gönderildi")', timeout=8000)  # yeniden açılınca da görünür
        ctx.close()
        # Almanca turist
        ctx = sctx('de-DE', 'de'); pg = ctx.new_page(); pg.goto(B + '/?kod=' + T1['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Greta'); pg.fill('input[autocomplete=family-name]', 'Müller')
        pg.check('.consent input'); pg.click('button.btn >> text=/^(Katıl|Join|Beitreten)$/')
        pg.wait_for_selector('.sumtourist', timeout=12000)
        t = pg.inner_text('.sumtourist')
        top = pg.evaluate("[...document.querySelectorAll('.stack > *')].findIndex(e => e.classList.contains('sumtourist'))")
        pg.select_option('.langselect select', 'tr')
        pg.wait_for_selector('.sumtourist:has-text("Bugün")', timeout=6000)  # dil değişince kart hemen yeni dilde
        ctx.close()
        ok = stamped and disabled and 'Tagesrückblick' in t and 'Efes Antik Kenti' in t and 'Morgen' in t and 'valizler kapıda' in t and 'Heute' in t
        if not ok: print('  10c:', stamped, disabled, repr(t), top)
        return ok
    safe('10c_simdi_gonder_turist_karti_almanca', send_now_flow)
    def toggle_off():
        T2 = mk_tour('Kapalı Turu')
        ctx = sctx(); pg = gpage(ctx, T2)
        pg.wait_for_selector('.sumcard:has-text("Bugün: Efes")', timeout=8000)
        pg.check('.sumcard input[type=checkbox]')
        pg.wait_for_selector('.sumcard:has-text("kapalı")', timeout=8000)
        dis = pg.locator('.sumcard button:has-text("Şimdi gönder")').is_disabled()
        off = call(f"/api/tours/{T2['id']}/summary", token=gt)['off']
        pg = gpage(ctx, T2); pg.wait_for_selector('.sumcard:has-text("kapalı")', timeout=8000)
        still = pg.locator('.sumcard input[type=checkbox]').is_checked()
        pg.uncheck('.sumcard input[type=checkbox]')
        pg.wait_for_selector('.sumcard button:has-text("Şimdi gönder"):not([disabled])', timeout=8000)
        ctx.close()
        return dis and off and still
    safe('10d_anahtar_kapali_pasif_ve_kapali', toggle_off)

    # 11) Kilit ekranında dinleme (görev 6): sahte LiveKit + Media Session
    FAKE_LK = """
    (() => {
      const RoomEvent = new Proxy({}, { get: (_, k) => String(k) });
      window.__lk = { connects: 0, disconnects: 0 };
      class Room {
        constructor() { this.remoteParticipants = new Map(); this.localParticipant = { connectionQuality: 'good' }; this.canPlaybackAudio = true; }
        on() { return this; }
        async connect() { window.__lk.connects++; }
        disconnect() { window.__lk.disconnects++; }
        async startAudio() {}
      }
      window.LivekitClient = { Room, RoomEvent, Track: { Source: { Microphone: 'microphone' } }, AudioPresets: { speech: {} } };
    })();
    """
    MS_SPY = """
    (() => {
      window.__msh = {};
      if (navigator.mediaSession) {
        const orig = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
        navigator.mediaSession.setActionHandler = (a, f) => { window.__msh[a] = f; try { orig(a, f); } catch (e) {} };
      }
    })();
    """
    IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    T11 = mk_tour('Kilit Turu')
    call(f"/api/tours/{T11['id']}/live/start", {}, gt)  # rehber yayında (belirteç yerelde imzalanır)
    def lctx(native=False, ua=None, token_error=False, pref=None):
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844}, **({'user_agent': ua} if ua else {}))
        ctx.add_init_script(MS_SPY)
        ctx.route('**/vendor/livekit-client.js', lambda r: r.fulfill(status=200, body=FAKE_LK, headers={'content-type': 'application/javascript'}))
        if native: ctx.route('**/config.js', lambda r: r.fulfill(status=200, body="window.TR_CONFIG = { native: true, apiBase: '" + B + "' };", headers={'content-type': 'application/javascript'}))
        if token_error: ctx.route('**/live/token', lambda r: r.fulfill(status=500, body='{"error":"Canlı yayın ayarlanmamış."}', headers={'content-type': 'application/json'}))
        if pref: ctx.add_init_script(f"localStorage.setItem('tr-lang', '{pref}')")
        return ctx
    def ljoin(ctx, first='Lis'):
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + T11['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', first); pg.fill('input[autocomplete=family-name]', 'Kilit')
        pg.check('.consent input'); pg.click('button.btn >> text=/^(Katıl|Join|Beitreten)$/')
        pg.wait_for_selector('button.tab', timeout=10000)
        return pg
    def pwait(pg, expr, ms=8000):  # sayfanın CSP'si wait_for_function'ı engeller; evaluate ile yoklanır
        if not wait(lambda: pg.evaluate(expr), ms): raise Exception('beklenen durum oluşmadı: ' + expr)
    META = "(() => { const m = navigator.mediaSession && navigator.mediaSession.metadata; return m ? { title: m.title, artist: m.artist, album: m.album, art: m.artwork.map(a => a.src), state: navigator.mediaSession.playbackState } : null; })()"
    def ms_connect_leave():
        ctx = lctx(); pg = ljoin(ctx)
        pwait(pg, 'window.__lk.connects >= 1', 8000)
        pwait(pg, "navigator.mediaSession.metadata !== null", 5000)
        m = pg.evaluate(META)
        ok1 = m and m['title'] == 'Canlı anlatım' and m['artist'] == 'Ayşe Rehber' and m['album'] == 'Kilit Turu' and any(a.endswith('/icon-512.png') for a in m['art']) and m['state'] == 'playing'
        # kilit ekranı "duraklat" → ayrıl; "oynat" → yeniden katıl
        pg.evaluate("window.__msh.pause && window.__msh.pause()")
        pwait(pg, "navigator.mediaSession.playbackState === 'paused'", 5000)
        m2 = pg.evaluate(META)
        ok2 = m2 is not None and m2['title'] == 'Canlı anlatım' and m2['state'] == 'paused' and pg.evaluate('window.__lk.disconnects') >= 1
        pg.evaluate("window.__msh.play && window.__msh.play()")
        pwait(pg, "navigator.mediaSession.playbackState === 'playing'", 5000)
        ok3 = pg.evaluate('window.__lk.connects') >= 2 and pg.evaluate(META)['artist'] == 'Ayşe Rehber'
        # Dinlemeyi Durdur → metadata null
        pg.click('button:has-text("Dinlemeyi Durdur")')
        pwait(pg, "navigator.mediaSession.metadata === null", 5000)
        ok4 = pg.evaluate("navigator.mediaSession.playbackState") == 'none'
        ctx.close()
        if not (ok1 and ok2 and ok3 and ok4): print('  11a:', m, ok1, ok2, ok3, ok4)
        return ok1 and ok2 and ok3 and ok4
    safe('11a_baglaninca_metadata_ayrilinca_null_pause_play', ms_connect_leave)
    def ms_nav_away():
        ctx = lctx(); pg = ljoin(ctx, 'Nav')
        pwait(pg, "navigator.mediaSession.metadata !== null", 8000)
        pg.evaluate("window.__msh.pause()")
        pwait(pg, "navigator.mediaSession.playbackState === 'paused'", 5000)
        before = pg.evaluate('window.__lk.connects')
        # "Ayrıl" dışında bir yolla tur ekranından çıkış (hashchange → başka görünüm); kayıtlı play işleyicisi elde kalsın
        pg.evaluate("window.__oldPlay = window.__msh.play; location.hash = '#acente'")
        pwait(pg, "navigator.mediaSession.metadata === null", 5000)
        pg.evaluate("window.__oldPlay()")  # kilit ekranı eski düğmeye basarsa
        pg.wait_for_timeout(500)
        ok = pg.evaluate('window.__lk.connects') == before and pg.evaluate(META) is None and pg.evaluate("navigator.mediaSession.playbackState") == 'none' \
            and pg.evaluate("window.__msh.play === null && window.__msh.pause === null")
        if not ok: print('  11f:', before, pg.evaluate('window.__lk.connects'), pg.evaluate(META), pg.evaluate("[window.__msh.play, window.__msh.pause]"))
        ctx.close(); return ok
    safe('11f_ekrandan_cikinca_kart_temizlenir_play_etkisiz', ms_nav_away)
    def ms_play_leave_pause():
        ctx = lctx(); pg = ljoin(ctx, 'Pl')
        pwait(pg, "navigator.mediaSession.playbackState === 'playing'", 8000)
        d0 = pg.evaluate('window.__lk.disconnects')
        pg.evaluate("window.__oldPause = window.__msh.pause; location.hash = '#acente'")  # çalarken ekrandan çık (oda açık kalır)
        pg.wait_for_timeout(500)
        still = pg.evaluate("navigator.mediaSession.playbackState") == 'playing' and pg.evaluate('window.__lk.disconnects') == d0
        pg.evaluate("window.__oldPause()")
        pwait(pg, "navigator.mediaSession.metadata === null", 5000)
        ok = still and pg.evaluate('window.__lk.disconnects') > d0 and pg.evaluate("navigator.mediaSession.playbackState") == 'none' \
            and pg.evaluate("window.__msh.play === null && window.__msh.pause === null")
        if not ok: print('  11g:', still, pg.evaluate(META), pg.evaluate("[window.__msh.play, window.__msh.pause]"))
        ctx.close(); return ok
    safe('11g_calarken_cikis_sonra_pause_kart_birakmaz', ms_play_leave_pause)
    def ms_pause_rerender():
        ctx = lctx(); pg = ljoin(ctx, 'Re')
        pwait(pg, "navigator.mediaSession.playbackState === 'playing'", 8000)
        pg.evaluate("window.__msh.pause()")
        pwait(pg, "navigator.mediaSession.playbackState === 'paused'", 5000)
        pg.evaluate("rerender()")  # dil değişimindeki yeniden çizim
        pg.wait_for_selector('button.tab', timeout=8000); pg.wait_for_timeout(800)
        m = pg.evaluate(META)
        ok1 = m is not None and m['state'] == 'paused' and pg.evaluate("typeof window.__msh.play === 'function' && typeof window.__msh.pause === 'function'")
        c0 = pg.evaluate('window.__lk.connects')
        pg.evaluate("window.__msh.play()")
        pwait(pg, "navigator.mediaSession.playbackState === 'playing'", 5000)
        ok2 = pg.evaluate('window.__lk.connects') > c0
        ctx.close()
        if not (ok1 and ok2): print('  11h:', m, ok1, ok2)
        return ok1 and ok2
    safe('11h_duraklatilmisken_yeniden_cizimde_kart_kalir', ms_pause_rerender)
    def ms_token_error():
        ctx = lctx(token_error=True); pg = ljoin(ctx, 'Err')
        pg.wait_for_selector('.error:has-text("ayarlanmamış")', timeout=8000)
        pg.wait_for_timeout(800)
        ok = pg.evaluate(META) is None and pg.evaluate('window.__lk.connects') == 0
        ctx.close(); return ok
    safe('11b_token_hatasinda_metadata_yok', ms_token_error)
    def ms_missing():
        ctx = lctx(); ctx.add_init_script("Object.defineProperty(navigator, 'mediaSession', { value: undefined, configurable: true });")
        pg = ljoin(ctx, 'Nom')
        pwait(pg, 'window.__lk.connects >= 1', 8000)
        pg.wait_for_selector('button:has-text("Dinlemeyi Durdur")', timeout=5000)
        pg.click('button:has-text("Dinlemeyi Durdur")')
        pg.wait_for_selector('button:has-text("Dinlemeye Başla")', timeout=5000)
        ctx.close(); return True
    safe('11c_mediasession_yoksa_sessizce_atlanir', ms_missing)
    def notes():
        res = {}
        for name, kw in [('native', dict(native=True)), ('iphone', dict(ua=IPHONE_UA)), ('desktop', {})]:
            ctx = lctx(**kw); pg = ljoin(ctx, 'N' + name[:3])
            pg.wait_for_selector('button:has-text("Dinlemeyi Durdur")', timeout=8000)
            res[name] = pg.inner_text('#ses-notu') if pg.locator('#ses-notu').count() else None
            ctx.close()
        ok = res['native'] == 'Ekranı kilitleyebilirsiniz, anlatım sürer' and res['iphone'] == 'Ekran kilitlenince ses durabilir; ekranı açık tutun' and res['desktop'] is None
        if not ok: print('  11d:', res)
        return ok
    safe('11d_notlar_native_iphone_masaustu', notes)
    def ms_german():
        ctx = lctx(pref='de'); pg = ljoin(ctx, 'Hans')
        pwait(pg, "navigator.mediaSession.metadata !== null", 8000)
        m = pg.evaluate(META)
        ok = m['title'] == 'Live-Führung' and m['artist'] == 'Ayşe Rehber'
        ctx.close()
        if not ok: print('  11e:', m)
        return ok
    safe('11e_turist_dilinde_baslik', ms_german)

    # 12) Turist cep kartı (görev 7)
    TC = mk_tour('Cep Turu')
    tn = [0]
    def tjoin(ctx, lang_btn=r'/^(Katıl|Join|Beitreten)$/'):
        pg = ctx.new_page(); pg.goto(B + '/?kod=' + TC['code']); pg.wait_for_selector('.code-input')
        tn[0] += 1
        pg.fill('input[autocomplete=given-name]', 'Greta' + chr(96 + tn[0])); pg.fill('input[autocomplete=family-name]', 'Müller')
        pg.check('.consent input'); pg.click('button.btn >> text=' + lang_btn)
        pg.wait_for_selector('.pocketcard', timeout=12000)
        return pg
    def pocket_de():
        ctx = sctx('de-DE', 'de'); pg = tjoin(ctx)
        pg.click('.pocketcard button')
        pg.wait_for_selector('.pocket', timeout=6000)
        tabs_kept = pg.locator('button.tab').count() >= 4 and pg.locator('.pocketcard').count() == 0
        t = pg.inner_text('.pocket')
        n_phr = pg.locator('.pocketphrase').count(); n_tip = pg.locator('.pockettips li').count()
        pg.wait_for_selector('.pocketconv:not([hidden])', timeout=6000)
        eur = pg.input_value('input[name=pocket-cur]')
        cap = pg.inner_text('.pocketnote')
        pg.click('.pocketconv button[data-cur=USD]'); usd = pg.input_value('input[name=pocket-cur]')
        saved = pg.evaluate("localStorage.getItem('tr-pocket-cur')")
        pg.fill('input[name=pocket-cur]', '10'); back = pg.input_value('input[name=pocket-try]')
        pg.click('.pocketback')
        pg.wait_for_selector('.pocketcard', timeout=6000)
        returned = pg.locator('.pocket').count() == 0 and pg.locator('button.tab.active:has-text("Heute")').count() == 1
        ctx.close()
        ok = tabs_kept and 'Danke (schön)' in t and 'te-schek-KÜR e-de-rim' in t and 'Teşekkür ederim' in t and 'Rechnung' in t and n_phr == 14 and n_tip == 6 \
            and 'Trinkgeld' in t and '112' in t and eur == '2,31' and cap == 'Europäische Zentralbank, 2. Januar 2030' and usd == '2,45' and saved == 'USD' and back == '408,16' and returned
        if not ok: print('  12a:', tabs_kept, n_phr, n_tip, eur, cap, usd, saved, back, returned, repr(t[:300]))
        return ok
    safe('12a_almanca_turist_cep_karti_kur_geri', pocket_de)
    def pocket_cur_remembered():
        ctx = sctx('de-DE', 'de'); pg = tjoin(ctx)
        pg.evaluate("localStorage.setItem('tr-pocket-cur', 'GBP')")
        pg.click('.pocketcard button'); pg.wait_for_selector('.pocketconv:not([hidden])', timeout=6000)
        v = pg.input_value('input[name=pocket-cur]'); act = pg.inner_text('.pocketconv .chip.active')
        ctx.close(); return v == '1,98' and act == 'GBP'
    safe('12b_secilen_para_hatirlanir', pocket_cur_remembered)
    def pocket_en_default_usd():
        ctx = sctx('en-US', 'en'); pg = tjoin(ctx, r'/^(Katıl|Join|Beitreten)$/')
        pg.click('.pocketcard button'); pg.wait_for_selector('.pocketconv:not([hidden])', timeout=6000)
        v = pg.input_value('input[name=pocket-cur]'); act = pg.inner_text('.pocketconv .chip.active'); cap = pg.inner_text('.pocketnote')
        t = pg.inner_text('.pocketphrases')
        ctx.close()
        ok = v == '2.45' and act == 'USD' and cap == 'European Central Bank, January 2, 2030' and 'Thank you' in t and 'teh-shek-KOOR eh-deh-rim' in t
        if not ok: print('  12c:', v, act, cap)
        return ok
    safe('12c_ingilizce_varsayilan_usd', pocket_en_default_usd)
    def pocket_offline():
        ctx = sctx('en-US', 'en')
        pg = tjoin(ctx)   # çevrimiçi: kur localStorage'a yazılır
        stored = pg.evaluate("JSON.parse(localStorage.getItem('tr-rates'))")
        pg.evaluate("localStorage.setItem('tr-rates', JSON.stringify({date:'2029-12-31', rates:{EUR:0.05, USD:0.04, GBP:0.03}}))")  # "son kur" farklı olsun
        ctx.route('**/api/rates', lambda r: r.abort())
        pg.click('.pocketcard button'); pg.wait_for_selector('.pocketconv:not([hidden])', timeout=6000)
        pg.wait_for_timeout(500)
        v = pg.input_value('input[name=pocket-cur]'); cap = pg.inner_text('.pocketnote')
        ctx.close()
        ok = stored and stored['rates']['EUR'] == 0.0231 and v == '4' and cap == 'European Central Bank, December 31, 2029'
        if not ok: print('  12d:', stored, v, cap)
        return ok
    safe('12d_ag_kesikken_son_kur_localstoragedan', pocket_offline)
    def pocket_no_rates():
        ctx = sctx('en-US', 'en')
        ctx.route('**/api/rates', lambda r: r.fulfill(status=200, content_type='application/json', body='{"rates":null}'))
        pg = tjoin(ctx); pg.click('.pocketcard button'); pg.wait_for_selector('.pocket', timeout=6000); pg.wait_for_timeout(400)
        hidden = pg.locator('.pocketconv').is_hidden(); n = pg.locator('.pocketphrase').count()
        ctx.close(); return hidden and n == 14
    safe('12e_kur_yoksa_cevirici_gizli_ifadeler_var', pocket_no_rates)
    SPEECH = "(() => { window.__spoken = []; const v = %s; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => v, speak: (u) => window.__spoken.push({ text: u.text, lang: u.lang }), cancel() {}, addEventListener() {} } }); })();"
    def pocket_speech():
        ctx = sctx('de-DE', 'de'); ctx.add_init_script(SPEECH % "[{ lang: 'tr-TR', name: 'Yelda' }]"); pg = tjoin(ctx)
        pg.click('.pocketcard button'); pg.wait_for_selector('.pocket', timeout=6000)
        n = pg.locator('.pocketphrase button:visible').count()
        pg.click('.pocketphrase >> nth=2 >> button')
        sp = pg.evaluate('window.__spoken'); ctx.close()
        ctx = sctx('de-DE', 'de'); ctx.add_init_script(SPEECH % "[{ lang: 'de-DE', name: 'Anna' }]"); pg = tjoin(ctx)
        pg.click('.pocketcard button'); pg.wait_for_selector('.pocket', timeout=6000)
        none = pg.locator('.pocketphrase button:visible').count(); ctx.close()
        ok = n == 14 and sp == [{'text': 'Teşekkür ederim', 'lang': 'tr-TR'}] and none == 0
        if not ok: print('  12f:', n, sp, none)
        return ok
    safe('12f_turkce_ses_varsa_dinle_yoksa_gizli', pocket_speech)
    def pocket_tr():
        ctx = sctx('tr-TR', 'tr'); pg = tjoin(ctx, r'/^Katıl$/')
        pg.click('.pocketcard button'); pg.wait_for_selector('.pocket', timeout=6000)
        n_mean = pg.locator('.pocket-mean, .pocket-say').count(); t = pg.inner_text('.pockettips'); back = pg.locator('.pocketback').inner_text()
        ctx.close()
        return n_mean == 0 and 'Bahşiş' in t and 'Geri' in back
    safe('12g_turkce_turistte_anlam_okunus_yok', pocket_tr)

    b.close()
for pr in procs: pr.kill()
print(json.dumps(results, ensure_ascii=False, indent=1))
for e in errors: print('  ', e)
sys.exit(0 if all(results.values()) else 1)
