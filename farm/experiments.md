# Журнал экспериментов

Гипотеза → метрика ДО/ПОСЛЕ → GIF и скрины → merge или reject. Новое — сверху.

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
