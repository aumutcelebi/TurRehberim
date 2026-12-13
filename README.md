# 🧭 Tur Rehberim

Rehberler, turistler ve acenteler için tur uygulaması: tur programı, hava durumu, çevredeki tarihi yerler,
rehberin kulaklığından turistlerin kulaklığına **canlı anlatım**, yoklama, kayıp bildirimi, acente paneli ve yapay zekâ asistanı.

> **Klasörün yeri önemli:** `TurRehberim` klasörünü iCloud ile eşitlenen **Masaüstü** ya da **Belgeler** içinde tutmayın.
> macOS "depolama alanını optimize et" açıkken dosyaları Mac'ten kaldırabiliyor ve sunucu açılmıyor.
> Ana klasörünüzde (`~/TurRehberim`) durması yeterli.

## ⚡ Hemen dene (Mac)
1. **`baslat.command`** dosyasına çift tıklayın. Gerekirse Node.js'i, sunucu paketlerini ve Cloudflare tünel aracını kendisi kurar
   (bilgisayara değil, bu klasördeki `.araclar/` içine).
2. Pencerede **"Sunucu çalışıyor"** ve **"🌍 Telefonlar için adres: https://….trycloudflare.com"** satırlarını bekleyin.
   Sunucu açılamazsa pencere nedenini Türkçe yazar ve son kayıtları gösterir (`.araclar/sunucu.log`).
3. Tarayıcıda `http://localhost:4000/#kurulum` → LiveKit bilgileri (canlı ses) ve isterseniz OpenAI anahtarı (yapay zekâ).
4. **Rehber Girişi** → kayıt ol → `http://localhost:4000/#yonetim`'den kendinizi onaylayın → tur oluştur → QR kodu telefonla okutun.
5. Rehber ekranında **Yayını Başlat** → telefondan kulaklıkla dinleyin.

Tünel adresi her açılışta değişir ve yalnızca pencere açıkken çalışır. Kalıcı adres için bulut sunucusu: `SUNUCU.md`.
iPhone uygulaması: `uygulama/OKUBENI.md`.

| Adres | Ne |
|---|---|
| `http://localhost:4000` | Uygulama (rehber, turist) |
| `/#yonetim` | Yönetim paneli: rehber ve acente başvuruları, puanlar, şifre sıfırlama bağlantısı, yedek |
| `/#acente` | Acente paneli (Tur Rehberim Business) |
| `/#kurulum` | LiveKit ve yapay zekâ ayarları (yalnızca bu bilgisayardan) |

