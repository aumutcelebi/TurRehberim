
#!/bin/bash
# Tur Rehberim — iPhone uygulamasını hazırlar ve Xcode'da açar.
# Çift tıklayarak çalıştırın. İlk çalıştırmada internet gerekir (birkaç dakika sürebilir).
cd "$(dirname "$0")" || exit 1
pause_exit() { echo ""; read -r -p "  Kapatmak için Enter'a basın… " _; exit "${1:-1}"; }
echo ""
echo "  Tur Rehberim — iPhone uygulaması hazırlığı"
echo "  ------------------------------------------"

# 1) Xcode kurulu mu?
if ! xcodebuild -version >/dev/null 2>&1; then
  echo ""
  if [ -d "/Applications/Xcode.app" ]; then
    echo "  ✗ Xcode kurulu ama Mac henüz onu kullanacak şekilde ayarlı değil."
    echo "    Terminal'i açın, şu satırı yapıştırıp Enter'a basın (Mac şifrenizi Terminal'e yazmanız istenir,"
    echo "    yazarken görünmez):"
    echo ""
    echo "      sudo xcode-select -s /Applications/Xcode.app"
    echo ""
    echo "    Sonra Xcode'u bir kez açıp lisansı kabul edin ve bu dosyaya yeniden çift tıklayın."
  else
    echo "  ✗ Xcode bulunamadı."
    echo "    1. App Store'u açın, \"Xcode\" aratıp yükleyin (büyük bir indirme; en az 40-50 GB boş alan olsun)."
    echo "    2. Xcode'u bir kez açın, lisansı kabul edin ve \"iOS\" bileşeninin inmesini bekleyin."
    echo "    3. Bu dosyaya yeniden çift tıklayın."
  fi
  pause_exit 1
fi
echo "  ✓ $(xcodebuild -version | head -1)"

# 2) Node (en az 22): bilgisayardaki ya da baslat.command'ın indirdiği
node_major() { "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
if [ -x "../.araclar/node/bin/node" ] && [ "$(node_major ../.araclar/node/bin/node)" -ge 22 ]; then
  NODE_BIN="$(cd ../.araclar/node/bin && pwd)"; export PATH="$NODE_BIN:$PATH"
fi
if ! command -v node >/dev/null 2>&1 || [ "$(node_major "$(command -v node)")" -lt 22 ]; then
  echo "  ✗ Node.js 22 ya da üstü bulunamadı. Önce ana klasördeki baslat.command dosyasını bir kez çalıştırın"
  echo "    (gerekeni kendisi indirir), sonra bu dosyayı yeniden açın."
  pause_exit 1
fi
echo "  ✓ Node $(node -v)"

# 3) Uygulamanın bağlanacağı sunucu adresi
SAVED=""
[ -f sunucu-adresi.txt ] && SAVED="$(tr -d '[:space:]' < sunucu-adresi.txt)"
TUNNEL=""
[ -f ../server/.public-url ] && TUNNEL="$(tr -d '[:space:]' < ../server/.public-url)"
echo ""
echo "  Uygulama hangi sunucuya bağlansın? (https:// ile başlamalı)"
[ -n "$SAVED" ] && echo "    Sabit adres   : $SAVED"
[ -n "$TUNNEL" ] && echo "    Geçici tünel  : $TUNNEL  (baslat.command açıkken; her açılışta değişir)"
# Sabit alan adı varsa o, yoksa şu anki tünel önerilir
DEFAULT="${SAVED:-$TUNNEL}"
if [ -z "$DEFAULT" ]; then
  echo "    (Kayıtlı adres yok. Deneme için önce baslat.command'ı açın; Terminal'de görünen https adresi burada önerilir.)"
fi
read -r -p "  Adres [Enter = ${DEFAULT:-yok}]: " INPUT
ADDR="${INPUT:-$DEFAULT}"

# 4) Paketler, web dosyaları, iOS projesi
echo ""
echo "  Paketler kuruluyor…"
npm install --no-audit --no-fund --loglevel=error || { echo "  ✗ Paketler kurulamadı (internet bağlantısını kontrol edin)."; pause_exit 1; }
node scripts/hazirla.js "$ADDR" || pause_exit 1
if [ ! -d ios/App/App.xcodeproj ]; then
  [ -d ios ] && { echo "  Yarım kalmış iOS projesi kenara alınıyor (ios-eski)…"; mv ios "ios-eski-$(date +%s)"; }
  echo "  iOS projesi oluşturuluyor…"
  npx cap add ios || { echo "  ✗ iOS projesi oluşturulamadı."; pause_exit 1; }
fi
node scripts/hazirla.js "$ADDR" >/dev/null   # izin metinleri ve simge
npx cap sync ios || { echo "  ✗ Eşitleme başarısız."; pause_exit 1; }

echo ""
echo "  ✅ Hazır. Xcode açılıyor."
echo "     Xcode'da: üstte bir iPhone simülatörü seçip ▶ düğmesine basın."
echo "     Deneme sırasında baslat.command penceresi açık kalmalı."
echo "     Tünel adresi değişirse uygulamadaki ⚙️ Sunucu adresi kutusuna yenisini yazmanız yeterli."
echo "     Ayrıntılar: bu klasördeki OKUBENI.md"
echo ""
npx cap open ios
