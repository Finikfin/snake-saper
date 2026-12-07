//! Событие офиса: строка в farm/events.jsonl и свежий снимок farm/state.json.
use crate::util::{now_iso, read_json, write_atomic, Lock};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::Path;

pub fn run(root: &Path, flags: &HashMap<String, String>) -> Result<String, String> {
    let farm = root.join("farm");
    let roles = read_json(&farm.join("agents.json"))?;
    let schema = read_json(&farm.join("office-schema.json"))?;
    let need = |k: &str| flags.get(k).ok_or_else(|| format!("нужен --{k}"));
    let (agent, kind) = (need("agent")?, need("type")?);
    let role = &roles["roles"][agent.as_str()];
    if role.is_null() {
        return Err(format!("неизвестный агент «{agent}»"));
    }
    let model = role["model"].as_str().unwrap_or("");
    let engine = flags.get("engine").cloned().unwrap_or_else(|| {
        let claude = ["claude", "opus", "sonnet", "haiku"].iter().any(|p| model.starts_with(p));
        if claude { "claude" } else { "gemini" }.to_string()
    });
    // Ретро всегда в переговорке.
    let zone = flags.get("zone").cloned().unwrap_or_else(|| {
        if kind.starts_with("retro") { "meeting_room" } else { role["zone"].as_str().unwrap_or("") }.to_string()
    });
    for (key, value) in [("engine", &engine), ("type", kind), ("zone", &zone)] {
        let allowed = schema["properties"][key]["enum"].as_array().ok_or("битый office-schema.json")?;
        if !allowed.iter().any(|v| v.as_str() == Some(value)) {
            return Err(format!("{key}={value}: такого значения нет в farm/office-schema.json"));
        }
    }
    let bubble: String = flags
        .get("bubble")
        .map(|b| b.split_whitespace().collect::<Vec<_>>().join(" "))
        .unwrap_or_default()
        .chars()
        .take(80)
        .collect();

    let _lock = Lock::acquire(farm.join(".emit.lock"))?;
    let ts = now_iso();
    let mut event = json!({
        "ts": ts, "agent": agent, "engine": engine, "type": kind, "zone": zone,
        "targetAgent": flags.get("target"), "taskId": flags.get("task"), "bubble": bubble,
    });
    for (flag, field) in [("duration-ms", "durationMs"), ("context-bytes", "contextBytes"), ("context-tokens", "contextTokens"), ("tokens", "tokens")] {
        if let Some(v) = flags.get(flag) {
            event[field] = json!(v.parse::<u64>().map_err(|_| format!("--{flag}: нужно целое число"))?);
        }
    }
    let line = format!("{event}\n");
    OpenOptions::new()
        .create(true)
        .append(true)
        .open(farm.join("events.jsonl"))
        .and_then(|mut f| f.write_all(line.as_bytes()))
        .map_err(|e| format!("events.jsonl: {e}"))?;

    let file = farm.join("state.json");
    let mut state = match read_json(&file) {
        Ok(v) if v["agents"].is_object() => v,
        _ => {
            if file.exists() {
                eprintln!("farm/state.json повреждён — собираю заново");
            }
            json!({ "updated": "", "retro": false, "agents": Value::Object(Map::new()) })
        }
    };
    state["updated"] = json!(ts);
    match kind.as_str() {
        "retro_start" => state["retro"] = json!(true),
        "retro_end" => state["retro"] = json!(false),
        _ => {}
    }
    state["agents"][agent.as_str()] = json!({
        "engine": engine, "type": kind, "zone": zone, "taskId": flags.get("task"),
        "targetAgent": flags.get("target"), "bubble": bubble, "ts": ts,
    });
    write_atomic(&file, &serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?)?;
    Ok(line.trim_end().to_string())
}
