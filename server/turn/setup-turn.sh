#!/usr/bin/env bash
#
# setup-turn.sh — установка TURN-сервера (coturn) для звонков TimorLauncher.
#
# Запускать от root на ЧИСТОМ сервере с Ubuntu 22.04 или 24.04:
#
#   bash setup-turn.sh ВНЕШНИЙ_IP              # без домена: будут только udp и tcp
#   bash setup-turn.sh ВНЕШНИЙ_IP ваш.домен    # с доменом: добавится ещё turns: (TLS, порт 5349)
#
# Скрипт можно запускать повторно: логин и пароль сохранятся, настройки обновятся.
# Чтобы СМЕНИТЬ логин и пароль, используйте rotate-credentials.sh.
#
set -Eeuo pipefail

# =====================================================================================
#  НАСТРОЙКИ. Обычно менять ничего не нужно.
#  Лимиты рассчитаны на компанию друзей (до 20-30 человек). Важно: у всех пользователей лаунчера ОДИН
#  общий TURN-аккаунт, поэтому лимиты считаются на всю компанию сразу.
# =====================================================================================

# Максимум одновременных «выделений» (allocations) для одного логина, то есть для всех друзей вместе.
# Одно выделение = одно голосовое соединение между двумя людьми, которое попросило адрес-посредник
# (звонок один на один даёт по одному у каждого; в группе из 8 человек у каждого до 7).
# Выделение занимает мало места и почти не тратит трафик, пока по нему не идёт звук.
USER_QUOTA=150

# То же самое, но на весь сервер для всех логинов вместе. Не меньше USER_QUOTA.
TOTAL_QUOTA=200

# Потолок скорости ОДНОГО соединения, в БАЙТАХ в секунду (не в битах!), вход и выход вместе.
# Голос занимает около 3-8 КБ/с в каждую сторону, и ему хватило бы намного меньшего,
# но через этот же сервер идёт и игра в мире друга (чанки), поэтому потолок 1000000 Б/с (около 8 Мбит/с).
MAX_BPS=1000000

# Диапазон UDP-портов, на которых сервер раздаёт адреса-посредники. Менять не нужно.
RELAY_MIN_PORT=49152
RELAY_MAX_PORT=65535

# Порты сервера.
TURN_PORT=3478   # обычный TURN: UDP и TCP
TLS_PORT=5349    # TURN поверх TLS (turns:), только при домене
ALT_TCP_PORT=443 # TCP 443 для строгих сетей: перенаправляется на 3478

# Куда сохранить логин и пароль (читать может только root).
CREDS_FILE=/root/turn-launcher-credentials.txt

# =====================================================================================
#  Ниже лучше ничего не трогать.
# =====================================================================================

CONF=/etc/turnserver.conf
STATE_DIR=/etc/turn-launcher
CERT_DIR=/etc/coturn/certs
LOG_DIR=/var/log/turnserver
UFW_BEFORE=/etc/ufw/before.rules

if [[ -t 1 ]]; then
  BOLD=$'\033[1m'; RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RESET=$'\033[0m'
else
  BOLD=''; RED=''; GREEN=''; YELLOW=''; RESET=''
fi

say() { printf '%s\n' "$*"; }
step() { printf '\n%s[%s]%s %s\n' "$BOLD" "$1" "$RESET" "$2"; }
warn() { printf '%sВНИМАНИЕ:%s %s\n' "$YELLOW" "$RESET" "$*" >&2; }
die() { printf '\n%sОШИБКА:%s %s\n\n' "$RED" "$RESET" "$*" >&2; exit 1; }

trap 'printf "\n%sСкрипт остановился на строке %s. Скопируйте весь текст выше и покажите тому, кто вам помогает.%s\n" "$RED" "$LINENO" "$RESET" >&2' ERR

