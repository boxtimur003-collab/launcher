#!/bin/sh
# Запуск на сервере из этой папки: sudo sh setup.sh ваш.домен
# Можно на том же сервере, где coturn (server/turn). Порт 443 делит nginx:
# HTTPS -> видеосервер, всё остальное -> TURN.
set -e
# Без аргумента домен берётся из настроек TURN, иначе IP.sslip.io: лаунчер находит сервер сам.
D="$1"
[ -n "$D" ] || D=$(sed -n 's/^DOMAIN=//p' /root/turn-launcher-credentials.txt 2>/dev/null || true)
if [ -z "$D" ]; then
  IP=$(sed -n 's/^SERVER=//p' /root/turn-launcher-credentials.txt 2>/dev/null || true)
  [ -n "$IP" ] || IP=$(wget -qO- https://api.ipify.org)
  D="$(echo "$IP" | tr . -).sslip.io"
fi
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y nodejs nginx libnginx-mod-stream certbot python3-venv ffmpeg
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>18||a===18&&b>=15?0:1)' ||
  { echo "Нужен Node 18.15 или новее (есть $(node -v)). Возьмите Ubuntu 24.04 или установите Node 22."; exit 1; }

install -d -m755 /opt/timor-media /var/www/acme
python3 -m venv /opt/timor-media/venv
/opt/timor-media/venv/bin/python -m pip install --upgrade 'yt-dlp[default]>=2025.10.22'
install -m644 import-video.mjs stream-video.mjs media-server.mjs /opt/timor-media/
cat > /etc/systemd/system/timor-media.service <<EOT
[Service]
ExecStart=$(command -v node) /opt/timor-media/media-server.mjs
Environment=YT_DLP=/opt/timor-media/venv/bin/yt-dlp
DynamicUser=yes
Nice=10
StateDirectory=timor-media
Restart=always
[Install]
WantedBy=multi-user.target
EOT
systemctl daemon-reload
systemctl enable timor-media
systemctl restart timor-media

# Caddy из прежней установки занимал бы порты 80 и 443.
systemctl disable --now caddy 2>/dev/null || true
# Убрать прежнее перенаправление 443 -> coturn: с ним HTTPS не доходит до видеосервера.
[ ! -f /etc/ufw/before.rules ] || sed -i '/^# BEGIN timor-turn$/,/^# END timor-turn$/d' /etc/ufw/before.rules
while iptables -t nat -D PREROUTING -p tcp --dport 443 -j REDIRECT --to-ports 3478 2>/dev/null; do :; done

# Порт 80: только проверка сертификата.
rm -f /etc/nginx/sites-enabled/default
cat > /etc/nginx/conf.d/timor-media.conf <<EOT
server {
  listen 80 default_server;
  location /.well-known/acme-challenge/ { root /var/www/acme; }
  location / { return 404; }
}
EOT
systemctl enable nginx
systemctl restart nginx
if command -v ufw >/dev/null; then ufw allow 80/tcp; ufw allow 443/tcp; ufw reload; fi

certbot certonly --webroot -w /var/www/acme -d "$D" --cert-name "$D" \
  --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring
# Сертификаты, выданные раньше в режиме standalone (для turns:), не продлятся при занятом порте 80.
for f in /etc/letsencrypt/renewal/*.conf; do
  grep -q '^authenticator = standalone' "$f" || continue
  n=$(basename "$f" .conf)
  certbot certonly --webroot -w /var/www/acme -d "$n" --cert-name "$n" --non-interactive --force-renewal
done
install -d /etc/letsencrypt/renewal-hooks/deploy
printf '#!/bin/sh\nsystemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/timor-nginx.sh
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/timor-nginx.sh

cat >> /etc/nginx/conf.d/timor-media.conf <<EOT
server {
  listen 127.0.0.1:8443 ssl;
  server_name $D;
  ssl_certificate /etc/letsencrypt/live/$D/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/$D/privkey.pem;
  client_max_body_size 0;
  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_read_timeout 1h;
    proxy_send_timeout 1h;
  }
}
EOT
cat > /etc/nginx/timor-stream.conf <<'EOT'
stream {
  map $ssl_preread_protocol $timor_backend {
    ""      127.0.0.1:3478;
    default 127.0.0.1:8443;
  }
  server {
    listen 443;
    ssl_preread on;
    proxy_pass $timor_backend;
    proxy_timeout 1h;
  }
}
EOT
grep -q 'timor-stream.conf' /etc/nginx/nginx.conf || echo 'include /etc/nginx/timor-stream.conf;' >> /etc/nginx/nginx.conf
nginx -t
systemctl restart nginx
echo "Готово: https://$D (вводить никуда не нужно)"
