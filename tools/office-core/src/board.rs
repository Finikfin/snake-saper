//! Доска офиса без LLM: пересчитывает таблицу в farm/OFFICE.md между маркерами из backlog.json и events.jsonl.
//! «Всего APPROVED» — задачи owner в статусе done; «Стрик» — подряд done без `attempts` (в порядке бэклога),
//! отказ в истории обнуляет; «Статус» — текущая задача in_progress; «Последний разбор» — первая строка
//! последней причины отказа (событие rejected, а если событий нет — note «Ворота отклонили»).
use crate::util::{read_json, read_text, write_atomic};
use serde_json::Value;
use std::collections::HashMap;
use std::path::Path;

const START: &str = "<!-- board:start -->";
const END: &str = "<!-- board:end -->";
const GATE_NOTE: &str = "Ворота отклонили, исправь:";

#[derive(Default)]
struct Stat {
    total: u32,
    streak: u32,
    running: Vec<String>,
    last: Option<String>,
}

pub fn run(root: &Path, flags: &HashMap<String, String>) -> Result<String, String> {
    let farm = root.join("farm");
    let file = farm.join("OFFICE.md");
    let tasks = read_json(&farm.join("backlog.json"))?["tasks"].as_array().cloned().ok_or("backlog.json: нет tasks")?;
    // Битая строка журнала не должна ронять доску: пропускаем её.
    let events: Vec<Value> = read_text(&farm.join("events.jsonl"))
        .map(|t| t.lines().filter_map(|l| serde_json::from_str(l).ok()).collect())
        .unwrap_or_default();
    let text = read_text(&file)?;
    let next = render(&text, &tasks, &events)?;
    if flags.contains_key("dry-run") {
        return Ok(next);
    }
    if next != text {
        write_atomic(&file, &next)?;
        return Ok("доска обновлена".into());
    }
    Ok("доска без изменений".into())
}

fn first_line(s: &str) -> String {
    let line = s.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("");
    line.replace('|', "/").chars().take(80).collect()
}

fn stats(tasks: &[Value], events: &[Value]) -> HashMap<String, Stat> {
    let mut map: HashMap<String, Stat> = HashMap::new();
    let mut from_events: HashMap<String, String> = HashMap::new();
    for e in events.iter().filter(|e| e["type"] == "rejected") {
        if let (Some(agent), Some(b)) = (e["agent"].as_str(), e["bubble"].as_str()) {
            from_events.insert(agent.to_string(), first_line(b));
        }
    }
    for t in tasks {
        let Some(owner) = t["owner"].as_str() else { continue };
        let st = map.entry(owner.to_string()).or_default();
        match t["status"].as_str() {
            Some("done") => {
                st.total += 1;
                st.streak = if t["attempts"].as_u64().unwrap_or(0) > 0 { 0 } else { st.streak + 1 };
            }
            Some("in_progress") => st.running.push(t["id"].as_str().unwrap_or("?").to_string()),
            _ => {}
        }
        if let Some(rest) = t["note"].as_str().and_then(|n| n.strip_prefix(GATE_NOTE)) {
            st.last = Some(first_line(rest));
        }
    }
    for (agent, reason) in from_events {
        map.entry(agent).or_default().last = Some(reason);
    }
    map
}

fn status_cell(old: &str, st: &Stat) -> String {
    let suffix = old.rfind(" · ").map(|i| &old[i..]).unwrap_or("");
    if !st.running.is_empty() {
        format!("в работе, {}{suffix}", st.running.join("/"))
    } else if old.starts_with("в работе") {
        format!("свободен{suffix}")
    } else {
        old.to_string()
    }
}

pub fn render(text: &str, tasks: &[Value], events: &[Value]) -> Result<String, String> {
    let s = text.find(START).ok_or("в farm/OFFICE.md нет маркера <!-- board:start -->")?;
    let e = text.find(END).ok_or("в farm/OFFICE.md нет маркера <!-- board:end -->")?;
    if e < s {
        return Err("маркеры доски стоят в обратном порядке".into());
    }
    let nl = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let stats = stats(tasks, events);
    let none = Stat::default();
    let rows: Vec<String> = text[s + START.len()..e]
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(|line| {
            let cells: Vec<&str> = line.trim_matches('|').split('|').map(str::trim).collect();
            if cells.len() != 6 || cells[0] == "Агент" || cells[0].starts_with("---") {
                return line.to_string();
            }
            let st = stats.get(cells[0]).unwrap_or(&none);
            let last = st.last.as_deref().filter(|l| !l.is_empty()).unwrap_or(cells[5]);
            format!("| {} | {} | {} | {} | {} | {} |", cells[0], cells[1], status_cell(cells[2], st), st.streak, st.total, last)
        })
        .collect();
    Ok(format!("{}{nl}{}{nl}{}", &text[..s + START.len()], rows.join(nl), &text[e..]))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const DOC: &str = "до\n<!-- board:start -->\n| Агент | Движок | Статус | Стрик | Всего APPROVED | Разбор |\n| --- | --- | --- | --- | --- | --- |\n| a | X | свободен · floor-0 | 0 | 0 | — |\n| b | Y | свободен | 7 | 7 | — |\n<!-- board:end -->\nпосле\n";

    #[test]
    fn counts_streak_status_and_reason() {
        let tasks = vec![
            json!({"id":"T-1","owner":"a","status":"done"}),
            json!({"id":"T-2","owner":"a","status":"done","attempts":1}),
            json!({"id":"T-3","owner":"a","status":"done"}),
            json!({"id":"T-4","owner":"a","status":"in_progress","note":"Ворота отклонили, исправь:\nпервая\nвторая"}),
        ];
        let out = render(DOC, &tasks, &[]).unwrap();
        assert!(out.contains("| a | X | в работе, T-4 · floor-0 | 1 | 3 | первая |"), "{out}");
        assert!(out.contains("| b | Y | свободен | 0 | 0 | — |"), "{out}");
        assert!(out.starts_with("до\n") && out.ends_with("после\n"));
        assert_eq!(render(&out, &tasks, &[]).unwrap(), out, "идемпотентность");
    }

    #[test]
    fn rejected_event_wins_and_missing_markers_fail() {
        let ev = vec![json!({"type":"rejected","agent":"a","bubble":"  провал | гейта \nхвост"})];
        let out = render(DOC, &[], &ev).unwrap();
        assert!(out.contains("| a | X | свободен · floor-0 | 0 | 0 | провал / гейта |"), "{out}");
        assert!(render("нет", &[], &[]).is_err());
    }
}
