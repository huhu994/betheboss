use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration as StdDuration, UNIX_EPOCH};

use chrono::{DateTime, Duration, Local, Utc};
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::model::{
    DailyUsagePoint, ModelUsageRow, SessionTokens, SourceUsageRow, UsageReport, UsageSummary,
};
use crate::translate::{display_model, model_family};

#[derive(Debug, Clone, Default)]
pub struct TokenSnapshot {
    pub by_session: HashMap<String, SessionTokens>,
    pub all_time_tokens: u64,
}

type BucketMap = BTreeMap<(String, String), (u64, u64, u64, u64, u64)>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsageBucket {
    pub day: String,
    pub model: String,
    pub requests: u64,
    pub input: u64,
    pub cache_read: u64,
    pub cache_write: u64,
    pub output: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LedgerEntry {
    pub source: String,
    pub mtime_secs: u64,
    pub size: u64,
    pub buckets: Vec<UsageBucket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LedgerFile {
    pub version: u32,
    pub entries: HashMap<String, LedgerEntry>,
}

impl Default for LedgerFile {
    fn default() -> Self {
        Self {
            version: 1,
            entries: HashMap::new(),
        }
    }
}

pub fn default_ledger_path() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".local")
        .join("share")
        .join("betheboss")
        .join("ledger.json")
}

fn legacy_agy_usage_ledger_path() -> Option<PathBuf> {
    let p = dirs::home_dir()?
        .join(".local")
        .join("share")
        .join("agy-usage")
        .join("ledger.json");
    p.is_file().then_some(p)
}

pub fn load_ledger(path: &Path) -> LedgerFile {
    if let Ok(text) = std::fs::read_to_string(path) {
        if let Ok(parsed) = serde_json::from_str::<LedgerFile>(&text) {
            return parsed;
        }
    }
    let mut ledger = LedgerFile::default();
    // Seed from existing agy-usage anti-loss ledger if present so deleted AGY chats are preserved!
    if let Some(legacy_path) = legacy_agy_usage_ledger_path() {
        if let Ok(text) = std::fs::read_to_string(legacy_path) {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                if let Some(convs) = v.get("conversations").and_then(Value::as_object) {
                    for (conv_id, entry) in convs {
                        let size = entry.get("size").and_then(Value::as_u64).unwrap_or(0);
                        let mtime_ns = entry.get("mtime_ns").and_then(Value::as_u64).unwrap_or(0);
                        let mut buckets = Vec::new();
                        if let Some(arr) = entry.get("buckets").and_then(Value::as_array) {
                            for b in arr {
                                if let Some(items) = b.as_array() {
                                    if items.len() >= 7 {
                                        let day = items[0].as_str().unwrap_or("unknown").to_string();
                                        let model =
                                            items[1].as_str().unwrap_or("__UNKNOWN__").to_string();
                                        buckets.push(UsageBucket {
                                            day,
                                            model,
                                            requests: items[2].as_u64().unwrap_or(0),
                                            input: items[3].as_u64().unwrap_or(0),
                                            cache_read: items[4].as_u64().unwrap_or(0),
                                            cache_write: items[5].as_u64().unwrap_or(0),
                                            output: items[6].as_u64().unwrap_or(0),
                                        });
                                    }
                                }
                            }
                        }
                        ledger.entries.insert(
                            format!("antigravity:{conv_id}"),
                            LedgerEntry {
                                source: "antigravity".to_string(),
                                mtime_secs: mtime_ns / 1_000_000_000,
                                size,
                                buckets,
                            },
                        );
                    }
                }
            }
        }
    }
    ledger
}

static SAVE_SEQ: AtomicU64 = AtomicU64::new(1);

pub fn save_ledger(path: &Path, ledger: &LedgerFile) {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let seq = SAVE_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = path.with_extension(format!("json.{}.{}.tmp", std::process::id(), seq));
    if let Ok(bytes) = serde_json::to_vec(ledger) {
        if std::fs::write(&tmp, bytes).is_ok() {
            let _ = std::fs::rename(&tmp, path);
        }
    }
}

fn local_day_from_iso(ts: Option<&str>, fallback_secs: u64) -> String {
    if let Some(s) = ts {
        if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
            return dt.with_timezone(&Local).format("%Y-%m-%d").to_string();
        }
    }
    DateTime::<Utc>::from_timestamp(fallback_secs as i64, 0)
        .map(|dt| dt.with_timezone(&Local).format("%Y-%m-%d").to_string())
        .unwrap_or_else(|| "unknown".to_string())
}