usage() {
  cat <<'EOF'
Использование (от root):
  bash setup-turn.sh ВНЕШНИЙ_IP
  bash setup-turn.sh ВНЕШНИЙ_IP ваш.домен

ВНЕШНИЙ_IP — публичный адрес сервера из письма или панели хостера (например 203.0.114.7).
Домен нужен только для TLS (turns:). Он должен уже указывать на этот IP (A-запись в DNS).
EOF
}

# ------------------------- проверки перед началом -------------------------

IP="${1:-}"
DOMAIN="${2:-}"

[[ -n $IP ]] || { usage; exit 1; }
[[ $EUID -eq 0 ]] || die "Запустите от root (под пользователем root или через sudo): sudo bash setup-turn.sh $IP"

valid_ipv4() {
  local ip=$1 part
  [[ $ip =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  local IFS=.
  for part in $ip; do
    ((10#$part <= 255)) || return 1
  done
}

valid_ipv4 "$IP" || die "«$IP» не похоже на IP-адрес. Нужен вид 203.0.114.7 (четыре числа через точку)."
if [[ $IP =~ ^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.) ]]; then
  die "$IP — внутренний адрес, из интернета он не виден. Нужен внешний (публичный) IP сервера."
fi

if [[ -n $DOMAIN ]]; then
  DOMAIN="${DOMAIN,,}"
  [[ $DOMAIN =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] ||
    die "«$DOMAIN» не похоже на домен. Нужен вид turn.example.com (без http:// и без слэшей)."
fi

# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in
  ubuntu | debian) ;;
  *) die "Скрипт рассчитан на Ubuntu 22.04/24.04 (у вас ${PRETTY_NAME:-неизвестная система})." ;;
esac
say "Система: ${PRETTY_NAME:-?}"

# Опечатка в IP — самая частая ошибка. Сверяем с тем, как сервер виден из интернета.
SEEN_IP=""
for url in https://api.ipify.org https://ifconfig.me; do
  SEEN_IP="$(curl -4 -fsS --max-time 6 "$url" 2>/dev/null | tr -d '[:space:]' || true)"
  valid_ipv4 "$SEEN_IP" && break
  SEEN_IP=""
done
if [[ -n $SEEN_IP && $SEEN_IP != "$IP" && ${FORCE_IP:-0} != 1 ]]; then
  die "Вы указали $IP, а из интернета этот сервер виден как $SEEN_IP. Скорее всего, нужно указать $SEEN_IP.
Если вы точно уверены в своём IP, запустите так: FORCE_IP=1 bash setup-turn.sh $IP ${DOMAIN}"
fi
[[ -n $SEEN_IP ]] || warn "Не удалось проверить, виден ли сервер из интернета как $IP. Убедитесь, что IP указан верно."

if [[ -n $DOMAIN ]]; then
  DOMAIN_IPS="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk '{print $1}' | sort -u || true)"
  if ! grep -qx -- "$IP" <<<"$DOMAIN_IPS"; then
    die "Домен $DOMAIN сейчас указывает на «${DOMAIN_IPS:-никуда}», а не на $IP.
Создайте у регистратора домена A-запись $DOMAIN → $IP, подождите 5-30 минут и запустите скрипт снова.
Если домен не нужен, запустите без него: bash setup-turn.sh $IP"
  fi
  if ((!$([[ -f /etc/nginx/timor-stream.conf ]] && echo 1 || echo 0))) && ss -H -ltn 'sport = :80' 2>/dev/null | grep -q .; then
    die "Порт 80 занят другой программой, а он нужен Let's Encrypt для выдачи сертификата. Освободите его или запустите без домена."
  fi
fi

# ------------------------- вспомогательные функции -------------------------

# Случайная строка из букв и цифр. Без head/tr в конвейере: при pipefail это давало бы ложные ошибки.
gen_secret() {
  local s
  while :; do
    s="$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9')"
    if ((${#s} >= 32)); then
      printf '%s' "${s:0:32}"
      return
    fi
  done
}

# Ключ пользователя для coturn: MD5 от «логин:realm:пароль». Так пароль не лежит на диске открытым текстом в turnserver.conf.
ha1() { printf '0x%s' "$(printf '%s' "$1:$2:$3" | md5sum | cut -d' ' -f1)"; }

wait_listening() {
  for _ in $(seq 1 20); do
    if ss -H -lun "sport = :$TURN_PORT" 2>/dev/null | grep -q . &&
      ss -H -ltn "sport = :$TURN_PORT" 2>/dev/null | grep -q .; then
      return 0
    fi
    sleep 1
  done
  return 1
}

# ------------------------- 1. пакеты -------------------------

step "1/9" "Устанавливаю coturn, ufw, fail2ban и вспомогательные пакеты (1-3 минуты)"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
PKGS=(coturn ufw fail2ban curl ca-certificates openssl iproute2 vnstat logrotate)
[[ -n $DOMAIN ]] && PKGS+=(certbot)
apt-get update -qq -o DPkg::Lock::Timeout=300
apt-get install -y -qq -o DPkg::Lock::Timeout=300 "${PKGS[@]}" >/dev/null
say "Готово."

# ------------------------- 2. логин и пароль -------------------------

step "2/9" "Готовлю логин и пароль"
REALM="${DOMAIN:-timorlauncher}"
TURN_USER=""
TURN_PASS=""
if [[ -f $CREDS_FILE ]]; then
  TURN_USER="$(sed -n 's/^LOGIN=//p' "$CREDS_FILE" | head -n1)"
  TURN_PASS="$(sed -n 's/^PASSWORD=//p' "$CREDS_FILE" | head -n1)"
fi
if [[ $TURN_USER =~ ^[A-Za-z0-9_]{6,}$ && $TURN_PASS =~ ^[A-Za-z0-9]{24,}$ ]]; then
  say "Сервер уже настраивался: оставляю прежние логин и пароль (сменить: bash rotate-credentials.sh)."
else
  TURN_USER="timor_$(openssl rand -hex 4)"
  TURN_PASS="$(gen_secret)"
  say "Созданы новые логин и пароль."
fi
KEY="$(ha1 "$TURN_USER" "$REALM" "$TURN_PASS")"

# ------------------------- 3. файрвол -------------------------

step "3/9" "Настраиваю файрвол (ufw), SSH остаётся открытым"

# Порт SSH определяем несколькими способами, чтобы не закрыть себе доступ.
SSH_PORTS=()
add_ssh_port() {
  local p=$1 known
  [[ $p =~ ^[0-9]+$ ]] || return 0
  for known in "${SSH_PORTS[@]}"; do [[ $known == "$p" ]] && return 0; done
  SSH_PORTS+=("$p")
}
if [[ -n ${SSH_CONNECTION:-} ]]; then add_ssh_port "${SSH_CONNECTION##* }"; fi
if command -v sshd >/dev/null 2>&1; then
  while read -r p; do add_ssh_port "$p"; done < <(sshd -T 2>/dev/null | awk '$1=="port"{print $2}')
fi
while read -r p; do add_ssh_port "$p"; done < <(ss -H -ltnp 2>/dev/null | awk '/"sshd"/{n=split($4,a,":"); print a[n]}')
((${#SSH_PORTS[@]} > 0)) || SSH_PORTS=(22)
say "Порт(ы) SSH: ${SSH_PORTS[*]}"

ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
for p in "${SSH_PORTS[@]}"; do ufw allow "$p/tcp" comment 'SSH' >/dev/null; done
ufw allow "$TURN_PORT/udp" comment 'TURN udp' >/dev/null
ufw allow "$TURN_PORT/tcp" comment 'TURN tcp' >/dev/null
ufw allow "$ALT_TCP_PORT/tcp" comment 'TURN tcp 443' >/dev/null
# Если стоит видеосервер, порт 443 делит nginx (см. server/media/setup.sh): перенаправление не нужно.
MUX=0
[[ -f /etc/nginx/timor-stream.conf ]] && MUX=1
ufw allow "$RELAY_MIN_PORT:$RELAY_MAX_PORT/udp" comment 'TURN relay' >/dev/null
if [[ -n $DOMAIN ]]; then
  ufw allow "$TLS_PORT/tcp" comment 'TURN tls' >/dev/null
  ufw allow 80/tcp comment 'Lets Encrypt' >/dev/null
fi

# TCP 443 → 3478: coturn сам слушает только свой порт, поэтому на 443 ставим перенаправление.
[[ -f $UFW_BEFORE.bak-timor ]] || cp -p "$UFW_BEFORE" "$UFW_BEFORE.bak-timor"
sed -i '/^# BEGIN timor-turn$/,/^# END timor-turn$/d' "$UFW_BEFORE"
NAT_BLOCK="$(mktemp)"
((MUX)) || cat >"$NAT_BLOCK" <<EOF
# BEGIN timor-turn
*nat
:PREROUTING ACCEPT [0:0]
-A PREROUTING -p tcp --dport $ALT_TCP_PORT -j REDIRECT --to-ports $TURN_PORT
COMMIT
# END timor-turn

EOF
NEW_RULES="$(mktemp)"
INSERTED=0
while IFS= read -r line || [[ -n $line ]]; do
  if ((INSERTED == 0)) && [[ $line == '*filter' ]]; then
    cat "$NAT_BLOCK" >>"$NEW_RULES"
    INSERTED=1
  fi
  printf '%s\n' "$line" >>"$NEW_RULES"
done <"$UFW_BEFORE"
((INSERTED == 1)) || die "В $UFW_BEFORE не найдена строка *filter, перенаправление порта 443 не добавлено."
cat "$NEW_RULES" >"$UFW_BEFORE"
rm -f "$NAT_BLOCK" "$NEW_RULES"

ufw --force enable >/dev/null
ufw reload >/dev/null
say "Файрвол включён."

# ------------------------- 4. сертификат -------------------------

TLS=no
TLS_NOTE="домен не указан"
if [[ -n $DOMAIN ]]; then
  step "4/9" "Получаю сертификат Let's Encrypt для $DOMAIN"
  CERTBOT_EMAIL=(--register-unsafely-without-email)
  [[ -n ${LE_EMAIL:-} ]] && CERTBOT_EMAIL=(--email "$LE_EMAIL")
  CHALLENGE=(--standalone --preferred-challenges http)
  ((MUX)) && CHALLENGE=(--webroot -w /var/www/acme)
  if certbot certonly --non-interactive --agree-tos --keep-until-expiring \
    "${CHALLENGE[@]}" "${CERTBOT_EMAIL[@]}" -d "$DOMAIN"; then
    install -d -m 750 -o root -g turnserver "$CERT_DIR"
    # после каждого продления сертификат копируется для coturn, и coturn перезапускается
    install -d /etc/letsencrypt/renewal-hooks/deploy
    cat >/etc/letsencrypt/renewal-hooks/deploy/turn-launcher.sh <<EOF
#!/bin/sh
# Создан setup-turn.sh: отдаёт обновлённый сертификат coturn.
set -e
install -m 640 -o root -g turnserver /etc/letsencrypt/live/$DOMAIN/fullchain.pem $CERT_DIR/fullchain.pem
install -m 640 -o root -g turnserver /etc/letsencrypt/live/$DOMAIN/privkey.pem $CERT_DIR/privkey.pem
systemctl try-restart coturn
EOF
    chmod 755 /etc/letsencrypt/renewal-hooks/deploy/turn-launcher.sh
    /etc/letsencrypt/renewal-hooks/deploy/turn-launcher.sh
    TLS=yes
    TLS_NOTE="включён, сертификат для $DOMAIN"
    if ! certbot renew --dry-run --quiet >/dev/null 2>&1; then
      warn "Пробное продление сертификата не прошло. Сертификат выдан, но автопродление может не сработать: проверьте, что порт 80 открыт у хостера."
    fi
  else
    TLS_NOTE="НЕ ВКЛЮЧЁН: Let's Encrypt не выдал сертификат"
    warn "Сертификат получить не удалось (см. сообщение выше). Продолжаю БЕЗ TLS: адреса turn: будут работать, turns: нет."
    warn "Исправьте причину (обычно DNS или закрытый порт 80 у хостера) и запустите скрипт ещё раз с тем же доменом."
  fi
else
  step "4/9" "Сертификат пропущен: домен не указан"
  say "Без домена будут работать только адреса turn: по UDP и TCP. Адрес turns: (TLS) без домена невозможен."
fi

# ------------------------- 5. конфигурация coturn -------------------------

step "5/9" "Записываю настройки coturn"
[[ -f $CONF.orig ]] || cp -p "$CONF" "$CONF.orig" 2>/dev/null || true

LOCAL_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i=1;i<=NF;i++) if ($i=="src") {print $(i+1); exit}}' || true)"
EXTERNAL_IP="$IP"
# если у сервера внутренний адрес за NAT хостера, coturn нужно знать оба
if [[ -n $LOCAL_IP && $LOCAL_IP != "$IP" ]]; then
  EXTERNAL_IP="$IP/$LOCAL_IP"
  say "Сервер видит свой адрес как $LOCAL_IP (за NAT хостера), внешний — $IP."
fi

install -d -m 755 -o turnserver -g turnserver "$LOG_DIR"
install -d -m 755 "$STATE_DIR"

NEW_CONF="$(mktemp)"
{
  cat <<EOF
# managed-by: timor-turn
# Файл создан скриптом setup-turn.sh и перезаписывается при его повторном запуске.
# Логин и пароль меняет rotate-credentials.sh (строка user=...). Не правьте её вручную.

# ---- порты ----
listening-port=$TURN_PORT
min-port=$RELAY_MIN_PORT
max-port=$RELAY_MAX_PORT

# ---- адрес сервера ----
external-ip=$EXTERNAL_IP
realm=$REALM

# ---- доступ только по логину и паролю ----
lt-cred-mech
user=$TURN_USER:$KEY

# ---- защита ----
fingerprint
no-cli
no-multicast-peers
# звонкам нужны только UDP-адреса; TCP-посредник (RFC 6062) отключён
no-tcp-relay

# ---- лимиты (значения в начале setup-turn.sh) ----
user-quota=$USER_QUOTA
total-quota=$TOTAL_QUOTA
max-bps=$MAX_BPS

# ---- запрещаем соединяться с внутренними и служебными адресами, чтобы сервер нельзя было ----
# ---- использовать для доступа во внутренние сети. Собственный IP сервера НЕ запрещён:      ----
# ---- через него связываются два собеседника, которым обоим нужен посредник.                 ----
denied-peer-ip=0.0.0.0-0.255.255.255
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=100.64.0.0-100.127.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.0.0.0-192.0.0.255
denied-peer-ip=192.0.2.0-192.0.2.255
denied-peer-ip=192.168.0.0-192.168.255.255
denied-peer-ip=198.18.0.0-198.19.255.255
denied-peer-ip=198.51.100.0-198.51.100.255
denied-peer-ip=203.0.113.0-203.0.113.255
denied-peer-ip=224.0.0.0-255.255.255.255
denied-peer-ip=::
denied-peer-ip=::1
denied-peer-ip=::ffff:0.0.0.0-::ffff:255.255.255.255
denied-peer-ip=fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff
denied-peer-ip=fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff

# ---- журнал (ротация: /etc/logrotate.d/turn-launcher) ----
log-file=$LOG_DIR/turn.log
simple-log
EOF
  if [[ $TLS == yes ]]; then
    cat <<EOF

# ---- TLS (turns:) ----
tls-listening-port=$TLS_PORT
cert=$CERT_DIR/fullchain.pem
pkey=$CERT_DIR/privkey.pem
no-tlsv1
no-tlsv1_1
no-dtls
EOF
  else
    cat <<'EOF'

# ---- TLS выключен: домена нет или сертификат не получен ----
no-tls
no-dtls
EOF
  fi
} >"$NEW_CONF"
install -m 640 -o root -g turnserver "$NEW_CONF" "$CONF"
rm -f "$NEW_CONF"

# запуск coturn как службы: на разных версиях Ubuntu этот файл нужен или безвреден
if [[ -f /etc/default/coturn ]]; then
  if grep -q '^#\?TURNSERVER_ENABLED=' /etc/default/coturn; then
    sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn
  else
    echo 'TURNSERVER_ENABLED=1' >>/etc/default/coturn
  fi
fi

# автоперезапуск при сбое и достаточный лимит открытых соединений
install -d /etc/systemd/system/coturn.service.d
cat >/etc/systemd/system/coturn.service.d/timor.conf <<'EOF'
[Service]
Restart=always
RestartSec=5
LimitNOFILE=65535
EOF

# ротация журнала: раз в день, хранить 14 дней
cat >/etc/logrotate.d/turn-launcher <<EOF
$LOG_DIR/turn.log {
    daily
    rotate 14
    missingok
    notifempty
    compress
    delaycompress
    copytruncate
    su turnserver turnserver
}
EOF

# ------------------------- 6. запуск -------------------------

step "6/9" "Запускаю coturn и включаю автозапуск"
systemctl daemon-reload
systemctl enable coturn >/dev/null 2>&1
systemctl restart coturn
wait_listening || {
  journalctl -u coturn -n 30 --no-pager 2>/dev/null || true
  die "coturn не начал слушать порт $TURN_PORT. Последние строки журнала показаны выше."
}
say "coturn запущен."

# ------------------------- 7. защита SSH и учёт трафика -------------------------

step "7/9" "Включаю fail2ban (защита SSH от подбора пароля) и счётчик трафика vnstat"
SSH_PORT_LIST="$(
  IFS=,
  echo "${SSH_PORTS[*]}"
)"
cat >/etc/fail2ban/jail.d/timor-sshd.local <<EOF
[sshd]
enabled = true
port = $SSH_PORT_LIST
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable fail2ban >/dev/null 2>&1
systemctl restart fail2ban
systemctl enable vnstat >/dev/null 2>&1 || true
systemctl restart vnstat >/dev/null 2>&1 || true
say "Готово."

# ------------------------- 8. самопроверка -------------------------

step "8/9" "Проверяю, что всё работает"
FAILS=0
ok() { printf '  %s✔%s %s\n' "$GREEN" "$RESET" "$*"; }
bad() { printf '  %s✘%s %s\n' "$RED" "$RESET" "$*"; FAILS=$((FAILS + 1)); }

check() { # check "описание" команда...
  local what=$1
  shift
  if "$@"; then ok "$what"; else bad "$what: НЕТ"; fi
}
listening() { ss -H "$1" "sport = :$2" 2>/dev/null | grep -q .; }

check "служба coturn запущена" systemctl is-active --quiet coturn
check "автозапуск при перезагрузке включён" systemctl is-enabled --quiet coturn

check "порт $TURN_PORT/udp слушается" listening -lun "$TURN_PORT"
check "порт $TURN_PORT/tcp слушается" listening -ltn "$TURN_PORT"
if [[ $TLS == yes ]]; then
  check "порт $TLS_PORT/tcp (TLS) слушается" listening -ltn "$TLS_PORT"
  if echo | timeout 8 openssl s_client -connect "127.0.0.1:$TLS_PORT" -servername "$DOMAIN" 2>/dev/null | grep -q 'Protocol *: TLS'; then
    ok "TLS-рукопожатие проходит"
  else
    bad "TLS-рукопожатие не проходит"
  fi
fi

if ((MUX)); then
  ok "порт $ALT_TCP_PORT делит nginx (видео и TURN)"
elif iptables -t nat -S PREROUTING 2>/dev/null | grep -q -- "--dport $ALT_TCP_PORT .*REDIRECT --to-ports $TURN_PORT"; then
  ok "TCP $ALT_TCP_PORT перенаправлен на $TURN_PORT"
else
  bad "перенаправление TCP $ALT_TCP_PORT → $TURN_PORT не найдено (адрес turn:$IP:$ALT_TCP_PORT?transport=tcp не заработает)"
fi
UFW_STATUS="$(ufw status 2>/dev/null || true)"
if grep -q '^Status: active' <<<"$UFW_STATUS"; then ok "файрвол включён"; else bad "файрвол не включён"; fi
for p in "${SSH_PORTS[@]}"; do
  if grep -Eq "^$p/tcp +ALLOW" <<<"$UFW_STATUS"; then
    ok "SSH (порт $p) открыт в файрволе"
  else
    bad "SSH (порт $p) НЕ найден в правилах файрвола"
  fi
done
if fail2ban-client status sshd >/dev/null 2>&1; then
  ok "fail2ban следит за SSH"
else
  bad "fail2ban не отвечает (защита SSH не работает, но на звонки это не влияет)"
fi

# Главная проверка: сервер действительно выдаёт адрес-посредник по этим логину и паролю.
# Пир 192.0.2.1 запрещён в denied-peer-ip, поэтому наружу никакие данные не уходят.
if command -v turnutils_uclient >/dev/null 2>&1; then
  OUT="$(timeout 25 turnutils_uclient -v -n 1 -m 1 -l 10 -u "$TURN_USER" -w "$TURN_PASS" -p "$TURN_PORT" -e 192.0.2.1 127.0.0.1 2>&1 || true)"
  if grep -q 'Received relay addr' <<<"$OUT"; then
    ok "вход по логину и паролю работает, сервер выдаёт адрес-посредник"
  else
    bad "сервер не принял логин и пароль или не выдал адрес-посредник"
  fi
fi

# ------------------------- 9. итог -------------------------

umask 077
cat >"$CREDS_FILE" <<EOF
# Данные TURN-сервера для TimorLauncher. Файл читает только root.
SERVER=$IP
DOMAIN=$DOMAIN
LOGIN=$TURN_USER
PASSWORD=$TURN_PASS
EOF
chmod 600 "$CREDS_FILE"

step "9/9" "Итог"
if ((FAILS > 0)); then
  printf '\n%sНе все проверки прошли (%s). Посмотрите отметки ✘ выше и журнал: journalctl -u coturn -n 50 --no-pager%s\n' "$RED" "$FAILS" "$RESET"
fi

URLS=("turn:$IP:$TURN_PORT?transport=udp" "turn:$IP:$TURN_PORT?transport=tcp" "turn:$IP:$ALT_TCP_PORT?transport=tcp")
[[ $TLS == yes ]] && URLS+=("turns:$DOMAIN:$TLS_PORT?transport=tcp")

LINE='================================================================================'
printf '\n%s\n' "$LINE"
printf '%s  ДАННЫЕ ДЛЯ ЛАУНЧЕРА%s\n' "$BOLD" "$RESET"
printf '%s\n\n' "$LINE"
printf '%s  Адреса для лаунчера (скопируйте все строки, по одной в строке):%s\n\n' "$BOLD" "$RESET"
for u in "${URLS[@]}"; do printf '      %s\n' "$u"; done
printf '\n'
printf '%s  ЛОГИН:   %s%s\n' "$BOLD" "$TURN_USER" "$RESET"
printf '%s  ПАРОЛЬ:  %s%s\n\n' "$BOLD" "$TURN_PASS" "$RESET"
printf '  TLS (turns:): %s\n' "$TLS_NOTE"
if [[ $TLS != yes ]]; then
  printf '  Без домена работают только turn: по UDP и TCP. Для большинства сетей этого достаточно.\n'
fi
printf '\n  Те же данные сохранены на сервере: cat %s\n' "$CREDS_FILE"
printf '  Дальше: лаунчер → Настройки → «Сеть звонков (TURN)» → вставьте адреса, логин и пароль →\n'
printf '  «Проверить» → «Применить».\n'
printf '%s\n' "$LINE"

((FAILS == 0)) || exit 1
