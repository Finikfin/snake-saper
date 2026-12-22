# Доска офиса

Ведёт только Начальник (`orchestrator`); `office-hr` добавляет строки новых агентов. Агенты читают перед каждой задачей.

Этажи (`farm/floors.json`): агенты без пометки — floor-1 (игра), с пометкой floor-0 — платформа офиса.

<!-- board:start -->
| Агент | Движок (Claude/Gemini) | Статус | Стрик (с 1-й попытки) | Всего APPROVED | Последний разбор от Начальника |
| --- | --- | --- | --- | --- | --- |
| core-balance | Claude (Claude Code, sonnet) | свободен | 0 | 61 | .** Уровни 15 и 20 уже проходят пороги (ур. 15: 7225 мс, 31 клетка, 3 каскада; у |
| juice-audio | Claude (Claude Code, sonnet) | свободен | 4 | 30 | - вне allowedPaths: .agents/skills/frontend-design/SKILL.md |
| designer | Gemini (agy, joann) | свободен | 8 | 8 | ` — UI-кит (19 файлов) готов, но ворота отклоняют сдачу из-за 3 падающих тестов |
| judge | Claude (Claude Code, sonnet) | в работе, T-670 | 0 | 27 | ** — рабочая копия `C:\Users\finik\проекты vsc\sdvgsaper-wt\T-670` отсутствует/р |
| playtester | Gemini (agy, joann) | свободен | 5 | 93 | - вне allowedPaths: .agents/skills/frontend-design/SKILL.md |
| mobile-qa | Gemini (agy, joann) | свободен | 7 | 72 | агент не сдал: блокер |
| archivist | Gemini (agy, joann) | свободен | 47 | 77 | агент не сдал: блокер |
| marketer | Gemini (agy, finik) | Phase 2 — в отпуске | 0 | 0 | — |
| office-systems | Claude (Claude Code, sonnet) | свободен · floor-0 | 4 | 4 | .** Код готов, но я не смог выполнить пункты 1–2 доказательств из §3 (полный `np |
| office-rust-optimizer | Claude (Claude Code, sonnet) | свободен · floor-0 | 3 | 3 | — |
| office-hr | Claude (Claude Code, sonnet) | свободен · floor-0 | 2 | 2 | — |
| office-product | Gemini (agy, joann) | свободен · floor-0 | 2 | 2 | — |
| office-designer | Gemini (agy, joann) | свободен · floor-0 | 1 | 1 | — |
| ui-dev | Claude (Claude Code, sonnet) | в работе, T-748 | 0 | 66 | - вне allowedPaths: tests/arcade-ui-tap-hint.test.ts |
| mechanic-writer | Gemini (agy, joann) | свободен | 47 | 81 | **: рабочая копия `C:/Users/finik/проекты vsc/sdvgsaper-wt/T-671` не является gi |
<!-- board:end -->

## Сотрудник смены

Пока никто: смен ещё не было.

## Зал граблей

Короткие уроки из отклонённых задач (и то, что клиент ловил раньше).

- Чистый контактный лист одного действия не доказывает плавность: играй подряд — 10+ стен, ягода во время копания.
- Анимация, которая может повторяться каждый ход, обязана уложиться в один ход.
- Стены и камера не должны дрожать: сравнивай пиксель неподвижной стены между кадрами.
- Рисованные кодом персонажи отклонены клиентом: только сгенерированные спрайты.
