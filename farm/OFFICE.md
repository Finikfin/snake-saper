# Доска офиса

Ведёт только Начальник (`orchestrator`); `office-hr` добавляет строки новых агентов. Агенты читают перед каждой задачей.

Этажи (`farm/floors.json`): агенты без пометки — floor-1 (игра), с пометкой floor-0 — платформа офиса.

<!-- board:start -->
| Агент | Движок (Claude/Gemini) | Статус | Стрик (с 1-й попытки) | Всего APPROVED | Последний разбор от Начальника |
| --- | --- | --- | --- | --- | --- |
| core-balance | Claude (Claude Code, sonnet) | в работе, T-654 | 3 | 57 | warning: in the working copy of 'farm/experiments.md', LF will be replaced by CR |
| juice-audio | Claude (Claude Code, sonnet) | в работе, T-610 | 1 | 26 | GATE TIMEOUT: ворота сняты через 60 мин |
| designer | Gemini (agy, joann) | свободен | 8 | 8 | ` — UI-кит (19 файлов) готов, но ворота отклоняют сдачу из-за 3 падающих тестов |
| judge | Claude (Claude Code, sonnet) | в работе, T-611/T-642 | 0 | 24 | по доказательствам: правка готова, но `npm run typecheck` и `farm:playtest` не з |
| playtester | Gemini (agy, joann) | свободен | 67 | 71 | этой части.** |
| mobile-qa | Gemini (agy, joann) | в работе, T-665 | 16 | 54 | .** Скриншотов нет, тикеты не заведены. Запись о блокере и вопрос к оператору ле |
| archivist | Gemini (agy, joann) | свободен | 27 | 57 | агент не сдал: блокер |
| marketer | Gemini (agy, finik) | Phase 2 — в отпуске | 0 | 0 | — |
| office-systems | Claude (Claude Code, sonnet) | свободен · floor-0 | 4 | 4 | .** Код готов, но я не смог выполнить пункты 1–2 доказательств из §3 (полный `np |
| office-rust-optimizer | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | — |
| office-hr | Claude (Claude Code, sonnet) | свободен · floor-0 | 2 | 2 | — |
| office-product | Gemini (agy, joann) | свободен · floor-0 | 2 | 2 | — |
| office-designer | Gemini (agy, joann) | свободен · floor-0 | 1 | 1 | — |
| ui-dev | Claude (Claude Code, sonnet) | в работе, T-602/T-609/T-618 | 4 | 57 | :** нет скриншота 360×640 с тапом по «←». Код и проверки готовы, но по правилам |
| mechanic-writer | Gemini (agy, joann) | свободен | 30 | 64 | агент не сдал: блокер |
<!-- board:end -->

## Сотрудник смены

Пока никто: смен ещё не было.

## Зал граблей

Короткие уроки из отклонённых задач (и то, что клиент ловил раньше).

- Чистый контактный лист одного действия не доказывает плавность: играй подряд — 10+ стен, ягода во время копания.
- Анимация, которая может повторяться каждый ход, обязана уложиться в один ход.
- Стены и камера не должны дрожать: сравнивай пиксель неподвижной стены между кадрами.
- Рисованные кодом персонажи отклонены клиентом: только сгенерированные спрайты.
