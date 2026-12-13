"""Tarayıcı testi: Paket E. Kullanım: python3 paket_e_test.py [public klasörü, varsayılan server/public]
Saatten bağımsızdır: o anda öğlen olan bir saat dilimi seçilir (Etc/GMT±N); sunucu bu dilimle (TZ) başlar, her tarayıcı
bağlamı aynı dilimi kullanır, bugün ve buluşma saatleri bu dilimde hesaplanır (gece yarısı / saat başı kaymaları olmaz).
Sunucuyu verilen public klasörüyle başlatır (eski ya da yeni kod), durumları dener, sonuçları yazar; biri bile
başarısızsa çıkış kodu 1 olur.
1) Tur dilleri: rehber tur formunda dilleri Türkçe + Deutsch yapar; turist (telefon dili en-US) katılım ekranında
   5 dili görür, Deutsch seçer, katılır → Almanca arayüz; dil seçicide English yok. İkinci turist (en-US, seçim
   yapmadan) listede olmayan telefon dili yerine listenin ilkini (Türkçe) görür. Üç dilde seçici açılır liste olur.
   Tur önbelleği yazılamasa da dil değişimi yeniden çizim döngüsüne girmez.
3) Kalkış geri sayımı: buluşma saati şimdi+12 dk → turist "dk kaldı" kartı görür (İngilizce: "min left"), rehber Canlı
   sekmesinde küçük sayaç; şimdi−60 dk → kart yok; şimdi+9 dk → uyarı bandı + titreşim bir kez (yenilemede tekrarlamaz).
   Uygulama 3 dk kala açılırsa "10 dakika" uyarısı yok (kalkış anında uyarı gelir); kalkıştan 25 dk sonra açılırsa uyarı yok.
6) İnternetsiz tur paketi: turist turu açar (aktivite görseli https://img.test/a.jpg ve OSM parçaları context.route ile
   taklit edilir, "no-store" ile verilir: tarayıcının HTTP önbelleği değil servis çalışanının önbelleği sınanır), haritayı
   görür; çevrimdışı + yenile → program, buluşma adı, görsel ve daha önce görülen harita parçası açılır; "📥" durum satırı.
   Servis çalışanı engelliyken (iPhone uygulaması gibi) durum satırı "kısmen" der. Parça sınırı (1500) servis çalışanı
   yeniden başladıktan sonra az sayıda yeni parçada da uygulanır (6c).
7) Ortak tur albümü: rehber açar; turist onay kutusuyla JPEG yükler, ızgarada görür, büyütür, siler; kapatılınca sekme kalkar.
   Turist zip düğmesi yalnızca son günden sonra (7c); acente panelinde albüm bölümü: görür, siler, kapatır (7d).
8) Hatıra kartı: son günü bugün olan turda canvas (1080x1350) + .png indirme; Almanca başlık \"Erinnerung\"; gelecekte yok.
   roundRect yoksa (iOS 15) kart yine çizilir; çizim hata verirse kart gizlenir.
9) iPhone uygulaması (config.js native:true): zip sistem tarayıcısında tek kullanımlık bağlantıyla açılır; hatıra kartında
   "İndir" yok (Paylaş ya da basılı tutup kaydetme görseli); yazdırma katmanında Yazdır düğmesi yok, ipucu + Paylaş var."""
import json, os, sys, subprocess, time, urllib.request, datetime, tempfile, shutil, threading, base64
from zoneinfo import ZoneInfo
from http.server import BaseHTTPRequestHandler, HTTPServer
from playwright.sync_api import sync_playwright

ROOT = '/home/claude/tur-app/server'
PUB = sys.argv[1] if len(sys.argv) > 1 else ROOT + '/public'
# Şu anda saatin 12:xx olduğu sabit kaymalı dilim (Etc işareti terstir: Etc/GMT-3 = UTC+3)
_off = 12 - datetime.datetime.now(datetime.timezone.utc).hour  # -11..12
TZ = f'Etc/GMT{-_off:+d}' if _off else 'Etc/GMT'
ZONE = ZoneInfo(TZ)
def now(): return datetime.datetime.now(ZONE)
def day(n=0): return (now() + datetime.timedelta(days=n)).date().isoformat()
work = tempfile.mkdtemp()
shutil.copytree(ROOT + '/src', work + '/src'); shutil.copytree(PUB, work + '/public')
os.symlink(ROOT + '/node_modules', work + '/node_modules'); shutil.copy(ROOT + '/package.json', work)
PORT = 4191
# Sahte OpenAI: duyuru çevirisi için sabit bir Almanca yanıt döndürür
class Stub(BaseHTTPRequestHandler):
    def do_POST(self):
        self.rfile.read(int(self.headers.get('Content-Length') or 0))
        out = {'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': json.dumps({'tr': 'Buluşma saat 10:00', 'de': 'Treffen um 10:00 Uhr', 'fr': 'Rendez-vous à 10h00'}, ensure_ascii=False)}]}]}
        data = json.dumps(out).encode()
        self.send_response(200); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(data)
    def log_message(self, *a): pass
