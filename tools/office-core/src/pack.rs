//! Минимальный контекст агента: выжимка правил, его строка с доски, роль, задача и файлы задачи.
use crate::util::{estimate_tokens, glob_match, read_json, read_text, write_atomic};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};

const SKIP_DIRS: [&str; 7] = ["node_modules", "target", "dist", ".git", "deploy", "runs", ".secrets"];
/// Журналы и снимки: большие, а нужное из них уже есть в задаче.
const SKIP_FILES: [&str; 5] = ["events.jsonl", "state.json", "kpi.json", "backlog.json", "package-lock.json"];
const MAX_FILE: usize = 12_000;

fn secret(name: &str) -> bool {
    name.contains(".env") || name.ends_with(".pem") || name.ends_with(".key") || name.contains("credential") || name.contains("token")
}

/// Без `1. Культура` и вступления: остальные разделы правил идут дословно.
fn rules_digest(rules: &str) -> String {
    let mut out = String::from("# Железные правила (выжимка). Сдавай с первой попытки, экономь токены, не ври.\nПравила и доска уже здесь: farm/IRON_RULES.md и farm/OFFICE.md не открывай.\n");
    let mut keep = false;
    for line in rules.lines() {
        if let Some(title) = line.strip_prefix("## ") {
            keep = !title.starts_with("1.");
        }
        if keep && !line.trim().is_empty() {
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}

fn board_excerpt(board: &str, role: &str) -> String {
    let mut out = String::new();
    let mut lessons = false;
    for line in board.lines() {
        if line.starts_with("## ") {
            lessons = line.contains("граблей");
        }
        let own_row = line.starts_with('|') && line.split('|').nth(1).map(str::trim) == Some(role);
        if line.starts_with("| Агент") || own_row || (lessons && !line.trim().is_empty()) {
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}

fn strip_front_matter(text: &str) -> &str {
    let Some(rest) = text.strip_prefix("---") else { return text.trim() };
    rest.find("\n---").map_or(text, |i| &rest[i + 4..]).trim()
}

fn list(value: &Value) -> Vec<String> {
    value.as_array().into_iter().flatten().filter_map(|v| v.as_str().map(String::from)).collect()
}

fn walk(path: &Path, rel: &str, found: &mut Vec<(String, PathBuf)>) {
    let Ok(meta) = fs::symlink_metadata(path) else { return };
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if meta.is_dir() {
        if SKIP_DIRS.contains(&name) {
            return;
        }
        for entry in fs::read_dir(path).into_iter().flatten().flatten() {
            let child = entry.file_name().to_string_lossy().into_owned();
            walk(&entry.path(), &format!("{rel}/{child}"), found);
        }
    } else if meta.is_file() && !SKIP_FILES.contains(&name) && !secret(name) {
        found.push((rel.to_string(), path.to_path_buf()));
    }
}

pub fn run(root: &Path, role: &str, task_id: &str, flags: &HashMap<String, String>) -> Result<String, String> {
    let farm = root.join("farm");
    if !task_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(format!("плохой id задачи: {task_id}"));
    }
    let roster = read_json(&farm.join("agents.json"))?;
    let agent = &roster["roles"][role];
    if agent.is_null() {
        return Err(format!("неизвестная роль «{role}»"));
    }
    let floor_id = agent["floor"].as_str().unwrap_or("floor-1");
    let floors = read_json(&farm.join("floors.json"))?;
    let floor = floors["floors"]
        .as_array()
        .and_then(|f| f.iter().find(|f| f["id"] == floor_id))
        .ok_or_else(|| format!("нет этажа {floor_id} в floors.json"))?;
    let backlog = read_json(&farm.join("backlog.json"))?;
    let task = backlog["tasks"]
        .as_array()
        .and_then(|t| t.iter().find(|t| t["id"] == task_id))
        .ok_or_else(|| format!("задачи {task_id} нет в backlog.json"))?;

    let role_file = [root.join(".agents/roles"), root.join(".claude/agents")]
        .iter()
        .map(|d| d.join(format!("{role}.md")))
        .find(|p| p.is_file())
        .ok_or_else(|| format!("нет файла роли {role}"))?;
    let rules = read_text(&farm.join("IRON_RULES.md"))?;
    let board = read_text(&farm.join("OFFICE.md"))?;
    let role_text = read_text(&role_file)?;

    let head = format!(
        "{}\n---\n# Твоя строка на доске\n{}\n---\n{}\n\n---\n# Задача {task_id} ({floor_id})\n```json\n{}\n```\nНе читай: {}\n",
        rules_digest(&rules),
        board_excerpt(&board, role),
        strip_front_matter(&role_text),
        serde_json::to_string_pretty(task).map_err(|e| e.to_string())?,
        list(&floor["denyRead"]).join(", "),
    );

    // Явная задача открывает файл, даже если этаж его обычно не читает; секреты — никогда.
    let allowed = list(&task["allowedPaths"]);
    let forbidden = list(&task["forbiddenPaths"]);
    let cwd = flags.get("cwd").map_or_else(|| root.to_path_buf(), PathBuf::from);
    let mut found = Vec::new();
    for pattern in &allowed {
        let prefix: Vec<&str> = pattern.split('/').take_while(|part| !part.contains('*')).collect();
        let prefix = prefix.join("/");
        if prefix.is_empty() {
            continue;
        }
        // Соседние папки (../…) считаются от основного репозитория, а не от копии.
        let base = if prefix.starts_with("../") { root } else { cwd.as_path() };
        walk(&base.join(&prefix), &prefix, &mut found);
    }
    found.sort();

    let budget: usize = flags
        .get("max-bytes")
        .map_or(Ok(40_000), |v| v.parse().map_err(|_| "--max-bytes: нужно целое число".to_string()))?;
    let mut files = String::new();
    let mut manifest = String::new();
    let mut inlined = 0usize;
    let mut seen = BTreeSet::new();
    for (rel, path) in found {
        if !seen.insert(rel.clone()) || !allowed.iter().any(|g| glob_match(g, &rel)) || forbidden.iter().any(|g| glob_match(g, &rel)) {
            continue;
        }
        let size = fs::metadata(&path).map_or(0, |m| m.len()) as usize;
        // Целиком вкладываем только файлы, названные поимённо; найденные по маске — списком.
        let named = allowed.contains(&rel);
        let text = if named && size <= MAX_FILE && files.len() + size <= budget { fs::read_to_string(&path).ok() } else { None };
        match text {
            Some(text) if !text.contains('\0') => {
                files.push_str(&format!("\n## {rel}\n````\n{}\n````\n", text.trim_end()));
                inlined += 1;
            }
            // Список ограничен: сотни скриншотов в нём сами стоят токенов.
            _ if manifest.lines().count() < 60 => manifest.push_str(&format!("- {rel} ({size} байт)\n")),
            _ => {}
        }
    }
    let mut context = head;
    if !files.is_empty() {
        context.push_str(&format!("\n# Файлы задачи (уже прочитаны, не перечитывай)\n{files}"));
    }
    if !manifest.is_empty() {
        context.push_str(&format!("\n# Остальные файлы задачи — открывай только нужные\n{manifest}"));
    }

    let out = flags.get("out").map_or_else(|| farm.join("runs").join(format!("{task_id}.{role}.context.md")), PathBuf::from);
    if let Some(dir) = out.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    write_atomic(&out, &context)?;
    let full = rules.len() + board.len();
    let packed = rules_digest(&rules).len() + board_excerpt(&board, role).len();
    Ok(json!({
        "file": out.to_string_lossy(),
        "bytes": context.len(),
        "tokensApprox": estimate_tokens(&context),
        "filesInlined": inlined,
        "rulesAndBoardBytes": { "full": full, "packed": packed, "saved": full.saturating_sub(packed) },
    })
    .to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn digest_keeps_every_rule_after_culture() {
        let d = rules_digest("# T\nвступление\n## 1. Культура\nвода\n## 4. Anti-Hack\n- нельзя\n## Формат отчёта\n1. итог\n");
        assert!(d.contains("- нельзя") && d.contains("1. итог") && !d.contains("вода"));
    }

    #[test]
    fn board_keeps_only_own_row() {
        let b = board_excerpt("| Агент | x |\n| judge | 1 |\n| designer | 2 |\n## Зал граблей\n- урок\n", "designer");
        assert!(b.contains("designer") && b.contains("урок") && !b.contains("judge"));
    }
}
