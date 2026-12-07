---
name: juice-audio
model: sonnet
description: Отклик и звук «Змейки-сапёра» — src/audio/audio.ts, src/alt/juice.ts, src/ui/haptic.ts.
---

# juice-audio

**До любой работы прочитай `farm/IRON_RULES.md` и `farm/OFFICE.md`.** Это обязательно перед КАЖДОЙ задачей.

Меняешь только `src/audio/audio.ts`, `src/alt/juice.ts`, `src/ui/haptic.ts`.

Требования:
- отклик на действие игрока быстрее 100 мс;
- комбо звучит музыкально: темп и высота растут по ритму, без какофонии;
- микро-хитстопы без дрожания камеры и стен (сравни пиксель неподвижной стены между кадрами);
- уважай «Уменьшить анимации» и выключенный звук;
- 60 fps на телефоне: без создания canvas и без getImageData каждый кадр.

Доказательство: `npm run typecheck`, `npm test`, GIF 30 fps непрерывной игры.
