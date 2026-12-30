use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

use crate::model::{AgentCard, AgentSource, AgentStatus, SessionTokens, StepEvent, SubagentSummary};
use crate::translate::{
    clean_title, display_model, is_asking_tool, is_edit_tool, project_from_workspace, short_id,
    translate_tool_action,
};

const TAIL_READ_BYTES: u64 = 128 * 1024;

#[derive(Debug)]
struct CodexThread {
    id: String,
    rollout_path: String,
    title: String,
    cwd: String,
    model: Option<String>,
    tokens_used: i64,
    updated_at: i64,
    agent_nickname: Option<String>,
    agent_role: Option<String>,
    parent_id: Option<String>,
    source_json: String,
}

#[derive(Debug, Clone, Default)]
struct CodexTail {
    recent_steps: Vec<StepEvent>,
    modified_files: Vec<String>,
    pending_tool: Option<(String, Option<String>)>,
    last_completed: Option<(String, Option<String>)>,
    turn_active: bool,
}

fn codex_dir() -> Option<PathBuf> {
    if let Ok(custom) = std::env::var("CODEX_HOME") {
        if !custom.trim().is_empty() {
            return Some(PathBuf::from(custom));
        }
    }
    Some(dirs::home_dir()?.join(".codex"))
}

/// Find the highest-numbered `state_<N>.sqlite` (falling back to `state.sqlite`) inside a Codex directory.
pub fn latest_codex_state_db(codex_root: &Path) -> Option<PathBuf> {
    let mut best: Option<(u64, PathBuf)> = None;
    if let Ok(entries) = std::fs::read_dir(codex_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if let Some(rest) = name
                .strip_prefix("state_")
                .and_then(|s| s.strip_suffix(".sqlite"))
            {
                if let Ok(num) = rest.parse::<u64>() {
                    if best.as_ref().is_none_or(|(b, _)| num > *b) {
                        best = Some((num, path));
                    }
                }
            }
        }
    }
    if let Some((_, p)) = best {
        return Some(p);
    }
    let fallback = codex_root.join("state.sqlite");
    fallback.is_file().then_some(fallback)
}

fn read_tail_lines(path: &Path, max_bytes: u64) -> Vec<String> {
    if !path.is_file() || path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
        return Vec::new();
    }
    let Ok(mut file) = File::open(path) else {
        return Vec::new();
    };
    let Ok(meta) = file.metadata() else {
        return Vec::new();
    };
    let len = meta.len();
    let start = len.saturating_sub(max_bytes);
    if start > 0 && file.seek(SeekFrom::Start(start)).is_err() {
        return Vec::new();
    }
    let mut buf = Vec::new();
    if file.read_to_end(&mut buf).is_err() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&buf);
    let mut lines = text.lines();
    if start > 0 {
        lines.next();
    }
    lines.map(str::to_string).collect()
}

static CODEX_TAIL_CACHE: super::TailCache<CodexTail> = std::sync::OnceLock::new();

fn parse_rollout_tail_cached(path: &Path) -> CodexTail {
    super::cached_tail(&CODEX_TAIL_CACHE, path, parse_rollout_tail)
}

