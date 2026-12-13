# Tur Rehberim — iPhone uygulaması (App Store yolu)

Bu klasör, web'de çalışan Tur Rehberim'i **gerçek bir iPhone uygulaması** olarak paketler.
Arayüz aynıdır; uygulama, web sürümünün dosyalarını içine alır ve sunucuya internetten bağlanır.
Kullanılan araç: **Capacitor 8** (Apple'ın Xcode'u ile birlikte çalışır).

> **Durum:** Uygulama Xcode'da açıldı ve simülatörde çalıştırıldı. Gerçek iPhone'da henüz denenmedi.
> Ekran kilitliyken dinleme ve rehberin mikrofonu ancak gerçek cihazda doğrulanabilir.

## Sırayla yapılacaklar

| # | Adım | Durum |
|---|------|-------|
| 1 | Xcode'u kur (App Store → "Xcode"). 40-50 GB boş alan gerekir | ✅ Yapıldı |
| 2 | `ios-hazirla.command` → Xcode → simülatörde dene | ✅ Açıldı; sunucu bağlantısı düzeltildi |
| 3 | Kendi iPhone'unda dene (kablo + ücretsiz Apple hesabı; uygulama 7 gün çalışır) — ayrıntı aşağıda | Bekliyor |
| 4 | **Sabit sunucu adresi** (alan adı + bulut sunucusu, `SUNUCU.md`). Mağazadaki uygulama geçici tünelle çalışamaz | Bekliyor |
| 5 | Apple Developer Program üyeliği (yıllık 99 ABD doları). Onayı günler sürebilir, erken başlat | Bekliyor |
| 6 | Uygulama kimliği (Bundle ID) — alan adı belli olunca `capacitor.config.json` içindeki `com.turrehberim.app` değişecek | Bekliyor |
| 7 | TestFlight ile deneme sürümü (kendin ve birkaç rehber) | Bekliyor |
| 8 | Mağaza sayfası: ekran görüntüleri, açıklama, gizlilik bilgileri, incelemeci için deneme hesabı | Bekliyor |
| 9 | Apple incelemesine gönder | Bekliyor |

## Her denemede
1. Ana klasördeki `baslat.command`'ı aç ve **pencereyi açık tut**. "🌍 Telefonlar için adres: https://…" satırını bekle.
2. Xcode'da ▶'ye bas.
3. Uygulama "Sunucuya ulaşılamadı" derse: Terminal'deki yeni `https://….trycloudflare.com` adresini kopyala,
   uygulamadaki kutuya yapıştır (simülatörde kutuya tıklayıp **⌘V**) → **Kaydet ve bağlan**.
   Bağlantı çalışırken kutu açılış ekranının altında küçük **⚙️ Sunucu adresi** bağlantısıdır.
4. `ios-hazirla.command`'ı yeniden çalıştırmak yalnızca **kod güncellendiğinde** gerekir (yeni dosyalar uygulamanın içine girer). Sürüm 0.11 güncellemesinden sonra bunu **bir kez** çalıştırın (artık `AppDelegate.swift` dosyasına arka planda ses yamasını da uygular), ardından Xcode'da ▶'ye basın.

Simülatörde konum: Simülatör menüsü → **Features → Location** → bir konum seç.

## `ios-hazirla.command` ilk açılışta
- macOS "tanınmayan geliştirici" ya da "açılamadı" derse: **Sistem Ayarları → Gizlilik ve Güvenlik** → sayfanın altında
  "ios-hazirla.command engellendi" yanında **Yine de Aç**. (Eski macOS sürümlerinde: dosyaya sağ tık → Aç.)
- "Xcode kurulu ama ayarlı değil" derse pencerede yazan `sudo xcode-select …` satırını Terminal'e yapıştır.

## 3. adım: kendi iPhone'unda deneme
1. iPhone'u kabloyla Mac'e bağla, telefonda "Bu bilgisayara güven" de.
2. iPhone'da **Ayarlar → Gizlilik ve Güvenlik → Geliştirici Modu**'nu aç; telefon yeniden başlar, açılınca onayla.
3. Xcode'da soldaki **App** projesine tıkla → **Signing & Capabilities** → **Team** kısmından Apple hesabını seç
   (yoksa "Add an Account…" ile ekle; ücretsiz hesap yeter).
4. Üstteki cihaz listesinden kendi iPhone'unu seç → ▶.
5. İlk açılışta iPhone "güvenilmeyen geliştirici" derse: **Ayarlar → Genel → VPN ve Cihaz Yönetimi** → hesabına dokun → **Güven**.
6. Mutlaka dene: rehber olarak yayın başlat → **ekranı kilitle** → konuşmaya devam et (ikinci telefonda turist olarak dinle).
   Sonra tersini: turist olarak dinlerken ekranı kilitle. Sonucu bana yaz.