## 🆕 Sürüm 0.2 (15.11.2026)
- **Rehber başvurusu + kokart doğrulaması:** rehber kayıt olurken telefon, kokart/çalışma kartı no, belge türü, oda, diller ve kokart fotoğrafı gönderir. Onaylanana kadar tur oluşturamaz.
- **Yönetim paneli:** `http://localhost:4000/#yonetim` — ilk açılışta (yalnızca bu bilgisayardan) yönetici şifresi belirlenir. Başvurular burada onaylanır / reddedilir.
- **İki program akışı:** "Program" = tüm günler ve önemli saatler (uçuş, yolculuk, konaklama…); "Bugün" = içinde bulunulan günün ayrıntılı akışı.
- **Bitti işareti + yorumlar:** rehber aktiviteyi tamamlandı işaretler; katılımcılar puan ve yorum bırakır. Yorumlar aynı rehberin sonraki turlarında aynı adlı aktivitede de görünür.
- **Katılımcılar:** ad + soyad zorunlu, aktif / aktif değil göstergesi, yayını kimin dinlediği, elle katılımcı ekleme.
- **Tema:** lacivert & beyaz.
- **(0.3) Genel tur puanı:** turun son günü katılımcılara 1–5 yıldızlık genel değerlendirme açılır. Yönetim panelinde her rehberin ortalaması, tur tur puanlar ve yorumlar görünür.
- **(0.3) Hazır hava durumu:** rehber her gün için konumu önceden seçer; sunucu bu konumların havasını saklar ve arka planda yeniler (en fazla ~30 dk eski). Turist girdiğinde veri hazırdır.
- **(0.4 — Paket A) Günüm ekranı:** turist tek ekranda günün özeti, hava, duyurular, sıradaki aktivite, buluşma noktası, rehber konumu ve günün programını görür.
- **(0.4) Rehber konumu ve buluşma noktası:** rehber izin verince canlı konumu haritada görünür; buluşma noktasına yol tarifi, yaklaşık yürüyüş süresi, "Rehberi ara".
- **(0.4) Grup yoklaması:** rehber tek tuşla başlatır, turist "Hazırım" der; eksikler anında görünür, elle işaretleme de var.
- **(0.4) Grubumu kaybettim + acil durum:** rehbere uyarı, turistin izniyle konumu; otel / rehber / acil numaralar internetsiz de açılır.
- **(0.4) Duyurular, turu kopyalama, dijital seyahat pasaportu (gezgin hesabı), otomatik yeniden bağlanma ve bağlantı kalitesi göstergesi.**
- **(0.5 — Paket C) Tur Rehberim Business:** acente paneli `http://localhost:4000/#acente`. Acente başvurusu (TÜRSAB belge no) yönetim panelinden onaylanır. Modüller: Özet, Turlar (aktif / gelecek / geçmiş), Rehberler (e-postayla davet, görevlendirme, puanlar), Müşteriler (iletişim, özel talepler, CSV), Ekstra Turlar (rezervasyon, tahsilat), Finans (gelir / gider, tur bazında net, CSV), Memnuniyet (rehber, otel, restoran), Raporlar (tur bazlı analiz, CSV), Kurumsal Kimlik (logo, renk, para birimi).
- **(0.5) Ekstra tur satışı:** rehber ya da acente ekler; turist "Günüm" ekranından yer ayırtır; ödeme elden alınır ve "Ödendi" işaretlenir.
- **(0.6 — Temel) Kişisel kod:** turiste ilk girişte 4 haneli kod verilir; aynı ad soyadla başka cihazdan girişte sorulur. Rehber kodu "Kişiler" sekmesinde görür ve yenileyebilir. Hatalı tur kodu ve kişisel kod denemeleri sınırlıdır.
- **(0.6) KVKK onayı:** başvuru, katılım ve hesap açma ekranlarında onay kutusu; taslak metin `server/public/kvkk.html` (sarı alanlar doldurulmalı, hukukçu görmeli).
- **(0.6) Yedek ve şifre sıfırlama:** veri dosyası 6 saatte bir `server/data/backups` içine yedeklenir. Yönetim paneli → "Şifre ve yedek": tek kullanımlık sıfırlama bağlantısı üretme.
- **(0.6) Sunucu paketi:** `server/Dockerfile` ve `SUNUCU.md` (henüz gerçek sunucuda denenmedi).
- **(0.7 — Turist)** İngilizce arayüz (turist ekranları; sözlük `server/public/i18n.js`), rehbere yazılı soru, ana ekrana ekleme, günün haritası, anonim yorum, turun saat dilimine göre "bugün".
- **(0.7 — Rehber)** Toplu katılımcı ekleme (liste yapıştır), programı kaydırma, katılımcı notları (oda, grup, not) ve gruba göre yoklama, yardımcı rehber, duyuru okundu bilgisi, tur yorumları (isimsiz), güncel / geçmiş tur filtresi.
- **(0.7 — Acente)** Canlı operasyon ekranı, çalışan hesapları (Operasyon / Muhasebe), rehber takvimi ve çakışma uyarısı, tedarikçi listesi, kişi başı fiyat ve tahsilat takibi, tarih aralıklı rapor ve önceki dönem karşılaştırması.
- **(0.8 — Paket B, ilk bölüm) Yapay zekâ (OpenAI):** turist için seyahat asistanı ("Günüm" → Asistana sor) ve rehber/acente için PDF'den tur taslağı. Anahtar `http://localhost:4000/#kurulum` → "Yapay zekâ ayarı"ndan girilir (sunucuda `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_PDF`). Kod: `server/src/ai.js`. Gerçek OpenAI hesabıyla henüz denenmedi.
- Not: `mobile/` (Expo) klasörü henüz bu sürüme güncellenmedi; çalışan sürüm web sürümüdür.

