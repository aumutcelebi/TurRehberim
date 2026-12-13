// Web arayüzünü telefon uygulamasının içine konacak "www" klasörüne hazırlar
// ve iOS projesinin izin metinlerini (mikrofon, konum, arka planda ses) yazar.
// Kullanım:  node scripts/hazirla.js [https://sunucu-adresi]
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, '..', 'server', 'public');
const WWW = path.join(ROOT, 'www');
const ADDR_FILE = path.join(ROOT, 'sunucu-adresi.txt');

const AD_MARKER = '// TurRehberim: arka planda ses';

/** Capacitor AppDelegate.swift'ine ekran kilitliyken ses için AVAudioSession ayarını ekler (tekrar çalıştırmada değişmez).
 *  Beklenen biçimde değilse dosyaya dokunmaz (Xcode derlemesi bozulmasın) ve Türkçe uyarı döndürür. */
function patchAppDelegate(src) {
  if (src.includes(AD_MARKER)) return { out: src, changed: false };
  const re = /func application\(\s*_ application: UIApplication,\s*didFinishLaunchingWithOptions[^{]*\{[ \t]*\n/;
  const m = re.exec(src);
  if (!m) return { out: src, changed: false, warning: 'AppDelegate.swift beklenen biçimde değil (didFinishLaunchingWithOptions bulunamadı); arka planda ses ayarı eklenmedi.' };
  const add = `        ${AD_MARKER}\n        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)\n        try? AVAudioSession.sharedInstance().setActive(true)\n`;
  let out = src.slice(0, m.index + m[0].length) + add + src.slice(m.index + m[0].length);
  if (!/^\s*import\s+AVFoundation\b/m.test(out)) {
    out = /^import UIKit[ \t]*\r?\n/m.test(out) ? out.replace(/^(import UIKit[ \t]*\r?\n)/m, '$1import AVFoundation\n') : 'import AVFoundation\n' + out;
  }
  return { out, changed: true };
}

function main() {
  // ---- 1) Sunucu adresi ----
  let api = (process.argv[2] || '').trim();
  if (!api && fs.existsSync(ADDR_FILE)) api = fs.readFileSync(ADDR_FILE, 'utf8').trim();
  api = api.replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(api)) {
    console.error('\n  Sunucu adresi gerekli ve https:// ile başlamalı.\n  Örnek:  node scripts/hazirla.js https://app.alanadiniz.com\n');
    process.exit(1);
  }
  // Geçici tünel adresleri (her açılışta değişir) kaydedilmez; yalnızca sabit alan adı hatırlanır
  if (/\.trycloudflare\.com$/i.test(api)) fs.rmSync(ADDR_FILE, { force: true });
  else fs.writeFileSync(ADDR_FILE, api + '\n');

  // ---- 2) Web dosyalarını kopyala ----
  fs.rmSync(WWW, { recursive: true, force: true });
  fs.cpSync(PUBLIC, WWW, { recursive: true });
  // Uygulamada gerekmeyenler: tarayıcı önbellek betiği ve "ana ekrana ekle" tanımı
  for (const f of ['sw.js', 'manifest.webmanifest']) fs.rmSync(path.join(WWW, f), { force: true });
  // Canlı ses kütüphanesi web'de sunucudan gelir; uygulamada pakete girer
  const lkCandidates = [
    path.join(ROOT, '..', 'server', 'node_modules', 'livekit-client', 'dist', 'livekit-client.umd.js'),
    path.join(ROOT, 'node_modules', 'livekit-client', 'dist', 'livekit-client.umd.js'),
  ];
  const lk = lkCandidates.find((f) => fs.existsSync(f));
  if (!lk) { console.error('\n  livekit-client bulunamadı. Önce sunucuyu bir kez çalıştırın (baslat.command) ya da server klasöründe "npm install" yapın.\n'); process.exit(1); }
  fs.mkdirSync(path.join(WWW, 'vendor'), { recursive: true });
  fs.copyFileSync(lk, path.join(WWW, 'vendor', 'livekit-client.js'));
  fs.writeFileSync(path.join(WWW, 'config.js'), `// hazirla.js tarafından yazıldı\nwindow.TR_CONFIG = { apiBase: ${JSON.stringify(api)}, native: true };\n`);
  // Uygulama içi sayfa yalnızca kendi dosyalarını ve sunucuyu kullanabilsin
  const html = path.join(WWW, 'index.html');
  const csp = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'`;
  const page = fs.readFileSync(html, 'utf8')
    .replace(/<meta charset="utf-8"\s*\/?>/i, (m) => `${m}\n  <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    .replace(/\s*<link rel="manifest"[^>]*>/, '');
  if (!page.includes('Content-Security-Policy')) { console.error('\n  index.html içine güvenlik kuralı (CSP) eklenemedi: <meta charset="utf-8"> satırı bulunamadı.\n'); process.exit(1); }
  fs.writeFileSync(html, page);
  console.log(`  ✓ www hazır (${fs.readdirSync(WWW).length} öğe) — sunucu: ${api}`);

  // ---- 3) iOS izin metinleri (proje oluşturulduysa) ----
  const plist = path.join(ROOT, 'ios', 'App', 'App', 'Info.plist');
  if (fs.existsSync(plist)) {
    let x = fs.readFileSync(plist, 'utf8');
    const entries = {
      NSMicrophoneUsageDescription: '<string>Rehberler, anlatımlarını gruptaki turistlere canlı aktarmak için mikrofonu kullanır.</string>',
      NSLocationWhenInUseUsageDescription: '<string>Konumunuz; çevrenizdeki tarihi yerleri göstermek, rehberinizin ya da buluşma noktasının yol tarifini vermek ve isterseniz kaybolduğunuzda rehberinize iletmek için kullanılır.</string>',
      NSCameraUsageDescription: '<string>Tur albümüne fotoğraf çekip yükleyebilmeniz ve rehber başvurusunda çalışma kartınızın (kokart) fotoğrafını çekebilmeniz için kamera kullanılır.</string>',
      NSPhotoLibraryUsageDescription: '<string>Tur albümüne fotoğraf seçip yükleyebilmeniz ve rehber başvurusunda çalışma kartınızın (kokart) fotoğrafını seçebilmeniz için fotoğraflarınıza erişilir.</string>',
      // Ekran kilitliyken de rehberin sesi kesilmesin
      UIBackgroundModes: '<array>\n\t\t<string>audio</string>\n\t</array>',
      ITSAppUsesNonExemptEncryption: '<false/>',
    };
    let added = 0;
    // Arka plan modları başka bir özellik için zaten tanımlıysa "audio" eksikse eklenir
    if (x.includes('<key>UIBackgroundModes</key>') && !/<key>UIBackgroundModes<\/key>\s*<array>[\s\S]*?<string>audio<\/string>[\s\S]*?<\/array>/.test(x)) {
      x = x.replace(/(<key>UIBackgroundModes<\/key>\s*<array>)/, '$1\n\t\t<string>audio</string>');
      added++;
    }
    // Metni değişen izinler: eski sürümün yazdığı metin yenisiyle değiştirilir (ör. kamera/fotoğraf artık albüm için de)
    for (const k of ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription']) {
      const re = new RegExp(`(<key>${k}</key>\\s*)<string>[^<]*</string>`);
      const m = x.match(re);
      if (m && !m[0].includes(entries[k])) { x = x.replace(re, (_, pre) => pre + entries[k]); added++; }
    }
    for (const [k, v] of Object.entries(entries)) {
      if (x.includes(`<key>${k}</key>`)) continue;
      const i = x.lastIndexOf('</dict>');
      x = x.slice(0, i) + `\t<key>${k}</key>\n\t${v}\n` + x.slice(i);
      added++;
    }
    if (added) fs.writeFileSync(plist, x);
    // Uygulama simgesi (1024×1024, saydamsız)
    const icon = path.join(ROOT, 'varliklar', 'AppIcon-1024.png');
    const iconDir = path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset');
    if (fs.existsSync(icon) && fs.existsSync(iconDir)) fs.copyFileSync(icon, path.join(iconDir, 'AppIcon-512@2x.png'));
    console.log(`  ✓ iOS izin metinleri ${added ? `yazıldı (${added} yeni)` : 'zaten yerinde'}`);
  }

  // ---- 4) AppDelegate: ekran kilitliyken ses (AVAudioSession) ----
  const delegate = path.join(ROOT, 'ios', 'App', 'App', 'AppDelegate.swift');
  if (fs.existsSync(delegate)) {
    const r = patchAppDelegate(fs.readFileSync(delegate, 'utf8'));
    if (r.changed) { fs.writeFileSync(delegate, r.out); console.log('  ✓ AppDelegate.swift: arka planda ses ayarı eklendi'); }
    else if (r.warning) console.warn('  ! ' + r.warning);
    else console.log('  ✓ AppDelegate.swift: arka planda ses ayarı zaten yerinde');
  }
}

module.exports = { patchAppDelegate };
if (require.main === module) main();
