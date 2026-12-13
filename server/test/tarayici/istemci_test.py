"""Tarayıcı testi: incelemede bulunan istemci hataları. Kullanım: python3 istemci_test.py <public klasörü>
Sunucuyu verilen public klasörüyle başlatır (eski ya da yeni kod), 4 durumu dener, sonuçları yazar."""
import json, os, sys, subprocess, time, urllib.request, datetime, tempfile, shutil
from playwright.sync_api import sync_playwright

PUB = sys.argv[1]
ROOT = '/home/claude/tur-app/server'
work = tempfile.mkdtemp()
shutil.copytree(ROOT + '/src', work + '/src'); shutil.copytree(PUB, work + '/public')
os.symlink(ROOT + '/node_modules', work + '/node_modules'); shutil.copy(ROOT + '/package.json', work)
PORT = 4190
env = {**os.environ, 'PORT': str(PORT), 'DATA_DIR': tempfile.mkdtemp(), 'TR_OFFLINE': '1', 'JWT_SECRET': 'e2e-' * 10, 'REGISTER_LIMIT': '1000',
       'LIVEKIT_URL': 'wss://x.livekit.invalid', 'LIVEKIT_API_KEY': 'APIx', 'LIVEKIT_API_SECRET': 'y' * 40}
srv = subprocess.Popen(['node', 'src/index.js'], cwd=work, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
B = f'http://localhost:{PORT}'
def call(path, body=None, token=None, method=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(B + path, data=data, method=method or ('POST' if data else 'GET'), headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {})})
    try:
        with urllib.request.urlopen(req) as r: return json.load(r)
    except urllib.error.HTTPError as e: return {'_err': e.code, **json.load(e)}
for _ in range(50):
    try: urllib.request.urlopen(B + '/health'); break
    except Exception: time.sleep(0.2)
at = call('/api/admin/setup', {'password': 'adminpass123'})['token']
g = call('/api/guides/register', {'name': 'Ayşe Rehber', 'email': 'g@x.com', 'password': 'guidepass1', 'consent': True, 'phone': '0555', 'kokartNo': 'K1'})
call(f"/api/admin/guides/{g['guide']['id']}/decision", {'status': 'approved'}, at)
gt = g['token']
today = datetime.date.today().isoformat()
XSS = '<b id=inj>ENJEKTE</b>'
tour = call('/api/tours', {'title': 'Test Turu', 'days': [{'title': '1. Gün', 'date': today, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00', 'lat': 41.0, 'lng': 29.0}]}]}, gt)['tour']
call(f"/api/tours/{tour['id']}/meeting", {'meeting': {'name': 'Kapı ' + XSS, 'time': '14:00', 'lat': 41.02, 'lng': 29.02}}, gt, 'PUT')
results = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-proxy-server'])
    ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
    pg = ctx.new_page()
    dialogs = []
    pg.on('dialog', lambda d: (dialogs.append(d.message), d.accept()))
    # Turist olarak katıl
    pg.goto(B + '/?kod=' + tour['code'])
    pg.fill('input[autocomplete=given-name]', 'Can'); pg.fill('input[autocomplete=family-name]', 'Deniz')
    pg.check('.consent input'); pg.click('button:has-text("Katıl")')
    pg.wait_for_selector('text=Günüm', timeout=10000); pg.wait_for_timeout(1500)
    # 1) Harita etiketi HTML olarak yorumlanmamalı
    inj = 0
    for m in pg.locator('.leaflet-marker-icon').all():
        try: m.hover(); pg.wait_for_timeout(300); inj += pg.locator('#inj').count()
        except Exception: pass
    results['1_harita_etiketi_metin'] = inj == 0 and pg.locator('.leaflet-tooltip:has-text("ENJEKTE")').count() + pg.locator('.leaflet-tooltip').count() > 0
    
    # 2) Ağ kesikken "Grubumu kaybettim → Rehbere Bildir" kullanıcıya hata göstermeli
    pg.click('text=Grubumu kaybettim'); pg.wait_for_timeout(300)
    cb = pg.locator('.alertcard input[type=checkbox]')
    if cb.count(): cb.uncheck()
    ctx.set_offline(True)
    pg.click('button:has-text("Rehbere Bildir")'); pg.wait_for_timeout(1200)
    results['2_basarisiz_islem_gosterilir'] = len(dialogs) > 0
    ctx.set_offline(False); pg.wait_for_timeout(500)
    # 3) Geçici 404 (tünel kapalı) oturumu silmemeli
    pg.route('**/api/tours/*/feedback', lambda r: r.fulfill(status=404, body='{"error":"x"}', content_type='application/json'))
    pg.wait_for_timeout(5000)
    sess = pg.evaluate("localStorage.getItem('tr-session')")
    results['3_404_oturumu_silmez'] = bool(sess) and pg.locator('text=Tur sona erdi').count() == 0
    pg.unroute('**/api/tours/*/feedback')
    # 4) Rehber: tur yüklenirken geri dönülürse eski turun yenilemesi sürmemeli
    pg2 = ctx.new_page()
    pg2.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
    polls = []
    # Tur bilgisini sayfanın içinde 2 sn geciktir (sürücüyü bloklamadan)
    pg2.add_init_script("(() => { const f = window.fetch; window.fetch = (u, o) => String(u).endsWith('/api/tours/%s') ? new Promise((r) => setTimeout(r, 2000)).then(() => f(u, o)) : f(u, o); })()" % tour['id'])
    pg2.on('request', lambda r: (polls.append(time.time()) if '/guide-state' in r.url else None))
    pg2.goto(B + '/'); pg2.wait_for_timeout(1500)
    pg2.click('text=Test Turu'); pg2.wait_for_timeout(400)
    pg2.click('text=‹ Geri'); pg2.wait_for_timeout(9000)
    results['4_eski_ekran_yenilemesi_durur'] = len(polls) == 0
    b.close()
srv.kill()
print(json.dumps(results, ensure_ascii=False, indent=1))
