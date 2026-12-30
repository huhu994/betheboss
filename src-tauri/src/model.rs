use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentSource {
    Antigravity,
    Codex,
    ClaudeCode,
}

impl AgentSource {
    pub fn label(&self) -> &'static str {
        match self {
            Self::Antigravity => "Antigravity",
            Self::Codex => "Codex",
            Self::ClaudeCode => "Claude Code",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentStatus {
    Working,
    Waiting,
    Thinking,
    Idle,
}

impl AgentStatus {
    pub fn sort_rank(&self) -> u8 {
        match self {
            Self::Waiting => 0,
            Self::Working => 1,
            Self::Thinking => 2,
            Self::Idle => 3,
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionTokens {
    pub input: u64,
    pub cache_read: u64,
    pub cache_write: u64,
    pub output: u64,
    pub requests: u64,
}

impl SessionTokens {
    pub fn total(&self) -> u64 {
        self.input + self.cache_read + self.cache_write + self.output
    }

    pub fn cache_hit_rate(&self) -> f64 {
        let denom = self.input + self.cache_read + self.cache_write;
        if denom == 0 {
            0.0
        } else {
            (self.cache_read as f64 / denom as f64) * 100.0
        }
    }

    pub fn add(&mut self, other: &Self) {
        self.input += other.input;
        self.cache_read += other.cache_read;
        self.cache_write += other.cache_write;
        self.output += other.output;
        self.requests += other.requests;
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StepEvent {
    pub step_index: i64,
    pub timestamp: Option<String>,
    pub tool_name: String,
    pub summary: String,
    pub target: Option<String>,
    pub done: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubagentSummary {
    pub id: String,
    pub role: String,
    pub status: AgentStatus,
    pub action: String,
    pub step_count: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentCard {
    pub id: String,
    pub raw_id: String,
    pub source: AgentSource,
    pub source_label: String,
    pub title: String,
    pub status: AgentStatus,
    pub action_text: String,
    pub workspace: Option<String>,
    pub project_name: String,
    pub model: Option<String>,
    pub raw_model: Option<String>,
    pub tokens: SessionTokens,
    pub step_count: i64,
    pub last_active_ts: i64,
    pub subagents: Vec<SubagentSummary>,
    pub recent_steps: Vec<StepEvent>,
    pub modified_files: Vec<String>,
    pub in_office: bool,
}

pub const TOKENS_PER_POINT: u64 = 1_000_000;

pub const DEFAULT_UNLOCKED_ITEMS: &[&str] = &["scene:office", "cast:tech", "pet:gitcat"];

pub fn shop_item_cost(item_id: &str) -> Option<u64> {
    match item_id {
        "scene:office" => Some(0),
        "scene:ktv" => Some(2_500),
        "scene:playground" => Some(4_500),
        "scene:beach" => Some(12_000),
        "cast:tech" => Some(0),
        "cast:rpg" => Some(3_500),
        "cast:cyber" => Some(8_000),
        "pet:gitcat" => Some(0),
        "pet:shiba" => Some(1_200),
        _ => None,
    }
}

fn default_office_window() -> u64 {
    30
}

fn default_active_scene() -> String {
    "office".to_string()
}

fn default_active_cast() -> String {
    "tech".to_string()
}

fn default_active_pet() -> String {
    "gitcat".to_string()
}

fn default_unlocked_items() -> Vec<String> {
    DEFAULT_UNLOCKED_ITEMS
        .iter()
        .map(|s| (*s).to_string())
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BossSettings {
    /// Minutes after which an idle agent clocks out of the office (0 = keep all today).
    #[serde(default = "default_office_window")]
    pub office_window_minutes: u64,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub always_on_top: bool,
    #[serde(default = "default_active_scene")]
    pub active_scene: String,
    #[serde(default = "default_active_cast")]
    pub active_cast: String,
    #[serde(default = "default_active_pet")]
    pub active_pet: String,
    #[serde(default = "default_unlocked_items")]
    pub unlocked_items: Vec<String>,
    #[serde(default)]
    pub spent_points: u64,
}

impl Default for BossSettings {
    fn default() -> Self {
        Self {
            office_window_minutes: default_office_window(),
            muted: false,
            always_on_top: false,
            active_scene: default_active_scene(),
            active_cast: default_active_cast(),
            active_pet: default_active_pet(),
            unlocked_items: default_unlocked_items(),
            spent_points: 0,
        }
    }
}

impl BossSettings {
    /// Ensure default free items are always unlocked, deduplicate unlocks, and keep active picks valid.
    pub fn normalize(&mut self) {
        let mut seen = std::collections::HashSet::new();
        let mut clean = Vec::new();
        for &def in DEFAULT_UNLOCKED_ITEMS {
            if seen.insert(def.to_string()) {
                clean.push(def.to_string());
            }
        }
        for item in self.unlocked_items.drain(..) {
            if shop_item_cost(&item).is_some() && seen.insert(item.clone()) {
                clean.push(item);
            }
        }
        self.unlocked_items = clean;

        if !self.is_unlocked(&format!("scene:{}", self.active_scene)) {
            self.active_scene = default_active_scene();
        }
        if !self.is_unlocked(&format!("cast:{}", self.active_cast)) {
            self.active_cast = default_active_cast();
        }
        if !self.is_unlocked(&format!("pet:{}", self.active_pet)) {
            self.active_pet = default_active_pet();
        }
    }

    pub fn is_unlocked(&self, item_id: &str) -> bool {
        self.unlocked_items.iter().any(|x| x == item_id)
    }

    pub fn equip_item(&mut self, item_id: &str) {
        if !self.is_unlocked(item_id) {
            return;
        }
        if let Some(id) = item_id.strip_prefix("scene:") {
            self.active_scene = id.to_string();
        } else if let Some(id) = item_id.strip_prefix("cast:") {
            self.active_cast = id.to_string();
        } else if let Some(id) = item_id.strip_prefix("pet:") {
            self.active_pet = id.to_string();
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BossSnapshot {
    pub generated_at: i64,
    pub office_agents: Vec<AgentCard>,
    pub clocked_out_today: Vec<AgentCard>,
    pub busy_count: usize,
    pub waiting_count: usize,
    pub idle_count: usize,
    pub all_time_tokens: u64,
    pub earned_points: u64,
    pub available_points: u64,
    pub settings: BossSettings,
}

impl BossSnapshot {
    /// True when everything meaningful to the UI is identical (ignoring wall-clock `generated_at`).
    pub fn content_eq(&self, other: &Self) -> bool {
        self.all_time_tokens == other.all_time_tokens
            && self.earned_points == other.earned_points
            && self.available_points == other.available_points
            && self.busy_count == other.busy_count
            && self.waiting_count == other.waiting_count
            && self.idle_count == other.idle_count
            && self.settings == other.settings
            && self.office_agents == other.office_agents
            && self.clocked_out_today == other.clocked_out_today
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageSummary {
    pub requests: u64,
    pub input: u64,
    pub cache_read: u64,
    pub cache_write: u64,
    pub output: u64,
    pub total: u64,
    pub cache_hit_rate: f64,
}

impl UsageSummary {
    pub fn from_tokens(t: &SessionTokens) -> Self {
        Self {
            requests: t.requests,
            input: t.input,
            cache_read: t.cache_read,
            cache_write: t.cache_write,
            output: t.output,
            total: t.total(),
            cache_hit_rate: (t.cache_hit_rate() * 10.0).round() / 10.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyUsagePoint {
    pub day: String,
    pub total: u64,
    pub input: u64,
    pub cache_read: u64,
    pub output: u64,
    pub requests: u64,
    pub antigravity: u64,
    pub codex: u64,
    pub claude_code: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelUsageRow {
    pub raw_model: String,
    pub display_name: String,
    pub family: String,
    pub requests: u64,
    pub input: u64,
    pub cache_read: u64,
    pub cache_write: u64,
    pub output: u64,
    pub total: u64,
    pub share_pct: f64,
    pub cache_hit_rate: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceUsageRow {
    pub source: String,
    pub label: String,
    pub total: u64,
    pub requests: u64,
    pub conversations: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UsageReport {
    pub generated_at: i64,
    pub timezone: String,
    pub source_filter: String,
    pub today: UsageSummary,
    pub last_7d: UsageSummary,
    pub last_30d: UsageSummary,
    pub all_time: UsageSummary,
    pub daily: Vec<DailyUsagePoint>,
    pub models: Vec<ModelUsageRow>,
    pub by_source: Vec<SourceUsageRow>,
    pub tracked_conversations: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JumpResult {
    pub ok: bool,
    pub message: String,
    pub app_name: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_settings_json_deserializes_with_free_defaults() {
        let legacy = r#"{"officeWindowMinutes":60,"muted":true,"alwaysOnTop":false}"#;
        let mut s: BossSettings = serde_json::from_str(legacy).unwrap();
        s.normalize();
        assert_eq!(s.office_window_minutes, 60);
        assert!(s.muted);
        assert_eq!(s.active_scene, "office");
        assert_eq!(s.active_cast, "tech");
        assert_eq!(s.active_pet, "gitcat");
        assert!(s.is_unlocked("scene:office"));
        assert!(s.is_unlocked("cast:tech"));
        assert!(s.is_unlocked("pet:gitcat"));
        assert_eq!(s.spent_points, 0);
    }

    #[test]
    fn normalize_rejects_locked_active_and_unknown_items() {
        let mut s = BossSettings {
            active_scene: "beach".to_string(),
            active_cast: "cyber".to_string(),
            active_pet: "shiba".to_string(),
            unlocked_items: vec!["scene:ktv".to_string(), "bogus:item".to_string(), "scene:ktv".to_string()],
            ..Default::default()
        };
        s.normalize();
        assert_eq!(s.active_scene, "office");
        assert_eq!(s.active_cast, "tech");
        assert_eq!(s.active_pet, "gitcat");
        assert!(s.is_unlocked("scene:ktv"));
        assert!(!s.is_unlocked("bogus:item"));
        assert_eq!(s.unlocked_items.iter().filter(|x| x.as_str() == "scene:ktv").count(), 1);
    }

    #[test]
    fn equip_unlocked_items_updates_active_fields() {
        let mut s = BossSettings::default();
        s.unlocked_items.push("scene:ktv".to_string());
        s.unlocked_items.push("pet:shiba".to_string());
        s.equip_item("scene:ktv");
        s.equip_item("pet:shiba");
        s.equip_item("cast:rpg"); // still locked -> ignored
        assert_eq!(s.active_scene, "ktv");
        assert_eq!(s.active_pet, "shiba");
        assert_eq!(s.active_cast, "tech");
        assert_eq!(shop_item_cost("scene:ktv"), Some(2_500));
        assert_eq!(shop_item_cost("scene:playground"), Some(4_500));
        assert_eq!(shop_item_cost("scene:beach"), Some(12_000));
        assert_eq!(shop_item_cost("cast:rpg"), Some(3_500));
        assert_eq!(shop_item_cost("cast:cyber"), Some(8_000));
        assert_eq!(shop_item_cost("pet:shiba"), Some(1_200));
        assert_eq!(shop_item_cost("unknown:x"), None);
    }
}
