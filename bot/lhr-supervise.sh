#!/usr/bin/env bash
# Сторож для сервера: публичный HTTPS-адрес игры через localhost.run (SSH-туннель),
# сам туннель идёт через локальный прокси (Сота/sing-box), бот — с актуальной ссылкой.
# Если туннель упал или localhost.run выдал новый адрес — бот перезапускается и обновляет кнопку «Играть».
#
# Нужны: TELEGRAM_BOT_TOKEN, TG_PROXY (http://127.0.0.1:1080), игра на 127.0.0.1:$PORT, nc.openbsd.

set -u
cd "$(dirname "$0")/.."
: "${TELEGRAM_BOT_TOKEN:?нужен TELEGRAM_BOT_TOKEN}"
PORT="${PORT:-8080}"
SOCKS="${TUNNEL_SOCKS:-direct}"
LOG="${TUNNEL_LOG:-/tmp/lhr.log}"
TUN=""; BOT=""; URL=""; TUN_AT=0

stop_bot() { [ -n "$BOT" ] && { kill "$BOT" 2>/dev/null; wait "$BOT" 2>/dev/null; }; BOT=""; }
# Туннель гасится отдельно: бот при падении туннеля продолжает работать со старой ссылкой
# и перезапускается, только когда появился новый адрес.
stop_tunnel() { [ -n "$TUN" ] && { kill "$TUN" 2>/dev/null; wait "$TUN" 2>/dev/null; }; TUN=""; }
stop_all() { stop_bot; stop_tunnel; }
trap 'stop_all; exit 0' INT TERM

start_tunnel() {
  rm -f "$LOG"
  TUN_AT=$(date +%s)
  # По умолчанию напрямую (сервер достаёт localhost.run сам): прокси Соты перезапускается
  # и рвал туннель. TUNNEL_SOCKS=host:port — снова через прокси.
  local px=()
  [ "$SOCKS" != "direct" ] && px=(-o "ProxyCommand=nc.openbsd -X 5 -x $SOCKS %h %p")
  ssh -T -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
    -o TCPKeepAlive=yes "${px[@]}" \
    -R "80:127.0.0.1:$PORT" nokey@localhost.run > "$LOG" 2>&1 < /dev/null &
  TUN=$!
}

latest_url() { grep -ao 'https://[a-z0-9.-]*\.lhr\.life' "$LOG" 2>/dev/null | tail -1; }

while true; do
  [ -z "$TUN" ] || ! kill -0 "$TUN" 2>/dev/null && {
    [ -n "$TUN" ] && echo "$(date +%T) туннель упал, поднимаю заново"
    stop_tunnel; start_tunnel; sleep 5
  }
  u=$(latest_url)
  # Туннель жив, но адреса нет дольше минуты — завис, перезапускаем.
  if [ -z "$u" ] && [ $(( $(date +%s) - TUN_AT )) -gt 60 ]; then
    echo "$(date +%T) туннель без адреса больше минуты, перезапуск"
    stop_tunnel; start_tunnel; sleep 5; continue
  fi
  # Первый запуск или бот ещё не стартовал — стартуем с последним известным адресом.
  [ -z "$BOT" ] && [ -n "$URL" ] && { GAME_URL="$URL" node bot/bot.mjs & BOT=$!; }
  if [ -n "$u" ] && [ "$u" != "$URL" ]; then
    URL="$u"
    echo "$(date +%T) адрес игры: $URL"
    stop_bot
    GAME_URL="$URL" node bot/bot.mjs &
    BOT=$!
  fi
  [ -n "$BOT" ] && ! kill -0 "$BOT" 2>/dev/null && { echo "$(date +%T) бот упал, перезапуск"; GAME_URL="$URL" node bot/bot.mjs & BOT=$!; }
  sleep 5
done
