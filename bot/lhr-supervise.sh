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
SOCKS="${TUNNEL_SOCKS:-127.0.0.1:1080}"
LOG="${TUNNEL_LOG:-/tmp/lhr.log}"
TUN=""; BOT=""; URL=""

stop_bot() { [ -n "$BOT" ] && { kill "$BOT" 2>/dev/null; wait "$BOT" 2>/dev/null; }; BOT=""; }
stop_all() { stop_bot; [ -n "$TUN" ] && { kill "$TUN" 2>/dev/null; wait "$TUN" 2>/dev/null; }; TUN=""; URL=""; }
trap 'stop_all; exit 0' INT TERM

start_tunnel() {
  rm -f "$LOG"
  ssh -T -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
    -o "ProxyCommand=nc.openbsd -X 5 -x $SOCKS %h %p" \
    -R "80:127.0.0.1:$PORT" nokey@localhost.run > "$LOG" 2>&1 < /dev/null &
  TUN=$!
}

latest_url() { grep -ao 'https://[a-z0-9.-]*\.lhr\.life' "$LOG" 2>/dev/null | tail -1; }

while true; do
  [ -z "$TUN" ] || ! kill -0 "$TUN" 2>/dev/null && {
    [ -n "$TUN" ] && echo "$(date +%T) туннель упал, поднимаю заново"
    stop_all; start_tunnel; sleep 5
  }
  u=$(latest_url)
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
