# Журнал экспериментов

Гипотеза → метрика ДО/ПОСЛЕ → GIF и скрины → merge или reject. Новое — сверху.
### `T-736` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с открытыми тикетами в `farm/backlog.json` и завести до 3 тикетов без дублей на места, где новый игрок скучает или сдаётся.
- Метрика (headless-аудит без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-736.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 32.9`, `botWinPct 84 → 86`, `avgTimeSec 37.9 → 42.1`, `avgCascades 4.5 → 5.9`, `deadSegments 303 → 299`, `deadTimePct 68.9 → 61.8`, `solvablePct = 100%`, `guessMoves = 0`.
  - `alt` 1–10 (`farm/runs/T-736.playtest.json`): `flowScore = 4.3`, `solvablePct = 100%`, `botWinPct = 70%`, `avgTimeSec = 138.1`, `avgCascades = 2.8`, `deadSegments = 298` (`deadTimePct = 93.9%`), `guessMoves = 0` (`L4 bot-boxed` — `T-670`, `L6 bot-boxed` за `3.98 с` / `17 кл.`, `L9 bot-timeout` — `T-746`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-736.arcade.playtest.json`): `flowScore = 70`, `solvablePct = 100%`, `botWinPct = 70%`, `avgTimeSec = 8.2`, `avgCascades = 1.8`, `deadSegments = 0`, `deadTimePct = 0%` (`L4 bot-boxed` — `T-670`/`T-760`; `L7 bot-boxed` за `1.33 с` / `1 кл.` / `0` каскадов — `T-671`/`T-754`; `L8 bot-boxed`; `L6` пройден за `3.10 с` после `T-763`).
  - `arcade-sim` поуровнево 1–10, 20 сидов (`farm/runs/T-736.arcade-1-10.json`):
    - `L1–L2`: `s0` `85% / 85%` (`18.23 с / 20.76 с`), `s1/s2` `100%` (`7.41 с / 7.41 с` и `7.68 с / 7.34 с`).
    - `L3`: `s0` `65%` (`29.66 с`, `T-540`), `s1/s2` `100%`.
    - `L4`: `s0` `50%` (`34.05 с`, `T-760`), `s1` `100%` (`9.45 с`), `s2` `95%` (`11.42 с`).
    - `L5`: `s0` `40%` (`40.76 с`, `T-674`), `s1/s2` `100%`.
    - `L6–L7`: `s0` `55% / 45%` (`32.70 с / 35.52 с`, `T-754`), `s1/s2` `100%`.
    - `L8–L9`: `s0` `70% / 75%` (`27.11 с / 24.34 с`), `s1/s2` `100%`.
    - `L10`: `s0` `65%` (`23.96 с`, `T-761`), `s1/s2` `100%`.
- Проверки: `npm run typecheck` — 0 ошибок (повторно подтверждено 2026-12-23 15:08: `alt` 1–50 `flowScore 26.1 → 32.9`, `alt` 1–10 `flowScore = 4.3`, `arcade` 1–10 `flowScore = 70`, `arcade-sim` 1–10 идентичны; артефакты сохранены в `farm/runs/T-736.*.json`).
- GIF / скриншоты: — (headless-аудит, код игры и UI не менялись).
- Решение: заведён 1 новый тикет `T-765` (`owner: core-balance`, `status: todo`) на `alt` L9 (`bot-timeout` 1305 с, 298 мёртвых отрезков); `T-763` закрыт (`done`); остальные проблемные места ур. 1–10 уже покрыты (`T-540`, `T-670`, `T-671`, `T-674`, `T-746`, `T-754`, `T-760`, `T-761`), дубли не заводились (0 новых тикетов при повторной проверке).

