import { memo, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { UsageReport } from "../types";
import { formatTokens } from "../format";

interface UsageViewProps {
  report: UsageReport | null;
  sourceFilter: string;
  loading: boolean;
  onChangeFilter: (source: string) => void;
  onRefresh: () => void;
}

export const UsageView = memo(function UsageView({
  report,
  sourceFilter,
  loading,
  onChangeFilter,
  onRefresh,
}: UsageViewProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!report) {
    return (
      <div className="usage-scroll scroller">
        <div className="empty-office">
          <h3>正在统计历史用量账本…</h3>
          <p>首次扫描会增量读取 Antigravity、Codex 和 Claude Code 日志，后续仅增量更新。</p>
        </div>
      </div>
    );
  }

  const maxDaily = Math.max(1, ...report.daily.map((d) => d.total));
  const dailyCount = Math.max(1, report.daily.length);
  const chartW = 860;
  const chartH = 190;
  const padL = 8;
  const padB = 26;
  const plotH = chartH - padB - 14;
  const barGap = 6;
  const barW = Math.max(10, (chartW - padL * 2 - barGap * (dailyCount - 1)) / dailyCount);
  const hovered = hoveredIdx !== null ? report.daily[hoveredIdx] : null;

  return (
    <div className="usage-scroll scroller">
      <div className="usage-toolbar">
        <div className="source-filter-pills" role="group" aria-label="按来源筛选用量">
          {[
            ["all", "三家汇总"],
            ["antigravity", "Antigravity"],
            ["codex", "Codex"],
            ["claude-code", "Claude Code"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="filter-pill"
              aria-pressed={sourceFilter === id}
              onClick={() => onChangeFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            已记录 {report.trackedConversations} 个会话 · 时区 {report.timezone}
          </span>
          <button type="button" className="icon-btn" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={13} />
            <span>{loading ? "扫描中…" : "重新扫描"}</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="kpi-grid">
        {[
          { label: "今日用量", data: report.today },
          { label: "近 7 天", data: report.last7d },
          { label: "近 30 天", data: report.last30d },
          { label: "累计总计（防丢失账本）", data: report.allTime },
        ].map(({ label, data }) => (
          <div key={label} className="kpi-card">
            <div className="kpi-label">{label}</div>
            <div className="kpi-value">{formatTokens(data.total)}</div>
            <div className="kpi-sub">
              {data.requests.toLocaleString()} 次调用 · 缓存命中 {data.cacheHitRate.toFixed(1)}%
            </div>
          </div>
        ))}
      </div>

      {/* 30-Day Stacked Bar Chart */}
      <div className="usage-card">
        <div className="usage-card-header">
          <div>
            <h3>近 30 天每日消耗趋势</h3>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {hovered
                ? `${hovered.day}：共 ${formatTokens(hovered.total)}（${hovered.requests} 次） · AGY ${formatTokens(hovered.antigravity)} / Codex ${formatTokens(hovered.codex)} / Claude ${formatTokens(hovered.claudeCode)}`
                : "将鼠标移到任意柱子上查看当天各 Agent 详细消耗"}
            </div>
          </div>
          <div className="legend">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: "var(--source-ag)" }} />
              Antigravity
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: "var(--source-codex)" }} />
              Codex
            </span>
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: "var(--source-claude)" }} />
              Claude Code
            </span>
          </div>
        </div>

        <div className="chart-wrap scroller">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            style={{ width: "100%", height: "auto", minWidth: 620, display: "block" }}
            role="img"
            aria-label="近 30 天每日 Token 消耗堆叠柱状图"
          >
            {report.daily.map((d, idx) => {
              const x = padL + idx * (barW + barGap);
              const totalH = (d.total / maxDaily) * plotH;
              const agH = d.total > 0 ? (d.antigravity / d.total) * totalH : 0;
              const cxH = d.total > 0 ? (d.codex / d.total) * totalH : 0;
              const ccH = d.total > 0 ? (d.claudeCode / d.total) * totalH : 0;
              const baseY = chartH - padB;
              const isHover = hoveredIdx === idx;

              return (
                <g
                  key={d.day}
                  tabIndex={0}
                  role="img"
                  aria-label={`${d.day}: ${formatTokens(d.total)} tokens`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  style={{ cursor: "pointer" }}
                >
                  <rect
                    x={x - 2}
                    y={6}
                    width={barW + 4}
                    height={plotH + 8}
                    rx={4}
                    fill={isHover ? "var(--accent-soft)" : "transparent"}
                  />
                  {/* Antigravity bottom slice */}
                  {agH > 0 && (
                    <rect
                      x={x}
                      y={baseY - agH}
                      width={barW}
                      height={agH}
                      rx={2}
                      fill="var(--source-ag)"
                    />
                  )}
                  {/* Codex middle slice */}
                  {cxH > 0 && (
                    <rect
                      x={x}
                      y={baseY - agH - cxH}
                      width={barW}
                      height={cxH}
                      rx={2}
                      fill="var(--source-codex)"
                    />
                  )}
                  {/* Claude top slice */}
                  {ccH > 0 && (
                    <rect
                      x={x}
                      y={baseY - agH - cxH - ccH}
                      width={barW}
                      height={ccH}
                      rx={2}
                      fill="var(--source-claude)"
                    />
                  )}
                  {/* Show date label every 5 days + last day */}
                  {(idx % 5 === 0 || idx === report.daily.length - 1) && (
                    <text
                      x={x + barW / 2}
                      y={chartH - 7}
                      textAnchor="middle"
                      fontSize="10.5"
                      fill="var(--text-muted)"
                    >
                      {d.day.slice(5)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Per-Model Breakdown Table */}
      <div className="usage-card">
        <div className="usage-card-header">
          <h3>模型消耗分布（按累计 Token 排序）</h3>
        </div>
        {report.models.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>当前筛选下暂无模型用量数据</div>
        ) : (
          <div className="table-wrap scroller">
            <table className="model-table">
              <thead>
                <tr>
                  <th>模型</th>
                  <th>调用次数</th>
                  <th>新输入</th>
                  <th>缓存读取</th>
                  <th>输出</th>
                  <th>缓存命中率</th>
                  <th>总计与占比</th>
                </tr>
              </thead>
              <tbody>
                {report.models.slice(0, 20).map((m) => (
                  <tr key={m.rawModel}>
                    <td style={{ fontWeight: 600 }}>{m.displayName}</td>
                    <td>{m.requests.toLocaleString()}</td>
                    <td>{formatTokens(m.input)}</td>
                    <td>{formatTokens(m.cacheRead)}</td>
                    <td>{formatTokens(m.output)}</td>
                    <td>{m.cacheHitRate.toFixed(1)}%</td>
                    <td>
                      <span className="share-bar-track">
                        <span
                          className="share-bar-fill"
                          style={{ width: `${Math.min(100, m.sharePct)}%` }}
                        />
                      </span>
                      <strong>{formatTokens(m.total)}</strong>
                      <span style={{ color: "var(--text-muted)", marginLeft: 5 }}>
                        ({m.sharePct.toFixed(1)}%)
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
});