fn file_sig(path: &Path) -> Option<(u64, u64)> {
    let meta = std::fs::metadata(path).ok()?;
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_secs();
    Some((mtime, meta.len()))
}

fn parse_antigravity_transcript(path: &Path, mtime_secs: u64) -> Vec<UsageBucket> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::new(file);
    let mut map: BucketMap = BTreeMap::new();

    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("_tokens") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let Some(obj) = v.as_object() else { continue };
        let inp = obj.get("input_tokens").and_then(Value::as_u64).unwrap_or(0);
        let cr = obj
            .get("cache_read_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let cw = obj
            .get("cache_write_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let out = obj
            .get("output_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        if inp == 0 && cr == 0 && cw == 0 && out == 0 {
            continue;
        }
        let model = obj
            .get("model")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                if obj.get("type").and_then(Value::as_str) == Some("CHECKPOINT") {
                    "__CHECKPOINT__".to_string()
                } else {
                    "__UNKNOWN__".to_string()
                }
            });
        let day = local_day_from_iso(obj.get("created_at").and_then(Value::as_str), mtime_secs);
        let acc = map.entry((day, model)).or_insert((0, 0, 0, 0, 0));
        acc.0 += 1;
        acc.1 += inp;
        acc.2 += cr;
        acc.3 += cw;
        acc.4 += out;
    }

    map.into_iter()
        .map(|((day, model), (requests, input, cache_read, cache_write, output))| UsageBucket {
            day,
            model,
            requests,
            input,
            cache_read,
            cache_write,
            output,
        })
        .collect()
}

