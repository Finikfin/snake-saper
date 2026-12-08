# Доска офиса

Ведёт только Начальник (`orchestrator`); `office-hr` добавляет строки новых агентов. Агенты читают перед каждой задачей.

Этажи (`farm/floors.json`): агенты без пометки — floor-1 (игра), с пометкой floor-0 — платформа офиса.

<!-- board:start -->
| Агент | Движок (Claude/Gemini) | Статус | Стрик (с 1-й попытки) | Всего APPROVED | Последний разбор от Начальника |
| --- | --- | --- | --- | --- | --- |
| core-balance | Claude (Claude Code, sonnet) | в работе, T-205 | 6 | 6 | — |
| juice-audio | Claude (Claude Code, sonnet) | свободен | 0 | 1 | - tests: |
| designer | Gemini (agy, joann) | свободен | 2 | 2 | — |
| judge | Claude (Claude Code, sonnet) | свободен | 2 | 2 | — |
| playtester | Gemini (agy, joann) | в работе, T-273 | 4 | 4 | — |
| mobile-qa | Gemini (agy, joann) | в работе, T-275 | 3 | 3 | — |
| archivist | Gemini (agy, joann) | в работе, T-283 | 1 | 1 | — |
| marketer | Gemini (agy, finik) | Phase 2 — в отпуске | 0 | 0 | — |
| office-systems | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | - tests: |
| office-rust-optimizer | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | — |
| office-hr | Claude (Claude Code, sonnet) | свободен · floor-0 | 2 | 2 | — |
| office-product | Gemini (agy, joann) | свободен · floor-0 | 2 | 2 | — |
| office-designer | Gemini (agy, joann) | свободен · floor-0 | 1 | 1 | — |
| ui-dev | Claude (Claude Code, sonnet) | свободен | 3 | 4 | - tests: |
| mechanic-writer | Gemini (agy, joann) | в работе, T-265 | 7 | 7 | — |
<!-- board:end -->

## Сотрудник смены

Пока никто: смен ещё не было.

## Зал граблей

Короткие уроки из отклонённых задач (и то, что клиент ловил раньше).

- Чистый контактный лист одного действия не доказывает плавность: играй подряд — 10+ стен, ягода во время копания.
- Анимация, которая может повторяться каждый ход, обязана уложиться в один ход.
- Стены и камера не должны дрожать: сравнивай пиксель неподвижной стены между кадрами.
- Рисованные кодом персонажи отклонены клиентом: только сгенерированные спрайты.
