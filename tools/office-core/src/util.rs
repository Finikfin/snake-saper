use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::thread::sleep;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Бинарник лежит в `<root>/tools/office-core/target/release/`. Корень берём от него, а не от
/// текущей папки: иначе агент из своей копии (worktree) писал бы события в копию.
pub fn default_root() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    exe.ancestors()
        .find(|p| p.join("farm").join("agents.json").is_file())
        .map(Path::to_path_buf)
        .ok_or_else(|| "не нашёл farm/agents.json, укажи --root".to_string())
}

pub fn read_text(path: &Path) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))
}

pub fn read_json(path: &Path) -> Result<Value, String> {
    serde_json::from_str(&read_text(path)?).map_err(|e| format!("{}: {e}", path.display()))
}

/// Запись через временный файл. Windows не даёт заменить файл, пока его читают, — повторяем.
pub fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, text).map_err(|e| format!("{}: {e}", tmp.display()))?;
    let mut last = String::new();
    for _ in 0..200 {
        match fs::rename(&tmp, path) {
            Ok(()) => return Ok(()),
            Err(e) => last = e.to_string(),
        }
        sleep(Duration::from_millis(5));
    }
    let _ = fs::remove_file(&tmp);
    Err(format!("{}: {last}", path.display()))
}

/// Межпроцессный замок на файле: несколько агентов пишут события одновременно.
pub struct Lock(PathBuf);

impl Lock {
    pub fn acquire(path: PathBuf) -> Result<Lock, String> {
        for _ in 0..1000 {
            if fs::OpenOptions::new().write(true).create_new(true).open(&path).is_ok() {
                return Ok(Lock(path));
            }
            // Замок старше 10 с остался от убитого процесса.
            let age = fs::metadata(&path).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
            if age.is_some_and(|a| a > Duration::from_secs(10)) {
                let _ = fs::remove_file(&path);
            }
            sleep(Duration::from_millis(5));
        }
        Err(format!("не дождался замка {}", path.display()))
    }
}

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// Текущее время как `2026-12-07T16:43:26.995Z`.
pub fn now_iso() -> String {
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    iso(d.as_secs(), d.subsec_millis())
}

fn iso(secs: u64, millis: u32) -> String {
    let (days, rest) = (secs / 86_400, secs % 86_400);
    // Алгоритм civil_from_days (Howard Hinnant).
    let z = days as i64 + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{millis:03}Z", rest / 3600, rest % 3600 / 60, rest % 60)
}

/// Те же правила, что в gate.mjs: `**` — что угодно, `*` — без `/`.
pub fn glob_match(pattern: &str, path: &str) -> bool {
    fn go(p: &[u8], s: &[u8]) -> bool {
        match p {
            [] => s.is_empty(),
            [b'*', b'*', rest @ ..] => (0..=s.len()).any(|i| go(rest, &s[i..])),
            [b'*', rest @ ..] => (0..=s.len()).take_while(|&i| i == 0 || s[i - 1] != b'/').any(|i| go(rest, &s[i..])),
            [c, rest @ ..] => s.first() == Some(c) && go(rest, &s[1..]),
        }
    }
    go(pattern.as_bytes(), path.as_bytes())
}

/// Грубая оценка: латиница около 4 символов на токен, кириллица около 2. Это не счётчик биллинга.
pub fn estimate_tokens(text: &str) -> u64 {
    let (ascii, other) = text.chars().fold((0u64, 0u64), |(a, o), c| if c.is_ascii() { (a + 1, o) } else { (a, o + 1) });
    ascii / 4 + other / 2
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_dates() {
        assert_eq!(iso(0, 0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(1_709_164_800, 5), "2024-02-29T00:00:00.005Z");
    }

    #[test]
    fn globs() {
        assert!(glob_match("src/**", "src/a/b.ts"));
        assert!(glob_match("src/*.ts", "src/a.ts"));
        assert!(!glob_match("src/*.ts", "src/a/b.ts"));
        assert!(!glob_match("src/camp/tune.ts", "src/camp/tune.tsx"));
    }
}