## 🛡️ Sürüm 0.9 (17.11.2026) — sağlamlaştırma, güvenlik, testler, iPhone uygulaması hazırlığı

**Güvenlik düzeltmeleri**
- Yardımcı rehber, turu düzenleyince turun asıl rehberi oluyordu; rehber, acentenin turunu acenteden koparıp silebiliyordu. İkisi de kapatıldı.
- Rehber, gezgin ve acente girişlerinde şifre deneme sınırı yoktu; eklendi (e-posta başına 10, adres başına 40 hatalı deneme / 15 dk). Hesap açmada adres başına saatlik sınır.
- Şifre değişince / sıfırlanınca eski oturumlar artık geçersiz oluyor.
- Deneme sınırları sahte `x-forwarded-for` başlığıyla aşılabiliyordu; adres artık yalnızca gerçek vekilden gelen başlıktan okunuyor.
- Veri dosyası bozuk okunursa boş veriyle üzerine yazılıyordu (veri kaybı riski). Artık bozuk dosya kenara alınıp en yeni yedekten devam ediliyor; yedek yoksa sunucu veriyi ezmeden duruyor.
- Güvenlik başlıkları (CSP, nosniff, frame engeli, HSTS), kişisel veri içeren yanıtlarda `no-store`.
- İstek gövdesi 13 MB yerine varsayılan 200 KB; yalnızca kokart, logo ve PDF uçlarında büyük.
- Beklenmeyen hatalarda iç ayrıntı dışarı verilmiyor; yanlış biçimli istek tur programını silemiyor.
- Turist tur verisinde fiyatı ve başkalarının yoklama yanıtlarını, rehber acentenin satış fiyatını, operasyon çalışanı tahsilatları göremiyor.
- Rehbersiz acente turlarında başka acentelerin yorumları görünebiliyordu; kapatıldı.
- Yeni şifreler en az 8 karakter (eski hesaplar etkilenmez). CSV dışa aktarımında formül enjeksiyonu engeli.

**Yeni:** hesap ve veri silme — rehber hesabı, pasaport hesabı, "turdan ayrıl ve verilerimi sil" (KVKK ve App Store şartı).

**Otomatik testler:** `cd server && npm test` — 25 test grubu, sunucunun bütün uçlarını ve yetki sınırlarını dener (dış servis gerektirmez).

**iPhone uygulaması:** `uygulama/` klasörü (Capacitor). Ayrıntı: `uygulama/OKUBENI.md`. Eski `mobile/` klasörü (Expo iskeleti) artık kullanılmıyor.


## 🔎 Sürüm 0.9.2 (09.12.2026) — üç bağımsız kod incelemesi ve düzeltmeler
Sunucu, ekranlar ve iPhone paketi/başlatıcılar ayrı ayrı incelendi; bulunan hatalar önce testle yeniden üretildi, sonra düzeltildi.