fn parse_codex_rollout(path: &Path, mtime_secs: u64) -> Vec<UsageBucket> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::new(file);
    let mut current_model = "__UNKNOWN__".to_string();
    let mut prev_raw_in: u64 = 0;
    let mut prev_total: (u64, u64, u64, u64) = (0, 0, 0, 0);
    let mut map: BucketMap = BTreeMap::new();

    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("token_count") && !line.contains("turn_context") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let top_type = v.get("type").and_then(Value::as_str).unwrap_or("");
        if top_type == "turn_context" {
            if let Some(m) = v
                .get("payload")
                .and_then(|p| p.get("model"))
                .and_then(Value::as_str)
            {
                if !m.trim().is_empty() {
                    current_model = m.trim().to_string();
                }
            }
            continue;
        }
        if top_type == "event_msg" {
            let Some(payload) = v.get("payload").and_then(Value::as_object) else {
                continue;
            };
            if payload.get("type").and_then(Value::as_str) != Some("token_count") {
                continue;
            }
            let Some(total) = payload
                .get("info")
                .and_then(|i| i.get("total_token_usage"))
                .and_then(Value::as_object)
            else {
                continue;
            };
            let t_in = total
                .get("input_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let t_cr = total
                .get("cached_input_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let t_cw = total
                .get("cache_write_input_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let t_out = total
                .get("output_tokens")
                .and_then(Value::as_u64)
                .unwrap_or(0);

            // Codex `input_tokens` often includes cached_input_tokens; separate non-cached input cleanly.
            let non_cached_in = t_in.saturating_sub(t_cr);
            let counter_reset = t_in < prev_raw_in || t_out < prev_total.3;
            let (d_in, d_cr, d_cw, d_out) = if counter_reset {
                (non_cached_in, t_cr, t_cw, t_out)
            } else {
                (
                    non_cached_in.saturating_sub(prev_total.0),
                    t_cr.saturating_sub(prev_total.1),
                    t_cw.saturating_sub(prev_total.2),
                    t_out.saturating_sub(prev_total.3),
                )
            };
            if d_in == 0 && d_cr == 0 && d_cw == 0 && d_out == 0 {
                continue;
            }
            prev_raw_in = t_in;
            prev_total = (non_cached_in, t_cr, t_cw, t_out);

            let day = local_day_from_iso(v.get("timestamp").and_then(Value::as_str), mtime_secs);
            let acc = map
                .entry((day, current_model.clone()))
                .or_insert((0, 0, 0, 0, 0));
            acc.0 += 1;
            acc.1 += d_in;
            acc.2 += d_cr;
            acc.3 += d_cw;
            acc.4 += d_out;
        }
    }

    map.into_iter()
        .map(|((day, model), (requests, input, cache_read, cache_write, output))| UsageBucket {
            day,
            model,
            requests,
            input,
            cache_read,
            cache_write,
            output,
        })
        .collect()
}

fn parse_claude_transcript(path: &Path, mtime_secs: u64) -> Vec<UsageBucket> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let reader = BufReader::new(file);
    // Claude Code emits multiple streaming chunks sharing `message.id`, where only the LAST chunk
    // carries the final output_tokens. Keep the latest non-zero chunk per message.id.
    let mut by_msg_id: HashMap<String, (String, String, u64, u64, u64, u64)> = HashMap::new();
    let mut unkeyed: Vec<(String, String, u64, u64, u64, u64)> = Vec::new();

    for line in reader.lines().map_while(Result::ok) {
        if !line.contains("\"usage\"") {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if v.get("type").and_then(Value::as_str) != Some("assistant") {
            continue;
        }
        let Some(msg) = v.get("message").and_then(Value::as_object) else {
            continue;
        };
        let Some(usage) = msg.get("usage").and_then(Value::as_object) else {
            continue;
        };
        let inp = usage
            .get("input_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let cr = usage
            .get("cache_read_input_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let cw = usage
            .get("cache_creation_input_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        let out = usage
            .get("output_tokens")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        if inp == 0 && cr == 0 && cw == 0 && out == 0 {
            continue;
        }
        let model = msg
            .get("model")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != "<synthetic>")
            .unwrap_or("__UNKNOWN__")
            .to_string();
        let day = local_day_from_iso(v.get("timestamp").and_then(Value::as_str), mtime_secs);

        if let Some(mid) = msg.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) {
            by_msg_id.insert(mid.to_string(), (day, model, inp, cr, cw, out));
        } else {
            unkeyed.push((day, model, inp, cr, cw, out));
        }
    }

    let mut map: BucketMap = BTreeMap::new();
    for (day, model, inp, cr, cw, out) in by_msg_id.into_values().chain(unkeyed) {
        let acc = map.entry((day, model)).or_insert((0, 0, 0, 0, 0));
        acc.0 += 1;
        acc.1 += inp;
        acc.2 += cr;
        acc.3 += cw;
        acc.4 += out;
    }

    map.into_iter()
        .map(|((day, model), (requests, input, cache_read, cache_write, output))| UsageBucket {
            day,
            model,
            requests,
            input,
            cache_read,
            cache_write,
            output,
        })
        .collect()
}

fn walk_jsonl_recursive(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            walk_jsonl_recursive(&p, out);
        } else if p.extension().and_then(|e| e.to_str()) == Some("jsonl") {
            out.push(p);
        }
    }
}

