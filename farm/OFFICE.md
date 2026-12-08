# Доска офиса

Ведёт только Начальник (`orchestrator`); `office-hr` добавляет строки новых агентов. Агенты читают перед каждой задачей.

Этажи (`farm/floors.json`): агенты без пометки — floor-1 (игра), с пометкой floor-0 — платформа офиса.

| Агент | Движок (Claude/Gemini) | Статус | Стрик (с 1-й попытки) | Всего APPROVED | Последний разбор от Начальника |
| --- | --- | --- | --- | --- | --- |
| core-balance | Claude (Claude Code, sonnet) | свободен | 0 | 0 | — |
| juice-audio | Claude (agy, joann) | свободен | 0 | 0 | — |
| designer | Gemini (agy, joann) | свободен | 0 | 0 | — |
| judge | Claude (agy, joann) | свободен | 0 | 0 | — |
| playtester | Gemini (agy, joann) | свободен | 0 | 0 | — |
| mobile-qa | Gemini (agy, joann) | свободен | 0 | 0 | — |
| archivist | Gemini (agy, joann) | свободен | 0 | 0 | — |
| marketer | Gemini (agy, finik) | Phase 2 — в отпуске | 0 | 0 | — |
| office-systems | Claude (Claude Code, sonnet) | свободен · floor-0 | 0 | 0 | — |
| office-rust-optimizer | Claude (Claude Code, opus) | свободен · floor-0 | 0 | 0 | — |
| office-hr | Claude (Claude Code, sonnet) | свободен · floor-0 | 0 | 0 | — |
| office-product | Gemini (agy, joann) | свободен · floor-0 | 0 | 0 | — |
| office-designer | Gemini (agy, joann) | свободен · floor-0 | 0 | 0 | — |
| ui-dev | Claude (agy, joann) | нанят, T-005/006/008 | 0 | 0 | — |
| mechanic-writer | Gemini (agy, joann) | нанят, свободен | 0 | 0 | — |

## Сотрудник смены

Пока никто: смен ещё не было.

## Зал граблей

Короткие уроки из отклонённых задач (и то, что клиент ловил раньше).

- Чистый контактный лист одного действия не доказывает плавность: играй подряд — 10+ стен, ягода во время копания.
- Анимация, которая может повторяться каждый ход, обязана уложиться в один ход.
- Стены и камера не должны дрожать: сравнивай пиксель неподвижной стены между кадрами.
- Рисованные кодом персонажи отклонены клиентом: только сгенерированные спрайты.
