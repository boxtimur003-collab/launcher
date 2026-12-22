#!/bin/sh
# Запуск на сервере из этой папки: sudo sh setup.sh ваш.домен
set -e
[ -n "$1" ] || { echo "Укажите домен: sudo sh setup.sh 1-2-3-4.sslip.io"; exit 1; }
command -v node >/dev/null || { apt-get update; apt-get install -y nodejs; }
command -v caddy >/dev/null || { apt-get update; apt-get install -y caddy; }
apt-get update
apt-get install -y python3-venv ffmpeg
install -d -m755 /opt/timor-media
python3 -m venv /opt/timor-media/venv
/opt/timor-media/venv/bin/python -m pip install --upgrade 'yt-dlp[default]>=2025.10.22'
install -m644 import-video.mjs /opt/timor-media/import-video.mjs
install -D -m644 media-server.mjs /opt/timor-media/media-server.mjs
cat > /etc/systemd/system/timor-media.service <<EOF
[Service]
ExecStart=$(command -v node) /opt/timor-media/media-server.mjs
Environment=YT_DLP=/opt/timor-media/venv/bin/yt-dlp
DynamicUser=yes
StateDirectory=timor-media
Restart=always
[Install]
WantedBy=multi-user.target
EOF
grep -q "^$1 " /etc/caddy/Caddyfile 2>/dev/null || printf '\n%s {\n  reverse_proxy 127.0.0.1:8787\n}\n' "$1" >> /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable --now timor-media
systemctl restart timor-media caddy
echo "Готово. Адрес для кинозала: https://$1"
