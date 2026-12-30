import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import {
  BarChart3,
  Bell,
  BellOff,
  Building2,
  ChevronDown,
  Clock,
  Crown,
  Gift,
  Moon,
  Pin,
  Sun,
} from "lucide-react";
import type { AgentCard, BossSettings, BossSnapshot, CastId, JumpResult, PetId, SceneId, UsageReport } from "./types";
import { getEffectiveScheme, getStoredTheme, quickToggleTheme, type ThemeMode } from "./theme";
import { getPetMeta } from "./office/catalog";
import { OfficeView } from "./components/OfficeView";
import { DetailDrawer } from "./components/DetailDrawer";
import { UsageView } from "./components/UsageView";
import { ShopView } from "./components/ShopView";

type TabId = "office" | "usage" | "shop";

const EMPTY_AGENTS: AgentCard[] = [];
const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("office");
  const [snapshot, setSnapshot] = useState<BossSnapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [usageReport, setUsageReport] = useState<UsageReport | null>(null);
  const [usageFilter, setUsageFilter] = useState<string>("all");
  const [usageVersion, setUsageVersion] = useState<number>(0);
  const [usageLoading, setUsageLoading] = useState<boolean>(false);
  const [motionEnabled, setMotionEnabled] = useState<boolean>(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStoredTheme());
  const [, setSystemSchemeTick] = useState<number>(0);
  const [toast, setToast] = useState<string | null>(null);
  const [shopBusyItem, setShopBusyItem] = useState<string | null>(null);

  const usageReqSeq = useRef<number>(0);
  const officeTabRef = useRef<HTMLButtonElement | null>(null);
  const usageTabRef = useRef<HTMLButtonElement | null>(null);
  const shopTabRef = useRef<HTMLButtonElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Keep Sun/Moon icon synced when OS color scheme changes while in "system" mode.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemSchemeTick((n) => n + 1);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Mount-only Tauri subscriptions + initial snapshot + macOS notification permission request.
  useEffect(() => {
    if (!isTauri()) return;
    let active = true;

    invoke<BossSnapshot>("get_snapshot")
      .then((snap) => {
        if (active) setSnapshot(snap);
      })
      .catch(() => {});

    isPermissionGranted()
      .then((granted) => {
        if (!granted) return requestPermission();
        return "granted";
      })
      .catch(() => {});

    const unlistenSnap = listen<BossSnapshot>("boss://snapshot", (event) => {
      if (active) setSnapshot(event.payload);
    });
    const unlistenUsage = listen("boss://usage-updated", () => {
      if (active) setUsageVersion((v) => v + 1);
    });

    return () => {
      active = false;
      unlistenSnap.then((fn) => fn()).catch(() => {});
      unlistenUsage.then((fn) => fn()).catch(() => {});
    };
  }, []);

  // Fetch usage whenever source filter changes or backend emits a new ledger pass (guarded against out-of-order responses).
  useEffect(() => {
    if (!isTauri()) return;
    const reqId = ++usageReqSeq.current;
    invoke<UsageReport>("get_usage", { sourceFilter: usageFilter })
      .then((report) => {
        if (reqId === usageReqSeq.current) {
          setUsageReport(report);
        }
      })
      .catch(() => {});
  }, [usageFilter, usageVersion]);

  const updateSettings = useCallback(
    async (patch: Partial<BossSettings>, successToast?: string) => {
      if (!snapshot || !isTauri()) return;
      const next: BossSettings = { ...snapshot.settings, ...patch };
      try {
        const updated = await invoke<BossSnapshot>("update_settings", { settings: next });
        setSnapshot(updated);
        if (successToast) showToast(successToast);
      } catch {
        showToast("保存设置失败");
      }
    },
    [snapshot, showToast]
  );

  const handleJump = useCallback(
    async (agent: AgentCard) => {
      if (!isTauri()) return;
      try {
        const title = agent.title.trim();
        const copied = title
          ? await invoke<boolean>("copy_text", { text: title }).catch(() => false)
          : false;
        const res = await invoke<JumpResult>("jump_to_agent", {
          source: agent.source,
          workspace: agent.workspace,
        });
        if (res.ok && copied) {
          showToast(
            agent.source === "antigravity"
              ? "已切到 Antigravity，标题已复制（Cmd+K 粘贴回车）"
              : `${res.message}，标题已复制`
          );
        } else {
          showToast(res.message);
        }
      } catch {
        showToast("窗口切换失败");
      }
    },
    [showToast]
  );

  const handleCopyTitle = useCallback(
    async (agent: AgentCard) => {
      const title = agent.title.trim();
      if (!title) {
        showToast("当前会话暂无标题");
        return;
      }
      const hint =
        agent.source === "antigravity"
          ? "已复制标题，在 Antigravity 按 Cmd+K 粘贴定位"
          : "已复制标题，可在原窗口搜索定位";
      if (isTauri()) {
        const ok = await invoke<boolean>("copy_text", { text: title }).catch(() => false);
        showToast(ok ? hint : "复制失败");
      } else {
        await navigator.clipboard?.writeText(title).catch(() => {});
        showToast(hint);
      }
    },
    [showToast]
  );

  const handleRefreshUsage = useCallback(async () => {
    if (!isTauri()) return;
    const reqId = ++usageReqSeq.current;
    setUsageLoading(true);
    try {
      const report = await invoke<UsageReport>("refresh_usage", {
        sourceFilter: usageFilter,
      });
      if (reqId === usageReqSeq.current) {
        setUsageReport(report);
        showToast("用量账本已更新");
      } else {
        setUsageVersion((v) => v + 1);
      }
    } catch {
      if (reqId === usageReqSeq.current) {
        showToast("刷新用量失败");
      }
    } finally {
      setUsageLoading(false);
    }
  }, [usageFilter, showToast]);

  const handleUnlockShopItem = useCallback(
    async (itemId: string, name: string) => {
      if (!isTauri()) return;
      setShopBusyItem(itemId);
      try {
        const updated = await invoke<BossSnapshot>("unlock_shop_item", {
          itemId,
          equip: true,
        });
        setSnapshot(updated);
        showToast(`🎉 已解锁并切换「${name}」！`);
      } catch (err) {
        showToast(typeof err === "string" ? err : "兑换解锁失败");
      } finally {
        setShopBusyItem(null);
      }
    },
    [showToast]
  );

  const handleEquipShopItem = useCallback(
    async (category: "scene" | "cast" | "pet", id: string, name: string) => {
      const patch: Partial<BossSettings> =
        category === "scene"
          ? { activeScene: id as SceneId }
          : category === "cast"
            ? { activeCast: id as CastId }
            : { activePet: id as PetId };
      await updateSettings(patch, `已切换到「${name}」`);
    },
    [updateSettings]
  );

  const handleCloseDrawer = useCallback(() => setSelectedId(null), []);
  const handleSelectAgent = useCallback((agent: AgentCard) => {
    setSelectedId((prev) => (prev === agent.id ? null : agent.id));
  }, []);
  const handleToggleMotion = useCallback(() => setMotionEnabled((v) => !v), []);
  const handleGoToOffice = useCallback(() => setActiveTab("office"), []);

  const handleTabKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const order: TabId[] = ["office", "usage", "shop"];
    const refs = { office: officeTabRef, usage: usageTabRef, shop: shopTabRef };
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const idx = order.indexOf(activeTab);
      let next: TabId;
      if (e.key === "Home") next = order[0];
      else if (e.key === "End") next = order[order.length - 1];
      else if (e.key === "ArrowRight") next = order[(idx + 1) % order.length];
      else next = order[(idx - 1 + order.length) % order.length];
      setActiveTab(next);
      refs[next].current?.focus();
    }
  }, [activeTab]);

  const selectedAgent = useMemo(() => {
    if (!snapshot || !selectedId) return null;
    return (
      snapshot.officeAgents.find((a) => a.id === selectedId) ??
      snapshot.clockedOutToday.find((a) => a.id === selectedId) ??
      null
    );
  }, [snapshot, selectedId]);

  const settings: BossSettings = snapshot?.settings ?? {
    officeWindowMinutes: 30,
    muted: false,
    alwaysOnTop: false,
    activeScene: "office",
    activeCast: "tech",
    activePet: "gitcat",
    unlockedItems: ["scene:office", "cast:tech", "pet:gitcat"],
    spentPoints: 0,
  };
  const allTimeTokens = snapshot?.allTimeTokens ?? 0;
  const earnedPoints = snapshot?.earnedPoints ?? 0;
  const availablePoints = snapshot?.availablePoints ?? 0;
  const effectiveScheme = getEffectiveScheme(themeMode);

  const activePetId = settings.activePet;
  const handlePetCat = useCallback(() => {
    showToast(getPetMeta(activePetId).petToast);
  }, [activePetId, showToast]);

  return (
    <div className="app-shell">
      {/* Top Bar with macOS Overlay drag region */}
      <header className="topbar" data-tauri-drag-region>
        <div className="topbar-left">
          <div className="brand" data-tauri-drag-region>
            <span className="brand-crown">
              <Crown size={15} />
            </span>
            <span className="brand-text">BeTheBoss</span>
          </div>

          <div
            className="tablist"
            role="tablist"
            aria-label="主视图切换"
            onKeyDown={handleTabKeyDown}
          >
            <button
              ref={officeTabRef}
              type="button"
              role="tab"
              id="tab-office"
              aria-controls="panel-office"
              className="tab-btn"
              tabIndex={activeTab === "office" ? 0 : -1}
              aria-selected={activeTab === "office"}
              onClick={() => setActiveTab("office")}
            >
              <Building2 size={15} />
              <span>办公室</span>
            </button>
            <button
              ref={usageTabRef}
              type="button"
              role="tab"
              id="tab-usage"
              aria-controls="panel-usage"
              className="tab-btn"
              tabIndex={activeTab === "usage" ? 0 : -1}
              aria-selected={activeTab === "usage"}
              onClick={() => setActiveTab("usage")}
            >
              <BarChart3 size={15} />
              <span>用量统计</span>
            </button>
            <button
              ref={shopTabRef}
              type="button"
              role="tab"
              id="tab-shop"
              aria-controls="panel-shop"
              className="tab-btn"
              tabIndex={activeTab === "shop" ? 0 : -1}
              aria-selected={activeTab === "shop"}
              onClick={() => setActiveTab("shop")}
            >
              <Gift size={15} />
              <span>商店图鉴</span>
              {availablePoints > 0 && (
                <span className="tab-coin-pill">{availablePoints.toLocaleString()}</span>
              )}
            </button>
          </div>
        </div>

        {/* Live Boss Summary Pills */}
        <div className="topbar-center" data-tauri-drag-region>
          {(snapshot?.waitingCount ?? 0) > 0 && (
            <span className="stat-pill waiting">✋ {snapshot?.waitingCount} 等老板</span>
          )}
          <span className="stat-pill busy">⚡ {snapshot?.busyCount ?? 0} 干活中</span>
          <span className="stat-pill idle">☕ {snapshot?.idleCount ?? 0} 待命</span>
        </div>

        {/* Controls: Auto Clock-Out Window, Pin, Mute, Theme */}
        <div className="topbar-right">
          <div className="window-select-wrap" title="自动下班时间窗口">
            <Clock size={13} className="window-select-icon" aria-hidden="true" />
            <select
              className="window-select"
              name="officeWindowMinutes"
              aria-label="员工自动下班时间窗口"
              value={settings.officeWindowMinutes}
              onChange={(e) =>
                updateSettings({ officeWindowMinutes: Number(e.target.value) })
              }
            >
              <option value={15}>15 分钟内</option>
              <option value={30}>30 分钟内</option>
              <option value={60}>1 小时内</option>
              <option value={0}>今日全部</option>
            </select>
            <ChevronDown size={13} className="window-select-chevron" aria-hidden="true" />
          </div>

          <button
            type="button"
            className={`icon-btn ${settings.alwaysOnTop ? "active" : ""}`}
            aria-pressed={settings.alwaysOnTop}
            onClick={() => {
              const next = !settings.alwaysOnTop;
              updateSettings(
                { alwaysOnTop: next },
                next ? "已开启窗口置顶" : "已取消置顶（普通窗口）"
              );
            }}
            title="一键切换窗口是否置顶"
          >
            <Pin size={14} />
            <span className="pin-label">{settings.alwaysOnTop ? "已置顶" : "置顶"}</span>
          </button>

          <button
            type="button"
            className={`icon-btn ${settings.muted ? "active" : ""}`}
            aria-pressed={settings.muted}
            onClick={() => {
              const next = !settings.muted;
              updateSettings(
                { muted: next },
                next ? "已静音系统通知" : "已开启关键事件通知"
              );
            }}
            title={settings.muted ? "点击取消静音" : "点击静音系统通知"}
          >
            {settings.muted ? <BellOff size={14} /> : <Bell size={14} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setThemeMode(quickToggleTheme())}
            title={effectiveScheme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
            aria-label={effectiveScheme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
          >
            {effectiveScheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      {/* Main Panel + Optional Right Detail Drawer */}
      <main className="main-body">
        <div
          id="panel-office"
          className="panel-wrapper"
          role="tabpanel"
          aria-labelledby="tab-office"
          hidden={activeTab !== "office"}
        >
          <OfficeView
            officeAgents={snapshot?.officeAgents ?? EMPTY_AGENTS}
            clockedOutToday={snapshot?.clockedOutToday ?? EMPTY_AGENTS}
            generatedAt={snapshot?.generatedAt ?? Math.floor(Date.now() / 1000)}
            selectedId={selectedId}
            sceneId={settings.activeScene}
            castId={settings.activeCast}
            petId={settings.activePet}
            dark={effectiveScheme === "dark"}
            visible={activeTab === "office"}
            onSelect={handleSelectAgent}
            onClearSelection={handleCloseDrawer}
            motionEnabled={motionEnabled}
            onToggleMotion={handleToggleMotion}
            onPetCat={handlePetCat}
          />
        </div>

        <div
          id="panel-usage"
          className="panel-wrapper"
          role="tabpanel"
          aria-labelledby="tab-usage"
          hidden={activeTab !== "usage"}
        >
          <UsageView
            report={usageReport}
            sourceFilter={usageFilter}
            loading={usageLoading}
            onChangeFilter={setUsageFilter}
            onRefresh={handleRefreshUsage}
          />
        </div>

        <div
          id="panel-shop"
          className="panel-wrapper"
          role="tabpanel"
          aria-labelledby="tab-shop"
          hidden={activeTab !== "shop"}
        >
          {activeTab === "shop" && (
            <ShopView
              allTimeTokens={allTimeTokens}
              earnedPoints={earnedPoints}
              availablePoints={availablePoints}
              settings={settings}
              dark={effectiveScheme === "dark"}
              busyItemId={shopBusyItem}
              onUnlock={handleUnlockShopItem}
              onEquip={handleEquipShopItem}
              onGoToOffice={handleGoToOffice}
            />
          )}
        </div>

        {activeTab === "office" && (
          <DetailDrawer
            agent={selectedAgent}
            generatedAt={snapshot?.generatedAt ?? Math.floor(Date.now() / 1000)}
            onClose={handleCloseDrawer}
            onJump={handleJump}
            onCopyTitle={handleCopyTitle}
          />
        )}
      </main>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
