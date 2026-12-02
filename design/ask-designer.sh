#!/usr/bin/env bash
# Заказ дизайнеру в Antigravity CLI: ./design/ask-designer.sh "что нарисовать"
# Скрипт сам поднимает dev-сервер на :5199 и гасит его в конце (иначе agy ждёт его вечно).
# Лог пишется в design/logs/<время>.log; модель можно сменить через DESIGNER_MODEL.
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p design/logs design/shots
# Очередь: одновременно работает только один заказ (замок — каталог).
until mkdir design/logs/.lock 2>/dev/null; do sleep 10; done
trap 'rmdir design/logs/.lock 2>/dev/null' EXIT
log="design/logs/$(date +%Y%m%d-%H%M%S).log"
model="${DESIGNER_MODEL:-gemini-4-hydrogen-high}"
npx vite --port 5199 --strictPort >design/logs/vite.log 2>&1 &
vite=$!
trap 'kill $vite 2>/dev/null; taskkill //F //T //PID $vite >/dev/null 2>&1; rmdir design/logs/.lock 2>/dev/null' EXIT
prompt="Use the designer skill (.agents/skills/designer/SKILL.md) — read it first and follow it exactly.
The dev server is ALREADY running at http://localhost:5199 — never start servers or other background processes yourself.
Task: $*"
timeout 60m agy -p "$prompt" --model "$model" --dangerously-skip-permissions 2>&1 | tee "$log"
