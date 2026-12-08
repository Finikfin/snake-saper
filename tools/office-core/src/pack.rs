//! Минимальный контекст агента: выжимка правил, его строка с доски, роль, задача и файлы задачи.
use crate::util::{estimate_tokens, glob_match, read_json, read_text, write_atomic};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};

const SKIP_DIRS: [&str; 7] = ["node_modules", "target", "dist", ".git", "deploy", "runs", ".secrets"];
/// Журналы и снимки: большие, а нужное из них уже есть в задаче.
const SKIP_FILES: [&str; 5] = ["events.jsonl", "state.json", "kpi.json", "backlog.json", "package-lock.json"];
/// Крупные файлы идут в список с размером: агент откроет их, если понадобятся.
/// Потолок выжимки решений по дизайну.
const DECISIONS_CAP: usize = 1_500;
const MAX_FILE: usize = 1_500;

fn secret(name: &str) -> bool {
    name.contains(".env") || name.ends_with(".pem") || name.ends_with(".key") || name.contains("credential") || name.contains("token")
}

/// Без `1. Культура` и вступления: остальные разделы правил идут дословно.
fn rules_digest(rules: &str) -> String {
    let mut out = String::from("# Железные правила (выжимка; IRON_RULES.md и OFFICE.md не открывай)\n");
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
        if line.starts_with("| Агент") || own_row || (lessons && (line.starts_with("- ") || line.starts_with("## "))) {
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}

/// Роль без строк «прочитай IRON_RULES/OFFICE» (выжимка уже выше) и без пустых строк подряд.
fn role_body(text: &str) -> String {
    let mut out = String::new();
    let mut blank = true;
    for line in strip_front_matter(text).lines().filter(|l| !l.contains("farm/IRON_RULES.md")) {
        let empty = line.trim().is_empty();
        if !(empty && blank) {
            out.push_str(line.trim_end());
            out.push('\n');
        }
        blank = empty;
    }
    out.trim_end().to_string()
}

/// Поля, которые агент и так знает (его роль, этаж в заголовке) или которые пусты.
fn compact_task(task: &Value) -> Result<String, String> {
    let mut task = task.clone();
    if let Some(map) = task.as_object_mut() {
        for key in ["owner", "engine", "floor", "status"] {
            map.remove(key);
        }
        if map.get("artifacts").and_then(Value::as_array).is_some_and(Vec::is_empty) {
            map.remove("artifacts");
        }
    }
    serde_json::to_string(&task).map_err(|e| e.to_string())
}

fn strip_front_matter(text: &str) -> &str {
    let Some(rest) = text.strip_prefix("---") else { return text.trim() };
    rest.find("\n---").map_or(text, |i| &rest[i + 4..]).trim()
}

/// Список по папкам, без размеров; длинный хвост заменяет счётчик (сотни скриншотов сами стоят токенов).
fn manifest_text(paths: &[String]) -> String {
    const SHOWN: usize = 24;
    let mut out = String::new();
    let mut dir = None;
    for rel in paths.iter().take(SHOWN) {
        let (d, name) = rel.rsplit_once('/').unwrap_or(("", rel));
        if dir != Some(d) {
            out.push_str(&format!("{}{d}/: {name}", if dir.is_some() { "\n" } else { "" }));
            dir = Some(d);
        } else {
            out.push_str(&format!(", {name}"));
        }
    }
    if paths.len() > SHOWN {
        out.push_str(&format!(" … и ещё {}", paths.len() - SHOWN));
    }
    out.push('\n');
    out
}

/// Номера пунктов брифа в тексте: `I.9`, `II.0`, диапазон `I.1–I.3` раскрывается.
fn refs_in(text: &str) -> BTreeSet<String> {
    let chars: Vec<char> = text.chars().collect();
    let mut found = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == 'I' && (i == 0 || !chars[i - 1].is_alphanumeric()) {
            let mut j = i;
            while j < chars.len() && chars[j] == 'I' {
                j += 1;
            }
            if j + 1 < chars.len() && chars[j] == '.' && chars[j + 1].is_ascii_digit() {
                let mut k = j + 1;
                while k < chars.len() && chars[k].is_ascii_digit() {
                    k += 1;
                }
                found.push(("I".repeat(j - i), chars[j + 1..k].iter().collect::<String>().parse::<u32>().unwrap_or(0), k));
                i = k;
                continue;
            }
        }
        i += 1;
    }
    let mut out = BTreeSet::new();
    for (n, (pre, num, end)) in found.iter().enumerate() {
        out.insert(format!("{pre}.{num}"));
        let rest: String = chars[*end..].iter().take(2).collect();
        if rest.starts_with('–') || rest.starts_with('-') {
            if let Some((p2, n2, _)) = found.get(n + 1) {
                if p2 == pre {
                    (*num..=*n2).for_each(|x| {
                        out.insert(format!("{pre}.{x}"));
                    });
                }
            }
        }
    }
    out
}

/// Пункты брифа, к которым относится задача: из таблицы решений, иначе по роли.
fn wanted_refs(decisions: &str, task_id: &str, role: &str) -> BTreeSet<String> {
    let mut wanted = BTreeSet::new();
    for row in decisions.lines().filter(|l| l.starts_with('|')) {
        let cols: Vec<&str> = row.split('|').collect();
        let hit = cols.get(2).is_some_and(|c| c.split(|ch: char| !(ch.is_alphanumeric() || ch == '-')).any(|w| w == task_id));
        if hit {
            wanted.extend(refs_in(cols[1]));
        }
    }
    if wanted.is_empty() {
        let by_role: &[&str] = match role {
            "core-balance" => &["II.0", "I.4"],
            "ui-dev" => &["I.11"],
            "designer" => &["I.10"],
            _ => &[],
        };
        wanted.extend(by_role.iter().map(|s| s.to_string()));
    }
    wanted
}

