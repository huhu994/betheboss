pub mod antigravity;
pub mod claude;
pub mod codex;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::UNIX_EPOCH;

use chrono::{Local, TimeZone};

use crate::model::{
    AgentCard, AgentStatus, BossSettings, BossSnapshot, TOKENS_PER_POINT,
};
use crate::usage::TokenSnapshot;

pub type TailCache<T> = OnceLock<Mutex<HashMap<PathBuf, (u128, u64, T)>>>;

/// Reuse previously parsed JSONL tail results whenever `(mtime_ns, len)` is unchanged.
/// Avoids re-reading & JSON-parsing hundreds of KB per idle session on every 2s poll.
pub fn cached_tail<T: Clone + Default>(
    cache: &TailCache<T>,
    path: &Path,
    parse: impl FnOnce(&Path) -> T,
) -> T {
    let Ok(meta) = std::fs::metadata(path) else {
        return T::default();
    };
    let len = meta.len();
    let mtime_ns = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0);

    let mutex = cache.get_or_init(|| Mutex::new(HashMap::new()));
    {
        let guard = mutex.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((cached_mtime, cached_len, val)) = guard.get(path) {
            if *cached_mtime == mtime_ns && *cached_len == len {
                return val.clone();
            }
        }
    }

    let parsed = parse(path);
    let mut guard = mutex.lock().unwrap_or_else(|e| e.into_inner());
    if guard.len() >= 160 {
        guard.clear();
    }
    guard.insert(path.to_path_buf(), (mtime_ns, len, parsed.clone()));
    parsed
}

pub fn start_of_local_today_ts() -> i64 {
    let now = Local::now();
    let naive = now
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .expect("00:00:00 is always valid");
    Local
        .from_local_datetime(&naive)
        .earliest()
        .map(|dt| dt.timestamp())
        .unwrap_or_else(|| now.timestamp() - 86_400)
}

pub fn collect_snapshot(
    settings: &BossSettings,
    tokens: &TokenSnapshot,
) -> BossSnapshot {
    let token_cache = &tokens.by_session;
    let now_ts = chrono::Utc::now().timestamp();
    let today_start_ts = start_of_local_today_ts();
    let window_secs = (settings.office_window_minutes as i64) * 60;

    let mut all: Vec<AgentCard> = Vec::new();
    all.extend(antigravity::collect(
        now_ts,
        today_start_ts,
        window_secs,
        token_cache,
    ));
    all.extend(codex::collect(
        now_ts,
        today_start_ts,
        window_secs,
        token_cache,
    ));
    all.extend(claude::collect(
        now_ts,
        today_start_ts,
        window_secs,
        token_cache,
    ));

    // Primary sort: Waiting -> Working -> Thinking -> Idle, then most recent first.
    all.sort_by(|a, b| {
        a.status
            .sort_rank()
            .cmp(&b.status.sort_rank())
            .then_with(|| b.last_active_ts.cmp(&a.last_active_ts))
    });

    let mut office_agents = Vec::new();
    let mut clocked_out_today = Vec::new();

    for card in all {
        if card.in_office {
            office_agents.push(card);
        } else {
            clocked_out_today.push(card);
        }
    }

    // Keep the 2D office spacious (up to 16 active desks); overflow oldest idle into clocked-out.
    const MAX_OFFICE_DESKS: usize = 16;
    if office_agents.len() > MAX_OFFICE_DESKS {
        let overflow = office_agents.split_off(MAX_OFFICE_DESKS);
        for mut card in overflow {
            card.in_office = false;
            clocked_out_today.push(card);
        }
        clocked_out_today.sort_by(|a, b| b.last_active_ts.cmp(&a.last_active_ts));
    }

    let waiting_count = office_agents
        .iter()
        .filter(|a| a.status == AgentStatus::Waiting)
        .count();
    let busy_count = office_agents
        .iter()
        .filter(|a| matches!(a.status, AgentStatus::Working | AgentStatus::Thinking))
        .count();
    let idle_count = office_agents
        .iter()
        .filter(|a| a.status == AgentStatus::Idle)
        .count();

    let all_time_tokens = tokens.all_time_tokens;
    let earned_points = all_time_tokens / TOKENS_PER_POINT;
    let available_points = earned_points.saturating_sub(settings.spent_points);

    BossSnapshot {
        generated_at: now_ts,
        office_agents,
        clocked_out_today,
        busy_count,
        waiting_count,
        idle_count,
        all_time_tokens,
        earned_points,
        available_points,
        settings: settings.clone(),
    }
}
