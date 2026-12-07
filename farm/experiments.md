# Журнал экспериментов

Гипотеза → метрика ДО/ПОСЛЕ → GIF и скрины → merge или reject. Новое — сверху.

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
