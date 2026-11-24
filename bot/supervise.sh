#!/usr/bin/env bash
# Сторож: держит временный туннель Cloudflare и бота живыми.
# Если адрес игры перестал отвечать — поднимает новый туннель и перезапускает бота с новой ссылкой
# (бот сам обновит кнопку «Играть» во всех известных чатах).
#
# Нужны: TELEGRAM_BOT_TOKEN, CLOUDFLARED (путь к cloudflared), игра на http://localhost:4173 (vite preview).
# Запуск: TELEGRAM_BOT_TOKEN=... CLOUDFLARED=/path/cloudflared bash bot/supervise.sh

set -u
cd "$(dirname "$0")/.."
: "${TELEGRAM_BOT_TOKEN:?нужен TELEGRAM_BOT_TOKEN}"
CF="${CLOUDFLARED:-cloudflared}"
PORT="${PORT:-4173}"
LOG="${TUNNEL_LOG:-$(mktemp)}"
# TUNNEL_PROTOCOL=http2 — если UDP/QUIC через роутер нестабилен.
PROTO_ARGS=()
[ -n "${TUNNEL_PROTOCOL:-}" ] && PROTO_ARGS=(--protocol "$TUNNEL_PROTOCOL")
TUN=""
BOT=""

# Код ответа адреса игры. CHECK_EDGE=1 — стучаться прямо на узел Cloudflare (адрес узла берём
# по api.trycloudflare.com), минуя DNS: DNS роутера кэширует «нет такого имени» для свежих адресов.
probe() {
  local extra=()
  if [ -n "${CHECK_EDGE:-}" ]; then
    local ip
    ip=$(getent ahostsv4 api.trycloudflare.com 2>/dev/null | awk 'NR==1{print $1}')
    [ -n "$ip" ] && extra=(--connect-to "::$ip:")
  fi
  curl -s -o /dev/null -w '%{http_code}' -m "$1" "${extra[@]}" "$URL"
}

stop_all() {
  [ -n "$BOT" ] && kill "$BOT" 2>/dev/null
  [ -n "$TUN" ] && kill "$TUN" 2>/dev/null
  # Туннель гасится плавно и может висеть — добиваем, чтобы копии не копились.
  [ -n "$TUN$BOT" ] && { sleep 2; kill -9 $TUN $BOT 2>/dev/null; }
  # На Windows kill по PID из Git Bash не всегда добивает дочерние процессы.
  command -v taskkill >/dev/null && { taskkill //F //IM cloudflared.exe >/dev/null 2>&1; }
  BOT=""; TUN=""
}
trap 'stop_all; exit 0' INT TERM

start_all() {
  stop_all
  # Новый файл, а не обрезка: старый процесс мог ещё писать в прежний.
  rm -f "$LOG"
  "$CF" tunnel --no-autoupdate "${PROTO_ARGS[@]}" --url "http://127.0.0.1:$PORT" > "$LOG" 2>&1 &
  TUN=$!
  URL=""
  for _ in $(seq 1 60); do
    # api.trycloudflare.com встречается в сообщениях об ошибках — это не адрес игры.
    URL=$(grep -ao 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | grep -v '//api\.' | head -1)
    [ -n "$URL" ] && break
    sleep 1
  done
  [ -z "$URL" ] && { echo "$(date +%T) туннель не дал адрес, повтор"; return 1; }
  # Ждём, пока адрес начнёт отвечать.
  ok=""
  for _ in $(seq 1 30); do
    [ "$(probe 8)" = 200 ] && { ok=1; break; }
    sleep 2
  done
  [ -z "$ok" ] && { echo "$(date +%T) туннель $URL не отвечает, повтор"; return 1; }
  echo "$(date +%T) туннель: $URL"
  GAME_URL="$URL" node bot/bot.mjs &
  BOT=$!
}

until start_all; do sleep 5; done
fails=0
while sleep 30; do
  code=$(probe 10)
  if [ "$code" = 200 ] && kill -0 "$BOT" 2>/dev/null; then
    fails=0
    continue
  fi
  fails=$((fails + 1))
  echo "$(date +%T) проверка не прошла ($code), попытка $fails"
  if [ $fails -ge 3 ] || ! kill -0 "$BOT" 2>/dev/null; then
    echo "$(date +%T) перезапуск туннеля и бота"
    until start_all; do sleep 5; done
    fails=0
  fi
done