stub = HTTPServer(('127.0.0.1', 0), Stub)
threading.Thread(target=stub.serve_forever, daemon=True).start()
env = {**os.environ, 'TZ': TZ, 'PORT': str(PORT), 'DATA_DIR': tempfile.mkdtemp(), 'TR_OFFLINE': '1', 'JWT_SECRET': 'e2e-' * 10, 'REGISTER_LIMIT': '1000',
       'LIVEKIT_URL': 'wss://x.livekit.invalid', 'LIVEKIT_API_KEY': 'APIx', 'LIVEKIT_API_SECRET': 'y' * 40,
       'OPENAI_API_KEY': 'sk-test', 'OPENAI_BASE_URL': f'http://127.0.0.1:{stub.server_address[1]}/v1'}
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
today = day()
print('Saat dilimi:', TZ, now().strftime('%Y-%m-%d %H:%M'))
tour = call('/api/tours', {'title': 'Dil Turu', 'days': [{'title': '1. Gün', 'date': today, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
results = {}
errors = []
ONLY = os.environ.get('ONLY')  # ör. ONLY=6 → yalnızca 6 ile başlayan durumlar (hızlı deneme için)
def safe(name, fn):
    if ONLY and not name.startswith(ONLY): return
    try: results[name] = bool(fn())
    except Exception as e: results[name] = False; errors.append(f"{name}: {str(e)[:200]}"); print(name, "SAYFA:", [x.inner_text("body")[:400] for c in b.contexts for x in c.pages])
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-proxy-server'])
    _new_context = b.new_context
    b.new_context = lambda **kw: _new_context(**{'timezone_id': TZ, **kw})  # her bağlam testin saat diliminde
    # 1a) Rehber tur formunda dilleri Türkçe + Deutsch yapar
    def guide_sets_langs():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.click('text=Dil Turu')
        pg.click('button.tab:has-text("Program")'); pg.click('text=✎ Turu düzenle')
        pg.wait_for_selector('text=Turist dilleri', timeout=5000)
        pg.uncheck('.langpick input[value=en]'); pg.check('.langpick input[value=de]')
        pg.click('button:has-text("Değişiklikleri Kaydet")'); pg.wait_for_timeout(1000)
        ctx.close()
        return call(f"/api/tours/{tour['id']}", token=gt)['tour'].get('languages') == ['tr', 'de']
    safe('1a_rehber_dilleri_secer', guide_sets_langs)
    if not results.get('1a_rehber_dilleri_secer'): call(f"/api/tours/{tour['id']}", {'languages': ['tr', 'de']}, gt, 'PUT')  # sonraki adımlar yine denensin

    # 1b) Turist (en-US): katılım ekranında 5 dil, Deutsch seçer → Almanca arayüz, seçicide English yok
    ctx = b.new_context(locale='en-US', viewport={'width': 390, 'height': 844})
    pg = ctx.new_page()
    pg.goto(B + '/?kod=' + tour['code'])
    pg.wait_for_selector('.code-input')
    def join_offers_all():
        opts = pg.locator('.langselect select option').all_text_contents()
        return opts == ['Türkçe', 'English', 'Deutsch', 'Français', 'Español']
    safe('1b_katilimda_5_dil', join_offers_all)
    def tourist_sees_german():
        pg.select_option('.langselect select', 'de')
        pg.wait_for_selector('h1:has-text("Tour beitreten")', timeout=5000)
        pg.fill('input[autocomplete=given-name]', 'Max'); pg.fill('input[autocomplete=family-name]', 'Muster')
        pg.check('.consent input'); pg.click('button.btn:has-text("Beitreten")')
        pg.wait_for_selector('button.tab:has-text("Heute")', timeout=10000); pg.wait_for_timeout(1000)
        body = pg.inner_text('body')
        return 'Programm' in body and 'Günüm' not in body and pg.evaluate('document.documentElement.lang') == 'de'
    safe('1c_turist_almanca_gorur', tourist_sees_german)
    def no_english_offered():
        tog = pg.locator('.langtoggle')
        return pg.locator('button.tab:has-text("Heute")').count() == 1 and tog.count() == 1 and 'Türkçe' in tog.inner_text() and pg.locator('text=English').count() == 0
    safe('1d_listede_olmayan_dil_sunulmaz', no_english_offered)
    # 1f) Rehber üçüncü dil ekler → turist ekranı (yenilemeyle) açılır liste sunar, seçim çalışır
    def third_lang_select():
        call(f"/api/tours/{tour['id']}", {'languages': ['tr', 'de', 'fr']}, gt, 'PUT')
        pg.wait_for_selector('.langselect select', timeout=10000)
        opts = pg.locator('.langselect select option').all_text_contents()
        pg.select_option('.langselect select', 'fr')
        pg.wait_for_selector('button.tab:has-text("Aujourd")', timeout=5000)
        return opts == ['Türkçe', 'Deutsch', 'Français'] and pg.evaluate('document.documentElement.lang') == 'fr'
    safe('1f_uc_dilde_acilir_liste', third_lang_select)
    ctx.close()

    # 1e) İkinci turist (en-US, seçim yapmadan): English listede değil → listenin ilki (Türkçe)
    def fallback_first():
        ctx = b.new_context(locale='en-US', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + tour['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Ann'); pg.fill('input[autocomplete=family-name]', 'Smith')
        pg.check('.consent input'); pg.click('button.btn:has-text("Join")')
        pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000)
        ok = 'Deutsch' in pg.locator('.langtoggle').inner_text() and pg.evaluate('document.documentElement.lang') == 'tr'
        ctx.close()
        return ok
    safe('1e_telefon_dili_yoksa_ilk_dil', fallback_first)

    # 1g) Tur önbelleği yazılamasa da (depolama dolu / kısıtlı) dil değişimi sonsuz yeniden çizim döngüsüne girmemeli
    def no_redraw_loop():
        ctx = b.new_context(locale='en-US', viewport={'width': 390, 'height': 844})
        ctx.add_init_script("(() => { const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('tr-tour-')) throw new Error('QuotaExceededError'); return f.call(this, k, v); }; })()")
        pg = ctx.new_page()
        gets = []
        pg.on('request', lambda r: gets.append(r.url) if r.method == 'GET' and r.url.endswith('/api/tours/' + tour['id']) else None)
        pg.goto(B + '/?kod=' + tour['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Loop'); pg.fill('input[autocomplete=family-name]', 'Test')
        pg.check('.consent input'); pg.click('button.btn:has-text("Join")')
        pg.wait_for_selector('button.tab', timeout=10000)
        n0 = len(gets); pg.wait_for_timeout(8000); n = len(gets) - n0
        ok = n <= 4 and pg.evaluate('document.documentElement.lang') == 'tr'
        if not ok: print('  1g: 8 sn içinde tur isteği =', n)
        ctx.close()
        return ok
    safe('1g_onbellek_yazilamazsa_dongu_yok', no_redraw_loop)

    # 2) Çevrilmiş duyuru: Deutsch turist çeviriyi görür; "Original anzeigen" özgün Türkçe metne, geri bağlantı çeviriye döner
    def announcement_toggle():
        call(f"/api/tours/{tour['id']}", {'languages': ['tr', 'de']}, gt, 'PUT')
        call(f"/api/tours/{tour['id']}/announcements", {'text': 'Buluşma saat 10:00'}, gt)
        time.sleep(1.5)
        ctx = b.new_context(locale='en-US', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + tour['code']); pg.wait_for_selector('.code-input')
        pg.select_option('.langselect select', 'de')
        pg.wait_for_selector('h1:has-text("Tour beitreten")', timeout=5000)
        pg.fill('input[autocomplete=given-name]', 'Anna'); pg.fill('input[autocomplete=family-name]', 'Ankündigung')
        pg.check('.consent input'); pg.click('button.btn:has-text("Beitreten")')
        pg.wait_for_selector('button.tab:has-text("Heute")', timeout=10000)
        card = pg.locator('.card:has(h2:has-text("Ihrer Reiseleitung"))')
        card.locator('text=Treffen um 10:00 Uhr').wait_for(timeout=5000)
        assert 'Buluşma saat' not in card.inner_text()
        card.locator('button:has-text("Original anzeigen")').click()
        assert 'Buluşma saat 10:00' in card.inner_text() and 'Treffen um' not in card.inner_text()
        card.locator('button:has-text("Übersetzung anzeigen")').click()
        ok = 'Treffen um 10:00 Uhr' in card.inner_text() and 'Buluşma saat' not in card.inner_text()
        ctx.close()
        return ok
    safe('2_duyuru_cevirisi_ve_orijinal', announcement_toggle)

    # 3) Kalkış geri sayımı. Turun saat dilimi boş (API'den verilemez; hava durumundan türetilir) → sunucu yerel saati (TZ)
    #    ve tarayıcı saati (timezone_id) aynı dilimde; saat öğlen olduğu için ±60 dk gün değiştirmez.
    def mk_tour(title, offset_min, lang_pref=None):
        t = call('/api/tours', {'title': title, 'days': [{'title': '1. Gün', 'date': today, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
        when = (now() + datetime.timedelta(minutes=offset_min)).strftime('%H:%M')
        call(f"/api/tours/{t['id']}/meeting", {'meeting': {'name': 'Otel lobisi', 'time': when}}, gt, 'PUT')
        return t
    def join(t, locale, first, extra_init=None, clock_at=None):
        ctx = b.new_context(locale=locale, viewport={'width': 390, 'height': 844})
        if extra_init: ctx.add_init_script(extra_init)
        pg = ctx.new_page()
        if clock_at is not None: pg.clock.install(time=clock_at)  # sahte saat (ilerler; run_for ile ileri sarılır)
        pg.goto(B + '/?kod=' + t['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', first); pg.fill('input[autocomplete=family-name]', 'Sayac')
        pg.check('.consent input'); pg.click('button.btn:has-text("Join"), button.btn:has-text("Katıl")')
        pg.wait_for_selector('button.tab', timeout=10000)
        return ctx, pg
    def countdown_tr():
        t = mk_tour('Sayaç TR', 12)
        ctx, pg = join(t, 'tr-TR', 'Ali')
        pg.wait_for_selector('.depcard', timeout=5000)
        txt = pg.inner_text('.depcard')
        ok = 'dk kaldı' in txt and 'Otel lobisi' in txt and ('11 dk' in txt or '12 dk' in txt)
        if not ok: print('  3a:', txt)
        ctx.close(); return ok
    safe('3a_geri_sayim_karti_dk_kaldi', countdown_tr)
    def countdown_en():
        t = mk_tour('Sayaç EN', 12)
        ctx, pg = join(t, 'en-US', 'Bob')
        pg.wait_for_selector('.depcard', timeout=5000)
        txt = pg.inner_text('.depcard'); ok = 'min left' in txt and 'dk' not in txt
        if not ok: print('  3b:', txt)
        ctx.close(); return ok
    safe('3b_geri_sayim_ingilizce', countdown_en)
    def past_no_card():
        t = mk_tour('Sayaç Geçmiş', -60)
        ctx, pg = join(t, 'tr-TR', 'Can')
        pg.wait_for_timeout(1500)
        ok = pg.locator('.depcard').count() == 0
        ctx.close(); return ok
    safe('3c_gecmis_saatte_kart_yok', past_no_card)
    def guide_compact():
        t = mk_tour('Sayaç Rehber', 12)
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.click('text=Sayaç Rehber'); pg.click('button.tab:has-text("Canlı")')
        pg.wait_for_selector('.depcard.compact', timeout=5000)
        ok = 'dk kaldı' in pg.inner_text('.depcard.compact'); ctx.close(); return ok
    safe('3d_rehber_canli_sekmesinde_kucuk_sayac', guide_compact)
    def warn_once():
        t = mk_tour('Sayaç Uyarı', 9)
        init = "window.__vib = 0; navigator.vibrate = () => { window.__vib++; return true; };"
        ctx, pg = join(t, 'tr-TR', 'Deniz', init)
        pg.wait_for_selector('.depwarn', timeout=5000)
        v1 = pg.evaluate('window.__vib')
        keys = pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('tr-dep-'))")
        pg.reload(); pg.wait_for_selector('.depcard', timeout=10000); pg.wait_for_timeout(1000)
        again = pg.locator('.depwarn').count()
        ok = v1 == 1 and len(keys) == 1 and again == 0
        if not ok: print('  3e:', v1, keys, again)
        ctx.close(); return ok
    safe('3e_uyari_bandi_ve_titresim_bir_kez', warn_once)
    VIB = "window.__vib = 0; navigator.vibrate = () => { window.__vib++; return true; };"
    def warn_other_tab():
        # 12 dk kala katılır (dakika dönse de eşiğe 11 dk kalır), Program sekmesine geçer; sahte saat 3 dk ileri sarılır,
        # eşik (10 dk) bu sekmede aşılır → bant + titreşim bir kez
        t = mk_tour('Sayaç Sekme', 12)
        ctx, pg = join(t, 'tr-TR', 'Ece', VIB, clock_at=time.time())
        pg.wait_for_selector('.depcard', timeout=5000)
        assert pg.evaluate('window.__vib') == 0
        pg.click('button.tab:has-text("Program")')
        pg.clock.run_for('03:00')
        pg.wait_for_selector('.depwarn', timeout=5000)
        pg.wait_for_timeout(1500)
        ok = pg.locator('.depcard').count() == 0 and pg.locator('.depwarn').count() == 1 and pg.evaluate('window.__vib') == 1
        if not ok: print('  3f:', pg.locator('.depcard').count(), pg.locator('.depwarn').count(), pg.evaluate('window.__vib'))
        ctx.close(); return ok
    safe('3f_uyari_baska_sekmede_de_gelir', warn_other_tab)
    def open_late_no_10min():
        # 3 dk kala açılır: "10 dakika kaldı" uyarısı ve titreşim yok (eşik sessizce işaretlenir); kalkış anında uyarı gelir
        t = mk_tour('Sayaç Geç Açılış', 3)
        ctx, pg = join(t, 'tr-TR', 'Fatma', VIB, clock_at=time.time())
        pg.wait_for_selector('.depcard', timeout=5000); pg.wait_for_timeout(1500)
        quiet = pg.locator('.depwarn').count() == 0 and pg.evaluate('window.__vib') == 0 and 'dk kaldı' in pg.inner_text('.depcard')
        pg.clock.run_for('04:00')
        pg.wait_for_selector('.depwarn', timeout=5000)
        dep = pg.inner_text('.depwarn')
        ok = quiet and 'Kalkış saati geldi!' in dep and '10 dakika' not in dep and pg.evaluate('window.__vib') == 1
        if not ok: print('  3g:', quiet, dep, pg.evaluate('window.__vib'))
        ctx.close(); return ok
    safe('3g_uc_dk_kala_acilinca_10dk_uyarisi_yok', open_late_no_10min)
    def open_after_departure():
        # Buluşma bugün; uygulama kalkıştan 25 dk sonra açılır (sahte saat): kart "Kalkış saati geldi" der, uyarı/titreşim yok
        t = mk_tour('Sayaç Kalkış Sonrası', 5)
        ctx, pg = join(t, 'tr-TR', 'Gül', VIB, clock_at=time.time() + 30 * 60)
        pg.wait_for_selector('.depcard', timeout=5000); pg.wait_for_timeout(1500)
        pg.clock.run_for('01:00'); pg.wait_for_timeout(500)
        txt = pg.inner_text('.depcard')
        ok = 'Kalkış saati geldi' in txt and pg.locator('.depwarn').count() == 0 and pg.evaluate('window.__vib') == 0
        if not ok: print('  3h:', txt, pg.locator('.depwarn').count(), pg.evaluate('window.__vib'))
        ctx.close(); return ok
    safe('3h_kalkistan_25dk_sonra_uyari_yok', open_after_departure)

    # 5) Yazdırılabilir listeler: rehber Kişiler sekmesinden üç liste; otel listesinde telefon / not / PIN yok
    pt = call('/api/tours', {'title': 'Liste Turu', 'startDate': today, 'endDate': today, 'days': [{'title': '1. Gün', 'date': today, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
    spec = [('Ali', 'Yılmaz', '101', 'A', '05321112233', 'Vejetaryen', 'GİZLİNOT1'), ('Veli', 'Kaya', '101', 'B', '', '', ''), ('Can', 'Demir', '102', 'A', '', '', '')]
    pins = []
    for fn, ln, room, grp, ph, rq, nt in spec:
        pr = call(f"/api/tours/{pt['id']}/participants", {'firstName': fn, 'lastName': ln}, gt)['participant']
        call(f"/api/tours/{pt['id']}/participants/{pr['id']}", {'room': room, 'group': grp, 'phone': ph, 'request': rq, 'note': nt}, gt, 'PUT')
        if pr.get('pin'): pins.append(pr['pin'])
    def open_list(pg, ctx, label):
        pg.click('button.tab:has-text("Kişiler")')
        pg.click('summary:has-text("Yazdır")')
        with ctx.expect_page(timeout=5000) as ev:
            pg.click(f'button[data-print]:has-text("{label}")')
        np_ = ev.value; np_.wait_for_selector('.printdoc table', timeout=5000)
        return np_
    def guide_page():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.click('text=Liste Turu'); pg.wait_for_selector('button.tab:has-text("Kişiler")')
        return ctx, pg
    def print_rooms():
        ctx, pg = guide_page(); lp = open_list(pg, ctx, 'Oda listesi')
        secs = lp.eval_on_selector_all('.pgroup', "els => els.map(e => [e.querySelector('h2').textContent, [...e.querySelectorAll('tbody tr td:first-child')].map(x => x.textContent)])")
        head = lp.inner_text('.phead')
        ok = secs == [['Oda 101', ['Ali Yılmaz', 'Veli Kaya']], ['Oda 102', ['Can Demir']]] and 'Liste Turu' in head and 'Vejetaryen' in lp.inner_text('.printdoc') and 'Yazdırma' in head
        if not ok: print('  5a:', secs, head)
        ctx.close(); return ok
    safe('5a_oda_listesi_odaya_gore', print_rooms)
    def print_groups():
        ctx, pg = guide_page(); lp = open_list(pg, ctx, 'Grup / otobüs')
        secs = lp.eval_on_selector_all('.pgroup', "els => els.map(e => [e.querySelector('h2').textContent, [...e.querySelectorAll('tbody tr td:first-child')].map(x => x.textContent)])")
        sig = lp.locator('td.sig').count(); txt = lp.inner_text('.printdoc')
        ok = secs == [['A', ['Ali Yılmaz', 'Can Demir']], ['B', ['Veli Kaya']]] and sig == 3 and 'İmza' in txt and '05321112233' in txt
        if not ok: print('  5b:', secs, sig)
        ctx.close(); return ok
    safe('5b_grup_listesi_imza_sutunu', print_groups)
    def print_hotel():
        ctx, pg = guide_page(); lp = open_list(pg, ctx, 'Otele gönderilecek')
        txt = lp.inner_text('.printdoc'); html = lp.content()
        leaks = ['05321112233', 'GİZLİNOT1'] + pins
        ok = 'Ali Yılmaz' in txt and 'Vejetaryen' in txt and '101' in txt and not any(x in html for x in leaks) and 'Telefon' not in txt
        if not ok: print('  5c:', txt)
        ctx.close(); return ok
    safe('5c_otel_listesinde_telefon_not_pin_yok', print_hotel)
    def overlay_fallback():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        ctx.add_init_script("window.open = () => null;")
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.click('text=Liste Turu'); pg.click('button.tab:has-text("Kişiler")')
        pg.click('summary:has-text("Yazdır")'); pg.click('button[data-print]:has-text("Oda listesi")')
        pg.wait_for_selector('.printov .printdoc table', timeout=5000)
        ok = pg.locator('.printov button:has-text("Yazdır")').count() == 1 and pg.locator('.printov button:has-text("Kapat")').count() == 1
        pg.click('.printov button:has-text("Kapat")')
        ok = ok and pg.locator('.printov').count() == 0
        ctx.close(); return ok
    safe('5d_pencere_acilamazsa_katman', overlay_fallback)

    # 6) İnternetsiz tur paketi
    PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
    net = {'off': False}
    def fake_img(route):
        # route, çevrimdışı öykünmesinden önce çalışır: "ağ yok"u burada da taklit et
        if net['off']: return route.abort('internetdisconnected')
        hits.append(route.request.url)
        # Harita parçası CORS izni verir (OSM gibi); görsel sunucusu vermez → servis çalışanı opak yanıtı saklar
        cors = {'access-control-allow-origin': '*'} if 'openstreetmap' in route.request.url else {}
        route.fulfill(status=200, body=PNG, headers={'content-type': 'image/png', 'cache-control': 'no-store', **cors})
    ot = call('/api/tours', {'title': 'Çevrimdışı Tur', 'days': [{'title': '1. Gün', 'date': today, 'items': [
        {'type': 'activity', 'title': 'Ayasofya Ziyareti', 'time': '10:00', 'lat': 41.0086, 'lng': 28.9802, 'imageUrl': 'https://img.test/a.jpg'}]}]}, gt)['tour']
    call(f"/api/tours/{ot['id']}/meeting", {'meeting': {'name': 'Sultanahmet Çeşmesi', 'time': '09:30', 'lat': 41.0070, 'lng': 28.9770}}, gt, 'PUT')
    hits = []
    def offline_pack():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844}, service_workers='allow')
        ctx.route('https://img.test/**', fake_img)
        ctx.route('https://tile.openstreetmap.org/**', fake_img)
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + ot['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Oya'); pg.fill('input[autocomplete=family-name]', 'Cevrim')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000)
        pg.wait_for_function('() => navigator.serviceWorker && navigator.serviceWorker.controller', timeout=10000)
        # Servis çalışanının denetimindeki sayfada haritaya bakılır (parçalar ağdan gelip saklanır)
        pg.reload(); pg.wait_for_selector('img.leaflet-tile', timeout=10000)
        pg.wait_for_function("() => [...document.querySelectorAll('img.leaflet-tile')].some(i => i.complete && i.naturalWidth > 0)", timeout=10000)
        status_ok = True
        try: pg.wait_for_selector('.offlinestatus:has-text("İnternetsiz kullanıma hazır")', timeout=10000)
        except Exception: status_ok = False
        pg.wait_for_timeout(2500)
        online_tiles = len([u for u in hits if 'openstreetmap' in u])
        ctx.set_offline(True); net['off'] = True
        pg.reload(); pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000); pg.wait_for_timeout(1500)
        body = pg.inner_text('body')
        img = pg.locator('img[src="https://img.test/a.jpg"]')
        img.scroll_into_view_if_needed()
        img_ok = False
        try: pg.wait_for_function("() => { const i = document.querySelector('img[src=\"https://img.test/a.jpg\"]'); return i && i.complete && i.naturalWidth > 0; }", timeout=5000); img_ok = True
        except Exception: pass
        pg.locator('img.leaflet-tile').first.scroll_into_view_if_needed()
        tile_ok = False
        try: pg.wait_for_function("() => [...document.querySelectorAll('img.leaflet-tile')].some(i => i.complete && i.naturalWidth > 0)", timeout=5000); tile_ok = True
        except Exception: pass
        tiles_cached = pg.evaluate("caches.open('tr-tiles').then(c => c.keys()).then(k => k.length).catch(() => -1)")
        ok = status_ok and 'Ayasofya Ziyareti' in body and 'Sultanahmet Çeşmesi' in body and img_ok and tile_ok and 0 < tiles_cached <= online_tiles
        if not ok: print('  6a:', 'durum', status_ok, 'Ayasofya Ziyareti' in body, 'Sultanahmet Çeşmesi' in body, 'görsel', img_ok, 'parça', tile_ok, 'önbellek', tiles_cached, '/', online_tiles)
        net['off'] = False
        ctx.close(); return ok
    safe('6a_cevrimdisi_program_gorsel_harita', offline_pack)
    def partial_status():
        # Servis çalışanı yok (iPhone uygulaması gibi): durum satırı "kısmen"
        net['off'] = False
        ctx = b.new_context(locale='en-US', viewport={'width': 390, 'height': 844}, service_workers='block')
        ctx.route('https://img.test/**', fake_img); ctx.route('https://tile.openstreetmap.org/**', fake_img)
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + ot['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Pat'); pg.fill('input[autocomplete=family-name]', 'Partial')
        pg.check('.consent input'); pg.click('button.btn:has-text("Join")')
        pg.wait_for_selector('.offlinestatus', timeout=10000); pg.wait_for_timeout(1000)
        txt = pg.inner_text('.offlinestatus')
        ok = 'partly' in txt.lower() and 'İnternetsiz' not in txt and bool(__import__('re').search(r'\d\d:\d\d', txt))
        if not ok: print('  6b:', txt)
        ctx.close(); return ok
    safe('6b_servis_calisani_yoksa_kismen', partial_status)
    def tile_cap_after_restart():
        # Yeni bağlam = taze servis çalışanı (bellekteki sayaç sıfır, yeniden başlamış gibi). Parçalar önce 503 döner
        # (saklanmaz); tr-tiles sayfadan 1505 sahte kayıtla doldurulur; sonra parçalar açılıp yenilenir → yalnızca birkaç
        # yeni parça saklanır (<25). Sınır yine de uygulanmalı: kayıt sayısı ≤ 1500, en eski sahte kayıt silinmiş.
        net['off'] = False
        tiles = {'on': False, 'n': 0}
        def tile(route):
            if not tiles['on']: return route.fulfill(status=503, body='')
            tiles['n'] += 1
            route.fulfill(status=200, body=PNG, headers={'content-type': 'image/png', 'cache-control': 'no-store', 'access-control-allow-origin': '*'})
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844}, service_workers='allow')
        ctx.route('https://img.test/**', fake_img); ctx.route('https://tile.openstreetmap.org/**', tile)
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + ot['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Sinir'); pg.fill('input[autocomplete=family-name]', 'Test')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000)
        pg.wait_for_function('() => navigator.serviceWorker && navigator.serviceWorker.controller', timeout=10000)
        pg.wait_for_timeout(1000)
        before = pg.evaluate("""async () => { const c = await caches.open('tr-tiles');
            for (let i = 0; i < 1505; i++) await c.put('https://tile.openstreetmap.org/30/' + i + '/0.png', new Response('x'));
            return (await c.keys()).length; }""")
        tiles['on'] = True
        pg.reload(); pg.wait_for_function("() => [...document.querySelectorAll('img.leaflet-tile')].some(i => i.complete && i.naturalWidth > 0)", timeout=10000)
        pg.wait_for_timeout(3000)
        after = pg.evaluate("""async () => { const c = await caches.open('tr-tiles'); const k = (await c.keys()).map(r => r.url);
            return [k.length, k.includes('https://tile.openstreetmap.org/30/0/0.png'), k.filter(u => !u.includes('/30/')).length]; }""")
        ok = before >= 1505 and 0 < tiles['n'] < 25 and after[0] <= 1500 and not after[1] and after[2] > 0
        if not ok: print('  6c: önce', before, 'yeni parça isteği', tiles['n'], 'sonra [sayı, en eski duruyor, gerçek parça]', after)
        ctx.close(); return ok
    safe('6c_parca_siniri_yeniden_baslamada', tile_cap_after_restart)

    # 7) Ortak tur albümü: rehber Albüm sekmesinden açar; turist "📷 Albüm" sekmesinde onay vermeden yükleyemez,
    #    onay kutusuyla tarayıcıda üretilmiş bir JPEG yükler, ızgarada (blob: adresiyle) görür, büyütür ve siler.
    #    Rehber albümü kapatınca turistin sekmesi kalkar.
    at_ = call('/api/tours', {'title': 'Albüm Turu', 'days': [{'title': '1. Gün', 'date': today, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
    def guide_opens_album():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.click('text=Albüm Turu'); pg.click('button.tab:has-text("Albüm")')
        pg.wait_for_selector('text=Ortak albüm açık', timeout=5000)
        pg.check('.album .toggle input'); pg.wait_for_selector('text=Turistler fotoğraf yükleyebilir', timeout=5000)
        ok = call(f"/api/tours/{at_['id']}", token=gt)['tour'].get('albumOpen') is True
        ctx.close(); return ok
    safe('7a_rehber_albumu_acar', guide_opens_album)
    if not results.get('7a_rehber_albumu_acar'): call(f"/api/tours/{at_['id']}", {'albumOpen': True}, gt, 'PUT')
    def tourist_album():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.on('dialog', lambda d: d.accept())
        pg.goto(B + '/?kod=' + at_['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Foto'); pg.fill('input[autocomplete=family-name]', 'Sever')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.click('button.tab:has-text("📷 Albüm")', timeout=10000)
        pg.wait_for_selector('.albumconsent', timeout=5000)
        # Tarayıcıda gerçek bir JPEG üret (tuval)
        jpg = base64.b64decode(pg.evaluate("""() => { const c = document.createElement('canvas'); c.width = 64; c.height = 48;
            const g = c.getContext('2d'); g.fillStyle = '#c0392b'; g.fillRect(0, 0, 64, 48); g.fillStyle = '#2980b9'; g.fillRect(16, 12, 32, 24);
            return c.toDataURL('image/jpeg', 0.9).split(',')[1]; }"""))
        f = {'name': 'deneme.jpg', 'mimeType': 'image/jpeg', 'buffer': jpg}
        pg.set_input_files('.album input[type=file]', files=[f])
        pg.wait_for_selector('text=Önce onay kutusunu işaretleyin.', timeout=5000)
        no_upload = len(call(f"/api/tours/{at_['id']}/photos", token=gt)['photos']) == 0
        pg.check('.albumconsent input')
        pg.set_input_files('.album input[type=file]', files=[f])
        pg.wait_for_function("() => { const i = document.querySelector('.albumthumb img'); return i && i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0; }", timeout=10000)
        mine = pg.locator('.albumthumb .albummine').count() == 1
        # Tur bugün bitiyor: zip düğmesi turiste ancak son günden SONRA (turun saat diliminde) görünür
        no_zip_yet = pg.locator('.album button:has-text("Albümü indir")').count() == 0
        consent_gone = pg.locator('.albumconsent').count() == 0
        listed = call(f"/api/tours/{at_['id']}/photos", token=gt)['photos']
        size_ok = len(listed) == 1 and listed[0]['w'] == 64 and listed[0]['h'] == 48 and listed[0]['byName'] == 'Foto Sever'
        pg.click('.albumthumb')
        pg.wait_for_function("() => { const i = document.querySelector('.albumov img'); return i && i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0; }", timeout=10000)
        pg.click('.albumov button:has-text("Fotoğrafı sil")')
        pg.wait_for_selector('.albumov', state='detached', timeout=5000)
        pg.wait_for_selector('text=Henüz fotoğraf yok.', timeout=5000)
        gone = len(call(f"/api/tours/{at_['id']}/photos", token=gt)['photos']) == 0
        # Rehber albümü kapatınca sekme kalkar ve turist Günüm'e döner
        call(f"/api/tours/{at_['id']}", {'albumOpen': False}, gt, 'PUT')
        pg.wait_for_selector('button.tab:has-text("📷 Albüm")', state='detached', timeout=10000)
        back = pg.locator('button.tab.active:has-text("Günüm")').count() == 1
        ok = no_upload and mine and no_zip_yet and consent_gone and size_ok and gone and back
        if not ok: print('  7b:', no_upload, mine, no_zip_yet, consent_gone, size_ok, listed, gone, back)
        ctx.close(); return ok
    safe('7b_turist_yukler_gorur_siler', tourist_album)

    # 7c) Biten turda (dün) turist zip düğmesini görür
    def tourist_zip_after_end():
        yday = day(-1)
        pt_ = call('/api/tours', {'title': 'Biten Albüm', 'days': [{'title': '1. Gün', 'date': yday, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
        call(f"/api/tours/{pt_['id']}", {'albumOpen': True}, gt, 'PUT')
        jpg = base64.b64decode('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==')
        call(f"/api/tours/{pt_['id']}/photos", {'image': 'data:image/jpeg;base64,' + base64.b64encode(jpg).decode()}, gt)
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + pt_['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Zip'); pg.fill('input[autocomplete=family-name]', 'Sever')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.click('button.tab:has-text("📷 Albüm")', timeout=10000)
        pg.wait_for_selector('.albumthumb', timeout=5000)
        ok = pg.locator('.album button:has-text("Albümü indir")').count() == 1
        ctx.close(); return ok
    safe('7c_biten_turda_turist_zip_gorur', tourist_zip_after_end)

    # 7d) Acente panelinde turun albüm bölümü: fotoğrafları görür, siler, albümü kapatır
    ag = call('/api/agencies/register', {'name': 'Albüm Acentesi', 'contactName': 'Y K', 'email': 'alb@x.com', 'password': 'agencypass1', 'phone': '1', 'tursabNo': 'T77', 'consent': True})
    call(f"/api/admin/agencies/{ag['agency']['id']}/decision", {'status': 'approved'}, at)
    agt = ag['token']
    agtour = call('/api/tours', {'title': 'Acente Albüm Turu', 'days': [{'title': '1. Gün', 'date': today, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, agt)['tour']
    call(f"/api/tours/{agtour['id']}", {'albumOpen': True}, agt, 'PUT')
    jpg1 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=='
    for _ in range(2): call(f"/api/tours/{agtour['id']}/photos", {'image': 'data:image/jpeg;base64,' + jpg1}, agt)
    def agency_album():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 1280, 'height': 900})
        pg = ctx.new_page()
        pg.on('dialog', lambda d: d.accept())
        pg.add_init_script(f"localStorage.setItem('tr-agency', JSON.stringify({{token:{json.dumps(agt)}}}))")
        pg.goto(B + '/#acente')
        pg.click('.chips.nav button:has-text("Turlar")', timeout=10000)
        pg.click('text=Acente Albüm Turu', timeout=10000)
        pg.wait_for_selector('.album h2:has-text("Albüm")', timeout=10000)
        pg.wait_for_function("() => [...document.querySelectorAll('.albumthumb img')].filter(i => i.src.startsWith('blob:') && i.complete && i.naturalWidth > 0).length === 2", timeout=10000)
        has_zip = pg.locator('.album button:has-text("Albümü indir")').count() == 1
        pg.click('.albumthumb >> nth=0')
        pg.click('.albumov button:has-text("Fotoğrafı sil")')
        pg.wait_for_function("() => document.querySelectorAll('.albumthumb').length === 1", timeout=5000)
        pg.uncheck('.album .toggle input')
        pg.wait_for_selector('text=Albüm kapalı', timeout=5000)
        st = call(f"/api/tours/{agtour['id']}", token=agt)['tour'].get('albumOpen')
        n = len(call(f"/api/tours/{agtour['id']}/photos", token=agt)['photos'])
        ok = has_zip and st is False and n == 1
        if not ok: print('  7d:', has_zip, st, n)
        ctx.close(); return ok
    safe('7d_acente_albumu_yonetir', agency_album)

    # 8) Hatıra kartı: son günü bugün olan turda görünür; canvas dolu, indirme .png; Almanca başlık
    mt = call('/api/tours', {'title': 'Hatıra Turu', 'days': [
        {'title': '1. Gün', 'date': today, 'location': {'name': 'Roma', 'country': 'İtalya', 'cc': 'IT', 'city': 'Roma'}, 'items': [{'type': 'activity', 'title': 'Kolezyum', 'time': '10:00'}]}]}, gt)['tour']
    call(f"/api/tours/{mt['id']}", {'languages': ['tr', 'de']}, gt, 'PUT')
    def memory_card(lang, locale):
        ctx = b.new_context(locale=locale, viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-lang', '{lang}')")
        pg.goto(B + '/?kod=' + mt['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Hat' + lang); pg.fill('input[autocomplete=family-name]', 'Ira')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl"), button.btn:has-text("Beitreten")')
        pg.wait_for_selector('.memcard canvas', timeout=10000)
        pg.wait_for_function("() => { const a = document.querySelector('.memcard a[download]'); return a && a.href.startsWith('blob:'); }", timeout=5000)
        big = pg.evaluate("document.querySelector('.memcard canvas').toDataURL().length") > 20000
        size = pg.evaluate("[document.querySelector('.memcard canvas').width, document.querySelector('.memcard canvas').height]") == [1080, 1350]
        dl = pg.evaluate("document.querySelector('.memcard a[download]').getAttribute('download')").endswith('.png')
        head = pg.inner_text('.memcard h2')
        ctx.close(); return big, size, dl, head
    def memory_tr():
        big, size, dl, head = memory_card('tr', 'tr-TR')
        if not (big and size and dl and 'Hatıra kartım' in head): print('  8a:', big, size, dl, head)
        return big and size and dl and 'Hatıra kartım' in head
    safe('8a_hatira_karti', memory_tr)
    def memory_de():
        big, size, dl, head = memory_card('de', 'de-DE')
        if not (big and dl and 'Erinnerung' in head): print('  8b:', big, dl, head)
        return big and dl and 'Erinnerung' in head
    safe('8b_hatira_karti_almanca', memory_de)
    # Son gün gelecekte ise kart yok
    def memory_hidden():
        tm = day(5)
        ft = call('/api/tours', {'title': 'Gelecek Tur', 'days': [{'title': '1. Gün', 'date': tm, 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + ft['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Geç'); pg.fill('input[autocomplete=family-name]', 'Ek')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000); pg.wait_for_timeout(800)
        n = pg.locator('.memcard').count()
        ctx.close(); return n == 0
    safe('8c_son_gun_gelmeden_kart_yok', memory_hidden)
    # 8d) Uzun başlık + 9 şehir + logo: sayaç kutusu alt bilgiyle çakışmaz, tuvalin dışına taşmaz
    def memory_layout():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + mt['code']); pg.wait_for_selector('.code-input')
        res = pg.evaluate("""async () => {
          const c = document.createElement('canvas'); c.width = 80; c.height = 80;
          const x = c.getContext('2d'); x.fillStyle = '#c00'; x.fillRect(0, 0, 80, 80);
          const logo = await createImageBitmap(c);
          const cities = ['İstanbul','Kapadokya','Pamukkale','Efes','Antalya','Çanakkale','Trabzon','Mardin','Gaziantep'];
          const days = cities.map((n, i) => ({ date: '2020-01-0' + (i + 1), location: { name: n, city: n + ' Merkez', country: 'Türkiye', cc: 'TR' }, items: [{ done: true }] }));
          const out = [];
          for (const title of ['Doğu Akdeniz ve Anadolu Büyük Kültür Turu Kapadokya Pamukkale Efes Antalya Mardin Gaziantep Trabzon Özel Seri', 'Kısa']) {
            const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
            out.push(drawMemoryCard(cv, { title, startDate: '2020-01-01', endDate: '2020-01-09', days, guideName: 'Ayşe Rehber', agencyName: 'Acente', brand: { color: '#1f3a68' } }, logo));
          }
          return out;
        }""")
        ok = all(r['flowEnd'] <= r['boxTop'] and r['boxBottom'] <= r['footerTop'] and r['footerTop'] < 1350 for r in res)
        if not ok: print('  8d:', res)
        ctx.close(); return ok
    safe('8d_uzun_icerik_yerlesimi', memory_layout)
    # 8e) Yeniden çizimde kart aynı kalır, yeni nesne adresi üretilmez
    def memory_reuse():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        pg.add_init_script("window.__urls = 0; const o = URL.createObjectURL; URL.createObjectURL = function (x) { window.__urls++; return o.call(URL, x); };")
        pg.goto(B + '/?kod=' + mt['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Yeni'); pg.fill('input[autocomplete=family-name]', 'Cizim')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.wait_for_function("() => { const a = document.querySelector('.memcard a[download]'); return a && a.href.startsWith('blob:'); }", timeout=10000)
        pg.evaluate("document.querySelector('.memcard').__mark = 1")
        before = pg.evaluate('window.__urls')
        for _ in range(2):
            pg.click('button.tab:has-text("Program")'); pg.wait_for_timeout(300)
            pg.click('button.tab:has-text("Günüm")'); pg.wait_for_timeout(500)
        same = pg.evaluate("document.querySelector('.memcard') && document.querySelector('.memcard').__mark === 1")
        after = pg.evaluate('window.__urls')
        ok = same and before == after == 1
        if not ok: print('  8e:', same, before, after)
        ctx.close(); return ok
    safe('8e_yeniden_cizimde_kart_ayni', memory_reuse)
    def join_mt(ctx, first):
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + mt['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', first); pg.fill('input[autocomplete=family-name]', 'Kart')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.wait_for_selector('button.tab:has-text("Günüm")', timeout=10000)
        return pg
    # 8f) iOS 15: ctx.roundRect yok → kart yine çizilir ve indirilebilir
    def memory_no_roundrect():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        ctx.add_init_script("delete CanvasRenderingContext2D.prototype.roundRect;")
        pg = join_mt(ctx, 'Eski')
        ok = True
        try: pg.wait_for_function("() => { const a = document.querySelector('.memcard a[download]'); return a && a.href.startsWith('blob:'); }", timeout=8000)
        except Exception: ok = False
        big = ok and pg.evaluate("document.querySelector('.memcard canvas').toDataURL().length") > 20000
        if not big: print('  8f:', ok)
        ctx.close(); return big
    safe('8f_roundrect_yoksa_kart_cizilir', memory_no_roundrect)
    # 8g) Çizim hata verirse boş kart bırakılmaz: kart gizlenir
    def memory_draw_fails():
        ctx = b.new_context(locale='tr-TR', viewport={'width': 390, 'height': 844})
        ctx.add_init_script("CanvasRenderingContext2D.prototype.fillText = function () { throw new Error('çizim hatası'); };")
        pg = join_mt(ctx, 'Hata')
        ok = True
        try: pg.wait_for_function("() => { const c = document.querySelector('.memcard'); return !c || !c.offsetParent; }", timeout=6000)
        except Exception: ok = False
        if not ok: print('  8g: kart görünür kaldı')
        ctx.close(); return ok
    safe('8g_cizim_hatasinda_kart_gizlenir', memory_draw_fails)

    # 9) iPhone uygulaması: config.js native:true (Capacitor gibi), API aynı sunucu
    NATIVE_CFG = f"window.TR_CONFIG = {{ apiBase: '{B}', native: true }};"
    def native_ctx(locale='tr-TR', init=None, **kw):
        ctx = b.new_context(locale=locale, viewport={'width': 390, 'height': 844}, **kw)
        ctx.route('**/config.js', lambda r: r.fulfill(status=200, body=NATIVE_CFG, headers={'content-type': 'application/javascript'}))
        if init: ctx.add_init_script(init)
        return ctx
    def native_zip():
        pz = call('/api/tours', {'title': 'Uygulama Albüm', 'days': [{'title': '1. Gün', 'date': day(-1), 'items': [{'type': 'activity', 'title': 'Müze', 'time': '10:00'}]}]}, gt)['tour']
        call(f"/api/tours/{pz['id']}", {'albumOpen': True}, gt, 'PUT')
        call(f"/api/tours/{pz['id']}/photos", {'image': 'data:image/jpeg;base64,' + jpg1}, gt)
        ctx = native_ctx(init="window.__opened = []; window.open = (u, t) => { window.__opened.push([String(u), t]); return null; };"
                              "window.__blobA = 0; const _c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.href.startsWith('blob:')) window.__blobA++; return _c.call(this); };")
        pg = ctx.new_page()
        pg.goto(B + '/?kod=' + pz['code']); pg.wait_for_selector('.code-input')
        pg.fill('input[autocomplete=given-name]', 'Uyg'); pg.fill('input[autocomplete=family-name]', 'Zip')
        pg.check('.consent input'); pg.click('button.btn:has-text("Katıl")')
        pg.click('button.tab:has-text("📷 Albüm")', timeout=10000)
        pg.wait_for_selector('.albumthumb', timeout=5000)
        pg.click('.album button:has-text("Albümü indir")')
        pg.wait_for_function('() => window.__opened.length === 1', timeout=5000)
        u, tgt = pg.evaluate('window.__opened[0]')
        url_ok = bool(__import__('re').match(rf"^{B}/api/tours/{pz['id']}/photos\.zip\?dl=[A-Za-z0-9_-]{{20,}}$", u))
        with urllib.request.urlopen(u) as r: body = r.read()  # sistem tarayıcısı: başlık yok
        again = None
        try: urllib.request.urlopen(u)
        except urllib.error.HTTPError as e: again = e.code
        ok = url_ok and tgt == '_blank' and body[:4] == b'PK\x03\x04' and again == 401 and pg.evaluate('window.__blobA') == 0
        if not ok: print('  9a:', u, tgt, body[:4], again, pg.evaluate('window.__blobA'))
        ctx.close(); return ok
    safe('9a_uygulamada_zip_sistem_tarayicisinda', native_zip)
    def native_card_share():
        ctx = native_ctx(init="navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = d; };")
        pg = join_mt(ctx, 'Pay')
        pg.wait_for_selector('.memcard button:has-text("Paylaş")', state='visible', timeout=8000)
        ok = pg.locator('.memcard a[download]:visible').count() == 0 and pg.locator('.memcard button:has-text("İndir"):visible').count() == 0
        if not ok: print('  9b: İndir görünür')
        ctx.close(); return ok
    safe('9b_uygulamada_paylas_varsa_indir_yok', native_card_share)
    def native_card_longpress():
        ctx = native_ctx(init="Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true }); Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true });")
        pg = join_mt(ctx, 'Bas')
        ok = True
        try: pg.wait_for_function("() => { const i = document.querySelector('.memcard img.memimg'); return i && i.offsetParent && i.complete && i.naturalWidth === 1080; }", timeout=8000)
        except Exception: ok = False
        txt = pg.inner_text('.memcard')
        ok = ok and 'Kaydetmek için görsele basılı tutun.' in txt and pg.locator('.memcard a[download]:visible').count() == 0 and pg.locator('.memcard canvas:visible').count() == 0
        if not ok: print('  9c:', ok, txt)
        ctx.close(); return ok
    safe('9c_uygulamada_paylasim_yoksa_basili_tut_gorseli', native_card_longpress)
    def native_print():
        ctx = native_ctx(init="window.__wopen = 0; const _o = window.open; window.open = function (...a) { window.__wopen++; return _o.apply(window, a); };"
                              "navigator.share = async (d) => { window.__shared = d; };")
        pg = ctx.new_page()
        pg.add_init_script(f"localStorage.setItem('tr-session', JSON.stringify({{role:'guide', token:{json.dumps(gt)}, name:'Ayşe Rehber'}}))")
        pg.goto(B + '/'); pg.click('text=Liste Turu'); pg.click('button.tab:has-text("Kişiler")')
        pg.click('summary:has-text("Yazdır")'); pg.click('button[data-print]:has-text("Oda listesi")')
        pg.wait_for_selector('.printov .printdoc table', timeout=5000)
        no_print = pg.locator('.printov button:has-text("Yazdır")').count() == 0
        hint = pg.locator('.printov .printhint').count() == 1
        pg.click('.printov button:has-text("Paylaş")')
        pg.wait_for_function('() => window.__shared', timeout=3000)
        shared = pg.evaluate('window.__shared.text') or ''
        pg.click('.printov button:has-text("Kapat")')
        ok = no_print and hint and 'Ali Yılmaz' in shared and 'Oda 101' in shared and pg.locator('.printov').count() == 0 and pg.evaluate('window.__wopen') == 0
        if not ok: print('  9d:', no_print, hint, shared[:200], pg.evaluate('window.__wopen'))
        ctx.close(); return ok
    safe('9d_uygulamada_yazdir_yerine_paylas', native_print)
    b.close()
srv.kill()
print(json.dumps(results, ensure_ascii=False, indent=1))
for e in errors: print('  ', e)
sys.exit(0 if all(results.values()) else 1)
