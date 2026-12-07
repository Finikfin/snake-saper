//! Пересчёт farm/kpi.json. Это измеритель самих агентов: менять только по задаче, назвавшей файл.
use crate::util::{now_iso, read_json, read_text, write_atomic};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap};
use std::path::Path;

#[derive(Default)]
struct Task {
    owner: String,
    approved_at: Option<String>,
    /// Возвраты на переделку: gate_fail/rejected, подряд без новой работы считаются одним.
    reworks: u64,
    returned: bool,
    bytes: u64,
    tokens: u64,
}

#[derive(Default)]
struct Sum {
    approved: u64,
    first_try: u64,
    reworks: u64,
    runs: u64,
    bytes: u64,
    tokens: u64,
    tasks_with_context: u64,
    gates: u64,
    gate_ms: u64,
    measured: u64,
    used: u64,
}

fn ratio(a: u64, b: u64) -> Value {
    if b == 0 {
        Value::Null
    } else {
        json!((a as f64 / b as f64 * 100.0).round() / 100.0)
    }
}

impl Sum {
    fn to_json(&self) -> Value {
        json!({
            "approved": self.approved,
            "firstTryApprovalRate": ratio(self.first_try * 100, self.approved),
            "avgTokensPerTask": ratio(self.tokens, self.tasks_with_context),
            "contextBytesPerRun": ratio(self.bytes, self.runs),
            "avgGateDurationMs": ratio(self.gate_ms, self.gates),
            "reworkLoops": self.reworks,
            "totalTokens": self.used,
            "avgTokensPerRun": ratio(self.used, self.measured),
        })
    }
}