**Güvenlik ve gizlilik**
- Operasyon çalışanı adresin harf büyüklüğünü değiştirerek (`/api/Agency/finance`) finansı görüp sahte kayıt ekleyebiliyordu; kapatıldı. Tur fiyatı (görme ve değiştirme), rapor para toplamları, ekstra tur tahsilatları ve "ödendi" işaretleme artık yalnızca para yetkisi olan acente kullanıcılarında; rehber de satış fiyatını görmez.
- Elle eklenen bir katılımcının adını yazan kişi, rehberin notlarını, telefonu ve sağlık/diyet talebini görebiliyordu; turist artık yalnızca adını, kişisel kodunu ve kendi yazdığı talebi görür. Rehberin/acentenin yazdığı talep ile turistin talebi ayrı tutulur; turist kaydedince rehberinki silinmez, rehber ikisini de görür.
- Rehber kişisel kodu yenileyince o kişinin eski oturumları kapanır (kod başkasının eline geçtiyse işe yarar); kapanan oturum pasaport hesabına bağlanarak da geri açılamaz.
- **Bir kerelik etki:** bu sürüme geçince turda olan turistlerin oturumu bir kez kapanır; 4 haneli kişisel kodlarıyla (rehber "Kişiler" sekmesinde görür) yeniden girerler. Güncellemeyi tur aralarında yapın.
- Bir acentenin müşteri yorumları, aynı rehberin başka acentedeki turunda görünüyordu; ayrıldı.
- Acente rehberi listeden çıkarınca rehber acentenin turlarına (katılımcı bilgileriyle) erişmeye devam ediyordu; artık görevden düşer.
- Açık başka bir web sitesi, tarayıcı üzerinden Mac'teki kurulum ekranlarını kullanabiliyordu; yalnızca uygulamanın kendisi ve iPhone uygulaması izinli.
- Bulut sunucusunda uydurma `CF-Connecting-IP` başlığıyla deneme sınırları aşılabiliyordu; kapatıldı (`TRUST_CF`).
- Haritadaki etiketler HTML olarak yorumlanıyordu (kayıp bildirimi gönderen kişinin adıyla acente paneline içerik sokulabiliyordu); metin olarak gösteriliyor.
- Görsel adresleri yalnızca `https://`; şifre sürümü olmayan oturum anahtarları reddedilir; bulut sunucusunda zayıf `JWT_SECRET` ile sunucu başlamaz.

**Veri**
- Tahsilatı olan tur silinince satış ve ekstra tur gelirleri finanstan siliniyordu; artık "Silinen tur: …" kaydı olarak kalır.
- Aynı e-postayla aynı anda yapılan kayıtlar çift hesap açabiliyor, bir sıfırlama bağlantısı iki kez kullanılabiliyordu; düzeltildi.
- "ALI YILDIZ" ile "Ali Yildiz" farklı kişi sayılıyordu (Türkçe İ/ı); aynı kabul ediliyor.
- Bozuk program ya da tur bilgisi gönderilince tur yarı değişmiş kalıyordu; önce doğrulanıyor. Aynı bağlantıdan (ör. otel Wi-Fi'ı) bir tura 10 dakikada en fazla 100 yeni kayıt (aynı oteldeki başka grupları etkilemez), tur başına en fazla 300 katılımcı.
- Yedekler kopyalanmadan önce doğrulanıyor; veri dosyası diske tam yazılmadan yerine geçmiyor. Bulut sunucusunda saat Türkiye'ye göre (Mac'te bilgisayarın kendi saati).

**Ekranlar**
- Başarısız işlemler (ör. internet yokken "Rehbere Bildir", yoklama, duyuru) artık sessizce geçmiyor; kullanıcıya hata gösteriliyor.
- Tur yüklenirken geri dönülünce eski turun yenilemesi arka planda sürüyordu; yayın ya da dinleme bağlantısı sürerken ekrandan çıkılınca mikrofon açık kalabiliyordu; düzeltildi.
- Tünel/vekil geçici 404 verince turistin oturumu siliniyordu; artık yalnızca gerçekten turdan çıkarılınca.
- İngilizce ekranda kalan Türkçe hata mesajları çevrildi.
- iPhone uygulamasında sunucu adresi kutusu yalnızca deneme (tünel) sürümünde görünür, yalnızca `https://` kabul eder.

