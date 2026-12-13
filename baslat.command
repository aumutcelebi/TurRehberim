#!/bin/bash
# 🧭 Tur Rehberim — bu dosyaya çift tıklayarak uygulamayı başlatın.
# İlk çalıştırmada gerekirse şunları bu klasöre (.araclar/) indirir, sisteminize kurulum yapmaz:
#   • Node.js (bilgisayarınızda yoksa ya da eskiyse) — nodejs.org
#   • cloudflared — telefonların internet üzerinden bağlanabilmesi için geçici https adresi (Cloudflare)
# Not: Bu klasörü iCloud ile eşitlenen Masaüstü / Belgeler'de tutmayın (dosyalar Mac'ten kaldırılabiliyor).

cd "$(dirname "$0")" || exit 1
ROOT="$(pwd)"
TOOLS="$ROOT/.araclar"
LOG="$TOOLS/sunucu.log"
PORT=4000
mkdir -p "$TOOLS"
case "$(uname -m)" in
  arm64) NARCH=arm64; CARCH=arm64 ;;
  *)     NARCH=x64;   CARCH=amd64 ;;
esac

pause_exit() { echo ""; read -r -p "  Kapatmak için Enter'a basın… " _; exit "${1:-1}"; }

clear
echo ""
echo "  🧭  Tur Rehberim başlatılıyor..."
echo ""

case "$ROOT" in
  "$HOME/Desktop"*|"$HOME/Documents"*|"$HOME/Library/Mobile Documents"*)
    echo "  ⚠️  Bu klasör Masaüstü / Belgeler içinde. iCloud eşitlemesi açıksa sunucu açılamayabilir."
    echo "      Öneri: TurRehberim klasörünü ana klasörünüze (Finder → Git → Ana Klasör) taşıyın."
    echo "" ;;
esac

