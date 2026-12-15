#!/usr/bin/env bash
#
# rotate-credentials.sh — смена логина и пароля TURN-сервера (например, если они утекли).
#
# Запускать от root на сервере, где уже выполнен setup-turn.sh:
#
#   bash rotate-credentials.sh
#
# Скрипт создаёт НОВЫЕ логин и пароль, старые перестают работать сразу. Звонки, которые идут
# через сервер-посредник прямо сейчас, оборвутся (прямые соединения не затронуты).
# После запуска впишите новые данные в лаунчер (Настройки → Сеть звонков (TURN) → Проверить → Применить).
#
set -Eeuo pipefail

CONF=/etc/turnserver.conf
CREDS_FILE=/root/turn-launcher-credentials.txt
TURN_PORT=3478

if [[ -t 1 ]]; then
  BOLD=$'\033[1m'; RED=$'\033[31m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RESET=$'\033[0m'
else
  BOLD=''; RED=''; GREEN=''; YELLOW=''; RESET=''
fi
say() { printf '%s\n' "$*"; }
warn() { printf '%sВНИМАНИЕ:%s %s\n' "$YELLOW" "$RESET" "$*" >&2; }
die() { printf '\n%sОШИБКА:%s %s\n\n' "$RED" "$RESET" "$*" >&2; exit 1; }
trap 'printf "\n%sСкрипт остановился на строке %s. Скопируйте весь текст выше и покажите тому, кто вам помогает.%s\n" "$RED" "$LINENO" "$RESET" >&2' ERR

[[ $EUID -eq 0 ]] || die "Запустите от root: sudo bash rotate-credentials.sh"
if ! grep -qs '^# managed-by: timor-turn' "$CONF"; then
  die "Не найден файл $CONF, созданный setup-turn.sh. Сначала запустите bash setup-turn.sh ВНЕШНИЙ_IP"
fi
[[ "$(grep -c '^user=' "$CONF")" == 1 ]] || die "В $CONF должна быть ровно одна строка user=. Запустите setup-turn.sh заново."

REALM="$(sed -n 's/^realm=//p' "$CONF" | head -n1)"
[[ -n $REALM ]] || die "В $CONF не найдена строка realm=. Запустите setup-turn.sh заново."

SERVER=""
DOMAIN=""
OLD_USER=""
OLD_PASS=""
if [[ -f $CREDS_FILE ]]; then
  SERVER="$(sed -n 's/^SERVER=//p' "$CREDS_FILE" | head -n1)"
  DOMAIN="$(sed -n 's/^DOMAIN=//p' "$CREDS_FILE" | head -n1)"
  OLD_USER="$(sed -n 's/^LOGIN=//p' "$CREDS_FILE" | head -n1)"
  OLD_PASS="$(sed -n 's/^PASSWORD=//p' "$CREDS_FILE" | head -n1)"
fi
if [[ -z $SERVER ]]; then
  # файла с данными нет: берём адрес из настроек coturn
  SERVER="$(sed -n 's/^external-ip=//p' "$CONF" | head -n1 | cut -d/ -f1)"
fi
HAS_TLS=no
grep -q '^tls-listening-port=' "$CONF" && HAS_TLS=yes
TLS_PORT="$(sed -n 's/^tls-listening-port=//p' "$CONF" | head -n1)"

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
ha1() { printf '0x%s' "$(printf '%s' "$1:$2:$3" | md5sum | cut -d' ' -f1)"; }

# Проверка: сервер выдаёт адрес-посредник по этим логину и паролю (пир 192.0.2.1 запрещён, данные наружу не уходят).
relay_ok() {
  local out
  out="$(timeout 25 turnutils_uclient -v -n 1 -m 1 -l 10 -u "$1" -w "$2" -p "$TURN_PORT" -e 192.0.2.1 127.0.0.1 2>&1 || true)"
  grep -q 'Received relay addr' <<<"$out"
}

NEW_USER="timor_$(openssl rand -hex 4)"
NEW_PASS="$(gen_secret)"
NEW_KEY="$(ha1 "$NEW_USER" "$REALM" "$NEW_PASS")"

say "Меняю логин и пароль…"
BACKUP="$CONF.bak-$(date +%Y%m%d-%H%M%S)"
cp -p "$CONF" "$BACKUP"
TMP="$(mktemp)"
sed "s|^user=.*|user=$NEW_USER:$NEW_KEY|" "$CONF" >"$TMP"
install -m 640 -o root -g turnserver "$TMP" "$CONF"
rm -f "$TMP"

systemctl restart coturn
READY=no
for _ in $(seq 1 20); do
  if ss -H -lun "sport = :$TURN_PORT" 2>/dev/null | grep -q . && ss -H -ltn "sport = :$TURN_PORT" 2>/dev/null | grep -q .; then
    READY=yes
    break
  fi
  sleep 1
done
if [[ $READY != yes ]]; then
  # возвращаем рабочую настройку, чтобы не оставить сервер сломанным
  install -m 640 -o root -g turnserver "$BACKUP" "$CONF"
  systemctl restart coturn || true
  die "coturn не запустился с новыми данными. Прежние логин и пароль возвращены. Подробности: journalctl -u coturn -n 50 --no-pager"
fi

# резервная копия хранит старый ключ: после успешной смены она не нужна
rm -f "$BACKUP"

printf '\nПроверяю:\n'
FAILS=0
if command -v turnutils_uclient >/dev/null 2>&1; then
  if relay_ok "$NEW_USER" "$NEW_PASS"; then
    printf '  %s✔%s новые логин и пароль работают\n' "$GREEN" "$RESET"
  else
    printf '  %s✘%s новые логин и пароль НЕ приняты сервером\n' "$RED" "$RESET"
    FAILS=$((FAILS + 1))
  fi
  if [[ -n $OLD_USER && -n $OLD_PASS ]]; then
    if relay_ok "$OLD_USER" "$OLD_PASS"; then
      printf '  %s✘%s старые данные всё ещё работают: что-то пошло не так\n' "$RED" "$RESET"
      FAILS=$((FAILS + 1))
    else
      printf '  %s✔%s старые данные больше не работают\n' "$GREEN" "$RESET"
    fi
  fi
fi

umask 077
cat >"$CREDS_FILE" <<EOF
# Данные TURN-сервера для TimorLauncher. Файл читает только root.
SERVER=$SERVER
DOMAIN=$DOMAIN
LOGIN=$NEW_USER
PASSWORD=$NEW_PASS
EOF
chmod 600 "$CREDS_FILE"

URLS=("turn:$SERVER:$TURN_PORT?transport=udp" "turn:$SERVER:$TURN_PORT?transport=tcp" "turn:$SERVER:443?transport=tcp")
[[ $HAS_TLS == yes && -n $DOMAIN ]] && URLS+=("turns:$DOMAIN:${TLS_PORT:-5349}?transport=tcp")

LINE='================================================================================'
printf '\n%s\n' "$LINE"
printf '%s  НОВЫЕ ДАННЫЕ ДЛЯ ЛАУНЧЕРА%s\n' "$BOLD" "$RESET"
printf '%s\n\n' "$LINE"
printf '%s  ЛОГИН:   %s%s\n' "$BOLD" "$NEW_USER" "$RESET"
printf '%s  ПАРОЛЬ:  %s%s\n\n' "$BOLD" "$NEW_PASS" "$RESET"
printf '  Адреса (если не менялись, остаются прежними):\n'
for u in "${URLS[@]}"; do printf '      %s\n' "$u"; done
printf '\n  Что сделать дальше:\n'
printf '   1. В лаунчере под аккаунтом создателя: Настройки → «Сеть звонков (TURN)».\n'
printf '   2. Впишите новые логин и пароль, нажмите «Проверить», затем «Применить».\n'
printf '   Пока вы не применили новые данные в лаунчере, звонки через сервер-посредник не пройдут\n'
printf '   (прямые звонки работают).\n'
printf '\n  Данные сохранены на сервере: cat %s\n' "$CREDS_FILE"
printf '%s\n' "$LINE"

((FAILS == 0)) || exit 1