fn parse_rollout_tail(path: &Path) -> CodexTail {
    let lines = read_tail_lines(path, TAIL_READ_BYTES);
    let mut tail = CodexTail::default();
    let mut completed_calls: HashSet<String> = HashSet::new();
    let mut parsed: Vec<Value> = Vec::with_capacity(lines.len());

    for line in &lines {
        if let Ok(v) = serde_json::from_str::<Value>(line) {
            if v.get("type").and_then(Value::as_str) == Some("response_item") {
                if let Some(payload) = v.get("payload").and_then(Value::as_object) {
                    let ptype = payload.get("type").and_then(Value::as_str).unwrap_or("");
                    if ptype == "function_call_output" || ptype == "custom_tool_call_output" {
                        if let Some(cid) = payload.get("call_id").and_then(Value::as_str) {
                            completed_calls.insert(cid.to_string());
                        }
                    }
                }
            }
            parsed.push(v);
        }
    }

    let mut steps: Vec<StepEvent> = Vec::new();
    let mut seen_files: HashSet<String> = HashSet::new();
    let mut step_counter: i64 = 0;

    for v in &parsed {
        let top_type = v.get("type").and_then(Value::as_str).unwrap_or("");
        let ts = v
            .get("timestamp")
            .and_then(Value::as_str)
            .map(str::to_string);

        if top_type == "event_msg" {
            if let Some(ptype) = v
                .get("payload")
                .and_then(|p| p.get("type"))
                .and_then(Value::as_str)
            {
                match ptype {
                    "task_started" | "user_message" => {
                        tail.turn_active = true;
                        tail.pending_tool = None;
                    }
                    "task_complete" | "turn_aborted" => {
                        tail.turn_active = false;
                        tail.pending_tool = None;
                    }
                    _ => {}
                }
            }
        } else if top_type == "response_item" {
            let Some(payload) = v.get("payload").and_then(Value::as_object) else {
                continue;
            };
            let ptype = payload.get("type").and_then(Value::as_str).unwrap_or("");
            if ptype == "function_call" || ptype == "custom_tool_call" {
                step_counter += 1;
                let name = payload
                    .get("name")
                    .and_then(Value::as_str)
                    .unwrap_or("tool");
                let call_id = payload
                    .get("call_id")
                    .and_then(Value::as_str)
                    .unwrap_or("");
                let done = !call_id.is_empty() && completed_calls.contains(call_id);
                let target = extract_codex_target(payload);

                if is_edit_tool(name) {
                    if let Some(ref f) = target {
                        if seen_files.insert(f.clone()) {
                            tail.modified_files.push(f.clone());
                        }
                    }
                }

                let summary = translate_tool_action(name, target.as_deref(), !done);
                steps.push(StepEvent {
                    step_index: step_counter,
                    timestamp: ts,
                    tool_name: name.to_string(),
                    summary,
                    target: target.clone(),
                    done,
                });

                if !done {
                    tail.pending_tool = Some((name.to_string(), target));
                } else {
                    tail.pending_tool = None;
                    tail.last_completed = Some((name.to_string(), target));
                }
            }
        }
    }

    steps.reverse();
    steps.truncate(16);
    tail.recent_steps = steps;
    tail.modified_files.reverse();
    tail.modified_files.truncate(12);
    tail
}