# ---- 1) Node.js (en az 22) ----
node_major() { "$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }
NODE=""
if command -v node >/dev/null 2>&1 && [ "$(node_major "$(command -v node)")" -ge 22 ]; then
  NODE="$(command -v node)"
elif [ -x "$TOOLS/node/bin/node" ] && [ "$(node_major "$TOOLS/node/bin/node")" -ge 22 ]; then
  NODE="$TOOLS/node/bin/node"
else
  echo "  • Node.js (22 ya da üstü) bulunamadı, uygulama klasörüne indiriliyor (nodejs.org, ~50 MB)..."
  BASE="https://nodejs.org/dist/latest-v22.x"
  LINE=$(curl -fsSL "$BASE/SHASUMS256.txt" | grep "darwin-$NARCH.tar.gz")
  FILE=$(echo "$LINE" | awk '{print $2}')
  if [ -z "$FILE" ]; then echo "  ❌ Node.js indirilemedi. İnternet bağlantınızı kontrol edin."; pause_exit 1; fi
  curl -fL --progress-bar -o "$TOOLS/$FILE" "$BASE/$FILE" || { echo "  ❌ Node.js indirilemedi."; pause_exit 1; }
  (cd "$TOOLS" && echo "$LINE" | shasum -a 256 -c - >/dev/null) || { echo "  ❌ İndirilen dosya doğrulanamadı."; rm -f "$TOOLS/$FILE"; pause_exit 1; }
  rm -rf "${TOOLS:?}/node" "${TOOLS:?}/${FILE%.tar.gz}"
  tar xzf "$TOOLS/$FILE" -C "$TOOLS" && mv "$TOOLS/${FILE%.tar.gz}" "$TOOLS/node" && rm -f "$TOOLS/$FILE"
  NODE="$TOOLS/node/bin/node"
fi
NODE_DIR="$(cd "$(dirname "$NODE")" && pwd)"
export PATH="$NODE_DIR:$PATH"
echo "  • Node.js: $("$NODE" -v)"

# ---- 2) Sunucu paketleri (ilk çalıştırmada ya da eksikse) ----
cd "$ROOT/server" || exit 1
if [ ! -d node_modules/express ] || [ ! -d node_modules/livekit-server-sdk ] || [ ! -d node_modules/web-push ]; then
  echo "  • Sunucu paketleri kuruluyor (ilk seferde 1-2 dakika)..."
  "$NODE_DIR/npm" install --omit=dev --no-audit --no-fund --loglevel=error \
    || { echo "  ❌ Paketler kurulamadı. İnternet bağlantınızı kontrol edip yeniden deneyin."; pause_exit 1; }
fi

# ---- 3) Zaten açık mı? ----
if lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo ""
  echo "  ⚠️  Uygulama zaten açık görünüyor (4000 portu kullanımda). Tarayıcı açılıyor."
  [ -f .public-url ] && echo "  🌍 Telefonlar için adres:  $(cat .public-url)"
  open "http://localhost:$PORT"; pause_exit 0
fi
rm -f .public-url

# ---- 4) Sunucuyu başlat ve gerçekten açıldığını doğrula ----
"$NODE" src/index.js > "$LOG" 2>&1 &
SERVER=$!
TUNNEL=""
cleanup() { echo ""; echo "  Kapatılıyor..."; kill $SERVER $TUNNEL 2>/dev/null; rm -f "$ROOT/server/.public-url"; }
trap cleanup EXIT
trap 'exit 0' INT TERM HUP

READY=""
for _ in $(seq 1 40); do
  if ! kill -0 $SERVER 2>/dev/null; then break; fi
  if curl -fsS -m 2 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then READY=1; break; fi
  sleep 0.5
done
if [ -z "$READY" ]; then
  echo ""
  echo "  ❌ Sunucu açılamadı."
  if kill -0 $SERVER 2>/dev/null; then
    echo "     Sunucu 20 saniyedir yanıt vermiyor. En sık nedeni: klasör iCloud ile eşitleniyor ve"
    echo "     dosyalar Mac'te değil. Klasörü iCloud dışına taşıyın ya da Finder'da sağ tık →"
    echo "     \"İndirilmiş Olarak Tut\" deyip yeniden deneyin."
  fi
  echo ""
  echo "  Son kayıtlar (.araclar/sunucu.log):"
  tail -n 15 "$LOG" | sed 's/^/     /'
  pause_exit 1
fi
echo "  • Sunucu çalışıyor."

# ---- 5) İnternet tüneli (telefonlar için geçici https adresi) ----
CF="$TOOLS/cloudflared"
if [ ! -x "$CF" ]; then
  echo "  • Telefon bağlantısı için tünel aracı indiriliyor (Cloudflare)..."
  if curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$CARCH.tgz" | tar xz -C "$TOOLS"; then
    chmod +x "$CF"
  else
    echo "  ⚠️  Tünel aracı indirilemedi; bir sonraki açılışta yeniden denenecek."
  fi
fi

URL=""
if [ -x "$CF" ]; then
  # http2: bazı ağlar (modem, otel, iş yeri) quic/UDP bağlantısını engelliyor; http2 her yerde çalışır.
  "$CF" tunnel --no-autoupdate --protocol http2 --url "http://127.0.0.1:$PORT" > "$TOOLS/tunnel.log" 2>&1 &
  TUNNEL=$!
  CAND=""
  for _ in $(seq 1 40); do
    CAND=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$TOOLS/tunnel.log" | head -1)
    [ -n "$CAND" ] && break
    sleep 1
  done
  # Adres alınması yetmez: tünelin gerçekten bağlanmasını bekle.
  if [ -n "$CAND" ]; then
    for _ in $(seq 1 30); do
      grep -q "Registered tunnel connection" "$TOOLS/tunnel.log" && { URL="$CAND"; break; }
      sleep 1
    done
  fi
fi

echo ""
if [ -n "$URL" ]; then
  echo "$URL" > .public-url
  echo "  🌍 Telefonlar için adres:  $URL"
  echo "     (Rehber ekranındaki QR kod bu adrese yönlendirir; her başlatmada değişir.)"
  echo "     (iPhone uygulaması bağlanamazsa bu adresi uygulamadaki ⚙️ Sunucu adresi kutusuna yapıştırın.)"
else
  echo "  ⚠️  İnternet tüneli kurulamadı; telefonlar yalnızca aynı Wi-Fi ağından katılabilir."
  echo "      Ayrıntı: .araclar/tunnel.log"
fi
echo "  💻 Bu bilgisayarda:        http://localhost:$PORT"
echo ""
echo "  Uygulamayı kapatmak için bu pencereyi kapatın (veya Ctrl+C)."
echo ""
open "http://localhost:$PORT"
wait $SERVER
echo ""
echo "  ❌ Sunucu beklenmedik şekilde kapandı. Son kayıtlar:"
tail -n 15 "$LOG" | sed 's/^/     /'
pause_exit 1
