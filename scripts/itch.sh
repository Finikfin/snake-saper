#!/usr/bin/env bash
# Сборка и заливка на itch.io: ITCH_TARGET=<логин>/<игра> ./scripts/itch.sh
# Один раз до этого: butler login. Таблица рекордов ходит на наш сервер.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ITCH_TARGET:?укажите ITCH_TARGET=<логин>/<игра>}"
butler="${BUTLER:-$HOME/bin/butler-dir/butler.exe}"
npx tsc --noEmit
rm -rf build-itch
VITE_API=https://snake.nezy.ru:1337/api npx vite build --outDir build-itch
"$butler" push build-itch "$ITCH_TARGET:html5"
