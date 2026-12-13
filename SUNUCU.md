# Tur Rehberim'i bulut sunucusuna taşıma

Uygulama `server/Dockerfile` ile paketlenir. Render, Fly.io, Railway ya da Docker çalıştıran herhangi bir sunucuda çalışır.

## Sağlayıcıda yapılacak ayarlar

| Ayar | Değer |
|---|---|
| Kaynak klasör (root directory / build context) | `server` — Dockerfile'daki yollar bu klasöre göredir |
| Sağlık kontrolü adresi (health check path) | `/health` |
| Kalıcı disk | `/data` klasörüne bağlanır (veri dosyası, yedekler, kokart ve logo görselleri burada). Fly.io'da `fly.toml` içinde `[mounts] destination = "/data"` |
| `PORT` | Sağlayıcı kendisi verir; vermiyorsa 4000 |

## Ortam değişkenleri

| Değişken | Değer |
|---|---|
| `JWT_SECRET` | **Zorunlu.** En az 32 karakter rastgele değer (`openssl rand -hex 32`). Eksik ya da zayıfsa sunucu bilerek başlamaz. Değişirse herkesin oturumu kapanır. |
| `PUBLIC_URL` | Uygulamanın sabit adresi, ör. `https://app.alanadiniz.com` (QR kodlar ve sıfırlama bağlantıları bunu kullanır) |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | LiveKit Cloud bilgileri (sunucuda kurulum ekranı yerine buradan verilir) |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_MODEL_PDF` | Yapay zekâ (isteğe bağlı) |
| `TRUST_PROXY` | Dockerfile'da `1` olarak hazır. Ziyaretçi adresi vekilin eklediği `X-Forwarded-For`'un son değerinden okunur. |
| `TRUST_PROXY` (dikkat) | Yalnızca uygulamanın önünde gerçekten bir vekil varsa (Render, Fly, Railway hepsinde var) doğrudur. Vekilsiz, doğrudan internete açık bir Docker sunucusunda `TRUST_PROXY=` (boş) yapın; yoksa ziyaretçiler adreslerini uydurup deneme sınırlarını aşabilir. Önünde iki vekil (ör. Cloudflare + yük dengeleyici) varsa `TRUST_CF=1` kullanın. |
| `TRUST_CF` | Yalnızca sunucunun önünde Cloudflare varsa `1` yapın (o zaman `CF-Connecting-IP` kullanılır). Aksi hâlde boş bırakın: başlık uydurulabilir. |

## Notlar
- Mac'teki mevcut verileri taşımak için `server/data` klasörünün içeriğini sunucudaki `/data` diskine kopyalayın.
- Yönetici şifresi yalnızca sunucunun kendisinden belirlenebilir; taşımadan önce Mac'te belirlenmiş olmalı (veriyle birlikte taşınır).
- Mikrofon ve konum için adresin `https://` olması şarttır; iPhone uygulaması da yalnızca `https://` adrese bağlanır.
- Yedekler aynı diskte durur (`/data/backups`). Disk dışına (ör. haftalık indirme ya da nesne depolama) ayrıca yedek alınmalı.
- Konteyner açılışta `/data` klasörünün sahipliğini düzeltir ve uygulamayı yetkisiz `node` kullanıcısıyla çalıştırır.
- Bu paket henüz gerçek bir sunucuda denenmedi.
