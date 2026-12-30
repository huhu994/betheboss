mod jump;
mod model;
mod sources;
mod translate;
mod usage;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_notification::NotificationExt;

use crate::model::{
    AgentSource, AgentStatus, BossSettings, BossSnapshot, JumpResult, TOKENS_PER_POINT,
    UsageReport, shop_item_cost,
};
use crate::usage::{
    LedgerFile, TokenSnapshot, build_report, build_token_snapshot, default_ledger_path,
    load_ledger, refresh_ledger,
};

const TRAY_ID: &str = "betheboss-tray";
const LIVE_POLL_INTERVAL_SECS: u64 = 5;
const LONG_TASK_NOTIFY_SECS: u64 = 25;
const IDLE_HEARTBEAT_SECS: u64 = 30;

struct AppState {
    settings: Mutex<BossSettings>,
    ledger: Mutex<LedgerFile>,
    token_cache: Mutex<Arc<TokenSnapshot>>,
    last_snapshot: Mutex<Option<BossSnapshot>>,
    /// Serializes incremental ledger scans so manual & periodic refreshes never race on disk or state.
    refresh_lock: Mutex<()>,
}

fn lock_unpoisoned<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn settings_path() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".config")
        .join("betheboss")
        .join("settings.json")
}

fn load_settings() -> BossSettings {
    let mut s: BossSettings = std::fs::read_to_string(settings_path())
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    s.normalize();
    s
}

static SETTINGS_SAVE_SEQ: AtomicU64 = AtomicU64::new(0);

fn save_settings(settings: &BossSettings) {
    let path = settings_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(settings) {
        let seq = SETTINGS_SAVE_SEQ.fetch_add(1, Ordering::Relaxed);
        let tmp = path.with_extension(format!("json.{seq}.tmp"));
        if std::fs::write(&tmp, &json).is_ok() {
            if std::fs::rename(&tmp, &path).is_err() {
                let _ = std::fs::remove_file(&tmp);
                let _ = std::fs::write(&path, &json);
            }
        } else {
            let _ = std::fs::write(&path, &json);
        }
    }
}

fn format_tray_title(busy: usize, waiting: usize) -> String {
    match (busy, waiting) {
        (0, 0) => String::new(),
        (b, 0) => format!("⚡{b}"),
        (0, w) => format!("✋{w}"),
        (b, w) => format!("⚡{b} ✋{w}"),
    }
}

fn update_tray_title(app: &AppHandle, snapshot: &BossSnapshot) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let title = format_tray_title(snapshot.busy_count, snapshot.waiting_count);
        let _ = tray.set_title(Some(title));
    }
}

fn emit_cached_snapshot(app: &AppHandle, state: &AppState) {
    if let Some(snap) = lock_unpoisoned(&state.last_snapshot).clone() {
        let _ = app.emit("boss://snapshot", &snap);
    }
}

fn toggle_main_window(app: &AppHandle, state: &AppState) {
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);
        if visible && focused {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
            emit_cached_snapshot(app, state);
        }
    }
}

fn show_main_window(app: &AppHandle, state: &AppState) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        emit_cached_snapshot(app, state);
    }
}

/// Runs an incremental ledger scan; returns `(dirty, snapshot_of_ledger)`.
/// Avoids cloning the full 1,300+ entry ledger twice or rebuilding token maps when nothing changed.
fn run_serialized_ledger_refresh(state: &AppState) -> (bool, LedgerFile) {
    let _guard = lock_unpoisoned(&state.refresh_lock);
    let mut working = lock_unpoisoned(&state.ledger).clone();
    let dirty = refresh_ledger(&mut working, &default_ledger_path());
    if dirty {
        let snap = Arc::new(build_token_snapshot(&working));
        *lock_unpoisoned(&state.token_cache) = snap;
        *lock_unpoisoned(&state.ledger) = working.clone();
    }
    (dirty, working)
}

