use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{DateTime, Local, TimeZone, Utc};
use percent_encoding::percent_decode_str;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;

use crate::model::{AgentCard, AgentSource, AgentStatus, SessionTokens, StepEvent, SubagentSummary};
use crate::translate::{
    clean_title, display_model, is_asking_tool, is_edit_tool, project_from_workspace, short_id,
    translate_tool_action,
};

const TAIL_READ_BYTES: u64 = 160 * 1024;

#[derive(Debug)]
struct DbRow {
    conversation_id: String,
    title: String,
    preview: String,
    step_count: i64,
    last_modified_ts: i64,
    workspace_uris: String,
    status: String,
    agent_name: String,
    parent_conversation_id: String,
    not_fully_idle: bool,
    killed: bool,
}

#[derive(Debug, Clone, Default)]
struct TranscriptTail {
    raw_model: Option<String>,
    recent_steps: Vec<StepEvent>,
    modified_files: Vec<String>,
    pending_tool: Option<(String, Option<String>)>,
    last_completed: Option<(String, Option<String>)>,
    fallback_prompt: Option<String>,
}

fn gemini_dir() -> Option<PathBuf> {
    Some(dirs::home_dir()?.join(".gemini"))
}

fn parse_sqlite_timestamp(s: &str) -> i64 {
    if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
        return dt.timestamp();
    }
    // SQLite format observed: "2026-12-28 11:49:13.313559+00:00"
    let normalized = s.replacen(' ', "T", 1);
    if let Ok(dt) = DateTime::parse_from_rfc3339(&normalized) {
        return dt.timestamp();
    }
    if let Ok(naive) = chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S%.f") {
        return Utc.from_utc_datetime(&naive).timestamp();
    }
    0
}

fn first_workspace_path(workspace_uris: &str) -> Option<String> {
    let arr: Vec<String> = serde_json::from_str(workspace_uris).ok()?;
    let first = arr.into_iter().find(|u| !u.trim().is_empty())?;
    if let Some(rest) = first.strip_prefix("file://") {
        let decoded = percent_decode_str(rest).decode_utf8_lossy().to_string();
        Some(decoded)
    } else {
        Some(first)
    }
}