/// Incrementally refresh all three local sources into the persistent anti-loss ledger.
pub fn refresh_ledger(ledger: &mut LedgerFile, ledger_path: &Path) -> bool {
    let mut dirty = false;

    if let Some(home) = dirs::home_dir() {
        // 1. Antigravity Desktop + CLI
        for app_dir in ["antigravity", "antigravity-cli"] {
            let brain = home.join(".gemini").join(app_dir).join("brain");
            if let Ok(entries) = std::fs::read_dir(&brain) {
                for entry in entries.flatten() {
                    let conv_id = entry.file_name().to_string_lossy().to_string();
                    let path = entry
                        .path()
                        .join(".system_generated")
                        .join("logs")
                        .join("transcript.jsonl");
                    let Some((mtime, size)) = file_sig(&path) else {
                        continue;
                    };
                    let key = format!("antigravity:{conv_id}");
                    let unchanged = ledger
                        .entries
                        .get(&key)
                        .is_some_and(|e| e.mtime_secs == mtime && e.size == size);
                    if unchanged {
                        continue;
                    }
                    let buckets = parse_antigravity_transcript(&path, mtime);
                    ledger.entries.insert(
                        key,
                        LedgerEntry {
                            source: "antigravity".to_string(),
                            mtime_secs: mtime,
                            size,
                            buckets,
                        },
                    );
                    dirty = true;
                }
            }
        }

        // 2. Codex sessions (live & archived .jsonl rollouts + state_*.sqlite backfill for pruned history)
        let codex_home = std::env::var("CODEX_HOME")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".codex"));
        let mut codex_files = Vec::new();
        walk_jsonl_recursive(&codex_home.join("sessions"), &mut codex_files);
        walk_jsonl_recursive(&codex_home.join("archived_sessions"), &mut codex_files);
        let mut seen_codex_jsonl_keys: HashSet<String> = HashSet::new();
        for path in codex_files {
            let Some((mtime, size)) = file_sig(&path) else {
                continue;
            };
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("codex");
            // Extract UUID from rollout filename if present (rollout-YYYY-...-<uuid>)
            let id_part = extract_codex_uuid_from_stem(stem).unwrap_or(stem);
            let key = format!("codex:{id_part}");
            seen_codex_jsonl_keys.insert(key.clone());
            let unchanged = ledger
                .entries
                .get(&key)
                .is_some_and(|e| e.mtime_secs == mtime && e.size == size);
            if unchanged {
                continue;
            }
            let buckets = parse_codex_rollout(&path, mtime);
            ledger.entries.insert(
                key,
                LedgerEntry {
                    source: "codex".to_string(),
                    mtime_secs: mtime,
                    size,
                    buckets,
                },
            );
            dirty = true;
        }
        if let Some(state_db) = crate::sources::codex::latest_codex_state_db(&codex_home) {
            if backfill_codex_from_sqlite(ledger, &state_db, &seen_codex_jsonl_keys) {
                dirty = true;
            }
        }

        // 3. Claude Code sessions (including nested subagents/*.jsonl)
        let claude_root = std::env::var("CLAUDE_CONFIG_DIR")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .map(|p| PathBuf::from(p).join("projects"))
            .unwrap_or_else(|| home.join(".claude").join("projects"));
        let mut claude_files = Vec::new();
        walk_jsonl_recursive(&claude_root, &mut claude_files);
        for path in claude_files {
            let Some((mtime, size)) = file_sig(&path) else {
                continue;
            };
            let stem = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("claude");
            let is_subagent = path
                .parent()
                .and_then(Path::file_name)
                .and_then(|s| s.to_str())
                == Some("subagents");
            let key = if is_subagent {
                let parent_session = path
                    .ancestors()
                    .nth(2)
                    .and_then(Path::file_name)
                    .and_then(|s| s.to_str())
                    .unwrap_or("sub");
                format!("claude-code:{parent_session}/{stem}")
            } else {
                format!("claude-code:{stem}")
            };
            let unchanged = ledger
                .entries
                .get(&key)
                .is_some_and(|e| e.mtime_secs == mtime && e.size == size);
            if unchanged {
                continue;
            }
            let buckets = parse_claude_transcript(&path, mtime);
            ledger.entries.insert(
                key,
                LedgerEntry {
                    source: "claude-code".to_string(),
                    mtime_secs: mtime,
                    size,
                    buckets,
                },
            );
            dirty = true;
        }
    }

    if dirty {
        save_ledger(ledger_path, ledger);
    }

    dirty
}

/// Backfill Codex historical threads whose `.jsonl` rollout files were pruned by Codex,
/// reading aggregate `tokens_used` from `state_*.sqlite` without overwriting richer `.jsonl` entries.
fn backfill_codex_from_sqlite(
    ledger: &mut LedgerFile,
    db_path: &Path,
    seen_jsonl_keys: &HashSet<String>,
) -> bool {
    let Ok(conn) = Connection::open_with_flags(
        db_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    ) else {
        return false;
    };
    let _ = conn.busy_timeout(StdDuration::from_millis(300));
    let _ = conn.execute_batch("PRAGMA query_only = ON;");

    let Ok(mut stmt) = conn.prepare(
        "SELECT id, tokens_used, updated_at, model FROM threads WHERE tokens_used > 0",
    ) else {
        return false;
    };

    let Ok(rows) = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, i64>(1).unwrap_or(0),
            row.get::<_, i64>(2).unwrap_or(0),
            row.get::<_, Option<String>>(3)?,
        ))
    }) else {
        return false;
    };

    let mut dirty = false;
    for row in rows.flatten() {
        let (id, tokens_used, updated_at, model_opt) = row;
        if id.is_empty() || tokens_used <= 0 {
            continue;
        }
        let tok = tokens_used as u64;
        let key = format!("codex:{id}");
        if seen_jsonl_keys.contains(&key) {
            continue;
        }

        // Preserve richer previously-captured `.jsonl` breakdowns (or unchanged SQLite backfill entries)
        if let Some(existing) = ledger.entries.get(&key) {
            let existing_total: u64 = existing
                .buckets
                .iter()
                .map(|b| b.input + b.cache_read + b.cache_write + b.output)
                .sum();
            if existing_total >= tok {
                continue;
            }
        }

        let mtime_secs = updated_at.max(0) as u64;
        let day = local_day_from_iso(None, mtime_secs);
        let model = model_opt
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("__UNKNOWN__")
            .to_string();

        ledger.entries.insert(
            key,
            LedgerEntry {
                source: "codex".to_string(),
                mtime_secs,
                size: tok,
                buckets: vec![UsageBucket {
                    day,
                    model,
                    requests: 1,
                    input: tok,
                    cache_read: 0,
                    cache_write: 0,
                    output: 0,
                }],
            },
        );
        dirty = true;
    }

    dirty
}