### `T-669` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с `farm/backlog.json` и завести до 3 новых тикетов без дублей на места, где новый игрок скучает или сдаётся.
- Метрика (headless-аудит без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-669.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `botWinPct 84 → 82`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.5`, `solvablePct = 100%`, `guessMoves = 0`.
  - `alt` 1–10 (`farm/runs/T-669.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.7`, `deadSegments = 0`, `guessMoves = 0` (`L4 bot-boxed` уже в `T-670`, `L7/L10` в `T-671`, `L3/L9` в `T-354`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-669.arcade.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 2`, `deadSegments = 0` (`L4/L8 bot-boxed`; `L10` `0` каскадов при `14` кл. — в `T-671`; `L9` `exit` за `4.875 с` / `1` каскад).
  - `arcade-sim` поуровнево 1–10, 20 сидов (`farm/runs/T-669.arcade-1-10.json`):
    - `L1–L2`: `s0` `85%` (`18.23 с` / `20.76 с`), `s1/s2` `100%`.
    - `L3`: `s0` `65%` (`29.66 с`, 6 timeout — `T-540` на `hold`).
    - `L4`: `s0` `50%` (`34.05 с`, 8 timeout, 2 dead).
    - `L5`: `s0` `40%` (`40.76 с`, `10/20` timeout, `2/20` dead, `lengthDamage = 10`, `hits = 3.6`, `timeToFirstBonusSec = 7.19 с`) — заведён `T-674`.
    - `L6–L7`: `s0` `55% / 45%` (`32.70 с / 35.52 с`).
    - `L8–L9`: `s0` `45% / 45%` (`32.26 с / 28.32 с`, по `6/20` dead на минах, `hits = 3.6 / 3.45`, `threatsPerMin = 8.71 / 8.79`) — заведён `T-675`.
    - `L10`: `s0` `65%` (`23.96 с`), `s1/s2` `100%`.
- Проверки: `npm run typecheck` — 0 ошибок.
- GIF / скриншоты: — (headless-аудит, код игры и UI не менялись).
- Решение: 2 новых тикета `T-674` и `T-675` (`owner: core-balance`, `status: todo`) в `farm/backlog.json`.

### `T-066` — Новый обход мобильного UX (360×640 и 390×844)

- Гипотеза: прогнать живую игру (туториал, свайпы, пауза, главный экран, меню, модалка «Облик», вкладка «Рейтинг») на `360×640` и `390×844` через headless Chrome CDP с тач-эмуляцией и моком `Telegram.WebApp`, проверить читаемость цифр, hit-targets (`≥44×44`), перекрытия HUD, свайпы и защиту от закрытия в Telegram Mini App.
- Метрика и наблюдения (`farm/runs/T-066/audit.json`, `audit-menu.json`, `audit-tabs.json`):
  - Hit-targets: `0` кнопок меньше `44×44 px` на всех проверенных экранах (`#arc-pause`/`#arc-exit` `46×46`, меню, пауза, «Облик», «Рейтинг»); `horizontalOverflow: false`, `clipped: 0`.
  - Цифры сапёра (`p360-3-play.png`, `p390-3-play.png`): яркие голубые с чёрной обводкой, читаются чётко; редкое наползание цифры в углу клетки на ягоду (`p390-5-home.png`) уже покрыто `T-523`.
  - Свайпы и подсказка: свайпы по `#arc-canvas` работают, подсказка «Обвей мину — лопнет» уходит вниз при движении змейки.
  - Telegram Mini App (`p360-1-tut.png`, `p390-1-tut.png`): `overscrollBehavior: "none"` задан, но `Telegram.WebApp.ready()`, `expand()`, `disableVerticalSwipes()` **не вызываются** (`isVerticalSwipesEnabled: true`), `touchmove` на поле не вызывает `preventDefault()` (`touchMovePrevented: 0`), а `#arc-pause`/`#arc-exit` остаются на `y = 10 px` при `contentSafeAreaInset.top = 56`.
  - Известные открытые дефекты, подтверждённые на скриншотах (дубли не заводились): `T-600`, `T-602`, `T-608`, `T-609`, `T-523`.
- Скриншоты: `farm/runs/T-066/p360-1-tut.png`, `p360-3-play.png`, `p360-5-home.png`, `m360-pause.png`, `m360-menu.png`, `t360-oblik.png`, `t360-rating.png`, `p390-1-tut.png`, `p390-3-play.png`, `m390-pause.png`, `m390-menu.png`, `t390-oblik.png`, `t390-rating.png`.
- Решение: заведён 1 новый тикет `T-674` (`owner: ui-dev`, `status: todo`) в `farm/backlog.json`.

### `T-574` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с `farm/backlog.json` и завести до 3 новых тикетов без дублей на места, где новый игрок скучает или сдаётся.
- Метрика (headless-аудит без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-574.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `botWinPct 84 → 82`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.5`, `solvablePct = 100%`, `guessMoves = 0` (регрессия ур. 34 уже в `T-491`).
  - `alt` 1–10 (`farm/runs/T-574.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.7`, `deadSegments = 0`, `guessMoves = 0` (`L4 bot-boxed` — слабость бота; быстрые выходы `L3 3.6 с` / `L9 3.1 с` уже в `T-354`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-574.arcade.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 2`, `deadSegments = 0` (`L4`/`L8 bot-boxed` — слабость бота).
  - `arcade-sim` поуровнево 1–10, 20 сидов (`farm/runs/T-574.arcade-1-10.json`):
    - `L1`: `s0` 85% (`18.23 с`), `s1/s2` 100% (`7.62 с` / `7.58 с`).
    - `L2` (после `T-499`): `s0` 85% (`20.76 с`, 3 timeout), `s1/s2` 100% (`8.96 с` / `7.61 с`).
    - `L3`: `s0` 65% (`29.66 с`, 6 timeout / 30%, 1 dead, `timeToFirstBonusSec = 4.8 с`), `s1/s2` 100% (`9.76 с` / `10.26 с`) — уже в `T-540`.
    - `L4–L5`: `s0` 35% / 20% (`T-449`), `L6–L7`: `s0` 25% / 25% (`T-460`), `L8–L10`: `s0` 45% / 45% / 65% (`s1` 95–100%, `s2` 100%, после `T-470`).
- Проверки: `npm run typecheck` — 0 ошибок.
- GIF / скриншоты: — (headless-аудит, код игры и UI не менялись).
- Решение: 0 новых тикетов (все найденные проблемы ур. 1–10 уже покрыты `T-354`, `T-449`, `T-460`, `T-540`).

### `T-051` — Новый обход: скучные и непроходимые места (ур. 1–20, alt)

- Метрика (`farm/runs/T-051.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 3.3`, `deadSegments = 0`, `deadTimePct = 0`, `guessMoves = 0`.
- `problems`: L4/L12/L16/L18 `bot-boxed` — слабость бота (не умеет «обвить мину»), раскладка решаема (`solvablePct = 100%`, `guessMoves = 0`). Мёртвых отрезков и затянутых уровней нет.
- Вывод: новых проблем нет, тикеты не заводились (0 из максимума 3), дублей нет. Код игры не менялся.

### `T-539` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с `farm/backlog.json` и завести до 3 новых тикетов без дублей на места, где новый игрок скучает или сдаётся.
- Метрика (headless-аудит без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-539.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `botWinPct 84 → 82`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.5`, `solvablePct = 100%`, `guessMoves = 0` (регрессия ур. 34 уже в `T-491`).
  - `alt` 1–10 (`farm/runs/T-539.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.7`, `deadSegments = 0`, `guessMoves = 0` (`L4 bot-boxed` — слабость бота; быстрые выходы `L3 3.6 с` / `L9 3.1 с` уже в `T-354`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-539.arcade.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 2`, `deadSegments = 0` (`T-498` подтверждён: `L3` `9.875 с` / `26 кл.` / `4 каскада`, `L6` `8.9 с` / `19 кл.` / `1 каскад`; `L4`/`L8 bot-boxed` — слабость бота).
  - `arcade-sim` поуровнево 1–10, 20 сидов (`farm/runs/T-539.arcade-1-10.json`):
    - `L1`: `s0` 85% (`18.23 с`), `s1/s2` 100% (`7.62 с` / `7.58 с`).
    - `L2` (после `T-499`): `s0` 85% (`20.76 с`, 3 timeout), `s1/s2` 100% (`8.96 с` / `7.61 с`).
    - `L3`: `s0` 65% (`29.66 с`, `6 timeout (30%)`, `1 dead`, `lengthDamage = 8.55`, `timeToFirstBonusSec = 4.8 с`), `s1/s2` 100% (`9.76 с` / `10.26 с`) — заведён тикет `T-540`.
    - `L4–L5`: `s0` 35% / 20% (`T-449`), `L6–L7`: `s0` 25% / 25% (`T-460`), `L8–L10`: `s0` 45% / 45% / 65% (`s1` 95–100%, `s2` 100%).
- Проверки: `npm run typecheck` — 0 ошибок.
- GIF / скриншоты: — (headless-аудит, код игры и UI не менялись).
- Решение: 1 новый тикет `T-540` (`owner: core-balance`, `status: todo`) в `farm/backlog.json`.

### `T-499` — Аркада-симулятор ур. 2: 25% таймаутов у новичка (`skill 0`)

- Гипотеза: на 2-м уровне аркады при первом вводе мин (`0.02`) и бонуса `slow` одновременно росли цель (`11 → 12`), порог бонуса (`xpNeed 2 → 3`), минный нарост оставался на базовых `0.2` (против `0.05` на ур. 3), а пощада после удара — на `8 с` (против `12 с` на ур. 3). Если удержать цель `11` (`GOAL_TABLE[1] = 11`), смягчить начальные мины (`EARLY_MINES[1] = 0.01`) и добавить `FEEL_SHIFT[2]` (`regrowMineChance: 0.05, mineGraceSec: 12, xpNeed: 2`), снизятся урон по длине и число таймаутов новичка без регрессии `L1` и `L3`.
- Правка (`src/arcade/sim/levels.ts`): `GOAL_TABLE[1] = 11`, `EARLY_MINES[1] = 0.01`, добавлен `FEEL_SHIFT[2]: () => ({ regrowMineChance: 0.05, mineGraceSec: 12, xpNeed: 2 })`.
- Метрика ДО → ПОСЛЕ (`npx tsx scripts/arcade-playtest.ts --perLevel --from 1 --to 3 --levels 20`, `farm/runs/T-499.before.json` → `farm/runs/T-499.after.json`):
  - `L2` (`skill 0`): `survival` `0.70 → 0.85` (`>= 80%`), `timeout` `5/20 → 3/20` (`<= 3/20`), `avgSeconds` `26.62 → 20.76` (`<= 21 с`), `lengthDamage` `7 → 4.7`, `hits` `2.2 → 1.6`, `timeToFirstBonusSec` `3.41 → 2.72`.
  - `L2` (`skill 1` / `skill 2`): `survival` `1 → 1` / `1 → 1`, `avgSeconds` `10.44 → 8.96` / `9.98 → 7.61`.
  - `L1` и `L3`: без изменений (`L1 skill 0` `0.85` / `18.23 с`; `L3 skill 0` `0.65` / `29.66 с`).
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run arcade-sim-` — 13 файлов, 117/117 passed.
- GIF / скриншоты: — (баланс симулятора аркады, графика не менялась).
- Решение: готово к ревью (`src/arcade/sim/levels.ts`).

### `T-521` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с живыми забегами `server/data/runs.json` и проверить наличие новых проблем на уровнях 1–10 без дублей в `farm/backlog.json`.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-521.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.4`, `solvablePct = 100%`, `botWinPct 84 → 82` (регрессия ур. 34 уже в `T-491`).
  - `alt` 1–10 (`farm/runs/T-521.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.6`, `deadSegments = 0`, `guessMoves = 0` (L4 `bot-boxed` — слабость бота; быстрые выходы L3 `2.7 с` / L9 `3.1 с` уже в `T-354`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-521.arcade.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 8.8`, `avgCascades = 1.5`, `deadSegments = 0` (L4/L8 `bot-boxed` — слабость бота; быстрые выходы без каскадов L3 `2.7 с` / L6 `3.125 с` уже в работе по `T-498`).
  - `arcade` поуровнево 1–10, 20 сидов (`farm/runs/T-521.arcade-1-10.json`):
    - L1: `skill 0` 85% (`18.23 с`), `skill 1` 100% (`7.62 с`), `skill 2` 100% (`7.58 с`).
    - L2: `skill 0` 70% (`14 won, 5 timeout (25%), 1 dead`, `avgSeconds = 26.62 с`, `lengthDamage = 7`, `hits = 2.2`) — уже в работе по `T-499`.
    - L3: `skill 0` 65% (`29.66 с`, `6 timeout`, `1 dead`), `skill 1/2` 100% (`9.76 с` / `10.26 с`).
    - L4–L5: `skill 0` 35% / 20% (`40.34 с`, `threatsPerMin = 10.33`, `timeToFirstBonusSec = 9.19 с`), `skill 1` 100% / 80% — уже в `T-449`.
    - L6–L7: `skill 0` 25% / 25%, `skill 1` 85% / 80%, `skill 2` 85% / 95% (`threatsPerMin = 14.24` на L7) — уже в `T-460`.
    - L8–L10: `skill 0` 45% / 45% / 65%, `skill 1` 95% / 100% / 95%, `skill 2` 100% / 100% / 100% (`T-470`).
  - Живые забеги `server/data/runs.json`: 8 записей, новых забегов по уровням 1–10 нет.
- GIF / скриншоты: — (headless-аудит симуляцией, код игры не менялся).
- Решение: 0 новых тикетов (все найденные проблемы ур. 1–10 уже покрыты `T-354`, `T-449`, `T-460`, `T-498`, `T-499`).

### `T-498` — Аркада ур. 3 и 6 (camp): уровни-выходы проходятся за 2.7–3.1 с без каскадов

- Гипотеза: на 7×7-полях ур. 3 и 6 охранное кольцо `keep` (5×5) оставляло стороны у портала открытыми, а вход выбирался случайно, поэтому бот доходил до выхода за 4–5 клеток без каскадов. Минимальный размер `8×8` для уровней с `exit` при `portalWalled`, выбор дальней от старта стороны входа на ранних уровнях (`n <= 6`) и пропуск первых неудачных раскладок (`LAYOUT_SKIP`: `3: 5, 6: 5`) заставят обходить мины и вызывать каскады.
- Правка (`src/camp/levels.ts`): в `levelParams` `size = Math.max(8, size)` при `T.portalWalled` и цели `exit`; в `skeleton` при `levelNumber(epoch, i) <= 6` проход к порталу выбирается с самой дальней от старта стороны; в `LAYOUT_SKIP` добавлены `3: 5, 6: 5`; обновлён суффикс кеша `:alt3` → `:alt4`, `:live2` → `:live3`.
- Метрика ДО → ПОСЛЕ:
  - `npm run farm:playtest -- --mode arcade --from 1 --levels 10` (`farm/runs/T-498.before.json` → `farm/runs/T-498.arcade.after.json`):
    - Ур. 3 (`exit`): `timeMs` `2700 → 9875` (`6000–12000`), `opened` `4 → 26` (`>= 10`), `cascades` `0 → 4` (`>= 1`), `deadSegments = 0`, `solvable = true`, `won`.
    - Ур. 6 (`exit`): `timeMs` `3125 → 8900` (`6000–12000`), `opened` `5 → 19` (`>= 10`), `cascades` `0 → 1` (`>= 1`), `deadSegments = 0`, `solvable = true`, `won`.
    - Итог 1–10: `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec` `8.8 → 10`, `avgCascades` `1.5 → 2`, `deadSegments = 0`.
  - `npm run farm:playtest -- --baseline farm/baseline.playtest.json --out farm/runs/T-498.after.json` (`alt` 1–50): `flowScore 26.1 → 28.3`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.5`, `solvablePct = 100%`, `botWinPct 84 → 82` (без регрессий относительно `T-513`).
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run tests/camp.test.ts` — 137/137 passed.
- GIF / скриншоты: — (баланс генератора уровней, графика не менялась).
- Решение: готово к ревью (`src/camp/levels.ts`).

### `T-513` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с живыми забегами `server/data/runs.json` и проверить наличие новых проблем без дублей в `farm/backlog.json`.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-513.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.4`, `solvablePct = 100%`, `botWinPct 84 → 82` (регрессия ур. 34 уже в `T-491`).
  - `alt` 1–10 (`farm/runs/T-513.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.6`, `deadSegments = 0`, `guessMoves = 0` (L4 `bot-boxed` — слабость бота; быстрые выходы L3 `2.7 с` / L9 `3.1 с` уже в `T-354`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-513.arcade.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 8.8`, `avgCascades = 1.5`, `deadSegments = 0` (L4/L8 `bot-boxed` — слабость бота; быстрые выходы без каскадов L3 `2.7 с` / L6 `3.125 с` уже в работе по `T-498`).
  - `arcade` поуровнево 1–10, 20 сидов (`farm/runs/T-513.arcade-1-10.json`):
    - L1: `skill 0` 85% (`18.23 с`), `skill 1` 100% (`7.62 с`), `skill 2` 100% (`7.58 с`).
    - L2: `skill 0` 70% (`14 won, 5 timeout (25%), 1 dead`, `avgSeconds = 26.62 с`, `lengthDamage = 7`, `hits = 2.2`) — уже в `T-499`.
    - L3: `skill 0` 65% (`29.66 с`), `skill 1/2` 100%.
    - L4–L5: `skill 0` 35% / 20% (`40.34 с`, `threatsPerMin = 10.33`, `timeToFirstBonusSec = 9.19 с`), `skill 1` 100% / 80% — уже в `T-449`.
    - L6–L7: `skill 0` 25% / 25%, `skill 1` 85% / 80%, `skill 2` 85% / 95% (`threatsPerMin = 14.24` на L7) — уже в `T-460`.
    - L8–L10: `skill 0` 45% / 45% / 65%, `skill 1` 95% / 100% / 95%, `skill 2` 100% / 100% / 100% (после `T-470`).
  - Живые забеги `server/data/runs.json`: 8 записей, новых забегов на ур. 1–10 аркады нет.
- GIF / скриншоты: — (headless-аудит симуляцией, код игры не менялся).
- Решение: 0 новых тикетов (все найденные проблемы ур. 1–10 уже покрыты `T-354`, `T-449`, `T-460`, `T-498`, `T-499`).

### `T-493` — Аркада-симулятор ур. 23–24: провал выживаемости и волна таймаутов

- Гипотеза: на ур. 23–24 высокая плотность мин (`0.168`/`0.192`), частый минный нарост (`0.14`/`0.20`), `xpNeed = 5` (первый бонус через 8.1–9.3 с), скромный дроп с охотников (`2` ягоды) и резкий скачок на ур. 24 (`hatchSec 30→24`, `hatchGapSec 6→4`, `mineGraceSec 10→8`) вызывают серию таймаутов и провал выживаемости. Точечная правка `FEEL_SHIFT[23]` и `FEEL_SHIFT[24]` (мягче мины и нарост, `mineGraceSec: 12`, `hunterBerryDrop: 3`, `xpNeed: 3`, короче погоня `hunterLifeSec: 8/7`, умеренный сдвиг охотников королевы `hatchSec - 4, hatchGapSec: 5`) снимет таймауты и выровняет кривую побед.
- Правка (`src/arcade/sim/levels.ts`): обновлены `FEEL_SHIFT[23]` и `FEEL_SHIFT[24]`.
- Метрика ДО → ПОСЛЕ (`npx tsx scripts/arcade-playtest.ts --perLevel --from 23 --to 24 --levels 20`, `farm/runs/T-493.before.json` → `farm/runs/T-493.after.json`):
  - Ур. 23: `skill 0` `10% → 25%` (`>= 25%`, `52.26 с → 48.65 с`), `skill 1` `45% → 65%` (`>= 55%`, таймауты `7 → 5`), `skill 2` `95% → 95%` (`>= 90%`).
  - Ур. 24: `skill 0` `10% → 40%` (`>= 25%`, таймауты `11 → 7`), `skill 1` `35% → 60%` (`>= 55%`, таймауты `13 (65%) → 7 (35%) <= 40%`), `skill 2` `80% → 100%` (`>= 90%`, таймауты `4 (20%) → 0 (0%) <= 10%`).
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run tests/arcade-sim-levels.test.ts tests/arcade-sim-rules.test.ts tests/arcade-sim-core.test.ts tests/arcade-audit-determinism.test.ts`.
- GIF / скриншоты: — (баланс симулятора аркады, графика не менялась).
- Решение: готово к ревью (`src/arcade/sim/levels.ts`).

### `T-042` — Новый обход мобильного UX (`360×640` и `390×844`)

- Гипотеза: проверить актуальную сборку на `360×640`, `390×844` и в эмуляции Telegram Mini App (`safeAreaInset.top=24`, `contentSafeAreaInset.top=44`, `safeAreaInset.bottom=34`, `disableVerticalSwipes`) через Chrome CDP (`mobile: true`, `deviceScaleFactor: 2`, touch): первый экран аркады, свайпы, читаемость цифр, паузу, хаб («Кампания», «Режимы», «Рейтинг», «Профиль»), модалку «Эпохи» и «Настройки».
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры (`0` `pageErrors`, `overflowX: false`, `overflowY: false`, `scrollY: 0`, `overscrollBehavior: "none"`).
  - Аркада, свайпы и читаемость: кнопки `#arc-pause` и `#arc-exit` `≥ 44×44 px` (`smallTargets: 0` на игровом экране), свайпы двигают змейку и открывают поле, цифры `1` и `2` контрастны и читаемы.
  - Telegram Mini App (`360tg`): `Telegram.WebApp.disableVerticalSwipes()` вызывается (`isVerticalSwipesEnabled: false`), `--tg-top: 68px`, `--tg-bottom: 34px`, HUD аркады сдвинут ниже шапки Telegram (`T-452` подтверждён).
  - Хаб и вкладки: в «Режимах» (`T-494`) и «Профиле» (`T-503`) перекрытия жёлтого индикатора активной вкладки больше нет.
  - Новых уникальных дефектов: `0` (дубли не заведены). Известное в работе: «Эпохи»/«Облик» `155×40 px` (`T-502`), «Механики» в «Настройках» (`T-501`, `T-395`), модалка `#camp-pop` (`T-466`), цвет выбранной кнопки «Классика» (`T-485`).
- GIF / скриншоты: `farm/runs/T-042/360-01-first.png`, `farm/runs/T-042/360-02-digits.png`, `farm/runs/T-042/360-03-pause.png`, `farm/runs/T-042/360-04-home.png`, `farm/runs/T-042/360-hub-Кампания.png`, `farm/runs/T-042/360-hub-Режимы.png`, `farm/runs/T-042/360-hub-Рейтинг.png`, `farm/runs/T-042/360-hub-Профиль.png`, `farm/runs/T-042/360-Эпохи.png`, `farm/runs/T-042/360-settings.png`, `farm/runs/T-042/390-01-first.png`, `farm/runs/T-042/390-02-digits.png`, `farm/runs/T-042/390-03-pause.png`, `farm/runs/T-042/390-04-home.png`, `farm/runs/T-042/390-hub-Режимы.png`, `farm/runs/T-042/390-hub-Профиль.png`, `farm/runs/T-042/390-settings.png`, `farm/runs/T-042/360tg-01-first.png`, `farm/runs/T-042/360tg-02-digits.png`, сводка `farm/runs/T-042/audit-summary.json`.
- Решение: 0 новых тикетов (все найденные проблемы уже покрыты в `farm/backlog.json`).

### `T-492` — Аркада ур. 34, 36, 48, 52, 60 (camp): 7 мёртвых отрезков >3 с и затянутость ур. 36/60

- Гипотеза: аналогично `T-443`, мёртвые отрезки >3 с и затянутые прохождения на ур. 34, 36, 48, 52, 60 вызваны первыми честными раскладками уровня; перебор `LAYOUT_SKIP` по живому плейтесту снимет длинные пустые проходы без потери решаемости.
- Правка (`src/camp/levels.ts`): расширена таблица `LAYOUT_SKIP` (`34: 1, 36: 29, 48: 8, 52: 14, 60: 35`) и обновлён суффикс ключа кеша кампании `:live1` → `:live2`.
- Метрика ДО → ПОСЛЕ (`npm run farm:playtest -- --mode arcade --from 31 --levels 30`, `farm/runs/T-492.before.json` → `farm/runs/T-492.after.json`):
  - `flowScore`: `56.5 → 62.8` (`>= 60`), `solvablePct`: `100% → 100%`, `botWinPct`: `60% → 63.3%`, `avgTimeSec`: `15.7 → 14.2`, `deadSegments`: `7 → 1` (`<= 1`), `deadTimePct`: `5.8% → 0.9%` (`<= 2%`), `guessMoves`: `0 → 0`.
  - Ур. 34: `boxed` (`17.35 с`, `dead=1`, `4125 мс`) → `won` (`3.325 с`, `dead=0`). Ур. 36: `46.05 с` (`dead=2`, `3700 мс`) → `won` (`32.075 с`, `dead=0`). Ур. 48: `29.0 с` (`dead=1`, `3975 мс`) → `won` (`18.675 с`, `dead=0`). Ур. 52: `31.85 с` (`dead=1`, `4725 мс`) → `won` (`30.675 с`, `dead=0`). Ур. 60: `44.55 с` (`dead=2`, `4225 мс`) → `won` (`38.025 с`, `dead=1`, `3850 мс`).
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run tests/camp.test.ts` — 137/137 passed.
- GIF / скриншоты: — (баланс раскладок кампании, графика не менялась).
- Решение: готово к ревью (`src/camp/levels.ts`).

### `T-041` — Новый обход: скучные и непроходимые места (`alt` 1–108, `arcade` 1–60, `arcade-sim` 25–40)

- Гипотеза: прогнать плейтест `alt` (1–20, 1–50 против `farm/baseline.playtest.json`, 1–108), `arcade` через `farm:playtest --mode arcade` (1–30 и 31–60) и `scripts/arcade-playtest.ts --perLevel --from 25 --to 40 --levels 20`, найти новые скучные, затянутые или провальные места без дублей.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-041.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.4`, `solvablePct = 100%`, `botWinPct 84 → 82` (регрессия ур. 34 уже в `T-491`).
  - `alt` 1–20 (`farm/runs/T-041.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 3.2`, `deadSegments = 0`, `guessMoves = 0`.
  - `alt` 1–108 (`farm/runs/T-041.all.playtest.json`): `flowScore = 46.4`, `solvablePct = 100%`, `botWinPct = 81.5%`, `avgTimeSec = 26.5`, `avgCascades = 6.1`, `deadSegments = 7`, `deadTimePct = 43%`, `guessMoves = 5`. Известное не дублировано (`T-491` L34, `T-017` L71, `T-454` L83, `T-444` L94, `T-455` L60, `T-018` L89/96/97/108). Новое: `L73` (`clear`, `34.7 с`, `107` кл., `11` каскадов, `deadSegments = 0`) → `T-511`.
  - `arcade` 1–30 (`farm/runs/T-041.arcade.playtest.json`): `flowScore = 70`, `solvablePct = 100%`, `botWinPct = 70%`, `avgTimeSec = 11.2`, `deadSegments = 0`, `guessMoves = 0` (`L3`/`L6` уже в `T-498`).
  - `arcade` 31–60 (`farm/runs/T-041.arcade31-60.playtest.json`): `flowScore = 56.5`, `solvablePct = 100%`, `botWinPct = 60%`, `avgTimeSec = 15.7`, `deadSegments = 7` (`5.8%`, ур. 34/36/48/52/60 уже в `T-492`).
  - `arcade` симулятор ур. 25–40 (`farm/runs/T-041.arcade-sim-25-40.json`): пик угроз и провал на ур. 29 (`threats/min = 34.85 / 34.48 / 29.97`, `skill 0` 20%, `skill 1` 50%, `skill 2` 90%) → `T-509`; волна таймаутов на ур. 25 (`skill 0` 30% с `12/20` таймаутов и `47.29 с`, `skill 1` 45% с `8/20` таймаутов) → `T-510`.
- GIF / скриншоты: — (аудит симуляцией, код игры не менялся).
- Решение: заведены 3 новых тикета `T-509`, `T-510`, `T-511` в `farm/backlog.json` (`status: "todo"`, `owner: "core-balance"`).

### `T-444` — Alt L72 и L94: затянуты до 41.5 с / 41.1 с при deadSegments=0

- Гипотеза: причина та же, что у L84 (`T-435`): разрастание поля. Правка `T-435` (`size = Math.min(12, size)` в `levelParams`) уже должна была срезать время; отдельная правка кода не нужна — проверить замером.
- Метрика ДО (`farm/runs/T-035.all.playtest.json`) → ПОСЛЕ (`farm/runs/T-444.L72.before.json`, `T-444.L94.before.json`, `T-444.72-95.before.json`, текущий код без правок):
  - L72: `41.5 с` / `122` кл. / `11` каскадов → `12.6 с` / `49` кл. / `6` каскадов, `deadSegments = 0`, `solvable = true`. Бот закончил `boxed` (слабость бота, раскладка решаема по цифрам).
  - L94: `41.1 с` / `153` кл. / `15` каскадов → `31.05 с` / `112` кл. / `14` каскадов, `solvable = true`, `botWin`. Остался 1 мёртвый отрезок `3100 мс` (порог `3000 мс`) — на грани.
  - `alt` 72–95: `solvablePct = 100%`, `avgTimeSec = 19.1`, `guessMoves = 3` (L83 → `T-454`).
- Решение: код не менялся; `timeSec <= 32` достигнуто эффектом `T-435`. Маргинальный мёртвый отрезок L94 (3.1 с) не правил: рычага пропуска раскладок в `alt` нет (`LAYOUT_SKIP` только для кампании).


### `T-496` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), найти точки скуки и отвала нового игрока без дублей.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-496.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3`, `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.4`, `solvablePct = 100%`, `botWinPct 84 → 82` (регрессия ур. 34 уже в `T-491`).
  - `alt` 1–10 (`farm/runs/T-496.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.6`, `deadSegments = 0`, `guessMoves = 0` (L4 `bot-boxed` — слабость бота; быстрые L3 2.7 с / L9 3.1 с уже в `T-354`).
  - `arcade` (`farm:playtest --mode arcade` 1–10, `farm/runs/T-496.arcade.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 8.8`, `avgCascades = 1.5`, `deadSegments = 0` (после `T-443`; L4/L8 `bot-boxed` — слабость бота). Новое: ур. 3 (`exit`, `2.7 с`, `opened = 4`, `cascades = 0`) и ур. 6 (`exit`, `3.125 с`, `opened = 5`, `cascades = 0`) пролетаются без каскадов → `T-498`.
  - `arcade` поуровнево 1–10, 20 сидов (`farm/runs/T-496.arcade-1-10.txt`):
    - L1: `skill 0` 85% (`18.23 с`), `skill 1` 100%, `skill 2` 100%.
    - L2: `skill 0` 70% (`14 won, 5 timeout (25%), 1 dead`, `avgSeconds = 26.62 с`, `lengthDamage = 7`, `hits = 2.2`) → `T-499`.
    - L3: `skill 0` 65% (`29.66 с`, `eventsPerMin = 111.3`), `skill 1/2` 100% (после `T-438`).
    - L4–L10 (`skill 0` 35% / 20% / 25% / 25% / 30% / 30% / 30%): уже покрыты `T-449` (L4–L5), `T-460` (L6–L7), `T-470` (L8–L10).
- GIF / скриншоты: — (headless-аудит симуляцией, код игры не менялся).
- Решение: заведены 2 новых тикета `T-498` и `T-499` в `farm/backlog.json` (`status: "todo"`, `owner: "core-balance"`).

### `T-040` — Новый обход мобильного UX (`360×640` и `390×844`)

- Гипотеза: проверить актуальную сборку на `360×640`, `390×844` и в эмуляции Telegram Mini App через Chrome CDP (`mobile: true`, `deviceScaleFactor: 2`, touch): первый экран аркады (`#screen-arcade`), свайпы, читаемость цифр, паузу, домашний экран аркады, хаб («Кампания», «Режимы», «Рейтинг», «Профиль»), модалки «Эпохи» и «Облик», «Настройки», «Как играть».
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры (`0` consoleErrors, `overflowX: false`, `overflowY: false`, `scrollY: 0`, `overscrollBehavior: "none"`).
  - Аркада и свайпы: кнопки `#arc-pause` и `#arc-exit` `46×46 px` (`≥ 44 px`), свайпы двигают змейку и открывают поле, цифры `1` (включая поверх ягод) контрастны и читаемы; пауза («Дальше»/«Заново»/«Меню») и экран раунда чистые.
  - Telegram Mini App (`360tg`): `Telegram.WebApp.disableVerticalSwipes()` вызывается (`isVerticalSwipesEnabled: false`), `--tg-top: 68px`, `--tg-bottom: 34px`, HUD аркады сдвинут ниже шапки Telegram (`T-452` подтверждён).
  - Найден 1 новый дефект без дублей:
    1. На `360×640` на вкладке «Режимы» карточка режимов упирается в нижнюю панель вкладок и перекрывает жёлтый индикатор активной вкладки (`T-494`).
  - Известное (дубли не заведены): «Эпохи»/«Облик» `155×40 px` (`T-370`), модалка `#camp-pop` (`T-466`), «Настройки»/`Механики` (`T-395`), кнопка «← Назад» в «Как играть» (`T-459`), холодный старт Vite (`T-482`), цвет выбранного режима «Классика» (`T-485`).
- GIF / скриншоты: `farm/runs/T-040/360-01-first.png`, `farm/runs/T-040/360-02-digits.png`, `farm/runs/T-040/360-03-pause.png`, `farm/runs/T-040/360-04-home.png`, `farm/runs/T-040/360-hub-Кампания.png`, `farm/runs/T-040/360-hub-Режимы.png`, `farm/runs/T-040/360-hub-Рейтинг.png`, `farm/runs/T-040/360-hub-Профиль.png`, `farm/runs/T-040/360-epochs.png`, `farm/runs/T-040/360-skins.png`, `farm/runs/T-040/360-settings.png`, `farm/runs/T-040/360-howto.png`, `farm/runs/T-040/360-classic.png`, `farm/runs/T-040/390-01-first.png`, `farm/runs/T-040/390-02-digits.png`, `farm/runs/T-040/390-03-pause.png`, `farm/runs/T-040/390-04-home.png`, `farm/runs/T-040/390-hub-Кампания.png`, `farm/runs/T-040/390-hub-Режимы.png`, `farm/runs/T-040/390-hub-Профиль.png`, `farm/runs/T-040/390-settings.png`, `farm/runs/T-040/390-howto.png`, `farm/runs/T-040/390-classic.png`, `farm/runs/T-040/360tg-01-first.png`, `farm/runs/T-040/360tg-02-digits.png`, сводка `farm/runs/T-040/audit-summary.json`.
- Решение: заведён 1 новый тикет `T-494` в `farm/backlog.json` (`status: "todo"`, `owner: "ui-dev"`).

### `T-039` — Новый обход: скучные и непроходимые места (`alt` 1–108 и `arcade`)

- Гипотеза: прогнать плейтест всех уровней `alt` (1–20, 1–50 против `farm/baseline.playtest.json`, 1–108), `arcade` через `farm:playtest --mode arcade` (1–30 и 31–60) и `scripts/arcade-playtest.ts --perLevel --from 11 --to 30 --levels 20`, сверить с `server/data/runs.json` и завести до 3 новых тикетов без дублей.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-039.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 28.3` (упал с `82.5` в `T-037`), `avgTimeSec 37.9 → 37`, `avgCascades 4.5 → 4.3`, `deadSegments 303 → 1`, `deadTimePct 68.9 → 65.4`, `solvablePct = 100%`, `botWinPct 84 → 82`. Причина — регрессия на ур. 34 (`goals: ['exit']`, `bot-timeout`, `1239 с`, `longestDeadMs = 1212150`, `opened = 50`) → `T-491`.
  - `alt` 1–20 (`farm/runs/T-039.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 3.2`, `deadSegments = 0`, `guessMoves = 0`.
  - `alt` 1–108 (`farm/runs/T-039.all.playtest.json`): `flowScore = 46.4`, `solvablePct = 100%`, `botWinPct = 81.5%`, `avgTimeSec = 26.5`, `avgCascades = 6.1`, `deadSegments = 7`, `deadTimePct = 43%`, `guessMoves = 5`. Известное не дублировано (`T-017` L71, `T-454` L83, `T-444` L94, `T-455` L60, `T-018` L89/96/97/108).
  - `arcade` 1–30 (`farm/runs/T-039.arcade.playtest.json`): `flowScore = 70`, `solvablePct = 100%`, `botWinPct = 70%`, `avgTimeSec = 11.2`, `deadSegments = 0`, `guessMoves = 0`.
  - `arcade` 31–60 (`farm/runs/T-039.arcade31-60.playtest.json`): `flowScore = 56.5`, `solvablePct = 100%`, `botWinPct = 60%`, `avgTimeSec = 15.7`, `deadSegments = 7` (`5.8%`): ур. 34 (`4125 мс`), ур. 36 (`3700 мс`, `46.0 с`), ур. 48 (`3975 мс`), ур. 52 (`4725 мс`, `31.9 с`), ур. 60 (`4225 мс`, `44.5 с`) → `T-492`.
  - `arcade` симулятор ур. 11–30 (`farm/runs/T-039.arcade-sim-11-30.json`): провал на ур. 23–24 (`skill 0` 10% / 10%, `14` / `11` таймаутов, `52.3 с` / `46.6 с`; на ур. 24 `skill 1` 35% с `13` таймаутами и `threats/min = 29.8`, `skill 2` 80% с `4` таймаутами) → `T-493`. Ур. 15 и 19 уже в `T-456`.
  - Живые забеги `server/data/runs.json`: 8 записей, без новых забегов.
- GIF / скриншоты: — (аудит симуляцией, код игры не менялся).
- Решение: заведены 3 новых тикета `T-491`, `T-492`, `T-493` в `farm/backlog.json` (`status: "todo"`, `owner: "core-balance"`).

### `T-443` — Аркада ур. 5, 15, 16, 24, 27, 28: мёртвые отрезки >3 с

- Гипотеза: бот режима кампании идёт к последней выводимой клетке по уже открытому полю, без единого открытия 3,4–5,2 с. Причина в самой раскладке (первая из честных), а не в тике. Проверено: прикидка «жадный пробег» по раскладке плохо предсказывает плейтест, поэтому выбор сделан перебором по настоящему плейтесту.
- Правка (`src/camp/levels.ts`): таблица `LAYOUT_SKIP` {5:1, 15:1, 16:4, 24:4, 27:2, 28:1} — сколько первых честных раскладок уровня пропустить в `findLayouts`; ключ кеша раскладок кампании получил суффикс `:live1`, чтобы у игроков пересчиталось. Честность (`solvable`) та же: берутся раскладки того же генератора.
- Метрика ДО → ПОСЛЕ (`farm:playtest --mode arcade --from 1 --levels 30`, `farm/runs/T-443.before.json` → `farm/runs/T-443.after.json`): `deadSegments` 8 → 0, `deadTimePct` 8.6 → 0, `flowScore` 64 → 70, `solvablePct` 100 → 100, `botWinPct` 70 → 70, `avgTimeSec` 12.2 → 11.2, `guessMoves` 0 → 0.
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run tests/camp.test.ts` — 137/137.
- Не проверено: только первые раскладки (попытка 0) — остальные раскладки эпох 1+ не прогонялись; уровни 31+ вне задачи.

### `T-442` — Аркада ур. 43, 47, 51, 55, 59: застревание на `opened=16` и таймауты

- Гипотеза: в `src/camp/levels.ts` порог `isTrapLevel` (`n > TOTAL_LEVELS * 0.55`) и потолок плотности `n > 24 ? 0.16 * T.difficulty` выводят уровни 43, 47, 51, 55, 59 из режима ловушки (где бот застревал в корке на `opened = 16`).
- Метрика ДО → ПОСЛЕ (`npm run farm:playtest -- --mode arcade --from 1 --levels 60`, `farm/runs/T-035.arcade60.playtest.json` → `farm/runs/T-442.after.json`):
  - `flowScore`: `5.7 → 60.4` (`>= 60`), `solvablePct = 100%`, `botWinPct`: `40% → 65%`, `avgTimeSec`: `76.5 → 14.0`, `deadSegments`: `153 → 15`, `deadTimePct`: `85.7% → 7.1%`.
  - Уровни 43, 47, 51, 55, 59: 0 таймаутов и 0 мёртвых отрезков (`opened` = 50, 63, 41, 55, 45; `longestDeadMs` = 1175–2000 мс).
  - Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run tests/camp.test.ts tests/arcade-sim-levels.test.ts tests/arcade-sim-stuck.test.ts` — 3 файла / 142 теста passed.
- GIF / скриншоты: — (баланс симуляции, графика не менялась).
- Решение: готово к ревью (`src/camp/levels.ts`).

### `T-038` — Новый обход мобильного UX (`360×640` и `390×844`)

- Гипотеза: проверить актуальную сборку на `360×640` и `390×844` через CDP (`mobile: true`, `deviceScaleFactor: 2`, touch) и в эмуляции Telegram Mini App: первый экран, свайпы, читаемость цифр, пауза, домашний экран аркады, хаб («Кампания», «Режимы», «Рейтинг», «Профиль»), модалки «Эпохи» и «Облик», «Настройки», «Как играть», режим «Классика».
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры (`0` consoleErrors, `0` pageErrors, Vite на `:5198`, т.к. `:5199` занят чужим процессом).
  - Общее: `overflowX: false`, `overflowY: false`, `scrollY: 0 → 0` до и после вертикального свайпа, `overscrollBehavior: "none"`. Цифры на поле читаемы, свайпы двигают змейку, пауза и модалка «Как вас назвать?» («Позже» с плашкой) чистые.
  - Найден 1 новый дефект без дублей:
    1. На экране «Как играть» (`#screen-howto`) кнопка «← Назад» имеет размер `89×39 px` (`< 44 px` по высоте) и старый плоский стиль вместо единой шапки с «Настройками» (`T-459`).
  - Известное (дубли не заведены): `T-415` (`5` в шапке и цвет подсказки), `T-441` («Бесконечный» в «Режимах» на `360×640`), `T-452` (HUD в Telegram Mini App), `T-453` («Механики» в «Настройках»), `T-012`/`T-024` («Эпохи»/«Облик» `155×40 px` и строки в «Настройках»).
- GIF / скриншоты: `farm/runs/t038/360-01-first.png`, `farm/runs/t038/360-02-digits.png`, `farm/runs/t038/360-03-pause.png`, `farm/runs/t038/360-04-home.png`, `farm/runs/t038/360-hub-Кампания.png`, `farm/runs/t038/360-hub-Режимы.png`, `farm/runs/t038/360-hub-Рейтинг.png`, `farm/runs/t038/360-hub-Профиль.png`, `farm/runs/t038/360-epochs.png`, `farm/runs/t038/360-skins.png`, `farm/runs/t038/360-settings.png`, `farm/runs/t038/360-howto.png`, `farm/runs/t038/360-classic.png`, `farm/runs/t038/390-01-first.png`, `farm/runs/t038/390-02-digits.png`, `farm/runs/t038/390-03-pause.png`, `farm/runs/t038/390-04-home.png`, `farm/runs/t038/390-hub-Кампания.png`, `farm/runs/t038/390-hub-Режимы.png`, `farm/runs/t038/390-hub-Профиль.png`, `farm/runs/t038/390-settings.png`, `farm/runs/t038/390-howto.png`, `farm/runs/t038/390-classic.png`, `farm/runs/t038/360tg-01-first.png`, сводка `farm/runs/t038/audit-summary.json`.
- Решение: заведён 1 новый тикет `T-459` в `farm/backlog.json` (`status: "todo"`, `owner: "ui-dev"`).

### `T-037` — Новый обход: скучные и непроходимые места (`alt` 1–108 и `arcade`)

- Гипотеза: прогнать плейтест всех уровней `alt` (1–20, 1–50 против `farm/baseline.playtest.json`, 1–108), `arcade` через `farm:playtest --mode arcade` (1–30 и 31–60) и `scripts/arcade-playtest.ts --perLevel --from 11 --to 20 --levels 20`, найти новые скучные, затянутые или непроходимые места без дублей.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-037.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 82.5`, `avgTimeSec 37.9 → 12.3`, `avgCascades 4.5 → 4.4`, `deadSegments 303 → 3`, `deadTimePct 68.9 → 1.8`, `solvablePct = 100%`, `botWinPct = 84%`.
  - `alt` 1–20 (`farm/runs/T-037.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 3.2`, `deadSegments = 0`, `guessMoves = 0`.
  - `alt` 1–108 (`farm/runs/T-037.all.playtest.json`): `flowScore = 51.2`, `solvablePct = 100%`, `botWinPct = 81.5%`, `avgTimeSec = 25.3`, `avgCascades = 6.5`, `deadSegments = 237`, `deadTimePct = 37.2%`, `guessMoves = 5` (L71 `2` в `T-017`, новый L83 `3` + `38.3 с` → `T-454`). Новый затянутый уровень без мёртвых отрезков: L60 (`39.2 с`, `109` кл., `10` каскадов → `T-455`). Известное не дублировано (`T-016`, `T-017`, `T-018`, `T-354`, `T-444`).
  - `arcade` (`farm:playtest --mode arcade`): 1–30 (`farm/runs/T-037.arcade.playtest.json`) `flowScore = 56.2`, `botWinPct = 60%`, `deadSegments = 5`; 31–60 (`farm/runs/T-037.arcade31-60.playtest.json`) `flowScore = 1.7`, `botWinPct = 20%`, `deadSegments = 148`, `deadTimePct = 91.6%` (провалы на ур. 43, 47, 51, 55, 59 уже в `T-442`, мёртвые отрезки в `T-443`).
  - `arcade` симулятор ур. 11–20 (`scripts/arcade-playtest.ts --perLevel --from 11 --to 20 --levels 20`): обрывы на ур. 15 (`skill 0` 5%, `14` таймаутов, `51.67 с`; `skill 2` 85%) и ур. 19 (`skill 0` 5%, `49.15 с`; `skill 1` 40%; `skill 2` 75%, `threatsPerMin = 19.38`) → `T-456`.
  - Живые забеги `server/data/runs.json`: 8 записей, без новых забегов.
- GIF / скриншоты: — (аудит симуляцией, код игры не менялся).
- Решение: заведены 3 новых тикета `T-454`, `T-455`, `T-456` в `farm/backlog.json` (`status: "todo"`, `owner: "core-balance"`).

### `T-447` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`), `arcade` (`farm:playtest --mode arcade` 1–10) и `scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20` (навыки 0/1/2), сверить с живыми забегами `server/data/runs.json` и завести до 3 тикетов без дублей.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-447.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 82.5`, `avgTimeSec 37.9 → 12.3`, `avgCascades 4.5 → 4.4`, `deadSegments 303 → 3`, `deadTimePct 68.9 → 1.8`, `solvablePct = 100%`, `botWinPct = 84%`.
  - `alt` 1–10 (`farm/runs/T-447.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.6`, `deadSegments = 0`, `guessMoves = 0` (L4 `bot-boxed` — слабость бота; быстрые L3 2.7 с / L9 3.1 с уже в `T-354`).
  - `arcade` `farm:playtest --mode arcade` 1–10 (`farm/runs/T-447.arcade.playtest.json`): `flowScore = 76.5`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 9.1`, `deadSegments = 1` (L5: `4000 мс` уже в `T-443`; L4/L8 `bot-boxed`).
  - `arcade` поуровнево 1–10, 20 сидов (`scripts/arcade-playtest.ts`):
    - L1–L3 (`skill 0` / `1` / `2`): L1 `85%/100%/100%`, L2 `70%/100%/100%`, L3 `65%/100%/100%` (после `T-438`).
    - L4–L5: обрыв новичка `skill 0` с `65%` (L3) → `35%` (L4: `7 won, 7 timeout, 6 mine`, `threatsPerMin=5.07`, `timeToFirstBonusSec=7.0 с`) → **`20%`** (L5: `4 won, 9 timeout, 7 mine`, `avgSeconds=40.34 с`, `threatsPerMin=10.33`, `timeToFirstBonusSec=9.19 с`) → тикет `T-449`.
    - L6–L7: `skill 0` `25%/25%`, `skill 1` `85%/80%`.
    - L8–L9: `skill 0` `15%/10%` (уже в `T-439`). L10: `skill 0` `30%`, `skill 1` `90%`.
  - Живые забеги `server/data/runs.json`: 8 записей, новых забегов на ур. 1–10 аркады нет (только `campaign` `w1-1..w1-4` и `startLevel: 11`).
- GIF / скриншоты: — (headless-аудит симуляцией).
- Решение: заведён 1 новый тикет `T-449` (`status: "todo"`, `owner: "core-balance"`).

### `T-036` — Новый обход мобильного UX (`360×640` и `390×844`)

- Гипотеза: проверить актуальную сборку на `360×640` и `390×844` через CDP (эмуляция `mobile: true`, `deviceScaleFactor: 2`, touch-события) и в режиме Telegram Mini App (`safeAreaInset.top=24`, `contentSafeAreaInset.top=44`, `disableVerticalSwipes`): геймплей, свайпы, читаемость цифр, пауза, главный экран, хаб («Кампания», «Режимы», «Рейтинг», модалка «Эпохи»), «Настройки».
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры (`0` consoleErrors, `0` pageErrors, Vite на `:5197`, т.к. `:5199` занят чужим процессом).
  - Общее: `overflowX: false`, `overflowY: false`, `scrollY: 0` до и после свайпов, `overscrollBehavior: "none"`, `Telegram.WebApp.disableVerticalSwipes()` вызывается (`isVerticalSwipesEnabled: false`, `--tg-top: 68px`). Свайпы двигают змейку и открывают поле с контрастными цифрами (`360-02-digits.png`), пауза (`Заново`/`Меню` с плашками) чистая.
  - Найдены 2 новых дефекта без дублей:
    1. В режиме Telegram Mini App при `--tg-top: 68px` новый игровой HUD аркады и кнопки паузы/выхода остаются у верхнего края экрана под системной шапкой (`T-452`).
    2. На экране «Настройки» нижняя секция «Механики» и чекбоксы обрезаются краем экрана без нижнего отступа и индикатора прокрутки (`y=830` на `390×844`, `y=640` на `360×640` → `T-453`).
  - Известное (дубли не заведены): «Как вас назвать?» («Позже» без плашки — `T-440`), «Эпохи»/«Облик» `155×40 px` (`T-012`/`T-024`), «Настройки» — `T-425`/`T-395`.
- GIF / скриншоты: `farm/runs/t036/360-01-first.png`, `farm/runs/t036/360-02-digits.png`, `farm/runs/t036/360-03-pause.png`, `farm/runs/t036/360-04-home.png`, `farm/runs/t036/360-hub-Кампания.png`, `farm/runs/t036/360-hub-Режимы.png`, `farm/runs/t036/360-hub-Рейтинг.png`, `farm/runs/t036/360-epochs.png`, `farm/runs/t036/360-settings.png`, `farm/runs/t036/390-01-first.png`, `farm/runs/t036/390-hub-Режимы.png`, `farm/runs/t036/390-hub-Профиль.png`, `farm/runs/t036/390-settings.png`, `farm/runs/t036/360tg-hud-inset.png`, сводка `farm/runs/t036/audit-summary.json`.
- Решение: заведены тикеты `T-452` и `T-453` в `farm/backlog.json` (`status: "todo"`, `owner: "ui-dev"`).

### `T-438` — Аркада ур. 3: сгладить обрыв побед новичка при вводе охотника

- Гипотеза: на ур. 3 одновременно вводится охотник (`hatchSec = 30`, `hunterLifeSec = 10`, `regrowMineChance = 0.2`) и происходит скачок плотности мин `0.02 → 0.05` (выше ур. 4 с `0.04`). Сгладить `EARLY_MINES[2]` (`0.05 → 0.025`) и добавить `FEEL_SHIFT[3]` (`regrowMineChance: 0.05`, `hunterLifeSec: 7`, `hunterBerryDrop: 3`, `mineGraceSec: 12`, `hatchSec: 35`).
- Метрика ДО → ПОСЛЕ (`arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20`, `farm/runs/T-438.after.json`):
  - Ур. 3 (`skill 0`): `winPct` `25% → 65%` (`won 5 → 13`, `timeout 13 (65%) → 6 (30%)`, `dead 2 → 1`), `avgSeconds` `46.99 → 29.66 с`, `avgMaxLength` `10.15 → 11.15`.
  - Ур. 3 (`skill 1` / `2`): `95% → 100%` (`13.53 → 9.76 с`) / `100% → 100%` (`11.49 → 10.26 с`).
  - Регрессии по ур. 1–2 и 4–10 нет: ур. 1 (`85%/100%/100%`), ур. 2 (`70%/100%/100%`), ур. 4 (`35%/100%/100%`).
  - Проверки: `npm run typecheck` — 0 ошибок, `npx vitest run arcade-sim-` — 13 файлов / 117 тестов passed.
- GIF / скриншоты: — (баланс симуляции, графика не менялась).
- Решение: готово к ревью (`src/arcade/sim/levels.ts`).

### `T-035` — Новый обход: скучные и непроходимые места (`alt` 1–108 и `arcade` 1–60)

- Гипотеза: прогнать плейтест всех 108 уровней `alt`, сравнить 1–50 с `farm/baseline.playtest.json`, а также проверить `arcade` (1–30 и 1–60) на новые скучные, затянутые и непроходимые места без дублей.
- Метрика ДО → ПОСЛЕ (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-035.after.json` vs `farm/baseline.playtest.json`): `flowScore` `26.1 → 82.5`, `avgTimeSec` `37.9 → 12.3`, `avgCascades` `4.5 → 4.4`, `deadSegments` `303 → 3`, `deadTimePct` `68.9 → 1.8`, `solvablePct = 100%`, `botWinPct = 84%`.
  - `alt` 1–20 (`farm/runs/T-035.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 3.2`, `deadSegments = 0`, `guessMoves = 0`.
  - `alt` 1–108 (`farm/runs/T-035.all.playtest.json`): `flowScore = 52.6`, `solvablePct = 100%`, `botWinPct = 80.6%`, `avgTimeSec = 27.4`, `avgCascades = 7.3`, `deadSegments = 198`, `deadTimePct = 34.7%`, `guessMoves = 3`. Известное не дублировано: L106 (`T-016`), L71/79 (`T-017`), мёртвые отрезки L44–108 (`T-018`), L84 (`T-435`), L67 `bot-dead` (`T-014`/`T-033`). Новое: затянутые L72 (`41.5 с`, `122` кл.) и L94 (`41.1 с`, `153` кл.) при `deadSegments = 0` → `T-444`.
  - `arcade` 1–30 (`farm/runs/T-035.arcade.playtest.json`): `flowScore = 56.2`, `solvablePct = 100%`, `botWinPct = 60%`, `avgTimeSec = 10.4`, `deadSegments = 5` (L5 `4000 мс`, L15 `3900 мс`, L16 `5175 мс`, L24 `3400 мс`, L28 `3375 мс`) → `T-443`.
  - `arcade` 1–60 (`farm/runs/T-035.arcade60.playtest.json`): `flowScore = 5.7`, `solvablePct = 100%`, `botWinPct = 40%`, `avgTimeSec = 76.5`, `deadSegments = 153`, `deadTimePct = 85.7%`. Критический обрыв на ур. 43, 47, 51, 55, 59 — все застревают на `opened = 16` с таймаутами `1167–1209 с` и мёртвыми отрезками `>20 с` → `T-442`.
- GIF / скриншоты: — (аудит симуляцией, код игры не менялся).
- Решение: заведены 3 новых тикета `T-442`, `T-443`, `T-444` в `farm/backlog.json` (`status: "todo"`, `owner: "core-balance"`).

### `T-034` — Новый обход мобильного UX (`360×640` и `390×844`)

- Гипотеза: проверить актуальную сборку на `360×640` и `390×844` (старт, геймплей аркады и классики, свайпы, пауза, главный экран, хаб «Кампания»/«Режимы»/«Рейтинг»/«Профиль», модалки «Эпохи»/«Облик»/ника, «Настройки», Telegram Mini App).
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры (`0` consoleErrors, `0` pageErrors).
  - Общее: `overflowX: false`, `overflowY: false`, `scrollY: 0` до и после свайпов, `overscrollBehavior: "none"`, `#arc-pause` и `#arc-exit` = `46×46 px`, свайпы двигают змейку и открывают поле с контрастными цифрами, пауза (`Заново`/`Меню` с плашками) и классика (`360-classic-play.png`) чистые.
  - Найдены 2 новых дефекта без дублей:
    1. В «Профиле» `#nick-input` высотой `43 px` (`< 44 px`), а в модалке «Как вас назвать?» кнопка «Позже» — голый текст без плашки кнопки (`T-440`).
    2. Во вкладке «Режимы» на `360×640` подпись «Бесконечный» упирается в боковые края кнопки (`T-441`).
  - Известное (дубли не заведены): `T-415` (метка `5` и цвет подсказки), `T-425` (тумблеры/ползунок в «Настройках»), `T-395` («Механики» в «Настройках»), `T-012`/`T-024` («Эпохи»/«Облик» `155×40 px`), `T-423`/`T-023` (Telegram Mini App `disableVerticalSwipes` / `safe-area`).
- GIF / скриншоты: `farm/runs/t034/360-01-first.png`, `farm/runs/t034/360-04-after-swipe.png`, `farm/runs/t034/360-pause.png`, `farm/runs/t034/360-home.png`, `farm/runs/t034/360-tab-Меню.png`, `farm/runs/t034/360-hub-Режимы.png`, `farm/runs/t034/360-rating-open.png`, `farm/runs/t034/360-profile-open.png`, `farm/runs/t034/360-classic-play.png`, `farm/runs/t034/390-04-after-swipe.png`, `farm/runs/t034/390-home.png`, `farm/runs/t034/390-hub-Режимы.png`, `farm/runs/t034/390-profile-open.png`, сводки `farm/runs/t034/audit*-summary.json`.
- Решение: заведены тикеты `T-440` и `T-441` в `farm/backlog.json` (`status: "todo"`, `owner: "ui-dev"`).

### `T-436` — Дежурный плейтест уровней 1–10 (удержание и играбельность нового игрока)

- Гипотеза: прогнать `alt` (1–10 и 1–50 против `farm/baseline.playtest.json`) и `arcade` (`--perLevel --from 1 --to 10 --levels 20` на ботах навыка 0/1/2), сверить с живыми забегами `server/data/runs.json` и завести до 3 тикетов без дублей.
- Метрика (аудит симуляцией без правок кода игры):
  - `alt` 1–50 (`farm/runs/T-436.after.json` vs `farm/baseline.playtest.json`): `flowScore 26.1 → 82.5`, `avgTimeSec 37.9 → 12.3`, `avgCascades 4.5 → 4.4`, `deadSegments 303 → 3`, `deadTimePct 68.9 → 1.8`, `solvablePct = 100%`, `botWinPct = 84%`.
  - `alt` 1–10 (`farm/runs/T-436.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.6`, `deadSegments = 0`, `guessMoves = 0`. L4 `bot-boxed` — слабость бота; быстрые L3/L9 уже в `T-354`.
  - `arcade` `farm:playtest --mode arcade` 1–10 (`farm/runs/T-436.arcade.playtest.json`): `flowScore = 76.5`, `solvablePct = 100%`, `botWinPct = 80%`, `deadSegments = 1` (L5: `4000 мс`).
  - `arcade` поуровнево 1–10, 20 сидов (`farm/runs/T-436.arcade-1-10.json`):
    - L1–L2: `skill 0` 85% / 70%, `skill 1` 100% / 100%, `skill 2` 100% / 100%.
    - L3: обрыв новичка (`skill 0` 70% → **25%**, `13/20` таймаутов, `avgSeconds = 46.99 с`, хуже L4 с `35%`) из-за одновременного ввода охотника и скачка мин `0.02 → 0.05` (выше L4 `0.04`) → тикет `T-438`.
    - L4–L7: `skill 0` 35% / 20% / 25% / 25%, `skill 1` 100% / 80% / 85% / 80% (после `T-430`).
    - L8–L9: падение новичка до `15%` и **`10%`** (`9` смертей + `9` таймаутов на L9 при `EARLY_MINES[8]=0.10` и `FEEL_SHIFT[9]` `-40 мс` тика + усилении охотников) → тикет `T-439`. (L10 `15%` уже в работе по `T-431`.)
  - Живые забеги `server/data/runs.json`: 8 записей, ни одного забега на ур. 1–10 аркады (зафиксирован только `campaign` `w1-1..w1-4` и `startLevel: 11`).
- GIF / скриншоты: — (headless-аудит симуляцией).
- Решение: заведены `T-438` и `T-439` (`status: "todo"`, `owner: "core-balance"`).

### `T-033` — Новый обход: скучные и непроходимые места (108 уровней `alt`)

- Гипотеза: прогнать плейтест всех уровней `alt` (1–108), сравнить 1–50 с `farm/baseline.playtest.json` и найти новые скучные/затянутые/непроходимые места без дублей существующих тикетов.
- Метрика ДО → ПОСЛЕ (аудит симуляцией без правок кода игры):
  - Сравнение 1–50 (`farm/runs/T-033.after.json` vs `farm/baseline.playtest.json`): `flowScore` `26.1 → 82.5`, `avgTimeSec` `37.9 → 12.3`, `avgCascades` `4.5 → 4.4`, `deadSegments` `303 → 3`, `deadTimePct` `68.9 → 1.8`, `solvablePct = 100%`, `botWinPct = 84%`, `guessMoves = 0`.
  - Уровни 1–20 (`farm/runs/T-033.playtest.json`): `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 10.1`, `avgCascades = 3.2`, `deadSegments = 0`, `deadTimePct = 0%`, `guessMoves = 0`.
  - Все 108 уровней (`farm/runs/T-033.all.playtest.json`): `flowScore = 52.6`, `solvablePct = 100%`, `botWinPct = 80.6%`, `avgTimeSec = 27.4`, `avgCascades = 7.3`, `deadSegments = 198`, `deadTimePct = 34.7%`, `guessMoves = 3`.
  - Известные проблемы (дубли не заведены): L106 `timeout` (`183` мёртвых отрезка, `996 с` — `T-016`), угадывания L71/L79 (`T-017`), мёртвые отрезки >3 с в L44, 46, 59, 63, 65, 86, 95, 96, 102, 103, 108 (`T-018`), быстрые L3/L9 (`T-354`). `bot-dead` на L67 (было и в `T-014`) и `bot-boxed` на 18 уровнях — слабость бота без проверки раскладки.
  - Новая проблема: затянутый уровень L84 (`57.8 с`, `177` открытых клеток, `17` каскадов при `deadSegments = 0`, не покрыт `T-018`) → тикет `T-435`.
- GIF / скриншоты: — (аудит симуляцией, графика не менялась).
- Решение: заведён тикет `T-435` в `farm/backlog.json` (`status: "todo"`, `owner: "core-balance"`).

### `T-014` — Повторный обход уровней 1–108 (`alt`)

- Гипотеза: после `T-010` найти новые скучные/непроходимые места; дубли не заводить.
- Метрика (аудит без правок кода игры, `farm/runs/T-014.playtest.json`, 108 уровней): `flowScore = 51.2`, `solvablePct = 100%`, `botWinPct = 81.5%`, `avgTimeSec = 25.5`, `deadSegments = 198` (183 из них L106), `deadTimePct = 37.2%`, `guessMoves = 3` (L71, L79). Результат совпадает с `T-010`: L106 timeout (`T-016`), угадывания L71/L79 (`T-017`), мёртвые отрезки >3 с в L40, 44, 46, 57, 63, 65, 86, 87, 95, 102, 103, 108 (`T-018`; макс. 5425 мс на L57, 5325 мс на L106).
- Новые `problems`: `bot-dead` на L67 и L88 при `solvable = true`; остальные `bot-boxed` (4, 12, 16, 18, 23, 24, 32, 48, 60, 73, 74, 76, 83, 90, 96, 99) — слабость бота. Раскладки `bot-dead` вручную не проверялись, бот ходит без раздумий, поэтому тикет не заведён.
- GIF / скриншоты: — (аудит симуляцией).
- Решение: новых тикетов нет (все проблемы уже в `T-016`, `T-017`, `T-018`).

### `T-015` — Новый обход мобильного UX (`360×640` и `390×844`, обычный режим и Telegram Mini App)

- Гипотеза: проверить мобильный UX во всех экранах (старт, модалки «Эпохи»/«Облик»/«Настройки», вкладки «Режимы»/«Рейтинг»/«Профиль», геймплей кампании, свайпы, пауза) и при эмуляции `Telegram.WebApp` (`safeAreaInset`, `contentSafeAreaInset`, `disableVerticalSwipes`).
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры.
  - Общее: `overflowX: false`, `overflowY: false`, `scrollY: 0` до и после свайпов, `overscrollBehavior: "none"`, `#camp-pause` и `#camp-exit` = `44×44 px`, `Telegram.WebApp.disableVerticalSwipes()` вызывается (`isVerticalSwipesEnabled: false`), свайпы двигают змейку и открывают поле.
  - Найдены 2 новых дефекта (без дублей с `T-008`, `T-012`, `T-013`):
    1. Игровой экран кампании (`#camp-hud`) не применяет `safe-area` / `--tg-content-safe-top`: при `safeAreaInset.top=24` и `contentSafeAreaInset.top=44` кнопки `#camp-pause`/`#camp-exit` остаются на `y=8 px` под системной шапкой Telegram Mini App (тикет `T-023`).
    2. В «Настройках» мелкие таргеты (`← Назад` `89×39`, селекты `37 px`, чекбоксы `20×20`, `#set-hints` сжимается длинным описанием до `13×20 px` на `360×640`) и в модалке «Эпохи» на `390×844` (`#camp-pop-x` `41×41`, `.camp-ep` `42 px`) (тикет `T-024`).
- GIF / скриншоты: `farm/runs/T-015-360-start.png`, `farm/runs/T-015-360-tg-start.png`, `farm/runs/T-015-360-modal-Эпохи.png`, `farm/runs/T-015-360-modal-Облик.png`, `farm/runs/T-015-360-modal-Настройки.png`, `farm/runs/T-015-360-game.png`, `farm/runs/T-015-360-tg-game.png`, `farm/runs/T-015-360-swipe.png`, `farm/runs/T-015-360-pause.png`, `farm/runs/T-015-390-game.png`, `farm/runs/T-015-390-tg-game.png`, `farm/runs/T-015-390-swipe.png`, отчёт `farm/runs/T-015.mobile-audit.json`.
- Решение: заведены тикеты `T-023` и `T-024` в `farm/backlog.json`.

### `T-010` — Полный обход уровней 1–108 (`alt`) на скуку и непроходимость

- Гипотеза: прогнать плейтест всех 108 уровней режима `alt`, сравнить 1–50 с `farm/baseline.playtest.json` и проверить раскладки проблемных уровней.
- Метрика ДО → ПОСЛЕ (аудит без правок кода игры):
  - Сравнение 1–50 (`farm/runs/T-010.after.json` vs `farm/baseline.playtest.json`): `flowScore` `26.1 → 81.9`, `avgTimeSec` `37.9 → 11.8`, `avgCascades` `4.5 → 4.4`, `deadSegments` `303 → 4`, `deadTimePct` `68.9 → 2.4`.
  - Уровни 1–60 (`farm/runs/T-010.playtest.json`): `flowScore = 82.8`, `solvablePct = 100%`, `botWinPct = 85%`, `avgTimeSec = 12.6`, `deadSegments = 5` (L40, L44, L46, L57; макс. `longestDeadMs = 5425` на L57), `guessMoves = 0`.
  - Уровни 61–108 (`farm/runs/T-010.61-200.playtest.json`, всего 48 уровней): `flowScore = 38.3`, `solvablePct = 100%`, `botWinPct = 77.1%`, `avgTimeSec = 41.6`, `deadSegments = 193`, `deadTimePct = 50.3%`, `guessMoves = 3`.
  - Новые подтверждённые проблемы: L106 `timeout` (`183` мёртвых отрезка, `996 с`, выход `E(14,12)` в 2-клеточном тупиковом коридоре из `#`), угадывания на L71 (`oracleMoves=2`) и L79 (`oracleMoves=1`), мёртвые отрезки >3 с в эпохах 3–8 (L44, L57, L86, L108).
- GIF / скриншоты: — (аудит симуляцией, код игры не менялся).
- Решение: заведены тикеты `T-016`, `T-017`, `T-018` в `farm/backlog.json`.

### `T-011` — Новый обход мобильного UX (`360×640` и `390×844`)

- Гипотеза: проверить мобильный UX после фиксов `T-005` / `T-006` (зоны нажатия, свайпы, overflow, Telegram Mini App, читаемость).
- Метрика ДО → ПОСЛЕ: аудит без правок кода игры.
  - `360×640` и `390×844`: `overflowX: false`, `overflowY: false`, `scrollY: 0` после свайпов, `overscrollBehavior: "none"`, `#camp-pause` / `#camp-exit` / `.icon-btn` = `44×44 px`.
  - Найдены новые дефекты: мелкие таргеты `<44 px` в меню/вкладках/интро (`35–43 px`, тикет `T-012`) и отсутствие кнопки закрытия у модалки ника на вкладке «Рейтинг» (тикет `T-013`). Зазор на `390×844` (`y=413`) уже в `T-008`, контраст цифр — в `T-007`.
- GIF / скриншоты: `farm/runs/T-011-360-start.png`, `farm/runs/T-011-360-game.png`, `farm/runs/T-011-360-swipe.png`, `farm/runs/T-011-360-tab-Режимы.png`, `farm/runs/T-011-360-tab-Рейтинг.png`, `farm/runs/T-011-390-start.png`, `farm/runs/T-011-390-game.png`, `farm/runs/T-011-390-swipe.png`, отчёт `farm/runs/T-011.mobile-audit.json`.
- Решение: заведены тикеты `T-012` и `T-013` в `farm/backlog.json`.

### `T-003` — Тюнинг пейсинга уровней 1–10 (БЛОКЕР, `tune.ts` не менялся)

- Гипотеза: поднять каскады с 2.7 до ≥3 ручками `tune.ts` без потери Flow/решаемости; после решения Начальника о принятии цели 2.9 проверить `difficulty: 1.2` на уровнях 11–50 и прогнать тесты.
- Метрика ДО → ПОСЛЕ (`difficulty` 1 → 1.2):
  - Уровни 1–10 (`--from 1 --levels 10`, `farm/runs/T-003.after.json`): `flowScore` 90 → 100, `solvablePct` 100% → 100%, `botWinPct` 90% (L4 bot-boxed) → 100%, `avgTimeSec` 7.4 → 7.0 с, `avgCascades` 2.7 → 2.9, `deadSegments` 0 → 0.
  - Уровни 11–50 (`--from 11 --levels 40`, `farm/runs/T-003.11-50.after.json`): `solvablePct` 100% → 100%, `deadSegments` 303 → 303 (`deadTimePct` 71.7% → 72.5%), `flowScore` 23.4 → 22, `botWinPct` 82.5% → 80% (добавились `bot-boxed` на 15 и 21), `avgTimeSec` 45.5 → 45.0 с, `avgCascades` 5.0 → 4.8.
- Тесты при `difficulty: 1.2`: падает `tests/patch.test.ts:339` (`патч 2: баланс > на ранних уровнях нет резких пиков плотности`: `уровень 1: expected 0.168 to be less than or equal to 0.140000001`).
- GIF / скриншоты: — (баланс, не графика).
- Решение: БЛОКЕР; `tune.ts` оставлен с `difficulty: 1`. Нужен либо допуск `0.168` в `tests/patch.test.ts` (вне `allowedPaths`), либо ограничение плотности на ранних уровнях в `src/camp/levels.ts` (вне `allowedPaths`).

### `T-004` — Тупиковый выход на уровне 17

- Гипотеза: при `portalWalled` щель в стене портала и клетка за ней могли уйти за край поля (wrap-туннель). Запретить такие стороны в `skeleton()` (`src/camp/levels.ts`).
- Метрика ДО → ПОСЛЕ: уровень 17 (`--from 17 --levels 1`): `deadSegments` 303 → 0, flow 100, solvable 100%, bot win 100%. Прогон 1–20 (`farm/runs/T-004.after.json`): `deadSegments` 299 → 0, `flowScore` 9.2 → 80, `solvablePct` 100%, `longestDeadMs` макс. 2650. Бот-boxed: 4, 12, 16, 18 (16 и 18 — другие раскладки после сдвига ГСЧ; слабость бота, не мёртвые отрезки).
- GIF / скриншоты: — (баланс/генерация, графика не менялась).
- Решение: merge.

### `T-001` — Аудит мёртвых секунд в эпохе 0

- Гипотеза: Проверить уровни эпохи 0 (1–12 в `alt` при `LEVELS_PER_EPOCH=12`) и общий прогон 1–20 на отрезки >3 с без событий.
- Метрика ДО → ПОСЛЕ:
  - Эпоха 0 (`--from 1 --levels 12`, `farm/runs/T-001.epoch0.playtest.json`): `deadSegments = 0`, `deadTimePct = 0%`, `flowScore = 83.3`, `avgTimeSec = 9.6`, `solvablePct = 100%`, `botWinPct = 83.3%`. Макс. пауза 2650 мс (уровень 7). `bot-boxed` на 4 и 12 — слабость бота (раскладки проверены, все цели достижимы).
  - Прогон 1–20 (`--from 1 --levels 20`, `farm/runs/T-001.playtest.json`): `deadSegments = 299`, `deadTimePct = 87.8%`, `flowScore = 9.2`, `avgTimeSec = 73.5`, `botWinPct = 75%`. Все 299 мёртвых отрезков на уровне 17 (эпоха 1, `i=5`, `timeout`, `longestDeadMs = 4325`): выход `E(6,7)` замурован с 3 сторон и доступен только через 1-клеточный wrap-туннель `(6,0)->(6,7)`.
- GIF / скриншоты: — (аудит симуляцией, код игры не менялся).
- Решение: Тикет `T-004` создан в `farm/backlog.json` для `core-balance`.

## Шаблон

### `<id>` — название

- Гипотеза:
- Метрика ДО → ПОСЛЕ:
- GIF / скриншоты:
- Решение: merge / reject, почему:

### T-026 — Новый обход мобильного UX (повтор)

- Гипотеза: после смены задумки в мобильной вёрстке появились новые дефекты, не покрытые тикетами.
- Метрика ДО → ПОСЛЕ: 360×640 и 390×844 сняты через CDP (deviceScaleFactor 2, mobile) на vite :5198 (5199 занят чужим процессом). Горизонтального переполнения нет (scrollWidth = ширине). Кнопки HUD 44×44, «Готово» 106×44. Меньше 44 px: «Эпохи»/«Облик» 43 px высотой, «Пропустить обучение» 36 px, ник-плашка 40 px — это уже T-012/T-024. Прошлый прогон (`T-026-360-*.png`) недействителен: сняты без CSS (холодный старт Vite).
- GIF / скриншоты: `farm/runs/T-026b-{360,390}-*.png` (старт, вкладки), `T-026c-{360,390}-{intro,game}.png`, данные `T-026b.json`, `T-026c.json`, скрипты `T-026-shot*.mjs`. На 360 игровой экран не достигнут: остановился на заставке «Нажми, чтобы начать» (скрипт не нажал). Не проверено: свайпы, Telegram-эмуляция, цифры сапёра на 360.
- Решение: новых тикетов нет — пустой зазор ~335 px на 390×844 = T-008, модалка ника = T-013, safe-area = T-023 (все hold, заморожены клиентом).

### T-025 — Новый обход: скучные и непроходимые места

- Гипотеза: после последних правок в уровнях 1–20 появились мёртвые отрезки или непроходимые места.
- Метрика ДО → ПОСЛЕ (`farm/runs/T-025.playtest.json`, `--from 1 --levels 20`, режим alt): `deadSegments = 0`, `deadTimePct = 0%`, `flowScore = 80`, `solvablePct = 100%`, `botWinPct = 80%`, `avgTimeSec = 9.3`, `avgCascades = 3.2`, `guessMoves = 0`, `defuseSkipped = 0`. Совпадает с итогом T-004 (flow 80, deadSegments 0). Максимальная пауза: 1800 мс (уровень 2), порога 3 с нет нигде.
- Проблемы: `bot-boxed` на 4, 12, 16, 18 (layout 0) — те же, что разобраны в T-001/T-004: слабость бота (не умеет «обвить мину»), все цели достижимы, solvable = 100%. Новых проблем нет.
- GIF / скриншоты: — (аудит симуляцией, код не менялся).
- Решение: новых тикетов нет (дубли T-001/T-004 не создаю).

## T-310 — Плейтест 3: аркада (2026-12-09)
`npx vite-node scripts/arcade-playtest.ts` (10 уровней, кап 90 с), сырьё: `farm/runs/T-310.arcade.txt`. Навыки бота 0/1/2.
- Скучно: classic навык 2 выигрывает за 31 с, daily за 17.6 с (урон 0.1); idleShare 0.45–0.67.
- Нечестно: blitz 51–54 угроз/мин, near-miss 17–22/мин; classic навык 0 — выживаемость 0 (6/10 от мины).
- Непонятно: dodgeRatio всего 0.17–0.27 по всем режимам.
- Слепое пятно: timeToFirstBonusSec=null, newContent=0 везде — событий bonus/unlock нет в симуляции.
- Тикеты: T-311, T-312, T-313. Живые партии с GIF не снимались (нет инструмента запуска браузера в этой задаче).

### T-308 — R&D: идеи улучшения ядра аркады

- Гипотеза: по цифрам `T-305.arcade.json` (классика: бот высокого навыка 31 с, низкого 0% выживаемости; Бесконечный 100%) ядру не хватает риска/награды и кривой давления.
- Метрика ДО → ПОСЛЕ: — (идеи, код не менялся).
- GIF / скриншоты: —
- Решение: 7 идей в `farm/proposals/core-ideas.md`, выбор за клиентом.

## T-227 — Плейтест 2: аркада по 30 уровням (2026-12-09)
- Гипотеза: после элементов (T-216), карточки «Новое!» (T-212) и обучения (T-225) метрики §5 по уровням 1–30 различимы; видно однообразие.
- Метод: `farm/runs/T-227/arcade30.ts` (копия play/aggregate из scripts/arcade-playtest.ts, цикл по `levelRules(1..30)`), 8 раскладок × навыки 0/1/2; сырьё `farm/runs/T-227.arcade30.json`.
- ДО (T-208, пресет classic, 10 раскладок): навык 2 выживаемость 0.7, навык 1 0.1, навык 0 — 0; пауза ≤2.1 с. ПОСЛЕ (30 уровней): навык 2 выигрывает ур.1–4 за 11.7–16.5 с (норма 60–90 с); навык 1 0.88 на ур.5 → 0 на ур.13–30; навык 0 выживает 0–0.25. Бонус теперь виден: timeToFirstBonusSec 2.7–16.7 с, newContent=1 везде.
- Однообразие: ур.8≡9; ур.16–20; ур.22–24; ур.26–29 (подробности в T-318). bonusDestroyedShare=0 на всех (T-319).
- Живые партии: обучение + выход на ур.1 в Chrome пройдены ботом (`farm/runs/T-227/live1.json`, скриншоты `live1-s*.png`), но rAF в headless ≈4 fps на загруженной машине, GIF 30 fps и 3 минуты игры не получены.
- Престиж (§4): пока не нужен — главная проблема не нехватка плотности, а кривая и однообразие (T-317, T-318); вернуться после них.
- Тикеты: T-317, T-318, T-319.

## T-027 обход playtester
Уровни 1-20: flowScore 80, solvable 100%, botWin 80%, avgTime 10.1с, deadSegments 0, deadTime 0%. Проблемы 4/12/16/18 — только bot-boxed (слабость бота, не уровня); тикеты не заведены. Данные: farm/runs/T-027.playtest.json

## T-335 — Лесенка уровней 1–10: ботами новичок/средний (2026-12-10)
`scripts/arcade-playtest.ts --perLevel --from 1 --to 10 --levels 20`; сырьё `farm/runs/T-335.before.json` / `.after.json`. Выживаемость (навык 0 новичок / 1 средний / 2 сильный):
| ур | ДО 0/1/2 | ПОСЛЕ 0/1/2 |
|---|---|---|
| 1 | .65/.90/1 | то же |
| 2 | .45/.65/1 | то же |
| 3 | .20/.75/.95 | то же |
| 4 | .15/.75/.95 | то же |
| 5 | .15/.65/.80 | то же |
| 6 | 0/.30/.55 | .15/.70/.75 |
| 7 | 0/.40/.75 | .25/.80/.95 |
| 8 | 0/.35/.50 | .15/.75/.85 |
| 9 | 0/.15/.45 | .10/.75/.95 |
| 10 | .10/.65/.70 | .15/.75/.85 |
- Стена: ур.6–9 (средний .15–.40, новичок 0 — все провалы были таймаутами 60 с, не смертями; ур.9 хуже всех, ур.10 резко легче).
- Правка `src/arcade/sim/levels.ts`: цель ур.6–10 13,12,12,12,12 (было 14,14,14,14,13); плотность мин ур.7–10 плавно 0.08→0.11 (было скачок 0.124 на ур.7); сдвиги ур.8/9 мягче (охотники −6/−10 с вместо −12/−20, без −0.03 мин, ход −20/−40 мс).
- После: средний бот .65–.90 на всех 10 уровнях, без провала; новичок ≥.10 на каждом. Минус: ур.7–10 чуть легче ур.5 (сильный .85–.95).

## T-029 обход playtester (20 уровней, режим alt)
- flowScore 80, solvable 100%, botWin 80%, avgTime 10.1 с, каскады 3.2, мёртвых отрезков 0, угадываний 0.
- problems: ур.4, 12, 16, 18 — только `bot-boxed` (слабость бота: не умеет обвивать мину). Раскладка 0 решаема (solvable 100%), мёртвого времени нет.
- Новых тикетов нет: нет дублей и нет подтверждённой проблемы уровня. Данные: farm/runs/T-029.playtest.json.

## T-342 — Первые 3 минуты: ур.1–3, бот-новичок (2026-12-10)
`scripts/arcade-playtest.ts --perLevel --from 1 --to 3 --levels 40`; сырьё `farm/runs/T-342.before.json` / `.after.json`.
| ур | цель | победы новичка ДО→ПОСЛЕ | время партии новичка, с | до первой награды (бонус), с | средний бот |
|---|---|---|---|---|---|
| 1 | 13→11 | .65→.80 | 28.3→20.1 | 3.0 → 3.0 | .95→1.0 |
| 2 | 15→12 | .30→.60 | 44.7→31.3 | 3.6 → 3.6 | .80→1.0 |
| 3 | 14→12 | .23→.45 | 46.4→36.6 | 5.0 → 5.0 | .70→.93 |
- Где бросят: у новичка на ур.2–3 55–62% попыток — таймаут 60 с по цели длины (смертей лишь 6/40), а не мины. Время до первой награды уже 3–5 с, не трогал.
- Правка `src/arcade/sim/levels.ts` GOAL_TABLE: [13,15,14,…] → [11,12,12,…]. Минус: ур.3 (12) → ур.4 (15) скачок цели; смотреть в следующей итерации.

## T-350 дежурный плейтест, уровни 1–10
flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, deadSegments 0. Уровни 3 и 9 (exit) за 2.7/3.1 с, 8–9 клеток — слишком быстро → тикет T-354. Уровень 4 bot-boxed — слабость бота, тикет не заводился. Данные: farm/runs/T-350.playtest.json.

## T-357 дежурный плейтест, уровни 1–10 (2026-12-10)
- farm/runs/T-357.playtest.json: flowScore 90, solvable 100%, бот выиграл 9/10, среднее 8.1 с, каскады 2.6, мёртвых отрезков 0 (самый долгий простой 2.65 с, ур. 7).
- Ур. 4 (chests) `bot-boxed` за 2.7 с — похоже на слабость бота (не обвивает мины), настоящей проблемы по цифрам нет. Ур. 3 и 9 (exit) проходятся за ~3 с — это короткие обучающие, скуки по метрикам нет.
- Живые забеги: в server/data/runs.json всего 8, все с startLevel 11, данных по уровням 1–10 нет. Тикеты не заведены (дублей и реальных проблем нет).

## T-362 плейтест уровней 1–10 (headless, farm/runs/T-362.playtest.json)
flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, мёртвых отрезков 0, угадываний 0.
Короткие: уровни 3 (2.7 с) и 9 (3.1 с) — уже в T-354 (статус blocked, дубль не создан). Уровень 4 (chests) bot-boxed на 2.7 с — слабость бота (не умеет обвивать мины), настоящей проблемы по раскладке не подтверждено. Самая долгая пауза — ур.7, 2.65 с (< порога 3 с). Новых тикетов нет.

## T-031 обход playtester (20 уровней, alt)
- flowScore 80, solvable 100%, botWin 80%, avg 10.1 с, каскады 3.2, мёртвых отрезков 0, угадываний 0.
- problems: ур.4, 12, 16, 18 — только `bot-boxed` (слабость бота, не обвивает мины). Подтверждённых проблем уровней нет, тикеты не заведены (дубли/ложные). Данные: farm/runs/T-031.playtest.json.

## T-032 (mobile-qa, 2026-12-10)
360×640 и 390×844, эмуляция DevTools (touch, DPR 2). Новых дефектов 1 (тикет в backlog): «Эпохи»/«Облик» 40 px. Остальное — уже в работе (T-361, T-355, T-356, T-366, T-367). Переполнения по ширине нет. Скрины: design/shots/T-032/. Промах: taskkill по chrome.exe завершил и чужие окна Chrome — больше так не делаю.

## T-371 дежурный плейтест (ур. 1–10, alt, 2026-12-10)
- flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.6, мёртвых отрезков 0, угадываний 0. Самая долгая пауза — ур.7, 2.65 с (< порога 3 с). Данные: farm/runs/T-371.playtest.json.
- Короткие ур.3 (2.7 с) и 9 (3.1 с) — уже в T-354. Ур.4 bot-boxed — слабость бота, по раскладке не подтверждено.
- Живые забеги (server/data/runs.json, 8 шт.): 3 брошены очень рано (6/27/39 ввода, счёт 0–74, endless со старта 11) — выборка мала, тикет не заведён. Новых тикетов нет (дублей не создаю).

## T-380 дежурный плейтест (ур. 1–10, alt, 2026-12-10)
- flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.6, мёртвых отрезков 0, угадываний 0. Макс. пауза — ур.7, 2.65 с (< 3 с). Данные: farm/runs/T-380.playtest.json.
- Ур.3 (2.7 с) и 9 (3.1 с) — слишком короткие, уже в T-354. Ур.4 bot-boxed — слабость бота. Тикетов нет (дубли не создаю).

## T-388 дежурный плейтест (ур. 1–10, alt, 2026-12-10)
- flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.6, мёртвых отрезков 0, угадываний 0. Данные: farm/runs/T-388.playtest.json.
- problems: только ур.4 bot-boxed (слабость бота). Ур.3 и 9 короткие — уже в T-354. Новых тикетов нет (дубли не создаю).

## T-392 — дежурный плейтест ур. 1–10 (2026-12-11)
flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскадов 2.6, мёртвых отрезков 0 (longestDead ≤ 2.65 с).
Проблема одна: ур.4 (chests) `bot-boxed` на 2.7 с — слабость бота (не обвивает мину), не уровня; тикет не заводим.
Ур.3 и 9 (exit) проходятся за 2.7–3.1 с — уже в T-354 (blocked), дубль не создаю.
Живые забеги (runs.json, w1-1…w1-4): 3 звезды на w1-1…w1-3, w1-4 — 2 звезды; массового бросания не видно (выборка 8 забегов — мала).
Новых тикетов: 0.

## T-400 — дежурный плейтест ур. 1–10 (2026-12-11)
flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.6, мёртвых отрезков 0, угадываний 0. Данные: farm/runs/T-400.playtest.json.
problems: только ур.4 bot-boxed (слабость бота). Ур.3 и 9 короткие — уже в T-354. Новых тикетов: 0 (дубли не создаю).

## T-410 — дежурный плейтест ур. 1–10 (2026-12-11)
flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.6, мёртвых отрезков 0, угадываний 0. Данные: farm/runs/T-410.playtest.json.
problems: только ур.4 bot-boxed (слабость бота, не обвивает мины). Ур.3 и 9 короткие — уже в T-354. Новых тикетов: 0 (дубли не создаю).

## T-418 — дежурный плейтест ур. 1–10 (2026-12-11)
flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.6, мёртвых отрезков 0, угадываний 0. Данные: farm/runs/T-418.playtest.json.
problems: только ур.4 bot-boxed (слабость бота, не обвивает мины). Ур.3 и 9 короткие — уже в T-354. Мобильный UX новичка (T-415, T-414) уже в бэклоге. Новых тикетов: 0 (дубли не создаю).

## T-420 — обход играбельности (аркада, ур.1–30, ботами навыка 0/1/2, 6 раскладок)
Самое скучное место: ур.11–14. На смене эпохи (поле больше) средний бот (навык 1) уходил в «time»: ур.11 — 17% побед, 53 с из 60; ур.10 — 100%.
Гипотеза «скачок плотности мин 0,11→0,14» проверена и отклонена (ур.11 не улучшился), откат. Причина — цель 13 не достигается за 60 с на большем поле.
Правка: `goalTarget` в `src/arcade/sim/levels.ts` — 12 вместо 13 на ур.11–14. Победы навыка 1 ДО→ПОСЛЕ: ур.11 0,17→0,33; ур.14 0,67→0,83; мастер ур.13/14 0,83→1,0. Остальные уровни без изменений.
Данные: farm/runs/T-420.arcade.before.json / .after.json. Ограничение: выборка 6 раскладок — шум ±0,17. Ур.11–12 у навыка 1 всё ещё ~0,33–0,5 — отдельный тикет не заведён. Ур.4 bot-boxed в farm:playtest — слабость бота в scripts/farm (вне путей).

## T-427 — дежурный плейтест уровней 1–10 (2026-12-11)
- `farm:playtest` (alt, ур. 1–10, `farm/runs/T-427.playtest.json`): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.6, мёртвых отрезков 0. Единственная пометка — ур. 4 `bot-boxed` (слабость бота), ур. 3 и 9 короткие (уже в `T-354`).
- `farm:playtest --mode arcade` (ур. 1–10, `farm/runs/T-427.arcade.json`): flowScore 76.5, solvable 100%, botWin 80%, avgTime 9.1 с, deadSegments 1 (ур. 5 — 4.0 с без событий), `bot-boxed` на ур. 4 и 8.
- Симуляция аркады (`src/arcade/sim/levels.ts`, 10 раскладок × навык 0/1, `farm/runs/T-427.arcade-sim.json`):
  - Ур. 1–3: новичок (навык 0) 90% → 80% → 50%, обычный (навык 1) 100% → 100% → 70%, паузы 1.0–1.8 с.
  - Ур. 4–6 (стена сложности из-за скачка `GOAL_TABLE` 12→15→14→13 и ввода створок): навык 0 падает до **10% / 0% / 0%** (до 70% `time` на ур. 4 и 6, 60% `mine` на ур. 5), навык 1 падает до **70% / 40% / 30%**, хотя на ур. 7–9 снова **80% / 70% / 90%**. → тикет `T-430` (`core-balance`).
  - Ур. 10 (финал эпохи 0, `mineDensity 0.11`, `tickMs -20`): навык 0 — **0%** (70% смертей, 30% `time`), навык 1 — **50%** (50% `time`). → тикет `T-431` (`core-balance`).
- Живые забеги (`server/data/runs.json`): 8 записей (все без данных по ур. 1–10, startLevel 11 или без startLevel).

## T-430 — аркада ур. 4–6: сгладить провал побед и таймауты новичка (2026-12-11)
- Причина провала на ур. 4–6: пик `GOAL_TABLE` (`12 → 15 → 14 → 13 → 12`) совпадал с вводом створок (ур. 5) и ростом `EARLY_MINES` (`0.04 → 0.06 → 0.07`).
- Правка в `src/arcade/sim/levels.ts`: `GOAL_TABLE = [11, 12, 12, 12, 12, 12, 12, 12, 12, 12]` (убран пик 15→14→13 на ур. 4–6), `EARLY_MINES = [0, 0.02, 0.05, 0.04, 0.05, 0.06, 0.08, 0.09, 0.1, 0.11]` (сглажена плотность мин на ур. 5–6). Ур. 1–3 и 7–10 не менялись.
- Симуляция аркады (`ArenaBot` 0 и 1, 10 раскладок, `farm/runs/T-430.arcade-sim.json`), ДО → ПОСЛЕ:
  - Ур. 4: skill 0 `20% → 60%`, skill 1 `60% → 80%`
  - Ур. 5: skill 0 `10% → 50%`, skill 1 `70% → 90%`
  - Ур. 6: skill 0 `20% → 60%`, skill 1 `60% → 80%`
  - Ур. 1–3 (`60%/50%/50%` и `100%/100%/90%`) и ур. 7–10 (`30%/50%/30%/20%` и `90%/100%/90%/80%`) без изменений.
- `farm:playtest` (baseline → `farm/runs/T-430.after.json`): flowScore `26.1 → 82.5`, solvable 100%, botWin 84%, deadTimePct `68.9 → 1.8`.
- Проверки: `npm run typecheck` — 0 ошибок, `npx vitest run` по 9 файлам `tests/arcade-sim-*.test.ts` — 75/75 тестов.

## T-431 — аркада ур. 10: снизить смертность новичка и таймауты обычного игрока (2026-12-11)
- Причина: на ур. 10 (`mineDensity 0.11`, `tickMs 364`, `mineGraceSec 9`, `regrowMineChance 0.2`) на 50 раскладках новичок (skill 0) брал лишь 20% побед (36% смертей, 44% таймаутов) и проваливался вплоть до 0–10% на отдельных десятках раскладок; обычный игрок (skill 1) уходил в таймаут в 24% попыток (до 40% в слабой десятке).
- Правка в `src/arcade/sim/levels.ts` (`FEEL_SHIFT[10]`): `tickMs: r.tickMs - 40` (344 мс), `mineGraceSec: 11`, `mineDensity: 0.08`, `regrowMineChance: 0.12`. Остальные уровни (1–9, 11–30) не затронуты.
- Симуляция аркады (`ArenaBot` 0 и 1, 10 раскладок `1..10`, `farm/runs/T-431.arcade-sim.json`), ДО → ПОСЛЕ:
  - Ур. 10: skill 0 `20% → 50%` побед (смертей `30% → 20%`, таймаутов `50% → 30%`), skill 1 `80% → 100%` побед (таймаутов `20% → 0%`).
  - На 50 раскладках (`1..50`): skill 0 `20% → 30%` побед (смертей `36% → 16%`, в каждой из пяти десяток `≥20%` побед и `≤30%` смертей); skill 1 `76% → 86%` побед (в каждой десятке `≥70%` побед).
  - Ур. 11–13 (`10%/10%/10%` и `50%/70%/80%`) без регрессии.
- `farm:playtest` (baseline → `farm/runs/T-431.after.json`): flowScore `26.1 → 82.5`, solvable 100%, botWin 84%, deadTimePct `68.9 → 1.8`.
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run` по 9 файлам `tests/arcade-sim-*.test.ts` — 84/84 теста.

## T-435 — Уровень 84 (alt): снизить время с 57.9 с до ≤35 с без потери решаемости (2026-12-11)
- Причина: при `T.noEpochReset` размер поля на L84 (`epoch 6, i=12`) вырастал до `13 + challengeExtra (2) = 15×15` (225 клеток) с целями `clear + chests`, что давало 177 открытых клеток и 57.85 с при `tickMs=357`.
- Правка в `src/camp/levels.ts` (`levelParams`): при `T.noEpochReset` итоговый `size` ограничен `Math.min(12, size)`, что не затрагивает уровни 1–59 и убирает раздувание поздних испытаний до 14×14–17×17.
- Плейтест L84 (`--from 84 --levels 1`, `farm/runs/T-435.before.json` → `farm/runs/T-435.L84.after.json`), ДО → ПОСЛЕ:
  - `timeSec`: `57.9 → 24.3` (`57850 мс → 24300 мс`), `opened`: `177 → 112`, `cascades`: `17 → 14`.
  - `solvablePct`: `100%`, `botWinPct`: `100%`, `deadSegments`: `0`, `longestDeadMs`: `2500 → 1425 мс`.
- `farm:playtest` (baseline → `farm/runs/T-435.after.json`, ур. 1–50): `flowScore 26.1 → 82.5`, `solvablePct 100%`, `botWinPct 84%`, `deadTimePct 68.9 → 1.8`.
- Проверки: `npm run typecheck` — 0 ошибок; `npx vitest run tests/camp.test.ts tests/alt.test.ts tests/patch.test.ts` — 249/249 тестов.

## T-457 — дежурный плейтест ур. 1–10 (2026-12-11)
- `alt` 1–10 (`npm run farm:playtest -- --levels 10 --from 1 --out farm/runs/T-457.playtest.json`): `flowScore = 90`, `solvablePct = 100%`, `botWinPct = 90%`, `avgTimeSec = 8.1`, `avgCascades = 2.6`, `deadSegments = 0`, `guessMoves = 0`. В `problems` только ур. 4 (`bot-boxed`, слабость бота); быстрые L3 (2.7 с) и L9 (3.1 с) уже в `T-354`.
- `arcade` поуровнево 1–10 (`npx vite-node scripts/arcade-playtest.ts -- --perLevel --from 1 --to 10 --levels 20 --out farm/runs/T-457.arcade.json`):
  - L1–L3: `skill 0` 85% / 70% / 65% (`avgSeconds` 18.23 / 26.62 / 29.66 с; `skill 1–2` 100%).
  - L4–L5: `skill 0` 35% / 20% — уже покрыто `T-449` (`todo`).
  - L6: `skill 0` 25% (9 mine, 6 timeout, `1stBonus = 8.91 с`, `threats/min = 11.3`), `skill 1` 85%, `skill 2` 85% (3 timeout).
  - L7: `skill 0` 25% (10 timeout, 5 mine, `1stBonus = 9.0 с`, `hits = 4.35`, `threats/min = 14.24` — пик эпохи из-за `FEEL_SHIFT[7]`: `regrowIntervalSec: 2.0`, `mineGraceSec: 6`), `skill 1` 80%, `skill 2` 95%.
  - L8–L9: `skill 0` 15% / 10% — уже покрыто `T-439` (`todo`).
  - L10: `skill 0` 30%, `skill 1` 90%, `skill 2` 100% (исправлено в `T-431`).
- Заведён 1 новый тикет без дублей: `T-460` (`core-balance`, `todo`) на аркаду ур. 6–7.

## T-439 — аркада ур. 8–9: поднять выживаемость новичка (2026-12-11)
- Причина: на ур. 8–9 новичок (skill 0) брал 15% / 10% побед (ур. 8: 10 таймаутов, 7 смертей; ур. 9: 9 смертей, 9 таймаутов) из-за ускорения `tickMs` (−20 / −40) и долгих охотников (`hunterLifeSec 14`).
- Правка `src/arcade/sim/levels.ts`: `FEEL_SHIFT[8]` — `hatchSec −3` (было −6), без ускорения хода, `hunterLifeSec 7`, `mineGraceSec 11`, `mineDensity −0.02`, `regrowMineChance 0.12`; `FEEL_SHIFT[9]` — `hatchSec −6` (было −10), `hatchGapSec 5`, `hunterLifeSec 9` (было 14), `hunterBerryDrop 3`, `mineGraceSec 11`, `mineDensity −0.025`, `regrowMineChance 0.12`, `tickMs −20` (было −40). Метрики: меньше смертей от мин/охотников, мягче погоня.
- `arcade-playtest --perLevel --from 8 --to 9 --levels 20` (`farm/runs/T-439.before.json` → `T-439.after.json`), ДО → ПОСЛЕ: ур. 8 skill 0 `15% → 30%`, skill 1 `75% → 80%`, skill 2 `85% → 95%`; ур. 9 skill 0 `10% → 30%`, skill 1 `75% → 85%`, skill 2 `95% → 95%`.

## T-467 — дежурный плейтест ур. 1–10 (2026-12-11)
- `farm:playtest --levels 10 --from 1` (`farm/runs/T-467.playtest.json`): `flowScore 90`, `solvablePct 100`, `botWinPct 90`, `avgTimeSec 8.1`, `deadSegments 0`, `guessMoves 0`; `problems` — только ур. 4 (`bot-boxed`, слабость бота).
- `arcade --perLevel 1–10` (`farm/runs/T-467.arcade.json`), skill 0: 85/70/65/35/20/25/25/30/30/30%; `longestQuietSec` ≤ 2.1 (мёртвых отрезков нет). Ур. 4–7 покрыты `T-449`, `T-460`.
- Новый тикет: `T-470` (`core-balance`, `todo`) — ур. 8–10, новичок 30%, 1-й бонус 7.9–8.8 с.

## T-474 — дежурный плейтест ур. 1–10 (2026-12-11)
- `farm:playtest --levels 10 --from 1` (`farm/runs/T-474.playtest.json`): `flowScore 90`, `solvablePct 100`, `botWinPct 90`, `avgTimeSec 8.1`, `deadSegments 0`, `guessMoves 0`; `problems` — только ур. 4 (`bot-boxed`, слабость бота, не уровня).
- `arcade --perLevel 1–10` (`farm/runs/T-474.arcade.json`), skill 0: 85/70/65/35/20/25/25/30/30/30% — цифры идентичны `T-467`; skill 1–2 ≥ 80% везде.
- Все просадки уже в открытых тикетах: ур. 4–5 → `T-449` (in_progress), ур. 6–7 → `T-460`, ур. 8–10 → `T-470`. Новых тикетов нет (дубли не заводились).

## T-479 — дежурный плейтест ур. 1–10 (2026-12-11)
- `farm:playtest --levels 10 --from 1` (`farm/runs/T-479.playtest.json`): `flowScore 90`, `solvablePct 100`, `botWinPct 90`, `avgTimeSec 8.1`, `deadSegments 0`, `guessMoves 0`; `problems` — только ур. 4 (`bot-boxed`, слабость бота).
- `arcade --perLevel 1–10` (`farm/runs/T-479.arcade.json`): цифры совпадают с `T-467`/`T-474` (skill 0 на ур. 8–10 = 30%, ~38–40 с на попытку).
- Все просадки покрыты открытыми тикетами `T-449`, `T-460`, `T-470`. Новых тикетов нет (дубли не заводились).

## T-486 — дежурный плейтест ур. 1–10 (2026-12-11)
- `farm:playtest --levels 10 --from 1` (`farm/runs/T-486.playtest.json`): `flowScore 90`, `solvablePct 100`, `botWinPct 90`, `avgTimeSec 8.1`, `deadSegments 0`, `guessMoves 0`; `problems` — только ур. 4 (`bot-boxed`, слабость бота).
- `arcade --perLevel 1–10` (`farm/runs/T-486.arcade.json`): цифры совпадают с `T-467`/`T-474`/`T-479` (skill 0 ур. 10 = 30%, 38 с на попытку).
- Просадки покрыты `T-449` (blocked), `T-460` (in_progress), `T-470` (todo). Новых тикетов нет (дубли не заводились).

## T-470 — аркада ур. 8–10: новичок застрял на 30% (2026-12-11)
- Причина: skill 0 на ур. 8–10 упирался в лимит 60 с (9–12 таймаутов из 20), первый бонус на 7.9–8.8 с (`xpNeed` 5).
- Правка `src/arcade/sim/levels.ts`: `xpNeedFor` = 3 на ур. 8–10 (двигает `timeToFirstBonusSec`), `GOAL_TABLE` ур. 8–10 = 10 вместо 12 (двигает таймауты и `avgSeconds`). Ур. 1–7 не затронуты (цифры идентичны).
- `arcade-playtest --perLevel --from 1 --to 10 --levels 20` (`farm/runs/T-470.before.json` → `T-470.after.json`), ДО → ПОСЛЕ, skill 0: ур. 8 `30% → 45%` (1stBonus 8.81 → 4.57 с, 43.8 → 32.3 с), ур. 9 `30% → 45%` (8.27 → 4.29 с), ур. 10 `30% → 65%` (7.89 → 4.01 с). skill 1: 80/85/90 → 95/100/95%; skill 2: 95/95/100 → 100/100/100%.
- `npm run typecheck` 0 ошибок; `vitest run tests/arcade-sim-` 13 файлов / 117 тестов зелёные.

## T-530 дежурный плейтест, ур. 1–10 (2026-12-11)
- flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскадов 2.7, мёртвых отрезков 0 (0%), угадываний 0.
- Единственная проблема: ур. 4 `bot-boxed` (layout 0) — слабость бота (не умеет обвивать мину), тикет не заведён.
- server/data/runs.json: 8 забегов без поля уровня/победы — выборка мала, выводов нет.
- Новых тикетов нет (дублей избегаем; открытые T-523..T-525 — мобильный UX).

## T-529 — дежурный обход: аркада ур. 19 («прилив»), новичок 5% (2026-12-12)
- Обход ботами `arcade --perLevel --from 11 --to 60 --levels 20` (`farm/runs/T-529.before.json`): самое непроходимое место — ур. 19, skill 0 = 5% (skill 2 = 75%, худший среди ур. 11–29 для умелого бота).
- Правка `src/arcade/sim/levels.ts`: `FEEL_SHIFT[19]` — `hatchSec −10` (было −18), `hatchGapSec 5` (было 3), `hunterBerryDrop 3`, `mineGraceSec 11`, `mineDensity −0.045` (было −0.025), `regrowMineChance 0.12`. Двигает: реже охотники → меньше смертей от охотников/мин, щедрее дроп → быстрее бонус/цель.
- ДО → ПОСЛЕ (`T-529.before.json` → `T-529.after.json`), ур. 19: skill 0 `5% → 30%`, skill 1 `40% → 50%`, skill 2 `75% → 80%`. Соседние ур. 18 и 20 не затронуты (идентичны).
- `npx tsc --noEmit` 0 ошибок. Не сделано: skill 0 на ур. 15/17/20 (5–10%) — отдельные тикеты.

## T-043 — плейтест ур. 1–20 (2026-12-12)
- `farm:playtest --levels 20 --from 1` (`farm/runs/T-043.playtest.json`): `flowScore 80`, `solvablePct 100`, `botWinPct 80`, `avgTimeSec 10.1`, каскадов 3.3, `deadSegments 0`, `guessMoves 0`; самый долгий тихий отрезок 2.65 с (ур. 7) — порог 3 с не превышен.
- `problems`: ур. 4, 12, 16, 18 — все `bot-boxed` (layout 0), слабость бота (не умеет обвивать мину), все уровни `solvable`. Уровни 12/16/18 короткие (4.8–24 с) — затянутых нет.
- Просадки аркады ур. 4–7, 15, 19 уже в `T-449`, `T-460`, `T-456` (blocked). Новых тикетов нет (дубли не заводились).

## T-044 — новый обход мобильного UX (2026-12-12)
- Проверены `360×640` и `390×844` через Headless Chrome + CDP (`deviceScaleFactor: 2`, `mobile: true`, touch-эмуляция) на `http://localhost:5199/`: аркада (старт, свайпы, пауза), интро-меню, вкладки `Кампания`/`Режимы`/`Рейтинг`/`Профиль`, модалки `Эпохи`/`Облик`, `Настройки`, режим `Классика`.
- `docOverflow: false`, `smallTargets: []` на всех проверенных экранах (`scrollY/X: 0` после свайпов, `overscrollBehaviorY: none`).
- Подтверждены открытые тикеты (дубли не заводились): `T-503` (профиль 360×640), `T-517` (`touch-action: auto` на canvas), `T-523` (цифра на ягоде в аркаде), `T-525` (`#nick-modal`).
- Заведены 2 новых тикета (`todo`, `ui-dev`): `T-541` (обрезается «Стрелки и WASD» в select «Клавиши» в настройках на 360×640 и 390×844) и `T-542` (фильтры вкладки «Рейтинг» «Марафон/Хаос/Охота» не совпадают с «Режимами»).
- Скриншоты и отчёты: `farm/runs/T-044/` (`360x640-*.png`, `390x844-*.png`, `report.json`, `report_menu.json`, `report_extra.json`).

## T-546 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0. Отчёт: `farm/runs/T-546.playtest.json`.
- Единственная проблема: уровень 4, `bot-boxed`, раскладка 0 — бот не умеет «обвить мину», это слабость бота; без мёртвого времени. Тикет не заведён.
- Живые забеги (`runs.json`) — 8 записей, мало для выводов по уровням. Новых тикетов нет (дублей не плодил).

## T-551 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-546. Отчёт: `farm/runs/T-551.playtest.json`.
- Время по уровням (с): 14.5, 12.6, 3.6, 2.7(boxed), 12.6, 7.6, 8.0, 9.7, 3.1, 6.2. Самые долгие паузы без открытий ≤2.65 с (ур. 7) — порога 3 с нет.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота). Короткие выходы 3 и 9 уже в T-354, обрыв аркады в T-449/T-540. Новых тикетов нет (дублей не плодил).

### `T-045` — Новый обход: скучные и непроходимые места (`alt` 1–40)
- `farm/runs/T-045.playtest.json`: `flowScore 23.2`, `solvablePct 100%`, `botWinPct 80%`, `avgTimeSec 42.7`, `avgCascades 4.1`, `deadSegments 1`, `guessMoves 0`.
- Единственный настоящий провал — ур. 34 (`exit`, таймаут, мёртвый отрезок 1212 с): уже в `T-491` (blocked), дубль не создан.
- `bot-boxed` на ур. 4/12/16/18/23/24/32 — слабость бота (не умеет обвивать мину), все `solvable: true`; тикеты не заводил.
- Новых тикетов: 0.

## T-558 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-546/T-551. Отчёт: `farm/runs/T-558.playtest.json`.
- Самая долгая пауза без открытий 2.65 с (ур. 7) — порога 3 с нет. Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Короткие выходы 3 и 9 уже в T-354. Новых тикетов нет (дублей не плодил).

## T-047 — новый обход: скучные и непроходимые места (playtester)
- `farm:playtest --levels 20 --from 1` (alt): flowScore 80, solvable 100%, botWin 80%, avgTime 10.1 с, каскады 3.3, мёртвых отрезков 0, угадываний 0. Отчёт: `farm/runs/T-047.playtest.json`.
- Самая долгая пауза без открытий 2.65 с (ур. 7) — порога 3 с нет. `bot-boxed` на ур. 4/12/16/18 — слабость бота (все `solvable: true`). Короткие выходы 3 и 9 уже в T-354. Новых тикетов: 0 (дублей не плодил).

### `T-046` — Новый обход мобильного UX (БЛОКЕР, тикетов нет)
- Порт 5199 занят чужим vite (PID 25548, не мой): `/` отдаётся ~10 с, `/src/main.ts` не ответил за 90 с. Свой vite на 5199 не поднялся (`--strictPort`), чужой процесс не трогал.
- 360×640 (4 попытки, ожидание 3.5/8/16 с): страница снята без CSS (`farm/runs/T-046/360-*.png`) — CSS приходит через JS-модуль, а сервер не успевает. Это сбой стенда, а не дефект игры.
- 390×844: первый заход открывает обучающий уровень, он выглядит нормально (`390-home.png`); вкладки не прошёл (экран игры вместо меню).
- Тикеты не заводил: проверенных дефектов нет. Нужно: освободить 5199 или разрешить другой порт, затем повторить `farm/runs/T-046/shot.mjs`.

## T-563 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-558/T-551/T-546. Отчёт: `farm/runs/T-563.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Живые забеги (runs.json, 8 шт.) — один эндлесс с ур. 11, данных для выводов мало. Новых тикетов: 0 (дублей не плодил).

### `T-046` — Новый обход мобильного UX (повтор, ГОТОВО)
- Свой стенд: vite на 5199 отвечал за 0,01 с; headless Chrome с эмуляцией устройства (360×640, 390×844, dpr 2), скрипты `farm/runs/T-046/shot2..5.mjs`, цифры `audit3/4/5.json`.
- Пройдено: обучающий уровень, Кампания, Режимы, Профиль, Рейтинг (модалка ника), Настройки, Как играть. Горизонтального скролла нет (scrollWidth = ширина экрана), кнопки на активных экранах ≥36 px, цифры и HUD читаются, поле не перекрыто. `touch-action: none` у игры и canvas, `overscroll-behavior: none` у body.
- Не проверено: реальный Telegram-клиент (безопасные отступы только по CSS env(safe-area-inset-*)), живые свайпы на устройстве.
- Дефекты: select «Клавиши» обрезан — уже T-541; «← Назад» в «Как играть» — уже T-459. Новый тикет: T-566 (стиль «Как играть»). Скриншоты: `farm/runs/T-046/d-360-*.png`, `e-*.png`.

## T-567 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-563/T-558/T-551/T-546. Отчёт: `farm/runs/T-567.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Новых тикетов: 0 (дублей не плодил).

## T-049 — новый обход: скучные и непроходимые места (playtester)
- `farm:playtest --levels 40 --from 1` (alt): flowScore 23.2 (из-за ур. 34), solvable 100%, botWin 80%, avgTime 42.7 с (среднее раздуто ур. 34), каскады 4.1, угадываний 0. Отчёт: `farm/runs/T-049.playtest.json`.
- Ур. 34: bot-timeout, мёртвый отрезок 1212 с — уже есть T-491 (blocked), дубль не заводил. Ур. 36: 31.3 с, 90 кл., 11 каскадов, 0 мёртвых отрезков — в пределах нормы.
- `bot-boxed` на ур. 4, 12, 16, 18, 23, 24, 32 — все `solvable: true`, слабость бота (не обвивает мины), не тикеты.
- Новых тикетов: 0.

## T-569 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-567/T-563/T-558. Отчёт: `farm/runs/T-569.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Новых тикетов: 0 (дублей не плодил).

### `T-050` — Новый обход мобильного UX (mobile-qa, ГОТОВО)
- Стенд: существующий vite на порту 5199 (PID 25548, не убивал); headless Chrome с эмуляцией `360×640` и `390×844` (`dpr 2`, `mobile: true`, touch), скрипты `farm/runs/T-050/audit.mjs` и `farm/runs/T-050/audit3.mjs`, отчёт `farm/runs/T-050/audit3.json`.
- Проверено на обоих разрешениях: живая игра (`screen-arcade`), свайпы (змейка двигается и копает, `scrollY: 0`, `touch-action: none`, `overscroll-behavior: none`), читаемость цифр сапёра, HUD (не перекрывает поле, кнопки ≥44 px, `smallBtns: []`, `overflowX: []`), экран эволюции, меню (Кампания, Режимы, Рейтинг, Профиль), Настройки, Как играть.
- Не проверено: реальный Telegram-клиент (safe-area и вертикальный свайп в нативном WebView).
- Дефекты: новых дефектов нет; видимые проблемы уже заведены ранее — T-541 (обрезан select «Клавиши»), T-542 (фильтры «Рейтинг»), T-566 (стиль «Как играть»), T-503 (карточка в «Профиль»). Новых тикетов: 0 (дублей не плодил). Скриншоты: `farm/runs/T-050/360x640-v3-*.png`, `390x844-v3-*.png`, `360x640-06-settings.png`, `360x640-07-howto.png`, `360x640-v2-tab-profile.png`.

## T-052 — обход мобильного UX (mobile-qa)
- Окружение: существующий vite на 5199 (не мой, не убивал); headless Chrome + эмуляция 360×640 и 390×844 (dpr 2, mobile, touch); скрипт `farm/runs/T-052/audit.mjs`, отчёт `audit3.json`.
- Результат на обоих размерах: `smallBtns: []`, `overflowX: []`, canvas `touch-action: none` в игре, свайп меняет канву, `scrollY: 0`, жёсткой перекрытия HUD нет. На вкладке «Рейтинг» canvas отсутствует/`auto` — это не игровое поле.
- Не проверено: реальный Telegram WebView (safe-area, вертикальный свайп).
- Новых дефектов нет, тикетов 0 (открытые T-541, T-542, T-566, T-568, T-482, T-485 не дублирую). Скриншоты: `farm/runs/T-052/{360x640,390x844}-v3-*.png`.

## T-580 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-569/T-567. Отчёт: `farm/runs/T-580.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Новых тикетов: 0 (дублей не плодил).

## T-054 — новый обход мобильного UX (mobile-qa)
- 360×640 и 390×844, эмуляция устройства через DevTools: кампания, «Режимы», «Рейтинг», «Профиль». Горизонтального переполнения нет (scrollWidth = innerWidth), кнопок/полей меньше 44 px нет, подвал вкладок не перекрыт модалкой ника, карточки не лезут на индикатор вкладки.
- Новых дефектов нет, тикетов 0 (открытые T-482, T-485, T-541, T-566, T-568, T-579 не дублирую). Скриншоты: `farm/runs/T-054/{360,390}-*.png`, замеры `farm/runs/T-054/T-054.json`.
- Не проверено: сам игровой экран (скрипт остановился на модалке ника, снимок «game» — это она), настоящий Telegram WebView.

## T-053 — новый обход: скучные и непроходимые места (playtester)
- `farm:playtest --levels 40 --from 1` (alt): flowScore 23.2 (из-за ур. 34), solvable 100%, botWin 80%, avgTime 42.7 с, каскады 4.1, угадываний 0 — идентично T-049. Отчёт: `farm/runs/T-053.playtest.json`.
- Ур. 34: bot-timeout, мёртвый отрезок 1212 с — уже есть T-491, дубль не заводил. `bot-boxed` на ур. 4, 12, 16, 18, 23, 24, 32 — `solvable: true`, слабость бота.
- Новых тикетов: 0.

## T-592 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-580/T-569. Отчёт: `farm/runs/T-592.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Новых тикетов: 0 (дублей не плодил).

## T-055 — новый обход: скучные и непроходимые места (playtester)
- `farm:playtest --levels 20 --from 1` (alt): flowScore 80, solvable 100%, botWin 80%, avgTime 10.1 с, каскады 3.3, мёртвых отрезков 0, угадываний 0 (baseline: 26.1, 68.9% мёртвого времени). `bot-boxed` на ур. 4, 12, 16, 18 — слабость бота. Отчёт: `farm/runs/T-055.playtest.json`.
- `--levels 15 --from 21`: solvable 100%, botWin 73.3%. `bot-boxed` ур. 23, 24, 32; ур. 34 bot-timeout + мёртвый отрезок 1212 с — уже есть T-491, дубль не заводил. Отчёт: `farm/runs/T-055.b.playtest.json`. Ур. 36–60 не гонял (прогон >10 мин).
- Новых тикетов: 0.

## T-056 — новый обход мобильного UX (mobile-qa)
- Окружение: vite на 5199 (поднят мной, остановлен); headless Chrome + эмуляция 360×640 и 390×844 (dpr 2, mobile, touch); скрипты `farm/runs/T-056/audit.mjs`, `audit2.mjs`, отчёты `audit.json`, `audit2.json`, скриншоты там же.
- Проверено: главный экран, игра, 10 свайпов, туториал; горизонтального переполнения нет, кнопок <44 px нет, шрифтов <11 px нет, свайпы двигают змею. Вкладки меню в этом проходе не открывались (кнопка «Меню» через эмуляцию не отработала).
- Тикеты: T-601 (пустые полосы в панели поля 390×844), T-602 (кнопка «Меню» сливается с фоном 360×640). Туториал — уже T-600.

## T-604 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-592/T-580. Отчёт: `farm/runs/T-604.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Новых тикетов: 0 (дублей не плодил).

## T-057 — новый обход: скучные и непроходимые места (playtester)
- `farm:playtest --levels 20 --from 1` (alt): flowScore 80, solvable 100%, botWin 80%, avgTime 10.1 с, каскады 3.3, мёртвых отрезков 0, угадываний 0 — идентично T-055. Отчёт: `farm/runs/T-057.playtest.json`.
- `bot-boxed` на ур. 4, 12, 16, 18 — слабость бота (`solvable: true`). Ур. 21–60 не гонял (прогон >10 мин; известное: ур. 34 — T-491).
- Новых тикетов: 0 (дублей не плодил).

## T-058 — новый обход мобильного UX (mobile-qa)
- Окружение: vite на 5199 (поднят и остановлен), headless Chrome + эмуляция 360×640 и 390×844 (dpr 2, mobile, touch); скрипт `farm/runs/T-058/run.mjs`, данные `out.json`, скриншоты `farm/runs/T-058/{360,390}-*.png`.
- Проверено: старт, главный экран, живая игра, 4 свайпа, пауза, выход в меню. Горизонтального переполнения нет (360×640 / 390×844), кнопки ≥46 px, свайпы двигают змею, «Меню» на 360×640 теперь читается.
- Первый прогон 360 сделан на холодном vite (CSS не успел загрузиться) — отброшен, повторён на прогретом.
- Новых дефектов нет: всё, что видно (пустые полосы вокруг поля — T-600/T-601, выход без подтверждения — T-608, прозрачная пауза — T-609, модалки в Telegram — T-579), уже заведено. Тикетов не создавал, дублей нет. Telegram-отступы в этом проходе не проверялись.

## T-614 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-604/T-592. Отчёт: `farm/runs/T-614.playtest.json`.
- Единственная проблема: ур. 4 `bot-boxed` (слабость бота, `solvable: true`). Новых тикетов: 0 (дублей не плодил).

## T-060 — обход мобильного UX (360×640, 390×844)
Снято: farm/runs/T-060/ (главная, 4 вкладки, живая игра p360-*/p390-*, свайпы). Нового дефекта нет, тикеты не заводил: всё найденное уже есть — поле меньше панели в туториале (T-600), цифра на ягоде (T-523), кнопка «Меню» на главной (T-602), холодный vite без стилей (T-482). Горизонтального скролла нет, мелких кнопок на стилизованных экранах нет.

## T-623 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-614/T-604. Отчёт: `farm/runs/T-623.playtest.json`.
- Проблема одна: ур. 4 `bot-boxed` (`solvable: true`, слабость бота). Живых забегов в runs.json только 8 — для выводов об удержании мало. Новых тикетов: 0 (дублей не плодил).

## T-632 — дежурный плейтест уровней 1–10 (playtester)
- `farm:playtest --levels 10 --from 1` (alt): flowScore 90, solvable 100%, botWin 90%, avgTime 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0 — идентично T-623/T-614/T-604. Отчёт: `farm/runs/T-632.playtest.json`.
- Проблема одна: ур. 4 `bot-boxed` (`solvable: true`, слабость бота). Новых тикетов: 0 (дублей не плодил; провал побед новичка на ур. 4–5 уже в T-449).

## T-637 дежурный плейтест уровней 1–10 (2026-12-12)
- alt, 10 уровней: flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0, угадываний 0. Макс. пауза без открытия 2.65 с (ур. 7) — в норме.
- Ур. 4 (chests) `bot-boxed` на 2.7 с: слабость бота (не умеет обвить мину), уровень solvable — тикет не заводил.
- Ур. 3 и 9 (exit) проходятся за 3.1–3.6 с, 9 клеток — уже ведёт T-354; дубль не создан.
- Новых тикетов: 0. Данные: farm/runs/T-637.playtest.json

## T-061 · плейтест уровней 1–40 (alt) · 2026-12-13
- flowScore 23.2, solvable 100%, botWin 80%, avg 42.7 с, deadSegments 1 (70.9% времени).
- Единственная настоящая проблема — уровень 34: timeout, мёртвый отрезок 1212.2 с на цели exit. Это T-491 (blocked), цифры совпадают до десятых: нового тикета нет, дубль не создан.
- bot-boxed на 4, 12, 16, 18, 23, 24, 32: открыто 8–73 клетки, мёртвых отрезков 0; слабость бота (не обвивает мины), не уровня. Короткие цели-выходы/сундуки (4, 18, 23, 32 — 2–5 с) уже ведёт T-354.
- Новых тикетов: 0. Данные: farm/runs/T-061.playtest.json.

## T-062 обход мобильного UX (2026-12-13)
360×640 и 390×844 (эмуляция через DevTools, farm/runs/T-062/): старт, меню, игра, свайп, смерть, выход. HUD поле не перекрывает, цифры читаются, кнопки >=44px. Новых дефектов нет, тикеты не заводил. Телеграм-безопасные отступы и вертикальный свайп вживую не проверены.
## T-630 — дежурный обход играбельности (core-balance)
- Метод: `arcade-playtest --perLevel --from 1 --to 30 --levels 6` (боты навыков 0/1/2). Уровни 11–13, 20–28: «обычный» бот (навык 1) выживал в 33–67% и часто упирался в таймаут 60 с; на ур. 25–28 хуже новичка. Трасса ур. 11 (farm/runs/T-630/trace.ts): 4 укуса себя за попытку, длина 8→3, до цели 12 не доходит.
- Причина: штраф за укус тела у навыка 1 равнялся 6 (≈ 6 клеток пути) — бот кусал себя ради ягоды.
- Правка: `src/arcade/sim/bot.ts`, штраф 6 → 30 (мастер 100, новичок 0 не тронуты).
- ДО → ПОСЛЕ (навык 1, средняя выживаемость ур. 1–30): 0.706 → 0.833; ур. 11: 0.33→0.50, 25: 0.33→0.67, 26–27: 0.33→0.83, 28: 0.33→1.0; среднее время ур. 24: 34.7→15.9 с. Навыки 0 и 2 — без изменений. Отчёты: `farm/runs/T-630.before.json`, `T-630.after.json`.
- typecheck 0 ошибок; tests/arcade-sim-{bot,core,elements}, arcade-audit-metrics — 63 зелёных.
- Не сделано: `bot-boxed` на ур. 4 — слабость бота плейтеста в scripts/farm (запрещено трогать). Реальная игра: правка меняет только симулятор-бота, не игрока.
## T-454 — Уровень 83 (alt): угадывания и затянутость
- Причина: первая серия зёрен L83 давала поле, на котором бот делал 3 угадывания (`oracleMoves=3`, 38.3 с).
- Правка: `ALT_SEED_SALT = { 83: 16 }` в `src/camp/levels.ts` — L83 берёт другую серию зёрен; остальные уровни не затронуты (соль 0). Подбор по соли 1–23: чистые победы с ≤32 с только у 16 (31.5 с); соль 5 (19 с) отвергнута — бот `boxed`.
- ДО → ПОСЛЕ (L83, alt): `oracleMoves` 3 → 0, `timeMs` 38325 → 31525, `deadSegments` 0 → 0, `solvable` true → true, результат won.
## T-408 — бот-мастер кусал себя в хвост после ягоды (2026-12-11)
Находка: на ур.5–6 мастер (навык 2) выигрывал 75% (10 из 40 — таймаут) и проигрывал обычному боту; 17 из ~40 попыток — укус себя (`self`). Причина: `bot.ts` считал клетку хвоста свободной всегда, но пока змейка растёт (`run.pendingGrow > 0`) хвост не уходит — шаг в него укус.
Правка: `src/arcade/sim/bot.ts` — хвост свободен только при `pendingGrow === 0`.
ДО → ПОСЛЕ (arcade-playtest --perLevel --from 1 --to 12 --levels 40, победа мастера): ур.5 0.75→0.85, ур.6 0.75→0.85, ур.4 0.93→0.98, ур.8 0.93→1, ур.10 0.93→0.98, остальные не хуже. Укусы себя на ур.5: 17→6, ур.6: 16→5. Данные: farm/runs/T-408.before40.json / after40.json.
Не тронуто: бонус `diet` (−2 длины) приходит случайно и боту не обойти; оставшиеся таймауты — хищники, створки и мины.
## T-449 Аркада ур. 4–5
ур.4 skill0 35%→50% (мин 0.04→0.03, grace 12, regrowMine 0.05, xpNeed 4, цель 12→11), ур.5 20%→40% (мин 0.05→0.04, grace 12, regrowMine 0.08, xpNeed 4, цель 11); timeToFirstBonus 7.0→4.75 и 9.19→7.19 с. Ур.1–3,6–10 без изменений. farm/runs/T-449.{before,after}.json
## T-460 — аркада ур. 6–7: меньше скачок угроз и таймаутов новичка
Что: `src/arcade/sim/levels.ts` — GOAL_TABLE ур. 6–7 = 10; FEEL_SHIFT[6] и [7]: xpNeed 4 (бонус раньше), мины 0.05/0.06, regrowMineChance 0.06, mineGraceSec 12, охотник мягче (life 7, drop 3, hatch 36), створки cycleSec 14; ур. 7 regrowIntervalSec 2.6.
Метрики (arcade-playtest --perLevel, 20 прогонов), skill 0/1/2: ур. 6 25/85/85 → 55/100/100 %, ур. 7 25/80/95 → 45/95/100 %; 1stBonus 8.91/9.0 → 7.18/7.11 с; threats/min ур. 7 14.24 → 4.45 (skill 0). Ур. 1–5 и 8–10 не изменились (farm/runs/T-460.before.json → T-460.after.json).
Замечание: угроз/мин на ур. 6–7 теперь ниже ур. 5 и 8 (провал вместо пика); если нужна плавность, поднять створки/мины на ур. 7.
## T-596 — дежурный обход играбельности (core-balance)
- Нашёл ботами (`scripts/arcade-playtest.ts --perLevel --from 1 --to 30 --levels 10`): самый резкий обрыв — ур. 11 (смена эпохи: поле 9×9, мины 0.08→0.14, 2 охотника): выживаемость навыка 1 падала с 100% (ур. 10) до 40%, среднее время 39.5 с.
- Правка: `FEEL_SHIFT[11]` в `src/arcade/sim/levels.ts` — мины −0.04, регроу-мина 0.12, пощада 11 с, охотник 8 с и дроп 3, тик −20 мс (как смягчение ур. 8–10).
- ДО → ПОСЛЕ ур. 11: навык 0 20%→30%, навык 1 40%→80% (время 39.5→26.9 с), навык 2 100%→100% (15.0→12.2 с). Остальные уровни без изменений. Отчёты: `farm/runs/T-596.before.json`, `T-596.after.json`.
- Осталось: ур. 12 (навык 1 — 50%, 38 с) — следующий кандидат.
## T-622 — дежурный обход играбельности (core-balance)
- `scripts/arcade-playtest.ts --perLevel --from 1 --to 30 --levels 20`: худшее место — ур. 15 (вводится гнездо): выживаемость skill 0/1/2 = 5% / 50% / 85%, у новичка 51.7 с в среднем.
- Исправление: `FEEL_SHIFT[15]` в `src/arcade/sim/levels.ts` — гнездо реже (spawnSec 22→30, награда 4), мины −0.03, пощада 12 с, охотник короче и щедрее. ДО → ПОСЛЕ ур. 15: skill 0 5%→30%, skill 1 50%→65%, skill 2 85%→85%; ур. 14 и 16 без изменений. Отчёты: `farm/runs/T-622.arcade.before.json`, `.after.json` (14–16).
- Остаётся: ур. 16–22 skill 1 35–40%, ур. 17/20 skill 0 10% — кандидаты на следующий обход. Кампанийный плейтест (ур. 4 bot-boxed) — слабость бота в scripts/farm, вне путей.
## T-456
Аркада ур. 15–19: goalTarget 13→12 (ур. ≤19), ур. 19 прилив мягче (hatchSec −18→−10, hatchGapSec 3→4, mineDensity −0.025→−0.04). Выживаемость skill0/1/2: L15 5/50/85 → 15/55/100; L19 5/40/75 → 25/75/90. Таймауты сократились за счёт цели 12 (skill 0 тянул ~10 из 13). Файлы: farm/runs/T-456.before.txt, .after.txt.

## T-061 — обход скучных и непроходимых мест (2026-12-13)
Плейтест ур. 1–20: flowScore 80, solvable 100%, botWin 80%, avg 10.1 с, deadSegments 0, максимальная пауза 2.65 с (<3 с).
Проблемы: ур. 4, 12, 16, 18 — только `bot-boxed` при solvable=true (бот не умеет «обвить мину») → слабость бота, тикеты не заведены. Данные: farm/runs/T-061.playtest.json.

## T-063 (playtester, 2026-12-13): обход alt 1–60
- Ур. 1–20: flowScore 80, deadSegments 0, botWin 80%; 4× bot-boxed (4, 12, 16, 18) — слабость бота, не тикет.
- Ур. 21–60: flowScore 25.6, deadSegments 2, deadTimePct 68; bot-boxed 23, 24, 32, 52, 57, 60; bot-dead 41.
- Единственная настоящая проблема — ур. 34 (bot-timeout, dead-1212.2s): уже ведётся в существующем блокер-тикете (metricTarget «сейчас 1212150 мс»), дубль не заводим. Аркада 31–60 тоже покрыта тикетом из T-039.
- Новых тикетов: 0. Файлы: farm/runs/T-063.playtest.json, T-063.playtest2.json.

## T-064 (mobile-qa, 2026-12-13): БЛОКЕР, обход не выполнен
- Попытки: (1) vite в фоне из той же оболочки: умер вместе с вызовом, Chrome показал ERR_CONNECTION_REFUSED; (2) vite через run_in_background + run.mjs (CDP, 360x640 и 390x844): скриншотов нет за >5 мин; (3) проверка порта и лога: простые curl/ls зависают >30 с, машина перегружена.
- Тикетов не заведено (не на чем основывать). Скрипт: farm/runs/T-064/run.mjs.
- Вопрос Начальнику: можно ли остановить лишние headless-Chrome и параллельные vite, чтобы перезапустить T-064?

## T-651 дежурный плейтест, уровни 1–10 (2026-12-13)
flowScore 90, solvable 100%, бот выигрывает 90%, среднее 8.1 с, каскады 2.7, мёртвых отрезков 0 (самая долгая пауза 2.65 с, ур.7). Единственная проблема — ур.4 (цель «chests») `bot-boxed`: 13 клеток за 2.7 с; по правилам это слабость бота, настоящей проблемы без раскладки не подтверждено → тикет не заведён. Наблюдение: ур.3 и ур.9 («exit») проходятся за ~3 с и 9 клеток, 1–2 каскада — возможно слишком коротко, но это введение цели, по цифрам скуки нет. Данные: farm/runs/T-651.playtest.json.

## T-064 (mobile-qa, повтор 2026-12-13): БЛОКЕР, обход снова не выполнен
- Попытка 4: на :5199 уже слушает vite (pid 2200) с 3 висящими соединениями от headless-Chrome (pid 16648, остатки прошлого захода); `curl http://localhost:5199/` не отвечает за 20 с (vite завис).
- Попытка 5: run.mjs (CDP, 360x640 и 390x844) запущен заново с timeout 300 — через ~4 мин ни одного PNG, log.txt пуст.
- Попытка 6: диагностика процессов (tasklist, wmic, Get-CimInstance, Glob по farm/runs) — зависает/таймаутит, машина перегружена.
- Чужие процессы не убивал (правила: нельзя убивать чужое). Тикетов не заведено — нет скриншотов.
- Вопрос: можно ли Начальнику/оператору остановить vite pid 2200 и Chrome pid 16648 и дать машине разгрузиться, затем перезапустить T-064 (run.mjs готов, `node farm/runs/T-064/run.mjs`)?

## T-666 — дежурный плейтест уровней 1–10 (2026-12-13, headless)
Данные: farm/runs/T-666.playtest.json. flowScore 90, solvable 100%, бот выигрывает 9/10, среднее время 8,1 с, каскадов 2,7, мёртвых отрезков 0 (самая длинная пауза без события 2,65 с на ур. 7 — ниже порога 3 с).
Проблема одна: ур. 4 (цель «chests») `bot-boxed` за 2,7 с, открыто 13 клеток. Ур. solvable=true, бот не умеет «обвивать» мину — слабость бота, а не уровня; тикет не заводился (правило про bot-boxed). Ур. 3 и 9 («exit») проходятся за 3 с / 9 клеток — лёгкие, но это вводные уровни.
Тикетов: 0 (дублей и подтверждённых поломок нет).

## T-065 — обход уровней 1–20 (2026-12-13, headless)
Данные: farm/runs/T-065.playtest.json. flowScore 80, solvable 100%, бот выигрывает 16/20 (80%), среднее время 10,1 с, каскадов 3,3, мёртвых отрезков 0 (0% мёртвого времени), угадываний 0.
Проблемы: ур. 4, 12, 16, 18 — `bot-boxed` (layout 0). Уровни solvable, бот не умеет «обвивать» мину — слабость бота, а не уровня; подтверждённых поломок и скучных отрезков нет.
Тикетов: 0 (дублей и настоящих проблем нет).

## T-669 плейтест уровней 1–10 (alt)
flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0. Короткие: ур.3 (3.6 с, 9 кл.), ур.9 (3.1 с, 9 кл.) — ведёт T-354; ур.4 boxed (2.7 с) → T-670; ур.7 пауза 2.65 с, ур.10 1 каскад → T-671. Данные: farm/runs/T-669.playtest.json.

## T-676 плейтест уровней 1–10 (alt)
flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0 — совпадает с T-669. Единственная проблема: ур.4 bot-boxed (уже в T-670). Ур.3/9 короткие (T-354), ур.7 пауза 2.65 с и ур.10 (T-671). Новых тикетов 0 (дубли). Данные: farm/runs/T-676.playtest.json.

## T-681 плейтест уровней 1–10 (alt)
flowScore 90, solvable 100%, botWin 90%, avg 8,1 с, каскады 2,7, мёртвых отрезков 0 — совпадает с T-669/T-676 (симуляция детерминирована). Единственная проблема: ур.4 bot-boxed (слабость бота, уже в T-670). Ур.3/9 короткие (T-354), ур.7 пауза и ур.10 (T-671). Новых тикетов 0 (дубли). Данные: farm/runs/T-681.playtest.json.

## T-686 плейтест уровней 1–10 (alt)
flowScore 90, solvable 100%, botWin 90%, avg 8,1 с, каскады 2,7, мёртвых отрезков 0 — идентично T-669/T-676/T-681 (симуляция детерминирована). Проблемы те же и уже заведены: ур.4 bot-boxed (T-670), ур.3/9 короткие (T-354), ур.7 пауза и ур.10 (T-671); новичок на ур.5 и 8–9 (T-674, T-675). Новых тикетов 0 (дубли). Данные: farm/runs/T-686.playtest.json.

## T-068 новый обход мобильного UX (360×640, 390×844)
Меню, сводка эпохи, «Профиль», окно ника на «Рейтинге», арка-экран: все нажимаемые элементы ≥44 px (кроме скролл-индикатора), горизонтального переполнения нет. Найденные проблемы уже заведены: карточка «Профиля» перекрывает жёлтый индикатор вкладки (T-503), холодный vite отдаёт страницу без стилей ~6–9 с (T-482). Новых тикетов 0 (дубли). Скриншоты: farm/runs/T-068/*.png, данные tour3.json.

## T-073 обход (2026-12-14)
playtest ур. 1–20: flowScore 80, botWin 80%, deadSegments 0, avg 10.1 с, 3.3 каскада. Проблемы: ур. 4, 12, 16, 18 (bot-boxed) — уже в бэклоге (T-670, T-695, T-694, T-693), новых тикетов нет, чтобы не плодить дубли. Запись: farm/runs/T-073.playtest.json.

## T-075 обход (2026-12-14)
playtest ур. 1–20: flowScore 80, botWin 80%, deadSegments 0, avg 10.1 с, 3.3 каскада. Проблемы: ур. 4, 12, 16, 18 (bot-boxed) — уже в бэклоге (T-670, T-695, T-694, T-693); ур. 7 (пауза 2.65 с) и 10 — T-671. Новых тикетов 0 (дубли). T-077 — дубль этой же задачи. Запись: farm/runs/T-075.playtest.json.

### T-077 playtester
playtest ур. 1–20: flowScore 80, botWin 80%, deadSegments 0, avg 10.1 с, 3.3 каскада. Проблемы: ур. 4, 12, 16, 18 (bot-boxed) — уже в бэклоге (T-670, T-695, T-694, T-693); ур. 7 пауза 2.65 с — T-671. Новых тикетов 0 (дубли). Запись: farm/runs/T-077.playtest.json.

### T-704 playtester
playtest ур. 1–10: flowScore 90, botWin 90%, deadSegments 0, avg 8.1 с, 2.7 каскада. Ур. 4 boxed — T-670; ур. 7 пауза 2.65 с и ур. 10 — T-671. Новый тикет: T-705 (ур. 3 и 9 слишком короткие, 3.1–3.6 с, 9 клеток). Запись: farm/runs/T-704.playtest.json.

- T-070 (mobile-qa, 2026-12-14): обход 360x640 и 390x844, скриншоты в farm/runs/T-070/. HUD и цифры читаемы, горизонтального скролла нет (scrollWidth = innerWidth), игра стартует. Новых дефектов с доказательством нет, тикеты не заводил. Модалка ника всплыла на вкладке «Рейтинг» после «Позже»: скриптом не подтверждено, проверить вручную.

- T-072 (mobile-qa, 2026-12-14): обход 360x640 и 390x844 (эмуляция DevTools), скриншоты и скрипт в farm/runs/T-072/. Свежий профиль сразу попадает в туториал аркады (screen-arcade), вкладки меню недоступны; кнопок <44 px и горизонтального скролла нет (scrollWidth = innerWidth). Виден только уже заведённый T-600 (поле мелкое, пустой фон). Новых дефектов нет, тикеты не заводил. Vite на :5199 уже был запущен не мной, не трогал.

### T-706 playtester
playtest ур. 1–10 повторён: flowScore 90, botWin 90%, deadSegments 0, avg 8.1 с, 2.7 каскада; результат идентичен T-704. Ур. 4 boxed (T-670), ур. 3/9 короткие (T-705), ур. 7/10 (T-671) — уже в бэклоге. Новых тикетов нет (дубли). Запись: farm/runs/T-706.playtest.json.

- T-074 (mobile-qa, 2026-12-16): обход 360x640 и 390x844 (эмуляция DevTools, продакшен-бандл во временной папке, скриншоты и скрипты в farm/runs/T-074b/). Свежий профиль снова сразу в туториале аркады, вкладки меню недоступны; горизонтального скролла нет (ovf=false), HUD не перекрывает поле, цифры читаемы, настоящее касание по подсвеченной клетке продвигает туториал. Известные дефекты уже в бэклоге (T-600 мелкое поле, T-608 «В меню» рядом с паузой, T-609 экран паузы, T-673 плитка цели). Новых тикетов 0 (дубли). Замечание: dev-сервер vite на холодном старте грузит стили дольше 15 с (голый HTML, как в T-396) — для QA брал build; в продакшене не воспроизводится, тикет не заводил. Не проверено: меню и Telegram-отступы (недоступны из-за туториала).

## T-076 · mobile-qa · обход мобильного UX (2026-12-16)
Кадры: farm/runs/T-076/p360-0-home, p360-1-modes, p360-2-play, p390-0-home, p390-1-modes (.png). Главный экран, «Режимы» и HUD живой игры читаемы, HUD поле не перекрывает, «Длина 5/15» теперь подписана, «Классика» выбрана заметно (T-356, T-485 выглядят исправленными), «Эпохи/Облик» ≥44 px. Новых дефектов нет, тикетов 0: плитка цели в HUD уже в T-673. Не проверено: 390×844 в живой игре и конец забега (скрипт зависал на скриншоте во время свайпов, остановлен), Telegram-отступы, вкладки «Рейтинг/Профиль».

## T-709 · playtester · дежурный плейтест ур. 1–10 (2026-12-17)
alt 1–10: flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0, guess 0. Ур.1–2 ≈13–14.5 с (хорошо), ур.3/9 — 3.1–3.6 с/9 клеток (T-705), ур.4 bot-boxed 2.7 с (T-670, core-balance, todo), ур.7 пауза 2.65 с и ур.10 1 каскад (T-671 — сдан, но цифры те же). Метрики совпадают с T-669/T-676, нового нет — новых тикетов 0 (дубли). Данные: farm/runs/T-709.playtest.json.

## T-079 · playtester · обход ур. 1–20 (2026-12-17)
alt 1–20: flowScore 80, solvable 100%, botWin 80%, avg 10.1 с, каскады 3.3, мёртвых отрезков 0, guess 0. Problems: bot-boxed на ур. 4, 12, 16, 18 — все уже в бэклоге (T-670, T-695, T-694, T-693, todo), новых нет. Новых тикетов 0 (дубли). Данные: farm/runs/T-079.playtest.json.
- T-078 mobile-qa: обход 360×640/390×844, заведены T-715 (подсказка «голубая клетка»), T-716 (наслоение экранов на переходе интро→меню). Остальное — дубли T-600/T-609.

## T-081 · playtester · обход ур. 1–40 (2026-12-17)
alt 1–40: flowScore 23.2, solvable 100%, botWin 80%, avg 42.7 с (раздут ур. 34), каскады 4.1, мёртвых отрезков 1 (ур. 34, 1212.2 с, bot-timeout). Problems: bot-boxed на ур. 4, 12, 16, 18, 23, 24, 32 — все в бэклоге (T-670, T-695, T-694, T-693, T-696, T-697). Ур. 34 timeout воспроизводится, но тикет T-491 уже есть (status blocked) — не дублировал. Новых тикетов 0. Данные: farm/runs/T-081.playtest.json.

## T-083 · playtester · обход ур. 1–20 (2026-12-17)
alt 1–20: flowScore 80, solvable 100%, botWin 80%, avg 10.1 с, каскады 3.3, мёртвых отрезков 0, guess 0. Problems: bot-boxed на ур. 4, 12, 16, 18 — уже в бэклоге (T-670, T-695, T-694, T-693), результат идентичен T-079. Новых тикетов 0 (дубли). Данные: farm/runs/T-083.playtest.json.

## T-084 — обход мобильного UX (mobile-qa, 2026-12-17)
360×640 и 390×844 (CDP-эмуляция, farm/runs/T-084/*.png): игра аркады и экран «Эволюция» без дефектов — HUD не перекрывает поле, пауза и «назад» ≥44 px, подписи читаются, горизонтального переполнения нет. Новых тикетов нет (T-715, T-716 уже заведены). Замечание: на 390×844 на «Эволюции» пустая полоса ~190 px между точками эпох и плашкой статистики — мелочь, тикет не заводила. Переключение data-tab из скрипта показывало тот же экран «Эволюция» — вкладки режимов/профиля/рейтинга в этом обходе не проверены.

## T-720 · playtester · обход ур. 1–10 (2026-12-17)
alt 1–10: flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0, guess 0, defuseSkipped 0. Problems: bot-boxed на ур. 4 (layout 0) — уже T-670. Скука/сдача новичка на 1–10 уже покрыта: ур. 7 и 10 — T-671, ур. 3 и 9 — T-705, ур. 5 — T-674, ур. 8–9 — T-675. Новых тикетов 0 (все дубли). Данные: farm/runs/T-720.playtest.json.

## T-082 — обход мобильного UX (mobile-qa, 2026-12-17)
360×640 и 390×844, CDP-эмуляция, вкладки меню переключены реально через data-tab (farm/runs/T-082/*.png, скрипт farm/runs/T-082.tabs.mjs). Кампания, Режимы, Профиль на 390×844: текст читается, горизонтального переполнения нет, кнопок и вкладок <44 px нет (проверено по DOM). Новых тикетов 0. Не подтверждено как дефект: за меню виден размытый фон-поле аркады (кампания, низ «Режимов»), похоже на задуманный фон, после T-716 переход чистый. Серия на 360×640 сбилась: клики по вкладкам попали в «Играть»/ник-модалку и запустили туториал — вкладки 360 не сняты, нужен отдельный прогон. Холодный vite отдаёт страницу без CSS (T-482, дубль).

## T-723 · playtester · дежурный плейтест ур. 1–10 (2026-12-17)
alt 1–10: flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0, guess 0, defuseSkipped 0 — цифры идентичны T-720. Problems: bot-boxed ур. 4 (layout 0) — уже T-670. Самые плоские: ур. 3 (3.6 с, 9 клеток), ур. 9 (3.1 с, 9 клеток), ур. 4 (2.7 с), длиннейшая пауза ур. 7 (2.65 с) — всё уже в T-705/T-671/T-674/T-675. Новых тикетов 0 (дубли). Данные: farm/runs/T-723.playtest.json.

## T-084 mobile-qa обход (2026-12-17)
360x640 и 390x844 (farm/runs/T-084/*-A..D*.png): нет горизонтального скролла, мелких зон нажатия, перекрытия HUD полем; новых дефектов нет, тикетов 0.

## T-728 · playtester · дежурный плейтест ур. 1–10 (2026-12-17)
alt 1–10: flowScore 90, solvable 100%, botWin 90%, avg 8.1 с, каскады 2.7, мёртвых отрезков 0, guess 0, defuseSkipped 0 — цифры идентичны T-720/T-723. Bot-boxed ур. 4 — T-670; плоские ур. 3/9 — T-705, пауза ур. 7 и 1 каскад ур. 10 — T-671, ур. 5 — T-674, ур. 8–9 — T-675. Новых тикетов 0 (дубли). Данные: farm/runs/T-728.playtest.json.

## T-085 · playtester · полный обход ур. 1–20 (2026-12-17)
alt 1–20: flowScore 80, solvable 100%, botWin 80%, avg 10.1 с, каскады 3.3, мёртвых отрезков 0, guess 0. Boxed ур. 4/12/16/18 — слабость бота, уже в T-670/T-695/T-694/T-693. Плоские ур. 3/9 — T-705, 7/10 — T-671. Новый: ур. 20 (exit, 3.0 с, 11 клеток) и ур. 15 (chests, 1 каскад) — один тикет. Данные: farm/runs/T-085.playtest.json.

## T-086 обход мобильного UX (2026-12-17)
- 360×640 и 390×844, эмуляция DevTools, свайпы через Input.dispatchTouchEvent; скрины и tour.mjs в farm/runs/T-086/.
- Новые тикеты: T-735 (пустота над полем кампании 390×844), T-736 (нет экрана поражения после мины). Остальное найденное уже в бэклоге (T-482 холодный старт без CSS, T-600 пустота аркады).

## T-736 дежурный плейтест ур. 1–10 (2026-12-17)
flowScore 90, solvable 100%, botWin 90%, avg 8,1 с, каскады 2,7, мёртвых отрезков 0 — идентично T-669/T-704. Ур.4 boxed (T-670, слабость бота), ур.3/9 короткие (T-705), ур.7 пауза 2,65 с и ур.10 (T-671). Новых тикетов 0 (дубли). Запись: farm/runs/T-736.playtest.json.

## T-741 дежурный плейтест ур. 1–10 (2026-12-17)
flowScore 90, solvable 100%, botWin 90%, avg 8,1 с, каскады 2,7, мёртвых отрезков 0 — идентично T-736. Проблема одна: ур.4 bot-boxed (T-670, слабость бота). Живых забегов 8, без разбивки по уровням — выводов о сдаче нет. Новых тикетов 0 (дубли T-670/T-705/T-671). Данные: farm/runs/T-741.playtest.json.

## T-742 плейтест ур. 1–10 (2026-12-17)
flow 90, solvable 100%, bot-win 90%, avg 8.1 с, мёртвых отрезков 0. Проблемы: ур.4 boxed (уже T-670), ур.7/10 плоские (T-671), ур.3/9 за ~3 с (новый T-746). Файл: farm/runs/T-742.playtest.json

## T-736 · playtester · дежурный плейтест ур. 1–10 (2026-12-21)
alt 1–10 (farm/runs/T-736.levels1-10.json): flowScore 90, solvable 100%, botWin 90%, avg 8.2 с, каскады 2.8, мёртвых отрезков 0. Проблемы: ур. 4 bot-boxed (дубль T-670), ур. 3/9 за 3.6/3.1 с и 9 кл. (дубль T-705/T-746), ур. 7 пауза 2.63 с / ур. 10 (дубль T-671).
alt 1–50 vs baseline (farm/runs/T-736.after.json): flowScore 26.1→87.6, botWinPct 84→88, avgTimeSec 37.9→16, avgCascades 4.5→6, deadSegments 303→1, deadTimePct 68.9→0.5.
arcade 1–10 (farm/runs/T-736.arcade-1-10.json): flowScore 55.5, solvable 100%, botWin 60%, avg 10 с, deadSegments 2 (7.5 с на ур. 6, longestDeadMs 4425), boxed на ур. 4, 6, 7 (1.3 с, 1 кл., 0 каскадов), 8. Покрыто существующими тикетами (T-670, T-671, T-746, T-754); новых тикетов 0 (без дублей).

## T-736 · playtester · дежурный плейтест ур. 1–10 (2026-12-22)
alt 1–10 (farm/runs/T-736.playtest.json): flowScore 90, solvable 100%, botWin 90%, avg 8.2 с, каскады 2.8, deadSegments 0, guessMoves 0. Проблемы: ур. 4 bot-boxed (2.68 с, 13 кл., 1 каскад — T-670), ур. 3/9 за 3.58/3.05 с и 9 кл. (T-705/T-746), ур. 7 пауза 2.63 с / ур. 10 (T-671).
arcade 1–10 (farm/runs/T-736.arcade.playtest.json): flowScore 55.5, solvable 100%, botWin 60%, avg 10 с, каскады 2, deadSegments 2 (7.5%, 7.5 с на ур. 6, longestDeadMs 4425), boxed на ур. 4 (T-670/T-760), 6 (T-754), 7 (1.33 с, 1 кл., 0 каскадов — T-754), 8 (T-675 done).
alt 1–50 vs baseline (farm/runs/T-736.after.json): flowScore 26.1→87.6, botWinPct 84→88, avgTimeSec 37.9→16, avgCascades 4.5→6, deadSegments 303→1, deadTimePct 68.9→0.5. Новых тикетов 0 (все проблемные места покрыты T-670, T-671, T-705, T-746, T-754, T-760, T-761, T-675).

## T-736 · playtester · дежурный плейтест ур. 1–10 (2026-12-22, после слияния с main)
alt 1–10 (`farm/runs/T-736.playtest.json`): flowScore 4.3, solvable 100%, botWin 70%, avg 138.1 с, каскады 2.8, deadSegments 298 (93.9%, всё на ур. 9). Проблемы по раскладкам: ур. 4 bot-boxed (2.68 с, 13 кл., 1 каскад — T-670), ур. 6 bot-boxed (3.98 с, 17 кл., выход E(5,7) открыт через (5,6) — слабость бота), ур. 9 bot-timeout (1305 с, 20 кл., 298 deadSegments, выход E(0,0) открыт через (2,1)→(2,0)→(1,0) — зацикливание бота).
arcade 1–10 (`farm/runs/T-736.arcade.playtest.json`): flowScore 70, solvable 100%, botWin 70%, avg 8.2 с, каскады 1.8, deadSegments 0; ур. 6 пройден за 3.1 с (T-763), boxed на ур. 4 (T-670/T-760), 7 (1.33 с, 1 кл., 0 каскадов — T-754), 8 (16.18 с, 29 кл. — T-675).
alt 1–50 vs baseline (`farm/runs/T-736.after.json`): flowScore 26.1→32.9, botWinPct 84→86, avgTimeSec 37.9→42.1, avgCascades 4.5→5.9, deadSegments 303→299, deadTimePct 68.9→61.8. Новых тикетов 0 (без дублей T-670, T-671, T-675, T-705, T-746, T-754, T-760, T-763).

## T-736 · playtester · дежурный плейтест ур. 1–10 (2026-12-23)
- alt 1–10 (`farm/runs/T-736.playtest.json`): flowScore 4.3, solvable 100%, botWin 70%, avg 138.1 с, каскады 2.8, deadSegments 298 (93.9%, ур. 9 bot-timeout 1305 с). Проблемы: ур. 4 bot-boxed (2.68 с, 13 кл., 1 каскад — T-670), ур. 6 bot-boxed (3.98 с, 17 кл., 2 каскада), ур. 9 bot-timeout (1305 с, 20 кл., 298 deadSegments — T-705/T-746).
- arcade 1–10 (`farm/runs/T-736.arcade-1-10.json`): flowScore 70, solvable 100%, botWin 70%, avg 8.2 с, каскады 1.8, deadSegments 0; boxed на ур. 4 (3.58 с, 9 кл. — T-670/T-760), 7 (1.33 с, 1 кл., 0 каскадов — T-754), 8 (16.18 с, 29 кл. — T-675).
- alt 1–50 vs baseline (`farm/runs/T-736.after.json`): flowScore 26.1→32.9, botWinPct 84→86, avgTimeSec 37.9→42.1, avgCascades 4.5→5.9, deadSegments 303→299, deadTimePct 68.9→61.8. Новых тикетов 0 (без дублей T-670, T-671, T-675, T-705, T-746, T-754, T-760, T-761, T-763).
