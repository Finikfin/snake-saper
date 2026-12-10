# Доска офиса

Ведёт только Начальник (`orchestrator`); `office-hr` добавляет строки новых агентов. Агенты читают перед каждой задачей.

Этажи (`farm/floors.json`): агенты без пометки — floor-1 (игра), с пометкой floor-0 — платформа офиса.

<!-- board:start -->
| Агент | Движок (Claude/Gemini) | Статус | Стрик (с 1-й попытки) | Всего APPROVED | Последний разбор от Начальника |
| --- | --- | --- | --- | --- | --- |
| core-balance | Claude (Claude Code, sonnet) | в работе, T-342 | 2 | 33 | .** `difficulty: 1.2` не поставлен, `tune.ts` не менялся и остался на `difficult |
| juice-audio | Claude (Claude Code, sonnet) | в работе, T-343 | 2 | 4 | .** Код T-224 готов и проверен тестами. GIF 30 fps не снят, поэтому по правилу 3 |
| designer | Gemini (agy, joann) | свободен | 8 | 8 | ` — UI-кит (19 файлов) готов, но ворота отклоняют сдачу из-за 3 падающих тестов |
| judge | Claude (Claude Code, sonnet) | в работе, T-344 | 9 | 9 | - вне allowedPaths: websocket_client-1.9.2-py3-none-any.whl |
| playtester | Gemini (agy, joann) | свободен | 8 | 12 | этой части.** |
| mobile-qa | Gemini (agy, joann) | свободен | 8 | 8 | — |
| archivist | Gemini (agy, joann) | свободен | 5 | 5 | — |
| marketer | Gemini (agy, finik) | Phase 2 — в отпуске | 0 | 0 | — |
| office-systems | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | - защищённый файл: scripts/farm/auto.mjs |
| office-rust-optimizer | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | — |
| office-hr | Claude (Claude Code, sonnet) | свободен · floor-0 | 2 | 2 | — |
| office-product | Gemini (agy, joann) | свободен · floor-0 | 2 | 2 | — |
| office-designer | Gemini (agy, joann) | свободен · floor-0 | 1 | 1 | — |
| ui-dev | Claude (Claude Code, sonnet) | в работе, T-341 | 3 | 19 | ** по доказательствам: код правки готов, но playtest не запустился и скриншота Д |
| mechanic-writer | Gemini (agy, joann) | свободен | 9 | 9 | — |
<!-- board:end -->

## Сотрудник смены

Пока никто: смен ещё не было.

## Зал граблей

Короткие уроки из отклонённых задач (и то, что клиент ловил раньше).

- Чистый контактный лист одного действия не доказывает плавность: играй подряд — 10+ стен, ягода во время копания.
- Анимация, которая может повторяться каждый ход, обязана уложиться в один ход.
- Стены и камера не должны дрожать: сравнивай пиксель неподвижной стены между кадрами.
- Рисованные кодом персонажи отклонены клиентом: только сгенерированные спрайты.