fn extract_codex_uuid_from_stem(stem: &str) -> Option<&str> {
    // Pattern: rollout-2026-12-02T22-46-43-<uuid>[_<sub_uuid>]
    let parts: Vec<&str> = stem.split('_').collect();
    let first = parts.first()?;
    if first.len() >= 36 {
        let start = first.len() - 36;
        if first.is_char_boundary(start) {
            let candidate = &first[start..];
            if candidate.len() == 36
                && candidate.is_ascii()
                && candidate.chars().filter(|&c| c == '-').count() == 4
            {
                return Some(candidate);
            }
        }
    }
    None
}

pub fn build_token_snapshot(ledger: &LedgerFile) -> TokenSnapshot {
    let mut by_session = HashMap::with_capacity(ledger.entries.len());
    let mut all_time_tokens = 0u64;
    for (key, entry) in &ledger.entries {
        let mut tot = SessionTokens::default();
        for b in &entry.buckets {
            tot.requests += b.requests;
            tot.input += b.input;
            tot.cache_read += b.cache_read;
            tot.cache_write += b.cache_write;
            tot.output += b.output;
        }
        all_time_tokens = all_time_tokens.saturating_add(tot.total());
        by_session.insert(key.clone(), tot);
    }
    TokenSnapshot {
        by_session,
        all_time_tokens,
    }
}

