use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use chrono::{DateTime, Utc};
use serde_json::Value;

use crate::model::{AgentCard, AgentSource, AgentStatus, SessionTokens, StepEvent, SubagentSummary};
use crate::translate::{
    clean_title, display_model, is_asking_tool, is_edit_tool, project_from_workspace, short_id,
    translate_tool_action,
};

const HEAD_READ_BYTES: u64 = 24 * 1024;
const TAIL_READ_BYTES: u64 = 128 * 1024;

#[derive(Debug, Clone, Default)]
struct ClaudeParsed {
    title: Option<String>,
    cwd: Option<String>,
    raw_model: Option<String>,
    recent_steps: Vec<StepEvent>,
    modified_files: Vec<String>,
    pending_tool: Option<(String, Option<String>)>,
    last_completed: Option<(String, Option<String>)>,
    last_stop_reason: Option<String>,
    last_event_ts: Option<i64>,
    is_sidechain: bool,
}

fn parse_event_ts(v: &Value) -> Option<i64> {
    let rtype = v.get("type").and_then(Value::as_str).unwrap_or("");
    let subtype = v.get("subtype").and_then(Value::as_str).unwrap_or("");
    // Ignore passive recap/metadata entries so idle background Claude Code processes don't look live.
    if subtype == "away_summary" {
        return None;
    }
    if !matches!(
        rtype,
        "user" | "assistant" | "api-request" | "progress" | "system" | "attachment"
    ) {
        return None;
    }
    let ts_str = v.get("timestamp").and_then(Value::as_str)?;
    DateTime::parse_from_rfc3339(ts_str)
        .ok()
        .map(|dt| dt.timestamp())
}

fn claude_projects_dir() -> Option<PathBuf> {
    if let Ok(custom) = std::env::var("CLAUDE_CONFIG_DIR") {
        if !custom.trim().is_empty() {
            return Some(PathBuf::from(custom).join("projects"));
        }
    }
    Some(dirs::home_dir()?.join(".claude").join("projects"))
}

/// Returns `(head_lines_for_metadata, tail_lines_for_live_state)`.
/// When the whole file fits within `HEAD + TAIL`, `head_lines` is empty and all
/// lines are processed once in `tail_lines` so no tool call is ever split across a gap.
fn read_head_and_tail_lines(path: &Path) -> (Vec<String>, Vec<String>) {
    let Ok(mut file) = File::open(path) else {
        return (Vec::new(), Vec::new());
    };
    let Ok(meta) = file.metadata() else {
        return (Vec::new(), Vec::new());
    };
    let len = meta.len();
    if len <= HEAD_READ_BYTES + TAIL_READ_BYTES {
        let mut buf = Vec::new();
        if file.read_to_end(&mut buf).is_err() {
            return (Vec::new(), Vec::new());
        }
        let all = String::from_utf8_lossy(&buf)
            .lines()
            .map(str::to_string)
            .collect();
        return (Vec::new(), all);
    }

    let mut head = vec![0u8; HEAD_READ_BYTES as usize];
    let n = file.read(&mut head).unwrap_or(0);
    head.truncate(n);
    let mut head_lines: Vec<String> = String::from_utf8_lossy(&head)
        .lines()
        .map(str::to_string)
        .collect();
    head_lines.pop(); // drop possibly truncated last line of head

    let mut tail_lines_out = Vec::new();
    if file.seek(SeekFrom::Start(len - TAIL_READ_BYTES)).is_ok() {
        let mut tail = Vec::new();
        if file.read_to_end(&mut tail).is_ok() {
            let tail_text = String::from_utf8_lossy(&tail);
            let mut tail_lines = tail_text.lines();
            tail_lines.next(); // drop possibly truncated first line of tail
            tail_lines_out.extend(tail_lines.map(str::to_string));
        }
    }
    (head_lines, tail_lines_out)
}