fn extract_codex_target(payload: &serde_json::Map<String, Value>) -> Option<String> {
    if let Some(args_str) = payload.get("arguments").and_then(Value::as_str) {
        if let Ok(args_val) = serde_json::from_str::<Value>(args_str) {
            if let Some(obj) = args_val.as_object() {
                for key in ["cmd", "command", "path", "file_path", "workdir", "query"] {
                    if let Some(s) = obj.get(key).and_then(Value::as_str) {
                        if !s.trim().is_empty() {
                            return Some(s.trim().to_string());
                        }
                    }
                }
            }
        }
    }
    if let Some(input) = payload.get("input").and_then(Value::as_str) {
        // apply_patch input often starts with "*** Update File: path/to/file"
        for line in input.lines().take(5) {
            for prefix in ["*** Update File:", "*** Add File:", "*** Delete File:"] {
                if let Some(rest) = line.strip_prefix(prefix) {
                    let f = rest.trim();
                    if !f.is_empty() {
                        return Some(f.to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn collect(
    now_ts: i64,
    today_start_ts: i64,
    office_window_secs: i64,
    token_cache: &HashMap<String, SessionTokens>,
) -> Vec<AgentCard> {
    let Some(dir) = codex_dir() else {
        return Vec::new();
    };
    let Some(db_path) = latest_codex_state_db(&dir) else {
        return Vec::new();
    };
    let Ok(threads) = query_codex_threads(&db_path, today_start_ts) else {
        return Vec::new();
    };

    let mut children_by_parent: HashMap<String, Vec<&CodexThread>> = HashMap::new();
    let mut roots: Vec<&CodexThread> = Vec::new();

    for t in &threads {
        if is_internal_codex_thread(&t.source_json) {
            continue;
        }
        let resolved_parent = t
            .parent_id
            .as_deref()
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| extract_codex_spawn_parent(&t.source_json));
        if let Some(pid) = resolved_parent {
            children_by_parent.entry(pid).or_default().push(t);
            continue;
        }
        roots.push(t);
    }

    let mut cards = Vec::new();
    for root in roots {
        let rollout = Path::new(&root.rollout_path);
        let tail = parse_rollout_tail_cached(rollout);
        let recently_active = now_ts.saturating_sub(root.updated_at) <= 25;

        let mut subagents = Vec::new();
        if let Some(kids) = children_by_parent.get(&root.id) {
            for kid in kids {
                let kid_recent = now_ts.saturating_sub(kid.updated_at) <= 25;
                let role = kid
                    .agent_role
                    .clone()
                    .or_else(|| kid.agent_nickname.clone())
                    .unwrap_or_else(|| "codex-worker".to_string());
                subagents.push(SubagentSummary {
                    id: kid.id.clone(),
                    role,
                    status: if kid_recent {
                        AgentStatus::Working
                    } else {
                        AgentStatus::Idle
                    },
                    action: if kid_recent {
                        "正在并行处理任务…".to_string()
                    } else {
                        "已完成协助".to_string()
                    },
                    step_count: 0,
                });
            }
        }

        let waiting_window = now_ts.saturating_sub(root.updated_at) <= 900;
        let (status, action_text) = if let Some((ref name, ref tgt)) = tail.pending_tool {
            if is_asking_tool(name) && (tail.turn_active || recently_active || waiting_window) {
                (AgentStatus::Waiting, "✋ 等老板确认".to_string())
            } else if recently_active || tail.turn_active {
                (
                    AgentStatus::Working,
                    translate_tool_action(name, tgt.as_deref(), true),
                )
            } else {
                (
                    AgentStatus::Idle,
                    translate_tool_action(name, tgt.as_deref(), false),
                )
            }
        } else if recently_active && tail.turn_active {
            (AgentStatus::Thinking, "正在思考方案…".to_string())
        } else if let Some((ref name, ref tgt)) = tail.last_completed {
            (
                AgentStatus::Idle,
                translate_tool_action(name, tgt.as_deref(), false),
            )
        } else {
            (AgentStatus::Idle, "Codex 工位待命中".to_string())
        };

        let workspace = (!root.cwd.trim().is_empty()).then(|| root.cwd.clone());
        let project_name = project_from_workspace(workspace.as_deref());
        let title = clean_title(
            &root.title,
            &format!("Codex · {}", short_id(&root.id)),
        );

        let full_id = format!("codex:{}", root.id);
        let mut tokens = token_cache.get(&full_id).cloned().unwrap_or_default();
        if tokens.total() == 0 && root.tokens_used > 0 {
            tokens.input = root.tokens_used as u64;
        }
        let raw_model = root.model.clone();
        let model = raw_model.as_deref().map(display_model);
        let in_office = !matches!(status, AgentStatus::Idle)
            || office_window_secs == 0
            || now_ts.saturating_sub(root.updated_at) <= office_window_secs;

        cards.push(AgentCard {
            id: full_id,
            raw_id: root.id.clone(),
            source: AgentSource::Codex,
            source_label: AgentSource::Codex.label().to_string(),
            title,
            status,
            action_text,
            workspace,
            project_name,
            model,
            raw_model,
            tokens,
            step_count: tail.recent_steps.len() as i64,
            last_active_ts: root.updated_at,
            subagents,
            recent_steps: tail.recent_steps,
            modified_files: tail.modified_files,
            in_office,
        });
    }

    cards
}

fn is_internal_codex_thread(source_json: &str) -> bool {
    let Ok(v) = serde_json::from_str::<Value>(source_json) else {
        return false;
    };
    v.get("subagent")
        .and_then(|s| s.get("other"))
        .and_then(Value::as_str)
        .is_some()
}

fn extract_codex_spawn_parent(source_json: &str) -> Option<String> {
    let v = serde_json::from_str::<Value>(source_json).ok()?;
    v.get("subagent")?
        .get("thread_spawn")?
        .get("parent_thread_id")?
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn query_codex_threads(db_path: &Path, today_start_ts: i64) -> anyhow::Result<Vec<CodexThread>> {
    let conn = Connection::open_with_flags(
        db_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    conn.busy_timeout(Duration::from_millis(300))?;
    let _ = conn.execute_batch("PRAGMA query_only = ON;");

    let mut stmt = conn.prepare(
        "SELECT id, rollout_path, title, cwd, model, tokens_used, updated_at, \
         agent_nickname, agent_role, attached_thread_parent_id, source \
         FROM threads \
         WHERE archived = 0 AND updated_at >= ?1 \
         ORDER BY updated_at DESC \
         LIMIT 80",
    )?;

    let rows = stmt
        .query_map([today_start_ts], |row| {
            Ok(CodexThread {
                id: row.get(0)?,
                rollout_path: row.get(1)?,
                title: row.get(2)?,
                cwd: row.get(3)?,
                model: row.get(4)?,
                tokens_used: row.get(5).unwrap_or(0),
                updated_at: row.get(6).unwrap_or(0),
                agent_nickname: row.get(7)?,
                agent_role: row.get(8)?,
                parent_id: row.get(9)?,
                source_json: row.get(10).unwrap_or_default(),
            })
        })?
        .filter_map(Result::ok)
        .collect();

    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_highest_numeric_codex_state_db() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("state.sqlite"), b"").unwrap();
        std::fs::write(dir.path().join("state_5.sqlite"), b"").unwrap();
        std::fs::write(dir.path().join("state_12.sqlite"), b"").unwrap();
        std::fs::write(dir.path().join("state_12.sqlite-wal"), b"").unwrap();
        std::fs::write(dir.path().join("state_99.sqlite-shm"), b"").unwrap();

        let picked = latest_codex_state_db(dir.path()).unwrap();
        assert_eq!(
            picked.file_name().and_then(|s| s.to_str()),
            Some("state_12.sqlite")
        );
    }
}