fn extract_tool_target(args: Option<&Value>) -> Option<String> {
    let obj = args?.as_object()?;
    const KEYS: &[&str] = &[
        "Path",
        "path",
        "TargetFile",
        "DirectoryPath",
        "CommandLine",
        "SearchPath",
        "Query",
        "query",
        "Url",
        "url",
        "Role",
    ];
    for key in KEYS {
        if let Some(val) = obj.get(*key).and_then(Value::as_str) {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn read_tail_lines(path: &Path, max_bytes: u64) -> Vec<String> {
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
    // If we seeked into the middle of a file, drop the first potentially truncated line.
    if start > 0 {
        lines.next();
    }
    lines.map(str::to_string).collect()
}

static AGY_TAIL_CACHE: super::TailCache<TranscriptTail> = std::sync::OnceLock::new();

fn parse_transcript_tail_cached(path: &Path) -> TranscriptTail {
    super::cached_tail(&AGY_TAIL_CACHE, path, parse_transcript_tail)
}

fn parse_transcript_tail(path: &Path) -> TranscriptTail {
    let lines = read_tail_lines(path, TAIL_READ_BYTES);
    let mut tail = TranscriptTail::default();
    let mut completed_steps: HashSet<i64> = HashSet::new();
    let mut parsed_lines: Vec<Value> = Vec::with_capacity(lines.len());

    for line in &lines {
        if let Ok(v) = serde_json::from_str::<Value>(line) {
            if let Some(obj) = v.as_object() {
                let step_type = obj.get("type").and_then(Value::as_str).unwrap_or("");
                if step_type != "PLANNER_RESPONSE"
                    && step_type != "USER_INPUT"
                    && step_type != "CONVERSATION_HISTORY"
                {
                    if let Some(idx) = obj.get("step_index").and_then(Value::as_i64) {
                        completed_steps.insert(idx);
                    }
                }
            }
            parsed_lines.push(v);
        }
    }

    let mut seen_files: HashSet<String> = HashSet::new();
    let mut steps: Vec<StepEvent> = Vec::new();

    for v in &parsed_lines {
        let Some(obj) = v.as_object() else { continue };
        let step_type = obj.get("type").and_then(Value::as_str).unwrap_or("");
        let step_index = obj.get("step_index").and_then(Value::as_i64).unwrap_or(-1);
        let ts = obj
            .get("created_at")
            .and_then(Value::as_str)
            .map(str::to_string);

        if step_type == "USER_INPUT" {
            // A new user message supersedes any earlier unanswered tool call.
            tail.pending_tool = None;
            if let Some(content) = obj.get("content").and_then(Value::as_str) {
                if !content.trim().is_empty() {
                    tail.fallback_prompt = Some(content.to_string());
                }
            }
        } else if step_type == "ERROR_MESSAGE" {
            tail.pending_tool = None;
        }

        if let Some(model) = obj.get("model").and_then(Value::as_str) {
            if !model.trim().is_empty() {
                tail.raw_model = Some(model.trim().to_string());
            }
        }

        if step_type == "PLANNER_RESPONSE" {
            // Each new planner turn supersedes any interrupted tool from an earlier planner step.
            tail.pending_tool = None;
            if let Some(Value::Array(tool_calls)) = obj.get("tool_calls") {
                for (offset, tc) in tool_calls.iter().enumerate() {
                    let Some(tc_obj) = tc.as_object() else {
                        continue;
                    };
                    let name = tc_obj
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("unknown");
                    let target = extract_tool_target(tc_obj.get("args"));
                    let call_step = step_index.saturating_add(1 + offset as i64);
                    let done = completed_steps.contains(&call_step);

                    if is_edit_tool(name) {
                        if let Some(ref f) = target {
                            if seen_files.insert(f.clone()) {
                                tail.modified_files.push(f.clone());
                            }
                        }
                    }

                    let summary = translate_tool_action(name, target.as_deref(), !done);
                    steps.push(StepEvent {
                        step_index: call_step,
                        timestamp: ts.clone(),
                        tool_name: name.to_string(),
                        summary,
                        target: target.clone(),
                        done,
                    });

                    if !done {
                        tail.pending_tool = Some((name.to_string(), target));
                    } else {
                        tail.last_completed = Some((name.to_string(), target));
                    }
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

pub fn collect(
    now_ts: i64,
    today_start_ts: i64,
    office_window_secs: i64,
    token_cache: &HashMap<String, SessionTokens>,
) -> Vec<AgentCard> {
    let Some(gemini) = gemini_dir() else {
        return Vec::new();
    };
    let db_path = gemini.join("antigravity").join("conversation_summaries.db");
    let app_brain = gemini.join("antigravity").join("brain");

    let mut cards = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    if db_path.is_file() {
        if let Ok(rows) = query_db_rows(&db_path, today_start_ts) {
            let mut children_by_parent: HashMap<String, Vec<&DbRow>> = HashMap::new();
            let mut roots: Vec<&DbRow> = Vec::new();

            for row in &rows {
                if row.parent_conversation_id.is_empty() {
                    roots.push(row);
                } else {
                    children_by_parent
                        .entry(row.parent_conversation_id.clone())
                        .or_default()
                        .push(row);
                }
            }

            for root in roots {
                seen_ids.insert(root.conversation_id.clone());
                let transcript = app_brain
                    .join(&root.conversation_id)
                    .join(".system_generated")
                    .join("logs")
                    .join("transcript.jsonl");
                let tail = if transcript.is_file() {
                    parse_transcript_tail_cached(&transcript)
                } else {
                    TranscriptTail::default()
                };

                let mut subagents = Vec::new();
                let mut any_subagent_running = false;
                if let Some(kids) = children_by_parent.get(&root.conversation_id) {
                    for kid in kids {
                        if kid.killed {
                            continue;
                        }
                        let kid_running = kid.status == "CASCADE_RUN_STATUS_RUNNING";
                        if kid_running {
                            any_subagent_running = true;
                        }
                        let kid_transcript = app_brain
                            .join(&kid.conversation_id)
                            .join(".system_generated")
                            .join("logs")
                            .join("transcript.jsonl");
                        let kid_tail = if kid_running && kid_transcript.is_file() {
                            parse_transcript_tail_cached(&kid_transcript)
                        } else {
                            TranscriptTail::default()
                        };
                        let role = if !kid.agent_name.is_empty() {
                            kid.agent_name.clone()
                        } else {
                            "subagent".to_string()
                        };
                        let (kid_status, kid_action) = if kid_running {
                            if let Some((ref name, ref tgt)) = kid_tail.pending_tool {
                                if is_asking_tool(name) {
                                    (AgentStatus::Waiting, "✋ 等老板确认".to_string())
                                } else {
                                    (
                                        AgentStatus::Working,
                                        translate_tool_action(name, tgt.as_deref(), true),
                                    )
                                }
                            } else {
                                (AgentStatus::Working, "正在协助主代理处理中…".to_string())
                            }
                        } else {
                            (AgentStatus::Idle, "已完成协助".to_string())
                        };
                        subagents.push(SubagentSummary {
                            id: kid.conversation_id.clone(),
                            role,
                            status: kid_status,
                            action: kid_action,
                            step_count: kid.step_count,
                        });
                    }
                }
                // Show active subagents first, keep up to 6
                subagents.sort_by_key(|s| s.status.sort_rank());
                subagents.truncate(6);

                let is_running = root.status == "CASCADE_RUN_STATUS_RUNNING";
                let (status, action_text) = if is_running {
                    if let Some((ref name, ref tgt)) = tail.pending_tool {
                        if is_asking_tool(name) {
                            (AgentStatus::Waiting, "✋ 等老板确认".to_string())
                        } else {
                            (
                                AgentStatus::Working,
                                translate_tool_action(name, tgt.as_deref(), true),
                            )
                        }
                    } else if any_subagent_running {
                        (AgentStatus::Working, "正在等待子代理汇报…".to_string())
                    } else {
                        (AgentStatus::Thinking, "正在思考下一步…".to_string())
                    }
                } else if root.not_fully_idle && any_subagent_running {
                    (AgentStatus::Working, "子代理正在后台干活…".to_string())
                } else if let Some((ref name, ref tgt)) = tail.last_completed {
                    (
                        AgentStatus::Idle,
                        translate_tool_action(name, tgt.as_deref(), false),
                    )
                } else {
                    (AgentStatus::Idle, "工位待命中，随时开工".to_string())
                };

                let workspace = first_workspace_path(&root.workspace_uris);
                let project_name = project_from_workspace(workspace.as_deref());
                let fallback_name = tail
                    .fallback_prompt
                    .as_deref()
                    .or(if root.preview.is_empty() {
                        None
                    } else {
                        Some(root.preview.as_str())
                    })
                    .unwrap_or("Antigravity 对话");
                let title = clean_title(
                    if !root.title.trim().is_empty() {
                        &root.title
                    } else {
                        fallback_name
                    },
                    &format!("AGY · {}", short_id(&root.conversation_id)),
                );

                let full_id = format!("antigravity:{}", root.conversation_id);
                let tokens = token_cache.get(&full_id).cloned().unwrap_or_default();
                let raw_model = tail.raw_model.clone();
                let model = raw_model.as_deref().map(display_model);

                let in_office = matches!(
                    status,
                    AgentStatus::Waiting | AgentStatus::Working | AgentStatus::Thinking
                ) || office_window_secs == 0
                    || now_ts.saturating_sub(root.last_modified_ts) <= office_window_secs;

                cards.push(AgentCard {
                    id: full_id,
                    raw_id: root.conversation_id.clone(),
                    source: AgentSource::Antigravity,
                    source_label: AgentSource::Antigravity.label().to_string(),
                    title,
                    status,
                    action_text,
                    workspace,
                    project_name,
                    model,
                    raw_model,
                    tokens,
                    step_count: root.step_count,
                    last_active_ts: root.last_modified_ts,
                    subagents,
                    recent_steps: tail.recent_steps,
                    modified_files: tail.modified_files,
                    in_office,
                });
            }
        }
    }

    // Also include today's Antigravity CLI conversations under ~/.gemini/antigravity-cli/brain/
    let cli_brain = gemini.join("antigravity-cli").join("brain");
    if let Ok(entries) = std::fs::read_dir(&cli_brain) {
        for entry in entries.flatten() {
            let conv_id = entry.file_name().to_string_lossy().to_string();
            if seen_ids.contains(&conv_id) {
                continue;
            }
            let transcript = entry
                .path()
                .join(".system_generated")
                .join("logs")
                .join("transcript.jsonl");
            let Ok(meta) = std::fs::metadata(&transcript) else {
                continue;
            };
            let Ok(mtime) = meta.modified() else {
                continue;
            };
            let mtime_ts = DateTime::<Utc>::from(mtime).timestamp();
            if mtime_ts < today_start_ts {
                continue;
            }
            let tail = parse_transcript_tail_cached(&transcript);
            let recently_written = now_ts.saturating_sub(mtime_ts) <= 20;
            let waiting_window = now_ts.saturating_sub(mtime_ts) <= 900;
            let (status, action_text) = if let Some((ref name, ref tgt)) = tail.pending_tool {
                if is_asking_tool(name) && waiting_window {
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
            } else if let Some((ref name, ref tgt)) = tail.last_completed {
                (
                    AgentStatus::Idle,
                    translate_tool_action(name, tgt.as_deref(), false),
                )
            } else {
                (AgentStatus::Idle, "CLI 工位待命中".to_string())
            };

            let title = clean_title(
                tail.fallback_prompt.as_deref().unwrap_or(""),
                &format!("AGY CLI · {}", short_id(&conv_id)),
            );
            let full_id = format!("antigravity:{conv_id}");
            let tokens = token_cache.get(&full_id).cloned().unwrap_or_default();
            let raw_model = tail.raw_model.clone();
            let model = raw_model.as_deref().map(display_model);
            let in_office = !matches!(status, AgentStatus::Idle)
                || office_window_secs == 0
                || now_ts.saturating_sub(mtime_ts) <= office_window_secs;

            cards.push(AgentCard {
                id: full_id,
                raw_id: conv_id,
                source: AgentSource::Antigravity,
                source_label: "Antigravity CLI".to_string(),
                title,
                status,
                action_text,
                workspace: None,
                project_name: "CLI 会话".to_string(),
                model,
                raw_model,
                tokens,
                step_count: tail.recent_steps.len() as i64,
                last_active_ts: mtime_ts,
                subagents: Vec::new(),
                recent_steps: tail.recent_steps,
                modified_files: tail.modified_files,
                in_office,
            });
        }
    }

    cards
}

fn query_db_rows(db_path: &Path, today_start_ts: i64) -> anyhow::Result<Vec<DbRow>> {
    let conn = Connection::open_with_flags(
        db_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )?;
    conn.busy_timeout(Duration::from_millis(300))?;
    let _ = conn.execute_batch("PRAGMA query_only = ON;");

    // Compute UTC string for start of local today minus 1h buffer to avoid TZ boundary misses
    let cutoff = DateTime::<Utc>::from_timestamp(today_start_ts - 3600, 0)
        .unwrap_or_else(|| Local::now().with_timezone(&Utc))
        .format("%Y-%m-%d %H:%M:%S")
        .to_string();

    let mut stmt = conn.prepare(
        "SELECT conversation_id, title, preview, step_count, last_modified_time, \
         workspace_uris, status, agent_name, parent_conversation_id, not_fully_idle, killed \
         FROM conversation_summaries \
         WHERE status = 'CASCADE_RUN_STATUS_RUNNING' \
            OR not_fully_idle != 0 \
            OR last_modified_time >= ?1 \
         ORDER BY last_modified_time DESC \
         LIMIT 120",
    )?;

    let rows = stmt
        .query_map([cutoff], |row| {
            let last_mod_str: String = row.get(4)?;
            let not_fully_idle_num: i64 = row.get(9).unwrap_or(0);
            let killed_num: i64 = row.get(10).unwrap_or(0);
            Ok(DbRow {
                conversation_id: row.get(0)?,
                title: row.get(1)?,
                preview: row.get(2)?,
                step_count: row.get(3)?,
                last_modified_ts: parse_sqlite_timestamp(&last_mod_str),
                workspace_uris: row.get(5)?,
                status: row.get(6)?,
                agent_name: row.get(7)?,
                parent_conversation_id: row.get(8)?,
                not_fully_idle: not_fully_idle_num != 0,
                killed: killed_num != 0,
            })
        })?
        .filter_map(Result::ok)
        .filter(|r| !r.killed)
        .filter(|r| {
            r.status == "CASCADE_RUN_STATUS_RUNNING"
                || r.not_fully_idle
                || r.last_modified_ts >= today_start_ts
        })
        .collect();

    Ok(rows)
}