fn extract_claude_target(input: Option<&Value>) -> Option<String> {
    let obj = input?.as_object()?;
    for key in ["file_path", "path", "command", "pattern", "query", "url"] {
        if let Some(s) = obj.get(key).and_then(Value::as_str) {
            if !s.trim().is_empty() {
                return Some(s.trim().to_string());
            }
        }
    }
    None
}

fn extract_user_text(v: &Value) -> Option<String> {
    let msg = v.get("message")?;
    if let Some(s) = msg.get("content").and_then(Value::as_str) {
        let trimmed = s.trim();
        if !trimmed.is_empty() && !trimmed.starts_with("<") {
            return Some(trimmed.to_string());
        }
    }
    if let Some(arr) = msg.get("content").and_then(Value::as_array) {
        for item in arr {
            if item.get("type").and_then(Value::as_str) == Some("text") {
                if let Some(t) = item.get("text").and_then(Value::as_str) {
                    let trimmed = t.trim();
                    if !trimmed.is_empty() && !trimmed.starts_with("<") {
                        return Some(trimmed.to_string());
                    }
                }
            }
        }
    }
    None
}

static CLAUDE_TAIL_CACHE: super::TailCache<ClaudeParsed> = std::sync::OnceLock::new();

fn parse_claude_session_cached(path: &Path) -> ClaudeParsed {
    super::cached_tail(&CLAUDE_TAIL_CACHE, path, parse_claude_session)
}

fn parse_claude_session(path: &Path) -> ClaudeParsed {
    let (head_lines, tail_lines) = read_head_and_tail_lines(path);
    let mut out = ClaudeParsed::default();

    // Extract static metadata only from head_lines (never tool tracking, which would mismatch across the skipped middle).
    for line in &head_lines {
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if out.cwd.is_none() {
            if let Some(c) = v.get("cwd").and_then(Value::as_str) {
                if !c.trim().is_empty() {
                    out.cwd = Some(c.to_string());
                }
            }
        }
        if v.get("isSidechain").and_then(Value::as_bool) == Some(true) {
            out.is_sidechain = true;
        }
        if out.title.is_none() && v.get("type").and_then(Value::as_str) == Some("user") {
            if let Some(txt) = extract_user_text(&v) {
                out.title = Some(txt);
            }
        }
        if let Some(ev_ts) = parse_event_ts(&v) {
            out.last_event_ts = Some(out.last_event_ts.map_or(ev_ts, |cur| cur.max(ev_ts)));
        }
    }

    let mut completed_ids: HashSet<String> = HashSet::new();
    let mut parsed_tail: Vec<Value> = Vec::with_capacity(tail_lines.len());

    for line in &tail_lines {
        if let Ok(v) = serde_json::from_str::<Value>(line) {
            if v.get("type").and_then(Value::as_str) == Some("user") {
                if let Some(arr) = v
                    .get("message")
                    .and_then(|m| m.get("content"))
                    .and_then(Value::as_array)
                {
                    for item in arr {
                        if item.get("type").and_then(Value::as_str) == Some("tool_result") {
                            if let Some(id) = item.get("tool_use_id").and_then(Value::as_str) {
                                completed_ids.insert(id.to_string());
                            }
                        }
                    }
                }
            }
            parsed_tail.push(v);
        }
    }

    let mut steps: Vec<StepEvent> = Vec::new();
    let mut seen_files: HashSet<String> = HashSet::new();
    let mut step_idx: i64 = 0;

    for v in &parsed_tail {
        if out.cwd.is_none() {
            if let Some(c) = v.get("cwd").and_then(Value::as_str) {
                if !c.trim().is_empty() {
                    out.cwd = Some(c.to_string());
                }
            }
        }
        if v.get("isSidechain").and_then(Value::as_bool) == Some(true) {
            out.is_sidechain = true;
        }
        if let Some(lp) = v.get("lastPrompt").and_then(Value::as_str) {
            if !lp.trim().is_empty() {
                out.title = Some(lp.to_string());
            }
        }

        let rtype = v.get("type").and_then(Value::as_str).unwrap_or("");
        let ts = v
            .get("timestamp")
            .and_then(Value::as_str)
            .map(str::to_string);
        if let Some(ev_ts) = parse_event_ts(v) {
            out.last_event_ts = Some(out.last_event_ts.map_or(ev_ts, |cur| cur.max(ev_ts)));
        }

        if rtype == "user" {
            if let Some(txt) = extract_user_text(v) {
                // A fresh user text prompt supersedes any earlier aborted/unanswered tool call.
                out.pending_tool = None;
                out.last_stop_reason = None;
                if out.title.is_none() {
                    out.title = Some(txt);
                }
            }
        } else if rtype == "assistant" {
            if let Some(msg) = v.get("message").and_then(Value::as_object) {
                if let Some(m) = msg.get("model").and_then(Value::as_str) {
                    if !m.trim().is_empty() && m != "<synthetic>" {
                        out.raw_model = Some(m.trim().to_string());
                    }
                }
                if let Some(sr) = msg.get("stop_reason").and_then(Value::as_str) {
                    out.last_stop_reason = Some(sr.to_string());
                    if sr == "end_turn" || sr == "stop_sequence" {
                        out.pending_tool = None;
                    }
                }
                if let Some(Value::Array(items)) = msg.get("content") {
                    for item in items {
                        if item.get("type").and_then(Value::as_str) != Some("tool_use") {
                            continue;
                        }
                        step_idx += 1;
                        let name = item.get("name").and_then(Value::as_str).unwrap_or("tool");
                        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
                        let done = !id.is_empty() && completed_ids.contains(id);
                        let target = extract_claude_target(item.get("input"));

                        if is_edit_tool(name) {
                            if let Some(ref f) = target {
                                if seen_files.insert(f.clone()) {
                                    out.modified_files.push(f.clone());
                                }
                            }
                        }

                        let summary = translate_tool_action(name, target.as_deref(), !done);
                        steps.push(StepEvent {
                            step_index: step_idx,
                            timestamp: ts.clone(),
                            tool_name: name.to_string(),
                            summary,
                            target: target.clone(),
                            done,
                        });

                        if !done {
                            out.pending_tool = Some((name.to_string(), target));
                        } else {
                            out.pending_tool = None;
                            out.last_completed = Some((name.to_string(), target));
                        }
                    }
                }
            }
        }
    }

    steps.reverse();
    steps.truncate(16);
    out.recent_steps = steps;
    out.modified_files.reverse();
    out.modified_files.truncate(12);
    out
}

