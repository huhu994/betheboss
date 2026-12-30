import { memo, useState } from "react";
import { Grid2x2, History, Map as MapIcon, Pause, Play, Users } from "lucide-react";
import type { AgentCard, AgentSource, CastId, PetId, SceneId } from "../types";
import { formatRelativeTime, formatTokens, totalSessionTokens } from "../format";
import { getCastMeta, getSceneMeta } from "../office/catalog";
import { AgentCharacter, OfficeCat } from "./AgentCharacter";
import { LiveOfficeFloor } from "./LiveOfficeFloor";

interface OfficeViewProps {
  officeAgents: AgentCard[];
  clockedOutToday: AgentCard[];
  generatedAt: number;
  selectedId: string | null;
  sceneId: SceneId;
  castId: CastId;
  petId: PetId;
  dark: boolean;
  visible: boolean;
  onSelect: (agent: AgentCard) => void;
  onClearSelection: () => void;
  motionEnabled: boolean;
  onToggleMotion: () => void;
  onPetCat?: () => void;
}

type SourceFilter = "all" | AgentSource;
type ViewMode = "pixel" | "cards" | "clocked-out";

export const OfficeView = memo(function OfficeView({
  officeAgents,
  clockedOutToday,
  generatedAt,
  selectedId,
  sceneId,
  castId,
  petId,
  dark,
  visible,
  onSelect,
  onClearSelection,
  motionEnabled,
  onToggleMotion,
  onPetCat,
}: OfficeViewProps) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("pixel");

  const sceneMeta = getSceneMeta(sceneId);
  const castMeta = getCastMeta(castId);

  const visibleOffice =
    sourceFilter === "all"
      ? officeAgents
      : officeAgents.filter((a) => a.source === sourceFilter);

  const visibleClockedOut =
    sourceFilter === "all"
      ? clockedOutToday
      : clockedOutToday.filter((a) => a.source === sourceFilter);

  return (
    <div className={`office-scroll scroller ${motionEnabled ? "motion-on" : ""}`}>
      <section className="office-stage" aria-label="2D AI 团队办公室">
        <div className="office-header">
          <div className="office-title-group">
            <OfficeCat petId={petId} />
            <div>
              <h2 className="office-heading">{sceneMeta.name}</h2>
              <span className="office-sub">
                {viewMode === "clocked-out"
                  ? `今日已下班 ${visibleClockedOut.length} 个会话 · 点击任意会话在右侧复盘进度或跳回原窗口`
                  : `${castMeta.name} · 共 ${visibleOffice.length} 个在岗员工 · 点击任意小人查看进度或跳回原窗口`}
              </span>
            </div>
          </div>

          <div className="office-decor">
            <div className="source-filter-pills" role="group" aria-label="按 Agent 来源筛选">
              {(
                [
                  ["all", "全部"],
                  ["antigravity", "Antigravity"],
                  ["codex", "Codex"],
                  ["claude-code", "Claude"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="filter-pill"
                  aria-pressed={sourceFilter === id}
                  onClick={() => setSourceFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="source-filter-pills" role="group" aria-label="切换场景视图">
              <button
                type="button"
                className="filter-pill"
                aria-pressed={viewMode === "pixel"}
                onClick={() => setViewMode("pixel")}
                title="像素风 2D 活场景"
              >
                <MapIcon size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                像素场景
              </button>
              <button
                type="button"
                className="filter-pill"
                aria-pressed={viewMode === "cards"}
                onClick={() => setViewMode("cards")}
                title="紧凑工位卡片列表"
              >
                <Grid2x2 size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                卡片
              </button>
              <button
                type="button"
                className="filter-pill"
                aria-pressed={viewMode === "clocked-out"}
                onClick={() => setViewMode("clocked-out")}
                title="查看今日已下班的历史会话并复盘"
              >
                <History size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                已下班
                {visibleClockedOut.length > 0 && (
                  <span className="filter-pill-count">{visibleClockedOut.length}</span>
                )}
              </button>
            </div>

            <button
              type="button"
              className="icon-btn"
              aria-pressed={!motionEnabled}
              onClick={onToggleMotion}
              title={motionEnabled ? "暂停场景动画" : "播放场景动画"}
            >
              {motionEnabled ? <Pause size={14} /> : <Play size={14} />}
              <span>{motionEnabled ? "暂停动画" : "播放动画"}</span>
            </button>
          </div>
        </div>

        {viewMode === "pixel" ? (
          <LiveOfficeFloor
            agents={visibleOffice}
            selectedId={selectedId}
            sceneId={sceneId}
            castId={castId}
            petId={petId}
            dark={dark}
            motionEnabled={motionEnabled}
            visible={visible}
            onSelect={onSelect}
            onClearSelection={onClearSelection}
            onPetCat={onPetCat}
          />
        ) : viewMode === "clocked-out" ? (
          visibleClockedOut.length === 0 ? (
            <div className="empty-office">
              <OfficeCat petId={petId} />
              <h3>今天还没有已下班的员工</h3>
              <p>
                超过右上角时间窗口未再活动的今日会话会自动归入这里方便复盘；
                如果当前选择了「今日全部」，所有今日会话都会留在在岗场景里。
              </p>
            </div>
          ) : (
            <div className="clocked-out-grid" aria-label="今日已下班会话列表">
              {visibleClockedOut.map((agent) => {
                const totalTok = totalSessionTokens(agent.tokens);
                const isSelected = selectedId === agent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    className={`clocked-item ${isSelected ? "selected" : ""}`}
                    onClick={() => onSelect(agent)}
                  >
                    <div className="clocked-item-top">
                      <span className="clocked-item-title" title={agent.title}>
                        {agent.title}
                      </span>
                      <span className={`source-badge ${agent.source}`}>
                        {agent.source === "antigravity"
                          ? "AGY"
                          : agent.source === "codex"
                            ? "Codex"
                            : "Claude"}
                      </span>
                    </div>
                    <div className="clocked-item-action" title={agent.actionText}>
                      {agent.actionText}
                    </div>
                    <div className="clocked-item-sub">
                      <span className="project-tag" title={agent.workspace ?? agent.projectName}>
                        {agent.projectName}
                      </span>
                      <span className="pod-tokens">
                        {totalTok > 0 ? `${formatTokens(totalTok)} · ` : ""}
                        {formatRelativeTime(agent.lastActiveTs, generatedAt)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : visibleOffice.length === 0 ? (
          <div className="empty-office">
            <OfficeCat petId={petId} />
            <h3>{sceneMeta.name}里暂时没人加班</h3>
            <p>
              在 Antigravity、Codex 或 Claude Code 里发个新任务，员工会立刻自动入座开工；
              也可以调大右上角的「下班时间」窗口，或切换到上方「已下班」回看战绩。
            </p>
          </div>
        ) : (
          <div className="desk-grid">
            {visibleOffice.map((agent, idx) => {
              const totalTok = totalSessionTokens(agent.tokens);
              const isSelected = selectedId === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  className={`desk-pod status-${agent.status} ${isSelected ? "selected" : ""}`}
                  onClick={() => onSelect(agent)}
                >
                  <div className="speech-bubble">
                    <div className="speech-title" title={agent.title}>
                      {agent.title}
                    </div>
                    <div className="speech-action" title={agent.actionText}>
                      <span
                        className={`status-dot ${agent.status} ${
                          agent.status !== "idle" ? "anim-pulse" : ""
                        }`}
                      />
                      <span>{agent.actionText}</span>
                    </div>
                  </div>

                  <div className="desk-scene">
                    <div className="char-wrap">
                      <AgentCharacter
                        seed={agent.id}
                        castIndex={idx}
                        castId={castId}
                        status={agent.status}
                      />
                    </div>

                    {agent.subagents.length > 0 && (
                      <div className="subagent-cluster" aria-label="子代理小助手">
                        {agent.subagents.slice(0, 3).map((sub) => (
                          <span
                            key={sub.id}
                            className={`subagent-chip ${sub.status !== "idle" ? "active" : ""}`}
                            title={`${sub.role}: ${sub.action}`}
                          >
                            <Users size={10} />
                            <span>{sub.role}</span>
                          </span>
                        ))}
                        {agent.subagents.length > 3 && (
                          <span className="subagent-chip">
                            +{agent.subagents.length - 3} 助手
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pod-meta">
                    <div className="pod-meta-left">
                      <span className={`source-badge ${agent.source}`}>
                        {agent.source === "antigravity"
                          ? "AGY"
                          : agent.source === "codex"
                            ? "Codex"
                            : "Claude"}
                      </span>
                      <span className="project-tag" title={agent.workspace ?? agent.projectName}>
                        {agent.projectName}
                      </span>
                    </div>
                    <span className="pod-tokens">
                      {totalTok > 0
                        ? formatTokens(totalTok)
                        : formatRelativeTime(agent.lastActiveTs, generatedAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
});