/// Выжимка закона по дизайну ≤ `cap` байт: «кор» и только разделы, касающиеся задачи или роли.
fn decisions_digest(decisions: &str, task_id: &str, role: &str, cap: usize) -> String {
    let wanted = wanted_refs(decisions, task_id, role);
    let mut lines: Vec<String> = Vec::new();
    let mut take = false;
    for line in decisions.lines() {
        if let Some(title) = line.strip_prefix("## ") {
            take = title.contains("Таблица") .then_some(false).unwrap_or_else(|| !refs_in(title).is_disjoint(&wanted));
            if take {
                lines.push(format!("## {title}"));
            }
        } else if line.contains("**Кор в одной фразе:**") {
            lines.insert(0, line.trim().to_string());
        } else if take && !line.trim().is_empty() {
            lines.push(line.trim_end().to_string());
        }
    }
    let mut out = String::new();
    for line in lines {
        if out.len() + line.len() + 1 > cap {
            break;
        }
        out.push_str(&line);
        out.push('\n');
    }
    out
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
    let rules = read_text(&farm.join("IRON_RULES.md"))?.replace("\r\n", "\n");
    let board = read_text(&farm.join("OFFICE.md"))?.replace("\r\n", "\n");
    let role_text = read_text(&role_file)?.replace("\r\n", "\n");

    // Закон по дизайну: выжимка, если файл не вложен целиком как файл задачи.
    let allowed_early = list(&task["allowedPaths"]);
    let decisions = match read_text(&farm.join("DESIGN_DECISIONS.md")) {
        Ok(d) if !allowed_early.iter().any(|g| glob_match(g, "farm/DESIGN_DECISIONS.md")) => {
            decisions_digest(&d.replace("\r\n", "\n"), task_id, role, DECISIONS_CAP)
        }
        _ => String::new(),
    };
    let mut task_json = compact_task(task)?;
    if !decisions.is_empty() {
        task_json = task_json.replace("Сначала прочитай farm/DESIGN_DECISIONS.md — это закон.", "Закон — выжимка DESIGN_DECISIONS ниже (целиком не читай).");
    }
    let decisions = if decisions.is_empty() { decisions } else { format!("\n---\n# Решения по дизайну (закон, выжимка)\n{decisions}") };

    let head = format!(
        "{}\n---\n# Твоя строка на доске\n{}\n---\n{}{decisions}\n\n---\n# Задача {task_id} ({floor_id})\n```json\n{}\n```\nНе читай: {}\n",
        rules_digest(&rules),
        board_excerpt(&board, role),
        role_body(&role_text),
        task_json,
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
    let mut manifest: Vec<String> = Vec::new();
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
                files.push_str(&format!("\n## {rel}\n````\n{}\n````\n", text.replace("\r\n", "\n").trim_end()));
                inlined += 1;
            }
            // Список ограничен: сотни скриншотов в нём сами стоят токенов.
            _ => manifest.push(rel),
        }
    }
    let mut context = head;
    if !files.is_empty() {
        context.push_str(&format!("\n# Файлы задачи (уже прочитаны, не перечитывай)\n{files}"));
    }
    if !manifest.is_empty() {
        context.push_str(&format!("\n# Остальные файлы задачи — открывай только нужные\n{}", manifest_text(&manifest)));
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
    fn manifest_groups_by_dir_and_caps() {
        let paths: Vec<String> = (0..30).map(|i| format!("d/s/{i}.png")).collect();
        let m = manifest_text(&paths);
        assert!(m.starts_with("d/s/: 0.png, 1.png") && m.contains("и ещё 6") && !m.contains("байт"));
    }

    #[test]
    fn role_drops_reread_line_and_blank_runs() {
        let r = role_body("---\nname: x\n---\n# x\n\n\n**Прочитай `farm/IRON_RULES.md`.**\n\nДелай дело.\n");
        assert_eq!(r, "# x\n\nДелай дело.");
    }

    #[test]
    fn task_drops_known_fields_keeps_rules() {
        let t = compact_task(&json!({"id":"T","owner":"a","status":"s","artifacts":[],"allowedPaths":["x"],"metricTarget":"m"})).unwrap();
        assert!(t.contains("allowedPaths") && t.contains("metricTarget") && !t.contains("owner") && !t.contains("artifacts"));
    }

    #[test]
    fn decisions_pick_sections_by_task_and_cap() {
        let d = "## 1. Жанр
**Кор в одной фразе:** копай
## 3. Ген (I.12)
- а
## 6. Б (I.8–I.10)
- б
## Таблица
| I.9 з | T-203, T-214 |
| I.12 г | T-202 |
";
        let r = decisions_digest(d, "T-203", "core-balance", 1500);
        assert!(r.starts_with("**Кор") && r.contains("- б") && !r.contains("- а"));
        assert!(decisions_digest(d, "T-202", "x", 1500).contains("- а"));
        assert!(decisions_digest(d, "T-203", "x", 20).len() <= 20);
        assert!(refs_in("I.1–I.3, II.0").len() == 4);
    }

    #[test]
    fn board_keeps_only_own_row() {
        let b = board_excerpt("| Агент | x |\n| judge | 1 |\n| designer | 2 |\n## Зал граблей\n- урок\n", "designer");
        assert!(b.contains("designer") && b.contains("урок") && !b.contains("judge"));
    }
}
