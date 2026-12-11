# Доска офиса

Ведёт только Начальник (`orchestrator`); `office-hr` добавляет строки новых агентов. Агенты читают перед каждой задачей.

Этажи (`farm/floors.json`): агенты без пометки — floor-1 (игра), с пометкой floor-0 — платформа офиса.

<!-- board:start -->
| Агент | Движок (Claude/Gemini) | Статус | Стрик (с 1-й попытки) | Всего APPROVED | Последний разбор от Начальника |
| --- | --- | --- | --- | --- | --- |
| core-balance | Claude (Claude Code, sonnet) | в работе, T-420 | 3 | 34 | . Изменений нет. |
| juice-audio | Claude (Claude Code, sonnet) | в работе, T-426 | 6 | 8 | .** Код отклика готов и проверен, но в игре он не звучит: подключить его можно т |
| designer | Gemini (agy, joann) | свободен | 8 | 8 | ` — UI-кит (19 файлов) готов, но ворота отклоняют сдачу из-за 3 падающих тестов |
| judge | Claude (Claude Code, sonnet) | в работе, T-409 | 0 | 13 | - вне allowedPaths: design/shots/ui9/arc-360-0.png |
| playtester | Gemini (agy, joann) | в работе, T-427 | 19 | 23 | этой части.** |
| mobile-qa | Gemini (agy, joann) | свободен | 19 | 19 | — |
| archivist | Gemini (agy, joann) | свободен | 15 | 15 | — |
| marketer | Gemini (agy, finik) | Phase 2 — в отпуске | 0 | 0 | — |
| office-systems | Claude (Claude Code, sonnet) | свободен · floor-0 | 4 | 4 | .** Код готов, но я не смог выполнить пункты 1–2 доказательств из §3 (полный `np |
| office-rust-optimizer | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | — |
| office-hr | Claude (Claude Code, sonnet) | свободен · floor-0 | 2 | 2 | — |
| office-product | Gemini (agy, joann) | свободен · floor-0 | 2 | 2 | — |
| office-designer | Gemini (agy, joann) | свободен · floor-0 | 1 | 1 | — |
| ui-dev | Claude (Claude Code, sonnet) | в работе, T-406/T-414 | 2 | 30 | - typecheck: |
| mechanic-writer | Gemini (agy, joann) | в работе, T-428 | 19 | 19 | — |
<!-- board:end -->

## Сотрудник смены

Пока никто: смен ещё не было.

## Зал граблей

Короткие уроки из отклонённых задач (и то, что клиент ловил раньше).

- Чистый контактный лист одного действия не доказывает плавность: играй подряд — 10+ стен, ягода во время копания.
- Анимация, которая может повторяться каждый ход, обязана уложиться в один ход.
- Стены и камера не должны дрожать: сравнивай пиксель неподвижной стены между кадрами.
- Рисованные кодом персонажи отклонены клиентом: только сгенерированные спрайты.
