# Tur Rehberim — bulut sunucusu için paket.
# Derleme klasörü (build context / root directory) "server" olmalıdır. Kalıcı disk /data klasörüne bağlanır.
FROM node:22-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# Bulut sağlayıcıları uygulamayı bir vekilin (proxy) arkasında çalıştırır: ziyaretçi adresi vekilin başlığından okunur.
# TZ: tarihi bilinmeyen turlarda "bugün" Türkiye saatine göre (sunucular UTC'dedir).
ENV NODE_ENV=production PORT=4000 DATA_DIR=/data TRUST_PROXY=1 TZ=Europe/Istanbul
VOLUME /data
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
# Açılışta /data sahipliği düzeltilir, uygulama yetkisiz "node" kullanıcısıyla çalışır
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "src/index.js"]
