//! Горячие утилиты ИИ-офиса. `office-core help` — список команд.
mod board;
mod emit;
mod kpi;
mod pack;
mod util;

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::ExitCode;

const HELP: &str = "office-core [--root <репозиторий>] <команда>
  emit --agent <id> --type <тип> [--zone z] [--engine claude|gemini] [--task T] [--target id]
       [--bubble текст] [--duration-ms N] [--context-bytes N] [--context-tokens N] [--tokens N]
  kpi
  board [--dry-run 1]   пересчитать таблицу farm/OFFICE.md между <!-- board:start/end --> из backlog и events
  pack-context <role> <task-id> [--cwd <копия>] [--out <файл>] [--max-bytes N]";

fn main() -> ExitCode {
    let mut positional = Vec::new();
    let mut flags: HashMap<String, String> = HashMap::new();
    let mut argv = std::env::args().skip(1);
    while let Some(a) = argv.next() {
        match a.strip_prefix("--") {
            Some(key) => match argv.next() {
                Some(value) => {
                    flags.insert(key.to_string(), value);
                }
                None => return fail(&format!("у --{key} нет значения")),
            },
            None => positional.push(a),
        }
    }
    let root = match flags.get("root").map(PathBuf::from).map_or_else(util::default_root, Ok) {
        Ok(r) => r,
        Err(e) => return fail(&e),
    };
    let result = match positional.first().map(String::as_str) {
        Some("emit") => emit::run(&root, &flags),
        Some("kpi") => kpi::run(&root),
        Some("board") if positional.len() == 1 => board::run(&root, &flags),
        Some("pack-context") if positional.len() == 3 => pack::run(&root, &positional[1], &positional[2], &flags),
        _ => Err(HELP.to_string()),
    };
    match result {
        Ok(out) => {
            println!("{out}");
            ExitCode::SUCCESS
        }
        Err(e) => fail(&e),
    }
}

fn fail(message: &str) -> ExitCode {
    eprintln!("{message}");
    ExitCode::from(2)
}