#[tauri::command]
async fn get_snapshot(state: State<'_, Arc<AppState>>) -> Result<BossSnapshot, String> {
    if let Some(cached) = lock_unpoisoned(&state.last_snapshot).clone() {
        return Ok(cached);
    }
    let st = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || {
        let settings = lock_unpoisoned(&st.settings).clone();
        let tokens = Arc::clone(&lock_unpoisoned(&st.token_cache));
        let snap = sources::collect_snapshot(&settings, &tokens);
        *lock_unpoisoned(&st.last_snapshot) = Some(snap.clone());
        snap
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_usage(state: State<'_, Arc<AppState>>, source_filter: Option<String>) -> UsageReport {
    let filter = source_filter.unwrap_or_else(|| "all".to_string());
    let ledger = lock_unpoisoned(&state.ledger);
    build_report(&ledger, &filter)
}

#[tauri::command]
async fn refresh_usage(
    state: State<'_, Arc<AppState>>,
    source_filter: Option<String>,
) -> Result<UsageReport, String> {
    let st = Arc::clone(state.inner());
    let filter = source_filter.unwrap_or_else(|| "all".to_string());
    tauri::async_runtime::spawn_blocking(move || {
        let (_dirty, ledger) = run_serialized_ledger_refresh(&st);
        build_report(&ledger, &filter)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn update_settings(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    settings: BossSettings,
) -> Result<BossSnapshot, String> {
    let merged = {
        let mut guard = lock_unpoisoned(&state.settings);
        // Server owns unlock ledger & spent_points so stale frontend payloads cannot overwrite purchases.
        let mut next = settings;
        next.unlocked_items = guard.unlocked_items.clone();
        next.spent_points = guard.spent_points;
        next.normalize();
        *guard = next.clone();
        next
    };

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(merged.always_on_top);
    }
    let st = Arc::clone(state.inner());
    let app_bg = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        save_settings(&merged);
        let tokens = Arc::clone(&lock_unpoisoned(&st.token_cache));
        let snap = sources::collect_snapshot(&merged, &tokens);
        *lock_unpoisoned(&st.last_snapshot) = Some(snap.clone());
        update_tray_title(&app_bg, &snap);
        let _ = app_bg.emit("boss://snapshot", &snap);
        snap
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn unlock_shop_item(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    item_id: String,
    equip: Option<bool>,
) -> Result<BossSnapshot, String> {
    let Some(cost) = shop_item_cost(&item_id) else {
        return Err(format!("未知的图鉴商品：{item_id}"));
    };
    let should_equip = equip.unwrap_or(true);

    let all_time_tokens = lock_unpoisoned(&state.token_cache).all_time_tokens;
    let earned_points = all_time_tokens / TOKENS_PER_POINT;

    let updated = {
        let mut guard = lock_unpoisoned(&state.settings);
        guard.normalize();
        if !guard.is_unlocked(&item_id) {
            let available = earned_points.saturating_sub(guard.spent_points);
            if available < cost {
                return Err(format!(
                    "Token 值不足：还需要 {} 点（当前可用 {} 点）",
                    cost - available,
                    available
                ));
            }
            guard.spent_points = guard.spent_points.saturating_add(cost);
            guard.unlocked_items.push(item_id.clone());
            guard.normalize();
        }
        if should_equip {
            guard.equip_item(&item_id);
        }
        guard.clone()
    };

    let st = Arc::clone(state.inner());
    let app_bg = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        save_settings(&updated);
        let tokens = Arc::clone(&lock_unpoisoned(&st.token_cache));
        let snap = sources::collect_snapshot(&updated, &tokens);
        *lock_unpoisoned(&st.last_snapshot) = Some(snap.clone());
        update_tray_title(&app_bg, &snap);
        let _ = app_bg.emit("boss://snapshot", &snap);
        snap
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn jump_to_agent(source: AgentSource, workspace: Option<String>) -> Result<JumpResult, String> {
    tauri::async_runtime::spawn_blocking(move || jump::jump_to_agent(source, workspace.as_deref()))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn copy_text(text: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || jump::copy_text(&text))
        .await
        .map_err(|e| e.to_string())
}

fn send_boss_notification(app: &AppHandle, title: &str, body: &str) {
    let _ = app.notification().builder().title(title).body(body).show();
}

fn spawn_monitor_loops(app: AppHandle, state: Arc<AppState>) {
    // 1. Live office watcher loop (every 5 seconds)
    let app_live = app.clone();
    let state_live = Arc::clone(&state);
    tauri::async_runtime::spawn(async move {
        let mut prev_status: HashMap<String, AgentStatus> = HashMap::new();
        let mut busy_since: HashMap<String, Instant> = HashMap::new();
        let mut first_pass = true;
        let mut last_emitted_at: Option<Instant> = None;

        loop {
            let settings = lock_unpoisoned(&state_live.settings).clone();
            let tokens = Arc::clone(&lock_unpoisoned(&state_live.token_cache));

            let snap = tauri::async_runtime::spawn_blocking(move || {
                sources::collect_snapshot(&settings, &tokens)
            })
            .await;

            if let Ok(snap) = snap {
                let mut seen_ids: HashSet<String> = HashSet::new();
                let all_agents = snap
                    .office_agents
                    .iter()
                    .chain(snap.clocked_out_today.iter());

                if !first_pass {
                    let muted = snap.settings.muted;
                    for agent in all_agents {
                        seen_ids.insert(agent.id.clone());
                        let old = prev_status.get(&agent.id).copied();
                        match agent.status {
                            AgentStatus::Waiting => {
                                busy_since.remove(&agent.id);
                                if old != Some(AgentStatus::Waiting) && !muted {
                                    send_boss_notification(
                                        &app_live,
                                        &format!("✋ {} 等老板确认", agent.title),
                                        &format!("{} · {}", agent.source_label, agent.action_text),
                                    );
                                }
                            }
                            AgentStatus::Working | AgentStatus::Thinking => {
                                busy_since
                                    .entry(agent.id.clone())
                                    .or_insert_with(Instant::now);
                            }
                            AgentStatus::Idle => {
                                let ran_long = busy_since.remove(&agent.id).is_some_and(|t| {
                                    t.elapsed() >= Duration::from_secs(LONG_TASK_NOTIFY_SECS)
                                });
                                if matches!(old, Some(AgentStatus::Working | AgentStatus::Thinking))
                                    && ran_long
                                    && !muted
                                {
                                    send_boss_notification(
                                        &app_live,
                                        &format!("✅ {} 任务完成", agent.title),
                                        &format!("{} · {}", agent.source_label, agent.action_text),
                                    );
                                }
                            }
                        }
                        prev_status.insert(agent.id.clone(), agent.status);
                    }
                    // Prune departed conversations so maps stay bounded.
                    prev_status.retain(|id, _| seen_ids.contains(id));
                    busy_since.retain(|id, _| seen_ids.contains(id));
                } else {
                    for agent in all_agents {
                        prev_status.insert(agent.id.clone(), agent.status);
                        if matches!(agent.status, AgentStatus::Working | AgentStatus::Thinking) {
                            busy_since.insert(agent.id.clone(), Instant::now());
                        }
                    }
                    first_pass = false;
                }

                update_tray_title(&app_live, &snap);
                let content_changed = {
                    let mut guard = lock_unpoisoned(&state_live.last_snapshot);
                    let changed = guard
                        .as_ref()
                        .is_none_or(|prev| !prev.content_eq(&snap));
                    *guard = Some(snap.clone());
                    changed
                };
                let win_visible = app_live
                    .get_webview_window("main")
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);
                let heartbeat_due = last_emitted_at
                    .is_none_or(|t| t.elapsed() >= Duration::from_secs(IDLE_HEARTBEAT_SECS));
                if win_visible && (content_changed || heartbeat_due) {
                    let _ = app_live.emit("boss://snapshot", &snap);
                    last_emitted_at = Some(Instant::now());
                }
            }

            tokio::time::sleep(Duration::from_secs(LIVE_POLL_INTERVAL_SECS)).await;
        }
    });

    // 2. Background serialized incremental usage ledger refresh (startup + every 45s)
    let app_usage = app;
    let state_usage = state;
    tauri::async_runtime::spawn(async move {
        let mut first_usage_pass = true;
        loop {
            let st = Arc::clone(&state_usage);
            let res = tauri::async_runtime::spawn_blocking(move || {
                let (dirty, _) = run_serialized_ledger_refresh(&st);
                dirty
            })
            .await;
            if let Ok(dirty) = res
                && (dirty || first_usage_pass)
            {
                let _ = app_usage.emit("boss://usage-updated", ());
                first_usage_pass = false;
            }
            tokio::time::sleep(Duration::from_secs(45)).await;
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_settings = load_settings();
    let initial_ledger = load_ledger(&default_ledger_path());
    let initial_cache = Arc::new(build_token_snapshot(&initial_ledger));

    let shared_state = Arc::new(AppState {
        settings: Mutex::new(initial_settings.clone()),
        ledger: Mutex::new(initial_ledger),
        token_cache: Mutex::new(initial_cache),
        last_snapshot: Mutex::new(None),
        refresh_lock: Mutex::new(()),
    });

    let state_for_setup = Arc::clone(&shared_state);
    let state_for_reopen = Arc::clone(&shared_state);

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(shared_state)
        .setup(move |app| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_always_on_top(initial_settings.always_on_top);
            }

            let toggle_item =
                MenuItem::with_id(app, "toggle", "显示 / 隐藏办公室", true, None::<&str>)?;
            let pin_item = MenuItem::with_id(app, "pin", "切换窗口置顶", true, None::<&str>)?;
            let mute_item = MenuItem::with_id(app, "mute", "静音 / 开启通知", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出 BeTheBoss", true, None::<&str>)?;
            let menu =
                Menu::with_items(app, &[&toggle_item, &pin_item, &mute_item, &sep, &quit_item])?;

            let tray_bytes = include_bytes!("../icons/tray.png");
            let tray_img = Image::from_bytes(tray_bytes)?;

            let state_tray = Arc::clone(&state_for_setup);
            let state_menu = Arc::clone(&state_for_setup);
            TrayIconBuilder::with_id(TRAY_ID)
                .icon_templated(tray_img)
                .tooltip("BeTheBoss — AI 团队指挥台")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(move |tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle(), &state_tray);
                    }
                })
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "toggle" => toggle_main_window(app, &state_menu),
                    "pin" | "mute" => {
                        let is_pin = event.id.as_ref() == "pin";
                        let updated = {
                            let mut guard = lock_unpoisoned(&state_menu.settings);
                            if is_pin {
                                guard.always_on_top = !guard.always_on_top;
                            } else {
                                guard.muted = !guard.muted;
                            }
                            guard.clone()
                        };
                        if is_pin
                            && let Some(win) = app.get_webview_window("main")
                        {
                            let _ = win.set_always_on_top(updated.always_on_top);
                        }
                        let st = Arc::clone(&state_menu);
                        let app_bg = app.clone();
                        tauri::async_runtime::spawn_blocking(move || {
                            save_settings(&updated);
                            let tokens = Arc::clone(&lock_unpoisoned(&st.token_cache));
                            let snap = sources::collect_snapshot(&updated, &tokens);
                            *lock_unpoisoned(&st.last_snapshot) = Some(snap.clone());
                            update_tray_title(&app_bg, &snap);
                            let _ = app_bg.emit("boss://snapshot", &snap);
                        });
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            spawn_monitor_loops(app.handle().clone(), Arc::clone(&state_for_setup));
            Ok(())
        })
        .on_window_event(|window, event| {
            // Clicking red X hides to menu bar instead of killing the tray monitor; Cmd+Q quits.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            get_usage,
            refresh_usage,
            update_settings,
            unlock_shop_item,
            jump_to_agent,
            copy_text,
        ])
        .build(tauri::generate_context!())
        .expect("error while building BeTheBoss")
        .run(move |app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show_main_window(app, &state_for_reopen);
            }
        });
}