pub fn collect(
    now_ts: i64,
    today_start_ts: i64,
    office_window_secs: i64,
    token_cache: &HashMap<String, SessionTokens>,
) -> Vec<AgentCard> {
    let Some(root) = claude_projects_dir() else {
        return Vec::new();
    };
    let Ok(project_dirs) = std::fs::read_dir(&root) else {
        return Vec::new();
    };

    let mut cards = Vec::new();
    for proj in project_dirs.flatten() {
        let Ok(files) = std::fs::read_dir(proj.path()) else {
            continue;
        };
        for file in files.flatten() {
            let path = file.path();
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            let Ok(meta) = file.metadata() else {
                continue;
            };
            let Ok(mtime) = meta.modified() else {
                continue;
            };
            let mtime_ts = DateTime::<Utc>::from(mtime).timestamp();
            if mtime_ts < today_start_ts {
                continue;
            }

            let session_id = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("claude")
                .to_string();
            let parsed = parse_claude_session_cached(&path);
            if parsed.is_sidechain {
                continue;
            }

            // Use the newest real conversation event timestamp when available so old idle
            // background Claude Code processes that touch file mtime don't falsely appear active today.
            let active_ts = parsed.last_event_ts.unwrap_or(mtime_ts);
            if active_ts < today_start_ts {
                continue;
            }

            let subagents = collect_claude_subagents(
                &proj.path().join(&session_id).join("subagents"),
                now_ts,
                today_start_ts,
            );
            let has_live_subagent = subagents
                .iter()
                .any(|s| !matches!(s.status, AgentStatus::Idle));

            let recently_written = now_ts.saturating_sub(active_ts) <= 20;
            let waiting_window = now_ts.saturating_sub(active_ts) <= 900;
            let turn_finished = parsed.last_stop_reason.as_deref() == Some("end_turn");
            let (status, action_text) = if let Some((ref name, ref tgt)) = parsed.pending_tool {
                if is_asking_tool(name) && waiting_window {
                    (AgentStatus::Waiting, "✋ 等老板确认".to_string())
                } else if recently_written || has_live_subagent {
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
            } else if has_live_subagent {
                (AgentStatus::Working, "正在协调子代理执行…".to_string())
            } else if recently_written && !turn_finished {
                (AgentStatus::Thinking, "正在思考回复…".to_string())
            } else if let Some((ref name, ref tgt)) = parsed.last_completed {
                (
                    AgentStatus::Idle,
                    translate_tool_action(name, tgt.as_deref(), false),
                )
            } else {
                (AgentStatus::Idle, "Claude 工位待命中".to_string())
            };

            let project_name = project_from_workspace(parsed.cwd.as_deref());
            let title = clean_title(
                parsed.title.as_deref().unwrap_or(""),
                &format!("Claude · {}", short_id(&session_id)),
            );
            let full_id = format!("claude-code:{session_id}");
            let tokens = token_cache.get(&full_id).cloned().unwrap_or_default();
            let raw_model = parsed.raw_model.clone();
            let model = raw_model.as_deref().map(display_model);
            let in_office = !matches!(status, AgentStatus::Idle)
                || office_window_secs == 0
                || now_ts.saturating_sub(active_ts) <= office_window_secs;

            cards.push(AgentCard {
                id: full_id,
                raw_id: session_id,
                source: AgentSource::ClaudeCode,
                source_label: AgentSource::ClaudeCode.label().to_string(),
                title,
                status,
                action_text,
                workspace: parsed.cwd,
                project_name,
                model,
                raw_model,
                tokens,
                step_count: parsed.recent_steps.len() as i64,
                last_active_ts: active_ts,
                subagents,
                recent_steps: parsed.recent_steps,
                modified_files: parsed.modified_files,
                in_office,
            });
        }
    }

    cards
}

fn collect_claude_subagents(
    subagents_dir: &Path,
    now_ts: i64,
    today_start_ts: i64,
) -> Vec<SubagentSummary> {
    let Ok(entries) = std::fs::read_dir(subagents_dir) else {
        return Vec::new();
    };
    let mut rows: Vec<(bool, i64, SubagentSummary)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let Ok(mtime) = meta.modified() else {
            continue;
        };
        let mtime_ts = DateTime::<Utc>::from(mtime).timestamp();
        if mtime_ts < today_start_ts {
            continue;
        }

        let sub_id = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("subagent")
            .to_string();
        let parsed = parse_claude_session_cached(&path);
        let active_ts = parsed.last_event_ts.unwrap_or(mtime_ts);
        if active_ts < today_start_ts {
            continue;
        }

        let recently_written = now_ts.saturating_sub(active_ts) <= 25;
        let turn_finished = parsed.last_stop_reason.as_deref() == Some("end_turn");
        let (status, action) = if let Some((ref name, ref tgt)) = parsed.pending_tool {
            if is_asking_tool(name) && now_ts.saturating_sub(active_ts) <= 900 {
                (AgentStatus::Waiting, "✋ 等老板确认".to_string())
            } else if recently_written {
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
        } else if recently_written && !turn_finished {
            (AgentStatus::Working, "正在并行处理任务…".to_string())
        } else if let Some((ref name, ref tgt)) = parsed.last_completed {
            (
                AgentStatus::Idle,
                translate_tool_action(name, tgt.as_deref(), false),
            )
        } else {
            (AgentStatus::Idle, "已完成协助".to_string())
        };

        let role = clean_title(
            parsed.title.as_deref().unwrap_or(""),
            &format!(
                "subagent-{}",
                short_id(sub_id.strip_prefix("agent-").unwrap_or(&sub_id))
            ),
        );
        let is_live = !matches!(status, AgentStatus::Idle);
        rows.push((
            is_live,
            active_ts,
            SubagentSummary {
                id: sub_id,
                role,
                status,
                action,
                step_count: parsed.recent_steps.len() as i64,
            },
        ));
    }

    rows.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    rows.truncate(8);
    rows.into_iter().map(|(_, _, s)| s).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_session_with_fresh_mtime_keeps_real_message_timestamp() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("old-session.jsonl");
        let content = concat!(
            "{\"type\":\"user\",\"timestamp\":\"2026-01-01T10:00:00Z\",\"cwd\":\"/tmp/demo\",\"message\":{\"content\":\"检查日志\"}}\n",
            "{\"type\":\"assistant\",\"timestamp\":\"2026-01-01T10:05:00Z\",\"message\":{\"model\":\"claude-sonnet-4\",\"stop_reason\":\"end_turn\",\"content\":[{\"type\":\"text\",\"text\":\"ok\"}]}}\n",
            "{\"type\":\"system\",\"subtype\":\"away_summary\",\"timestamp\":\"2026-02-01T02:00:00Z\",\"content\":\"recap\"}\n",
            "{\"type\":\"file-history-snapshot\",\"snapshot\":{}}\n"
        );
        std::fs::write(&path, content).unwrap();
        let parsed = parse_claude_session(&path);

        let expected = DateTime::parse_from_rfc3339("2026-01-01T10:05:00Z")
            .unwrap()
            .timestamp();
        assert_eq!(parsed.last_event_ts, Some(expected));
        assert_eq!(parsed.title.as_deref(), Some("检查日志"));
    }

    #[test]
    fn collects_live_and_completed_claude_subagents() {
        let dir = tempfile::tempdir().unwrap();
        let now = Utc::now().timestamp();
        let today_start = now - 3600;
        let now_iso = DateTime::<Utc>::from_timestamp(now - 5, 0)
            .unwrap()
            .to_rfc3339();
        let old_iso = DateTime::<Utc>::from_timestamp(now - 600, 0)
            .unwrap()
            .to_rfc3339();

        std::fs::write(
            dir.path().join("agent-live1234.jsonl"),
            format!(
                "{{\"type\":\"user\",\"isSidechain\":true,\"timestamp\":\"{now_iso}\",\"message\":{{\"content\":\"审查代码改动\"}}}}\n\
                 {{\"type\":\"assistant\",\"isSidechain\":true,\"timestamp\":\"{now_iso}\",\"message\":{{\"model\":\"claude-sonnet-4\",\"content\":[{{\"type\":\"tool_use\",\"id\":\"t1\",\"name\":\"Read\",\"input\":{{\"file_path\":\"/tmp/main.rs\"}}}}]}}}}\n"
            ),
        )
        .unwrap();
        std::fs::write(
            dir.path().join("agent-done5678.jsonl"),
            format!(
                "{{\"type\":\"user\",\"isSidechain\":true,\"timestamp\":\"{old_iso}\",\"message\":{{\"content\":\"旧调研\"}}}}\n\
                 {{\"type\":\"assistant\",\"isSidechain\":true,\"timestamp\":\"{old_iso}\",\"message\":{{\"model\":\"claude-sonnet-4\",\"stop_reason\":\"end_turn\",\"content\":[{{\"type\":\"text\",\"text\":\"done\"}}]}}}}\n"
            ),
        )
        .unwrap();

        let subs = collect_claude_subagents(dir.path(), now, today_start);
        assert_eq!(subs.len(), 2);
        assert_eq!(subs[0].id, "agent-live1234");
        assert_eq!(subs[0].status, AgentStatus::Working);
        assert_eq!(subs[0].role, "审查代码改动");
        assert_eq!(subs[1].id, "agent-done5678");
        assert_eq!(subs[1].status, AgentStatus::Idle);
    }
}