pub fn build_report(ledger: &LedgerFile, source_filter: &str) -> UsageReport {
    let now_local = Local::now();
    let today_date = now_local.date_naive();
    let today_str = today_date.format("%Y-%m-%d").to_string();
    let cutoff_7d = (today_date - Duration::days(6))
        .format("%Y-%m-%d")
        .to_string();
    let cutoff_30d = (today_date - Duration::days(29))
        .format("%Y-%m-%d")
        .to_string();

    let mut today_tot = SessionTokens::default();
    let mut d7_tot = SessionTokens::default();
    let mut d30_tot = SessionTokens::default();
    let mut all_tot = SessionTokens::default();

    let mut daily_map: BTreeMap<String, DailyUsagePoint> = BTreeMap::new();
    for i in (0..30).rev() {
        let day = (today_date - Duration::days(i))
            .format("%Y-%m-%d")
            .to_string();
        daily_map.insert(
            day.clone(),
            DailyUsagePoint {
                day,
                total: 0,
                input: 0,
                cache_read: 0,
                output: 0,
                requests: 0,
                antigravity: 0,
                codex: 0,
                claude_code: 0,
            },
        );
    }

    let mut model_map: HashMap<String, SessionTokens> = HashMap::new();
    let mut source_totals: HashMap<String, (u64, u64, usize)> = HashMap::new();
    let mut tracked_conversations = 0usize;

    for entry in ledger.entries.values() {
        let mut entry_total = 0u64;
        let mut entry_reqs = 0u64;
        for b in &entry.buckets {
            entry_total += b.input + b.cache_read + b.cache_write + b.output;
            entry_reqs += b.requests;
        }
        let s_acc = source_totals
            .entry(entry.source.clone())
            .or_insert((0, 0, 0));
        s_acc.0 += entry_total;
        s_acc.1 += entry_reqs;
        if entry_total > 0 {
            s_acc.2 += 1;
        }

        if source_filter != "all" && entry.source != source_filter {
            continue;
        }
        if entry_total > 0 {
            tracked_conversations += 1;
        }

        for b in &entry.buckets {
            let tok = SessionTokens {
                input: b.input,
                cache_read: b.cache_read,
                cache_write: b.cache_write,
                output: b.output,
                requests: b.requests,
            };
            all_tot.add(&tok);
            if b.day == today_str {
                today_tot.add(&tok);
            }
            if b.day.as_str() >= cutoff_7d.as_str() && b.day != "unknown" {
                d7_tot.add(&tok);
            }
            if b.day.as_str() >= cutoff_30d.as_str() && b.day != "unknown" {
                d30_tot.add(&tok);
            }
            if let Some(dp) = daily_map.get_mut(&b.day) {
                let sum = tok.total();
                dp.total += sum;
                dp.input += tok.input;
                dp.cache_read += tok.cache_read;
                dp.output += tok.output;
                dp.requests += tok.requests;
                match entry.source.as_str() {
                    "antigravity" => dp.antigravity += sum,
                    "codex" => dp.codex += sum,
                    "claude-code" => dp.claude_code += sum,
                    _ => {}
                }
            }
            model_map
                .entry(b.model.clone())
                .or_default()
                .add(&tok);
        }
    }

    let grand_total = all_tot.total().max(1) as f64;
    let mut models: Vec<ModelUsageRow> = model_map
        .into_iter()
        .map(|(raw_model, tok)| {
            let total = tok.total();
            let share_pct = ((total as f64 / grand_total) * 1000.0).round() / 10.0;
            let cache_hit_rate = (tok.cache_hit_rate() * 10.0).round() / 10.0;
            ModelUsageRow {
                display_name: display_model(&raw_model),
                family: model_family(&raw_model).to_string(),
                raw_model,
                requests: tok.requests,
                input: tok.input,
                cache_read: tok.cache_read,
                cache_write: tok.cache_write,
                output: tok.output,
                total,
                share_pct,
                cache_hit_rate,
            }
        })
        .collect();
    models.sort_by_key(|a| std::cmp::Reverse(a.total));

    let by_source = [
        ("antigravity", "Antigravity"),
        ("codex", "Codex"),
        ("claude-code", "Claude Code"),
    ]
    .into_iter()
    .map(|(id, label)| {
        let (total, requests, conversations) =
            source_totals.get(id).copied().unwrap_or((0, 0, 0));
        SourceUsageRow {
            source: id.to_string(),
            label: label.to_string(),
            total,
            requests,
            conversations,
        }
    })
    .collect();

    let offset_secs = now_local.offset().local_minus_utc();
    let sign = if offset_secs >= 0 { '+' } else { '-' };
    let abs = offset_secs.unsigned_abs();
    let tz = format!("UTC{sign}{:02}:{:02}", abs / 3600, (abs % 3600) / 60);

    UsageReport {
        generated_at: Utc::now().timestamp(),
        timezone: tz,
        source_filter: source_filter.to_string(),
        today: UsageSummary::from_tokens(&today_tot),
        last_7d: UsageSummary::from_tokens(&d7_tot),
        last_30d: UsageSummary::from_tokens(&d30_tot),
        all_time: UsageSummary::from_tokens(&all_tot),
        daily: daily_map.into_values().collect(),
        models,
        by_source,
        tracked_conversations,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_antigravity_and_aggregates_report() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("transcript.jsonl");
        let today = Local::now().format("%Y-%m-%d").to_string();
        let iso = format!("{today}T10:00:00+08:00");
        std::fs::write(
            &file,
            format!(
                "{{\"type\":\"PLANNER_RESPONSE\",\"model\":\"gemini-4-neon-xhigh\",\"created_at\":\"{iso}\",\"input_tokens\":1000,\"cache_read_tokens\":3000,\"output_tokens\":200}}\n\
                 {{\"type\":\"GENERIC\",\"step_index\":2}}\n"
            ),
        )
        .unwrap();

        let buckets = parse_antigravity_transcript(&file, 0);
        assert_eq!(buckets.len(), 1);
        assert_eq!(buckets[0].input, 1000);
        assert_eq!(buckets[0].cache_read, 3000);
        assert_eq!(buckets[0].output, 200);

        let mut ledger = LedgerFile::default();
        ledger.entries.insert(
            "antigravity:test-1".to_string(),
            LedgerEntry {
                source: "antigravity".to_string(),
                mtime_secs: 1,
                size: 100,
                buckets,
            },
        );
        let report = build_report(&ledger, "all");
        assert_eq!(report.today.total, 4200);
        assert_eq!(report.today.cache_hit_rate, 75.0);
        assert_eq!(report.models[0].display_name, "Gemini 4 Neon (XHigh)");
    }

    #[test]
    fn extracts_codex_uuid_from_rollout_stem() {
        let stem = "rollout-2026-01-01T12-00-00-11111111-2222-7333-8444-555555555555_aaaaaaaa-bbbb-7ccc-8ddd-eeeeeeeeeeee";
        assert_eq!(
            extract_codex_uuid_from_stem(stem),
            Some("11111111-2222-7333-8444-555555555555")
        );
        // Must not panic on non-ASCII stems >= 36 bytes
        assert_eq!(
            extract_codex_uuid_from_stem("中文文件名测试超长字符串用来验证不会按字节切片崩溃"),
            None
        );
    }

    #[test]
    fn claude_keeps_final_streaming_chunk_per_message_id() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("session.jsonl");
        let today = Local::now().format("%Y-%m-%d").to_string();
        let iso = format!("{today}T10:00:00+08:00");
        std::fs::write(
            &file,
            format!(
                "{{\"type\":\"assistant\",\"timestamp\":\"{iso}\",\"message\":{{\"id\":\"msg_1\",\"model\":\"claude-sonnet-4\",\"usage\":{{\"input_tokens\":100,\"cache_read_input_tokens\":500,\"output_tokens\":1}}}}}}\n\
                 {{\"type\":\"assistant\",\"timestamp\":\"{iso}\",\"message\":{{\"id\":\"msg_1\",\"model\":\"claude-sonnet-4\",\"usage\":{{\"input_tokens\":100,\"cache_read_input_tokens\":500,\"output_tokens\":3459}}}}}}\n"
            ),
        )
        .unwrap();
        let buckets = parse_claude_transcript(&file, 0);
        assert_eq!(buckets.len(), 1);
        assert_eq!(buckets[0].requests, 1);
        assert_eq!(buckets[0].output, 3459);
    }

    #[test]
    fn backfills_pruned_codex_threads_without_clobbering_jsonl() {
        let dir = tempfile::tempdir().unwrap();
        let db_path = dir.path().join("state_5.sqlite");
        let conn = Connection::open(&db_path).unwrap();
        conn.execute_batch(
            "CREATE TABLE threads (id TEXT, tokens_used INTEGER, updated_at INTEGER, model TEXT);
             INSERT INTO threads VALUES ('t-live', 5000, 1798500000, 'gpt-5.3-codex');
             INSERT INTO threads VALUES ('t-pruned', 120000, 1798500000, 'gpt-5.3-codex');
             INSERT INTO threads VALUES ('t-kept-rich', 8000, 1798500000, 'gpt-5.3-codex');",
        )
        .unwrap();
        drop(conn);

        let mut ledger = LedgerFile::default();
        // Rich entry previously captured from a now-deleted `.jsonl` with cache breakdown
        ledger.entries.insert(
            "codex:t-kept-rich".to_string(),
            LedgerEntry {
                source: "codex".to_string(),
                mtime_secs: 1798500000,
                size: 1024,
                buckets: vec![UsageBucket {
                    day: "2026-12-29".to_string(),
                    model: "gpt-5.3-codex".to_string(),
                    requests: 5,
                    input: 1000,
                    cache_read: 6500,
                    cache_write: 0,
                    output: 500,
                }],
            },
        );

        let mut seen = HashSet::new();
        seen.insert("codex:t-live".to_string());

        let dirty = backfill_codex_from_sqlite(&mut ledger, &db_path, &seen);
        assert!(dirty);
        assert!(!ledger.entries.contains_key("codex:t-live"));
        assert_eq!(ledger.entries["codex:t-pruned"].buckets[0].input, 120_000);
        // Rich `.jsonl` breakdown must stay intact (cache_read == 6500)
        assert_eq!(ledger.entries["codex:t-kept-rich"].buckets[0].cache_read, 6500);
        // Re-running must be a no-op
        assert!(!backfill_codex_from_sqlite(&mut ledger, &db_path, &seen));
    }
}
