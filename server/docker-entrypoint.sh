#!/bin/sh
# Bulut sağlayıcıları kalıcı diski çoğunlukla "root" sahipliğinde bağlar. Uygulama yetkisiz kullanıcıyla
# (node) çalışsın ama veri klasörüne yazabilsin diye klasörün sahibi açılışta düzeltilir.
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p "${DATA_DIR:-/data}"
  chown -R node:node "${DATA_DIR:-/data}"
  exec su-exec node "$@"
fi
exec "$@"