**Başlatıcılar ve paket**
- `baslat.command`: sunucu paketlerini eksikse kurar; sunucunun gerçekten açıldığını doğrulamadan "adres" yazmaz; açılamazsa nedenini gösterir; tünel bağlanmadıysa adresi QR'a yazmaz; ikinci kez açılınca çalışan uygulamanın adresini silmez; Node 22+ ister.
- `ios-hazirla.command`: Xcode kurulu ama seçili değilse çözümü yazar; Node 22+ ister; geçici tünel adresini kaydetmez; yarım kalmış iOS projesini kenara alır.
- Docker: uygulama yetkisiz kullanıcıyla çalışır (kalıcı diskin sahipliği açılışta düzeltilir), sağlık kontrolü, `TRUST_PROXY=1`; `SUNUCU.md` Render/Fly ayarlarıyla güncellendi. Docker paketi henüz gerçek bir sunucuda denenmedi.

**Testler:** `cd server && npm test` → 44 test (19'u bu incelemeden). Tarayıcı testi: `server/test/tarayici/istemci_test.py`.

## 🧭 Sürüm 0.11 — Kilit ekranı ve cep kartı (11.12.2026)

**Kilit ekranında dinleme (yalnızca iPhone uygulamasında):** Turist telefonu kilitlese de rehberin sesi çalmaya devam eder; kilit ekranında "Canlı anlatım" kartı çıkar ve oradan duraklatıp devam ettirebilir (bunu kendi iPhone'unuzda bir kez denemeniz gerekiyor; adımlar uygulama/OKUBENI.md'de). Bu özellik yalnızca Xcode ile kurulan iPhone uygulamasında vardır. Safari'de (ana ekrana eklenmiş sayfa dahil) ekran kilitlenince ses durabilir.
- Kendi iPhone'unuzda denemek için `uygulama/OKUBENI.md` dosyasındaki "Ekran kilitliyken ses" adımlarını izleyin. Güncelleme sonrası `ios-hazirla.command`'ı bir kez çalıştırıp Xcode'da ▶'ye basın.
- Rehber tarafında (yayın yapan telefon) ekran kilitliyken yayın hâlâ kesilebilir; yayın yaparken ekranı açık tutun.

**Turist cep kartı:** Turistin Günüm ekranının en altında bulunur.
- 14 temel Türkçe ifade (merhaba, teşekkürler, ne kadar, tuvalet nerede…) — her birinin okunuşu yazılıdır ve düğmeye basınca sesli okunur.
- Bahşiş, pazarlık ve cami ziyareti ipuçları.
- Döviz çevirici: Avrupa Merkez Bankası'nın günlük kuruyla çalışır; internet yoksa son alınan kurla çalışmaya devam eder.

**Anadili kontrolü:** Almanca, Fransızca, İspanyolca ve İngilizce okunuşlar, ipuçları ve gün özeti/bildirim metinleri bir kez anadili konuşan biri tarafından okunmalıdır.

**Deneme (pilot) notu (0.10.1'den):** `baslat.command` penceresini (Terminal) turun boyunca açık tutun. Yeniden başlatılırsa geçici adres değişir; herkes yeni adresi ana ekrana ekleyip bildirimleri yeniden açmalıdır.

## 🌙 Sürüm 0.10.2 — Akşam gün özeti (11.12.2026)
- Her akşam **20:00'de** (turun saatiyle) turistlere kendi dillerinde özet gider: bugün gezilen yerler, yarının ilk programı ve buluşma saati, hazırlık maddeleri (cami için kıyafet, uçuş için pasaport, yağmur için şemsiye, soğuk için mont, tekne için rüzgârlık) ve sizin "yarın için not"unuz. Son gün "Turumuz bugün sona erdi — hatıra kartınız Günüm'de" der.
- Rehber: turun **Canlı** sekmesinde "🌙 Akşam özeti" kartı — önizleme, "Yarın için not" (yalnızca not kaydedilir, programa dokunmaz), "Bu tur için akşam özetini gönderme" ve "Şimdi gönder" (günde bir kez; gece 00:00–05:00 arası kapalı). Bildirimleri açtıysanız 19:30'da "özet 20:00'de gidecek" haberi gelir.
- Turist: Günüm ekranında üstte "🌙 Gün özeti" kartı; gönderildiği akşamdan ertesi gün öğlene kadar görünür. Bildirimleri açan turiste bildirim olarak da gider.
- Özet metinleri hazır kalıplardan oluşur (yapay zekâ maliyeti yok). Almanca, Fransızca ve İspanyolca kalıpları da anadili konuşana bir kez okutun.

## 🔔 Sürüm 0.10.1 — Anlık bildirimler (11.12.2026)

Telefona şu durumlarda bildirim gelir: rehberin **duyurusu**, **yoklama**, **kalkışa 10 dakika** kala hatırlatma, turistin **kayıp uyarısı** ve turistin sorduğu **yeni soru** (bu ikisi rehbere gider).

**Bir kerelik kurulum (Mac'te):** `http://localhost:4000/#kurulum` adresini açın ve iletişim e-postanızı yazın. Bu adres Apple/Google'a iletişim adresi olarak gider, kimseye gösterilmez.

**Turistler için:** Turist uygulama bağlantısını açar. iPhone'da önce Paylaş → Ana Ekrana Ekle yapar, sonra uygulamayı ana ekrandan açıp **"Bildirimleri aç"** düğmesine dokunur. Android Chrome'da doğrudan bu düğmeye dokunması yeterlidir.

**Deneme (pilot) notu:** `baslat.command` penceresini (Terminal) turun boyunca açık tutun. Yeniden başlatılırsa geçici adres değişir; herkes yeni adresi ana ekrana ekleyip bildirimleri yeniden açmalıdır. iPhone uygulamasında (Xcode) bildirimler, Apple Developer üyeliği alındıktan sonra eklenecek.

## 🌍 Sürüm 0.10 (10.12.2026) — Paket E: dokuz saha özelliği
1. **Tur dilleri:** rehber/acente tur formunda turist dillerini seçer (Türkçe, English, Deutsch, Français, Español). Turist yalnızca bu dillerden birini görür; telefonunun dili listedeyse o açılır. Rehber, acente ve yönetim ekranları Türkçe kalır.
   > ⚠️ Almanca, Fransızca ve İspanyolca çeviriler yapay zekâyla yazıldı. Turistlere açmadan önce her dili anadili olan birine bir kez okutun.
2. **Çok dilli duyuru:** rehberin duyurusu turun dillerine OpenAI ile çevrilir; turist kendi dilinde görür, "Orijinali göster" ile asıl metne döner. Yapay zekâ ayarlı değilse duyuru olduğu gibi gider. Tur başına günde 60 çeviri.
3. **Kalkış geri sayımı:** buluşma saati varsa turistin Günüm ekranında geri sayım; 10 dakika kala ve kalkışta, turist hangi sekmede olursa olsun bir kez uyarı ve titreşim.
4. **Rehber notu:** her aktiviteye turistlerin görmediği not (yardımcı rehber ve acente görür); tur kopyalanınca gelir.
5. **Yazdırılabilir listeler:** oda, grup/otobüs ve otel listesi (otel listesinde telefon ve not yok); "Yazdır → PDF olarak kaydet". iPhone uygulamasında liste ekranda gösterilir ve metin olarak paylaşılır.
6. **İnternetsiz paket:** aktivite görselleri ve daha önce bakılan harita bölgeleri telefonda saklanır; Günüm'de "İnternetsiz kullanıma hazır" satırı. OpenStreetMap kuralları gereği harita toplu indirilmez.
7. **Ortak tur albümü:** rehber açar, turistler fotoğraf yükler (telefonda küçültülür, konum bilgisi silinir); rehber/acente her fotoğrafı silebilir, albümü kapatabilir; tur bitince zip olarak indirilir. Tur başına 400 fotoğraf, kişi başı günde 60. "Turdan ayrıl ve verilerimi sil" kişinin fotoğraflarını da siler.
8. **Hatıra kartı:** tur bitince gidilen yerler, tarihler, rehber ve acente logosuyla paylaşılabilir görsel.
9. **Rehber bulma:** acente tarih, dil ve bölgeye göre müsait rehber arar. Rehber yalnızca profilinde "aramada görün" demişse çıkar; telefonu/e-postası davet kabul edilene kadar acenteye gösterilmez.

- **KVKK taslağı:** albüm, rehber listesi ve duyuru çevirisi için yeni paragraflar eklendi; hepsi hukukçu incelemesi bekliyor.
- **Testler:** 78 sunucu testi; tarayıcı testleri (`server/test/tarayici/`) artık saatten bağımsız. Her özellik önce testiyle yazıldı, ayrı incelemeciler kontrol etti, sonda bütün dal bağımsız incelemeden geçti.
- **iPhone uygulamasında denenmesi gerekenler:** albüm fotoğraf seçme, zip indirme (sistem tarayıcısında açılır), hatıra kartı paylaşma, liste paylaşma.

## Mimari

```
 Rehber telefonu ──(mikrofon, WebRTC)──►  LiveKit SFU  ──►  Turist telefonları (kulaklık)
        │                                     ▲
        └──── REST API ────►  Node.js sunucu ─┘ (yayın erişim anahtarı üretir)
                               (turlar, kodlar, katılımcılar, acenteler, yapay zekâ)
 Hava: Open-Meteo (sunucuda önbellekli) · Tarihi yerler: Wikipedia · Harita: Leaflet + OpenStreetMap
```

- **server/** — Node.js + Express. JWT oturum, JSON dosya deposu (`data/db.json`, otomatik yedek). Web arayüzünü `public/` altından sunar (derleme gerektirmez).
- **uygulama/** — iPhone uygulaması (Capacitor): `server/public` dosyalarını uygulamanın içine koyar.
- **mobile/** — eski Expo denemesi; kullanılmıyor, silinebilir.

## Klasör yapısı
```
baslat.command              Mac'te tek tıkla başlatma (sunucu + geçici https tüneli)
server/src/index.js         API: rehber, tur, katılım, yoklama, yayın, pasaport, yönetim
server/src/agency.js        Acente paneli API'si (rehber, müşteri, ekstra tur, finans, rapor)
server/src/ai.js            Yapay zekâ (OpenAI): seyahat asistanı, PDF'den tur
server/src/security.js      İstek adresi, deneme sınırları, CORS, güvenlik başlıkları
server/src/store.js         JSON veri deposu ve yedekler
server/src/weather.js       Hava durumu ve konum arama
server/public/              Arayüz: app.js (rehber/turist), agency.js, more.js, i18n.js (İngilizce)
server/test/                Otomatik testler (npm test) ve tarayıcı testi
uygulama/                   iPhone uygulaması (OKUBENI.md)
SUNUCU.md                   Bulut sunucusuna taşıma
```

## Geliştiriciler için
```bash
cd server
npm install
npm test                    # 142 test, dış servis gerektirmez
npm run dev                 # http://localhost:4000 (değişiklikte yeniden başlar)
```
Ortam değişkenleri: `server/.env.example`. Yerel LiveKit (yalnızca web sürümü için): `livekit-server --dev --bind 0.0.0.0`
→ URL `ws://BILGISAYAR_IP:7880`, key `devkey`, secret `secret`. iPhone uygulaması `wss://` ister (LiveKit Cloud).

## Yol haritası
- Kalıcı sunucu + alan adı, gerçek veritabanı (PostgreSQL), disk dışı yedek
- Gerçek iPhone'da deneme (özellikle ekran kilitliyken dinleme ve rehber mikrofonu); iPhone uygulaması bildirimleri (Apple Developer üyeliği gerekir)
- E-postayla şifre sıfırlama
- Canlı altyazı / çeviri ve anlatım kaydı (Paket B-2)
- Uygulama içi ödeme, Android sürümü, acente hesabı silme
