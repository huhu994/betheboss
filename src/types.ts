export type AgentSource = "antigravity" | "codex" | "claude-code";
export type AgentStatus = "working" | "waiting" | "thinking" | "idle";

export interface SessionTokens {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  requests: number;
}

export interface StepEvent {
  stepIndex: number;
  timestamp: string | null;
  toolName: string;
  summary: string;
  target: string | null;
  done: boolean;
}

export interface SubagentSummary {
  id: string;
  role: string;
  status: AgentStatus;
  action: string;
  stepCount: number;
}

export interface AgentCard {
  id: string;
  rawId: string;
  source: AgentSource;
  sourceLabel: string;
  title: string;
  status: AgentStatus;
  actionText: string;
  workspace: string | null;
  projectName: string;
  model: string | null;
  rawModel: string | null;
  tokens: SessionTokens;
  stepCount: number;
  lastActiveTs: number;
  subagents: SubagentSummary[];
  recentSteps: StepEvent[];
  modifiedFiles: string[];
  inOffice: boolean;
}

export type SceneId = "office" | "ktv" | "playground" | "beach";
export type CastId = "tech" | "rpg" | "cyber";
export type PetId = "gitcat" | "shiba";

export interface BossSettings {
  officeWindowMinutes: number;
  muted: boolean;
  alwaysOnTop: boolean;
  activeScene: SceneId;
  activeCast: CastId;
  activePet: PetId;
  unlockedItems: string[];
  spentPoints: number;
}

export interface BossSnapshot {
  generatedAt: number;
  officeAgents: AgentCard[];
  clockedOutToday: AgentCard[];
  busyCount: number;
  waitingCount: number;
  idleCount: number;
  allTimeTokens: number;
  earnedPoints: number;
  availablePoints: number;
  settings: BossSettings;
}

export interface UsageSummary {
  requests: number;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  total: number;
  cacheHitRate: number;
}

export interface DailyUsagePoint {
  day: string;
  total: number;
  input: number;
  cacheRead: number;
  output: number;
  requests: number;
  antigravity: number;
  codex: number;
  claudeCode: number;
}

export interface ModelUsageRow {
  rawModel: string;
  displayName: string;
  family: string;
  requests: number;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  total: number;
  sharePct: number;
  cacheHitRate: number;
}

export interface SourceUsageRow {
  source: string;
  label: string;
  total: number;
  requests: number;
  conversations: number;
}

export interface UsageReport {
  generatedAt: number;
  timezone: string;
  sourceFilter: string;
  today: UsageSummary;
  last7d: UsageSummary;
  last30d: UsageSummary;
  allTime: UsageSummary;
  daily: DailyUsagePoint[];
  models: ModelUsageRow[];
  bySource: SourceUsageRow[];
  trackedConversations: number;
}

export interface JumpResult {
  ok: boolean;
  message: string;
  appName: string | null;
}