## Uygulamada web'den farklı olanlar
- **Ekran kilitliyken ses (dinleme):** "arka planda ses" izni tanımlı; `hazirla.js` ayrıca `AppDelegate.swift` dosyasına
  ses oturumunu (AVAudioSession, `.playback`) ekler ve uygulama kilit ekranında "Canlı anlatım" kartını (duraklat/oynat) gösterir.
  Bu **kendi iPhone'unuzda denenmeden** çalıştığı varsayılmamalı. Deneme adımları:
  1. Mac'te `ios-hazirla.command` dosyasını çalıştırın (AppDelegate yaması da uygulanır; Türkçe bir uyarı çıkarsa Claude'a bildirin).
  2. iPhone'u kabloyla bağlayıp Xcode'dan telefona kurun (Run).
  3. Başka bir cihazdan rehber olarak yayını başlatın; telefondaki uygulamada turu açıp **Dinlemeye Başla**'ya basın.
  4. Telefonu kilitleyin ve **2 dakika** bekleyin.
  5. Ses devam ediyor mu, kilit ekranında **"Canlı anlatım"** (rehber adı ve tur adıyla) görünüyor mu kontrol edin.
  6. Telefon hâlâ kilitliyken kilit ekranındaki "Canlı anlatım" kartında **duraklat**'a basın, yaklaşık 30 saniye bekleyin, sonra **oynat**'a basın.
     Anlatımın geri gelip gelmediğine bakın. Ne olursa olsun Claude'a yazın; geri gelmezse bu, sonraki adım için gereken bir bilgidir, sizin hatanız değildir.
  7. Ses kesilirse Claude'a haber verin: bu durumda daha büyük yerel (native) ses planı gerekir. O zamana kadar mağaza başvurusunda
     bu izin beyan edilmemeli (Apple, beyan edilip çalışmayan arka plan özelliğini reddedebilir).
  Rehber tarafında (yayın yapan telefon) kilitli ekranda yayının kesilmesi hâlâ muhtemeldir; yayın yapılırken ekranı açık tutun.
- **İzin metinleri** (mikrofon, konum, kamera/fotoğraf) Türkçe olarak hazır; `scripts/hazirla.js` içinde.
- **Hesap silme:** Apple'ın zorunlu tuttuğu "hesabımı sil" seçenekleri uygulamada var (rehber, pasaport hesabı, turist verisi).
- **Acente paneli** uygulamada gösterilmez; acenteler web'den (`/#acente`) kullanır.
- **Sunucu adresi kutusu** yalnızca deneme (tünel) sürümünde görünür; sabit alan adıyla hazırlanan sürümde gizlenir.
- **Albüm:** fotoğraf seçme/çekme izin metinleri hazır. Zip indirme uygulamada sistem tarayıcısında, 5 dakika geçerli tek kullanımlık bağlantıyla açılır.
- **Hatıra kartı ve listeler:** uygulamada "İndir"/"Yazdır" yerine Paylaş menüsü (ya da görsele basılı tutup kaydetme) kullanılır.
- **Bildirimler (push)** henüz yok; sonraki aşama.

## Apple incelemesinde dikkat edilecekler
- Apple, "yalnızca bir web sitesini saran" uygulamaları reddedebilir (kural 4.2). Lehimize olanlar: canlı sesli anlatım,
  mikrofon/konum kullanımı, çevrimdışı açılan arayüz. Çalışan arka planda dinleme ve bildirimler bunu güçlendirir.
- Rehber girişi onaya bağlı: incelemeciye **hazır, onaylı bir deneme rehber hesabı** ve bir tur kodu verilmeli.
- Gizlilik politikası adresi zorunlu: `kvkk.html` tamamlanıp (şirket bilgileri, saklama süreleri) sabit adreste yayınlanmalı;
  turistler için İngilizce sürümü de gerekli.
- Proje iPhone ve iPad'i hedefliyor; iPad ekran görüntüsü hazırlamak istemiyorsak Xcode'da yalnızca iPhone seçilmeli.
- App Store'a yükleme için güncel Xcode gerekir.

## Dosyalar
- `ios-hazirla.command` — her şeyi sırayla yapan başlatıcı (Mac).
- `scripts/hazirla.js` — web dosyalarını `www/` klasörüne kopyalar, sunucu adresini ve iOS izinlerini yazar.
  Geçici tünel adreslerini kaydetmez; sabit alan adı `sunucu-adresi.txt` dosyasında hatırlanır.
- `capacitor.config.json` — uygulama adı ve kimliği.
- `varliklar/AppIcon-1024.png` — uygulama simgesi.
- `www/`, `ios/`, `node_modules/` — otomatik oluşur; elle düzenlenmez.

Android (Google Play) için aynı proje kullanılacak; iOS oturduktan sonra eklenecek.
