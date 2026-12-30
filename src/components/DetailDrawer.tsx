import { memo, useEffect } from "react";
import { Copy, ExternalLink, FileCode2, Users, X } from "lucide-react";
import type { AgentCard } from "../types";
import {
  basename,
  formatClockTime,
  formatRelativeTime,
  formatTokens,
  sessionCacheHitRate,
  totalSessionTokens,
} from "../format";

interface DetailDrawerProps {
  agent: AgentCard | null;
  generatedAt: number;
  onClose: () => void;
  onJump: (agent: AgentCard) => void;
  onCopyTitle: (agent: AgentCard) => void;
}

const STATUS_LABEL: Record<AgentCard["status"], string> = {
  working: "正在干活",
  waiting: "等你确认",
  thinking: "正在思考",
  idle: "工位待命",
};

export const DetailDrawer = memo(function DetailDrawer({
  agent,
  generatedAt,
  onClose,
  onJump,
  onCopyTitle,
}: DetailDrawerProps) {
  const isOpen = Boolean(agent);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!agent) return null;

  const totalTok = totalSessionTokens(agent.tokens);
  const hitRate = sessionCacheHitRate(agent.tokens);

  return (
    <aside className="detail-drawer" aria-label="员工任务详情">
      <div className="drawer-header">
        <div style={{ minWidth: 0 }}>
          <div className="drawer-badges">
            <span className={`source-badge ${agent.source}`}>{agent.sourceLabel}</span>
            <span className={`status-chip ${agent.status}`}>{STATUS_LABEL[agent.status]}</span>
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {formatRelativeTime(agent.lastActiveTs, generatedAt)}
            </span>
          </div>
          <h2 className="drawer-title">{agent.title}</h2>
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="关闭详情面板"
        >
          <X size={15} />
        </button>
      </div>

      <div className="drawer-actions">
        <button
          type="button"
          className="btn-primary"
          onClick={() => onJump(agent)}
          title={
            agent.source === "antigravity"
              ? "切到 Antigravity 窗口并自动复制标题（按 Cmd+K 粘贴定位）"
              : "切回原窗口并自动复制对话标题"
          }
        >
          <ExternalLink size={15} />
          <span>切回窗口并复制标题</span>
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onCopyTitle(agent)}
          title={
            agent.source === "antigravity"
              ? "仅复制对话标题（在 Antigravity 按 Cmd+K 粘贴定位）"
              : "仅复制对话标题，方便在原窗口搜索定位"
          }
        >
          <Copy size={14} />
          <span>复制标题</span>
        </button>
      </div>

      <div className="drawer-body scroller">
        {/* Current Status & Metadata */}
        <div>
          <h3 className="drawer-section-title">当前概览</h3>
          <div className="info-grid">
            <div className="info-card">
              <div className="info-card-label">所属项目</div>
              <div className="info-card-val" title={agent.workspace ?? agent.projectName}>
                {agent.projectName}
              </div>
            </div>
            <div className="info-card">
              <div className="info-card-label">主力模型</div>
              <div className="info-card-val" title={agent.model ?? "未记录"}>
                {agent.model ?? "未记录"}
              </div>
            </div>
            <div className="info-card">
              <div className="info-card-label">本次会话消耗</div>
              <div className="info-card-val">
                {totalTok > 0 ? `${formatTokens(totalTok)} tok` : "统计中…"}
              </div>
            </div>
            <div className="info-card">
              <div className="info-card-label">缓存命中率</div>
              <div className="info-card-val">
                {totalTok > 0 ? `${hitRate.toFixed(1)}%` : "—"}
              </div>
            </div>
          </div>
          {agent.workspace && (
            <div
              style={{
                marginTop: 8,
                fontSize: 11.5,
                color: "var(--text-muted)",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                wordBreak: "break-all",
                userSelect: "text",
              }}
            >
              {agent.workspace}
            </div>
          )}
        </div>

        {/* Subagents */}
        {agent.subagents.length > 0 && (
          <div>
            <h3 className="drawer-section-title">
              <Users size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              子代理小队（{agent.subagents.length}）
            </h3>
            <div className="timeline">
              {agent.subagents.map((sub) => (
                <div key={sub.id} className="timeline-item">
                  <span
                    className={`timeline-dot ${sub.status !== "idle" ? "live" : ""}`}
                  />
                  <div className="timeline-content">
                    <div className="timeline-summary">{sub.role}</div>
                    <div className="timeline-meta">
                      <span>{sub.action}</span>
                      {sub.stepCount > 0 && <span>{sub.stepCount} 步</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Modified Files */}
        {agent.modifiedFiles.length > 0 && (
          <div>
            <h3 className="drawer-section-title">
              <FileCode2 size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
              最近改动文件（{agent.modifiedFiles.length}）
            </h3>
            <div className="file-pills">
              {agent.modifiedFiles.map((f) => (
                <span key={f} className="file-pill" title={f}>
                  {basename(f)}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Human-Readable Step Timeline */}
        <div>
          <h3 className="drawer-section-title">最近动作流水</h3>
          {agent.recentSteps.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
              暂无工具调用记录（可能为纯文本对话）
            </div>
          ) : (
            <div className="timeline">
              {agent.recentSteps.map((step, i) => (
                <div key={`${step.stepIndex}-${i}`} className="timeline-item">
                  <span className={`timeline-dot ${!step.done ? "live" : ""}`} />
                  <div className="timeline-content">
                    <div className="timeline-summary">{step.summary}</div>
                    <div className="timeline-meta">
                      <span className="timeline-tool" title={step.target ?? step.toolName}>
                        {step.toolName}
                        {step.target
                          ? ` · ${
                              /run_command|bash|exec|shell/i.test(step.toolName)
                                ? step.target.slice(0, 32)
                                : basename(step.target)
                            }`
                          : ""}
                      </span>
                      <span>{formatClockTime(step.timestamp)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
});