pub fn run(root: &Path) -> Result<String, String> {
    let farm = root.join("farm");
    let roster = read_json(&farm.join("agents.json"))?;
    let roles = roster["roles"].as_object().ok_or("нет roles в agents.json")?;
    let floor_of = |agent: &str| roles.get(agent).and_then(|r| r["floor"].as_str()).unwrap_or("floor-1").to_string();

    let mut tasks: BTreeMap<String, Task> = BTreeMap::new();
    let backlog = read_json(&farm.join("backlog.json"))?;
    for t in backlog["tasks"].as_array().ok_or("нет tasks в backlog.json")? {
        if let Some(id) = t["id"].as_str() {
            let task = tasks.entry(id.to_string()).or_default();
            task.owner = t["owner"].as_str().unwrap_or("").to_string();
            if t["status"] == "approved" {
                task.approved_at = Some(String::new());
            }
        }
    }

    // (агент, длительность) каждого прогона gate; (агент, байты) каждого запуска.
    let mut gates: Vec<(String, u64)> = Vec::new();
    let mut runs: Vec<(String, u64)> = Vec::new();
    let mut sprint_start = String::new();
    // (агент, задача, токены) по данным самих CLI.
    let mut spent: Vec<(String, String, u64)> = Vec::new();
    let run_budget = read_json(&farm.join("floors.json"))?["runTokenBudget"].as_u64().unwrap_or(300_000);
    let events = read_text(&farm.join("events.jsonl")).unwrap_or_default();
    let mut broken = 0u64;
    for line in events.lines().filter(|l| !l.trim().is_empty()) {
        let Ok(e) = serde_json::from_str::<Value>(line) else {
            broken += 1;
            continue;
        };
        let kind = e["type"].as_str().unwrap_or("");
        let ts = e["ts"].as_str().unwrap_or("").to_string();
        if kind == "retro_end" && ts > sprint_start {
            sprint_start = ts.clone();
        }
        if let Some(used) = e["tokens"].as_u64() {
            let who = e["agent"].as_str().unwrap_or("").to_string();
            spent.push((who, e["taskId"].as_str().unwrap_or("").to_string(), used));
        }
        let Some(id) = e["taskId"].as_str() else { continue };
        let task = tasks.entry(id.to_string()).or_default();
        if task.owner.is_empty() {
            let who = if e["agent"] == "orchestrator" { &e["targetAgent"] } else { &e["agent"] };
            task.owner = who.as_str().unwrap_or("").to_string();
        }
        match kind {
            "work" => {
                task.returned = false;
                if let Some(bytes) = e["contextBytes"].as_u64() {
                    task.bytes += bytes;
                    task.tokens += e["contextTokens"].as_u64().unwrap_or(bytes / 4);
                    runs.push((e["agent"].as_str().unwrap_or("").to_string(), bytes));
                }
            }
            "gate_fail" | "rejected" => {
                if !task.returned {
                    task.reworks += 1;
                    task.returned = true;
                }
            }
            "approved" => task.approved_at = Some(ts),
            _ => {}
        }
        if let (true, Some(ms)) = (kind.starts_with("gate_"), e["durationMs"].as_u64()) {
            gates.push((task.owner.clone(), ms));
        }
    }

    // Одни и те же суммы в трёх разрезах: офис, этаж, агент.
    let mut sums: HashMap<String, Sum> = HashMap::new();
    let keys = |agent: &str| ["office".to_string(), floor_of(agent), format!("@{agent}")];
    let mut improvements = 0u64;
    for t in tasks.values() {
        for key in keys(&t.owner) {
            let s = sums.entry(key).or_default();
            s.reworks += t.reworks;
            if t.approved_at.is_some() {
                s.approved += 1;
                s.first_try += u64::from(t.reworks == 0);
            }
            if t.bytes > 0 {
                s.tokens += t.tokens;
                s.tasks_with_context += 1;
            }
        }
        if floor_of(&t.owner) == "floor-0" && t.approved_at.as_ref().is_some_and(|at| *at > sprint_start) {
            improvements += 1;
        }
    }
    for (agent, bytes) in &runs {
        for key in keys(agent) {
            let s = sums.entry(key).or_default();
            s.runs += 1;
            s.bytes += bytes;
        }
    }
    for (agent, ms) in &gates {
        for key in keys(agent) {
            let s = sums.entry(key).or_default();
            s.gates += 1;
            s.gate_ms += ms;
        }
    }
    for (agent, _, used) in &spent {
        for key in keys(agent) {
            let s = sums.entry(key).or_default();
            s.measured += 1;
            s.used += used;
        }
    }
    // Бюджет этажа 0 — по настоящим токенам, а пока их нет по продукту — по байтам контекста.
    let used_of = |key: &str| sums.get(key).map_or((0, 0), |s| (s.used, s.bytes));
    let (zero, one) = (used_of("floor-0"), used_of("floor-1"));
    let (hq, product) = if one.0 > 0 { (zero.0, one.0) } else { (zero.1, one.1) };
    let alerts: Vec<Value> = spent
        .iter()
        .filter(|(_, _, used)| *used > run_budget)
        .map(|(agent, task, used)| json!({ "agent": agent, "task": task, "tokens": used, "budget": run_budget }))
        .collect();
    let budget = ratio(hq * 100, product);
    let limit = 20.0;
    // Этаж 0 тратил, а продукт ещё нет — это тоже превышение.
    let over = budget.as_f64().map_or(hq > 0, |p| p > limit);

    // Стрик и счётчик приёмок ведёт Начальник в таблице OFFICE.md.
    let board = read_text(&farm.join("OFFICE.md")).unwrap_or_default();
    let mut streaks: HashMap<&str, u64> = HashMap::new();
    for line in board.lines().filter(|l| l.starts_with('|')) {
        let cells: Vec<&str> = line.split('|').map(str::trim).collect();
        if cells.len() > 5 {
            if let Ok(n) = cells[4].parse() {
                streaks.insert(cells[1], n);
            }
        }
    }

    let empty = Sum::default();
    let mut agents = Map::new();
    for (id, _) in roles {
        let mut v = sums.get(&format!("@{id}")).unwrap_or(&empty).to_json();
        v["floor"] = json!(floor_of(id));
        v["streak"] = json!(streaks.get(id.as_str()).copied().unwrap_or(0));
        agents.insert(id.clone(), v);
    }
    let group = |key: &str| sums.get(key).unwrap_or(&empty).to_json();
    let report = json!({
        "updated": now_iso(),
        "definitions": {
            "firstTryApprovalRate": "% принятых задач без единого возврата",
            "avgTokensPerTask": "оценка токенов собранного контекста на задачу (не биллинг)",
            "contextBytesPerRun": "байты собранного контекста на один запуск агента",
            "avgGateDurationMs": "средняя длительность gate.mjs",
            "reworkLoops": "возвраты на переделку",
            "selfImprovementDelta": "принятые задачи этажа 0 после последнего ретро"
        },
        "sprintStart": if sprint_start.is_empty() { Value::Null } else { json!(sprint_start) },
        "office": group("office"),
        "floors": { "floor-0": group("floor-0"), "floor-1": group("floor-1") },
        "selfImprovementDelta": improvements,
        "floor0Budget": { "limitPct": limit, "usedPctOfFloor1": budget, "overLimit": over },
        "brokenEventLines": broken,
        "alerts": alerts,
        "agents": agents,
    });
    let text = serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?;
    write_atomic(&farm.join("kpi.json"), &(text + "\n"))?;

    let line = |name: &str, key: &str| {
        let g = group(key);
        format!(
            "{name}: принято {}, с 1-й попытки {}%, возвратов {}, токенов {}, байт/запуск {}, gate {} мс",
            g["approved"], g["firstTryApprovalRate"], g["reworkLoops"], g["totalTokens"], g["contextBytesPerRun"], g["avgGateDurationMs"]
        )
        .replace("null%", "—")
        .replace("null", "—")
    };
    let alarm: String = alerts
        .iter()
        .map(|a| format!("\nТРЕВОГА РАСХОДА: {} на {} сжёг {} токенов (бюджет {run_budget})", a["agent"].as_str().unwrap_or(""), a["task"].as_str().unwrap_or(""), a["tokens"]))
        .collect();
    Ok(format!(
        "farm/kpi.json обновлён\n{}\n{}\nулучшений офиса за спринт: {improvements}; этаж 0 от этажа 1: {} (лимит {limit}%){}{alarm}",
        line("этаж 0", "floor-0"),
        line("этаж 1", "floor-1"),
        budget.as_f64().map_or("—".to_string(), |p| format!("{p}%")),
        if over { " — ПРЕВЫШЕН" } else { "" }
    ))
}
