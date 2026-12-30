import type { SessionTokens } from "./types";

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function totalSessionTokens(t: SessionTokens): number {
  return t.input + t.cacheRead + t.cacheWrite + t.output;
}

export function sessionCacheHitRate(t: SessionTokens): number {
  const denom = t.input + t.cacheRead + t.cacheWrite;
  if (denom <= 0) return 0;
  return Math.round((t.cacheRead / denom) * 1000) / 10;
}

export function formatRelativeTime(tsSec: number, nowSec: number): string {
  if (!tsSec) return "刚刚";
  const diff = Math.max(0, nowSec - tsSec);
  if (diff < 15) return "刚刚";
  if (diff < 60) return `${diff} 秒前`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins} 分钟前`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} 小时前`;
  const days = Math.floor(hrs / 24);
  return `${days} 天前`;
}

export function formatClockTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function basename(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
