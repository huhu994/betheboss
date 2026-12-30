import { memo, useEffect, useRef } from "react";
import { Check, Coins, Lock, MapPin, PawPrint, Sparkles, Users } from "lucide-react";
import type { BossSettings, CastId, PetId, SceneId } from "../types";
import { formatTokens } from "../format";
import {
  CAST_CATALOG,
  PET_CATALOG,
  SCENE_CATALOG,
  TOKENS_PER_POINT,
} from "../office/catalog";
import {
  CAST_PACK_URLS,
  buildSceneBackdrop,
  loadPixelAssets,
  petSheetUrl,
} from "../office/pixelArtRenderer";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../office/roomMap";
import {
  appendBeachFurniture,
  appendKtvFurniture,
  appendPlaygroundFurniture,
  drawBeachLiveOverlay,
  drawKtvLiveOverlay,
  drawPlaygroundLiveOverlay,
  type SceneDrawItem,
} from "../office/extraScenes";
import {
  drawDecorSprite,
  drawLoungeCoffeeTable,
  drawLoungeSideSofa,
  drawLoungeSofa,
  drawPantryBistroTable,
  drawPantryCounter,
  drawPixelChair,
  drawPixelWorkstation,
} from "../office/pixelArtRenderer";
import { DESK_SLOTS, TILE_SIZE } from "../office/roomMap";

interface ShopViewProps {
  allTimeTokens: number;
  earnedPoints: number;
  availablePoints: number;
  settings: BossSettings;
  dark: boolean;
  busyItemId: string | null;
  onUnlock: (itemId: string, name: string) => void;
  onEquip: (category: "scene" | "cast" | "pet", id: string, name: string) => void;
  onGoToOffice: () => void;
}

/** Renders a real crisp miniature pixel preview of each unlockable map. */
function ScenePreviewThumb({ sceneId, dark }: { sceneId: SceneId; dark: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    loadPixelAssets()
      .then((pack) => {
        if (!active || !canvasRef.current) return;
        const ctx = canvasRef.current.getContext("2d");
        if (!ctx) return;
        ctx.imageSmoothingEnabled = false;
        const backdrop = buildSceneBackdrop(sceneId, pack, dark);
        ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.drawImage(backdrop, 0, 0);

        const emptyStatus = new Map();
        const emptySeated = new Set<number>();
        const list: SceneDrawItem[] = [];

        if (sceneId === "ktv") {
          drawKtvLiveOverlay(ctx, 12);
          appendKtvFurniture(list, ctx, pack, 12, emptyStatus, emptySeated);
        } else if (sceneId === "playground") {
          drawPlaygroundLiveOverlay(ctx, 12);
          appendPlaygroundFurniture(list, ctx, pack, 12, emptyStatus, emptySeated);
        } else if (sceneId === "beach") {
          drawBeachLiveOverlay(ctx, 12);
          appendBeachFurniture(list, ctx, pack, 12, emptyStatus, emptySeated);
        } else {
          for (const desk of DESK_SLOTS) {
            list.push({
              sortY: desk.deskRow * TILE_SIZE + 14,
              draw: () =>
                drawPixelWorkstation(ctx, pack, desk.deskCol, desk.deskRow, null, desk.index, 0, dark),
            });
            list.push({
              sortY: desk.seat.row * TILE_SIZE + 10,
              draw: () => drawPixelChair(ctx, pack, desk.seat.col, desk.seat.row),
            });
          }
          list.push({ sortY: 3 * TILE_SIZE + 14, draw: () => drawPantryCounter(ctx, pack, 0) });
          list.push({ sortY: 6 * TILE_SIZE + 14, draw: () => drawPantryBistroTable(ctx, pack) });
          list.push({ sortY: 9 * TILE_SIZE + 14, draw: () => drawLoungeSofa(ctx, pack) });
          list.push({ sortY: 10 * TILE_SIZE + 14, draw: () => drawLoungeSideSofa(ctx, pack) });
          list.push({ sortY: 12 * TILE_SIZE + 14, draw: () => drawLoungeCoffeeTable(ctx, pack) });
          const f = pack.furniture;
          list.push({ sortY: 8 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.bookshelf, 21 * TILE_SIZE, 8 * TILE_SIZE - 1) });
          list.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.bookshelf, 4 * TILE_SIZE, 13 * TILE_SIZE - 1) });
          list.push({ sortY: 2 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.plant, 1 * TILE_SIZE, 1 * TILE_SIZE + 2) });
          list.push({ sortY: 2 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.cactus, 24 * TILE_SIZE, 1 * TILE_SIZE + 2) });
          list.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.plant2, 1 * TILE_SIZE, 12 * TILE_SIZE + 2) });
          list.push({ sortY: 13 * TILE_SIZE + 14, draw: () => drawDecorSprite(ctx, f.largePlant, 23 * TILE_SIZE, 11 * TILE_SIZE + 2) });
        }

        list.sort((a, b) => a.sortY - b.sortY);
        for (const item of list) item.draw();
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sceneId, dark]);

  return (
    <canvas
      ref={canvasRef}
      width={LOGICAL_WIDTH}
      height={LOGICAL_HEIGHT}
      className="shop-scene-canvas"
      aria-hidden="true"
    />
  );
}

export const ShopView = memo(function ShopView({
  allTimeTokens,
  earnedPoints,
  availablePoints,
  settings,
  dark,
  busyItemId,
  onUnlock,
  onEquip,
  onGoToOffice,
}: ShopViewProps) {
  const unlocked = new Set(settings.unlockedItems);
  const unlockedScenes = SCENE_CATALOG.filter((s) => unlocked.has(s.itemId)).length;
  const unlockedCasts = CAST_CATALOG.filter((c) => unlocked.has(c.itemId)).length;
  const unlockedPets = PET_CATALOG.filter((p) => unlocked.has(p.itemId)).length;

  return (
    <div className="shop-scroll scroller">
      {/* Wallet Hero Card */}
      <section className="shop-wallet-card" aria-label="Token 值钱包">
        <div className="shop-wallet-left">
          <div className="shop-wallet-badge">
            <Coins size={16} />
            <span>我的 Token 值</span>
          </div>
          <div className="shop-wallet-balance">
            {availablePoints.toLocaleString()} <span className="shop-wallet-unit">点</span>
          </div>
          <div className="shop-wallet-sub">
            累计总用量 {formatTokens(allTimeTokens)}（共获 {earnedPoints.toLocaleString()} 点 · 已兑换{" "}
            {settings.spentPoints.toLocaleString()} 点）· 每消耗 {formatTokens(TOKENS_PER_POINT)} Token 自动 +1 点
          </div>
        </div>
        <div className="shop-wallet-right">
          <div className="shop-wallet-pills">
            <span className="shop-meta-pill">
              <MapPin size={12} /> 地图 {unlockedScenes}/{SCENE_CATALOG.length}
            </span>
            <span className="shop-meta-pill">
              <Users size={12} /> 人物 {unlockedCasts}/{CAST_CATALOG.length}
            </span>
            <span className="shop-meta-pill">
              <PawPrint size={12} /> 萌宠 {unlockedPets}/{PET_CATALOG.length}
            </span>
          </div>
          <button type="button" className="btn-secondary" onClick={onGoToOffice}>
            返回场景查看效果
          </button>
        </div>
      </section>

      {/* Section 1: Unlockable Maps */}
      <section className="shop-section" aria-label="场景地图图鉴">
        <div className="shop-section-head">
          <h3>
            <MapPin size={16} /> 场景地图
          </h3>
          <span>解锁后可随时无损切换，每位员工都会自动在新场景找工位和摸鱼点</span>
        </div>
        <div className="shop-grid">
          {SCENE_CATALOG.map((item) => {
            const isUnlocked = unlocked.has(item.itemId);
            const isEquipped = settings.activeScene === item.id;
            const canAfford = availablePoints >= item.cost;
            const pct = item.cost > 0 ? Math.min(100, Math.round((availablePoints / item.cost) * 100)) : 100;
            const busy = busyItemId === item.itemId;

            return (
              <article
                key={item.itemId}
                className={`shop-card ${isEquipped ? "equipped" : ""} ${!isUnlocked ? "locked" : ""}`}
              >
                <div className="shop-scene-preview">
                  <ScenePreviewThumb sceneId={item.id} dark={dark} />
                  <span className="shop-corner-badge">{item.badge}</span>
                  {!isUnlocked && (
                    <span className="shop-lock-pill">
                      <Lock size={11} /> {item.cost.toLocaleString()} 点
                    </span>
                  )}
                </div>
                <div className="shop-card-body">
                  <div className="shop-card-title-row">
                    <h4>{item.name}</h4>
                    {isEquipped && (
                      <span className="shop-active-tag">
                        <Check size={12} /> 使用中
                      </span>
                    )}
                  </div>
                  <p className="shop-card-desc">{item.subtitle}</p>
                  {!isUnlocked && !canAfford && (
                    <div className="shop-progress-wrap">
                      <div className="shop-progress-track">
                        <div className="shop-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="shop-progress-text">
                        还差 {(item.cost - availablePoints).toLocaleString()} 点
                      </span>
                    </div>
                  )}
                  <div className="shop-card-actions">
                    {isEquipped ? (
                      <button type="button" className="btn-secondary shop-btn" onClick={onGoToOffice}>
                        正在当前场景办公
                      </button>
                    ) : isUnlocked ? (
                      <button
                        type="button"
                        className="btn-primary shop-btn"
                        disabled={busy}
                        onClick={() => onEquip("scene", item.id, item.name)}
                      >
                        立即切换此地图
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={canAfford ? "btn-primary shop-btn" : "btn-secondary shop-btn"}
                        disabled={!canAfford || busy}
                        onClick={() => onUnlock(item.itemId, item.name)}
                      >
                        <Sparkles size={13} />
                        <span>
                          {busy
                            ? "兑换中..."
                            : canAfford
                              ? `兑换解锁并切换（${item.cost.toLocaleString()} 点）`
                              : `需 ${item.cost.toLocaleString()} 点`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: Character Packs */}
      <section className="shop-section" aria-label="人物班底图鉴">
        <div className="shop-section-head">
          <h3>
            <Users size={16} /> 人物班底
          </h3>
          <span>每套含 7 位主角 + 1 位专属子代理小助手，均带 4 方向走路、敲代码与坐姿动画</span>
        </div>
        <div className="shop-grid">
          {CAST_CATALOG.map((item) => {
            const isUnlocked = unlocked.has(item.itemId);
            const isEquipped = settings.activeCast === item.id;
            const canAfford = availablePoints >= item.cost;
            const pct = item.cost > 0 ? Math.min(100, Math.round((availablePoints / item.cost) * 100)) : 100;
            const busy = busyItemId === item.itemId;
            const urls = CAST_PACK_URLS[item.id as CastId];

            return (
              <article
                key={item.itemId}
                className={`shop-card ${isEquipped ? "equipped" : ""} ${!isUnlocked ? "locked" : ""}`}
              >
                <div className="shop-cast-strip">
                  {urls.slice(0, 5).map((u, idx) => (
                    <div key={u} className="shop-cast-char-slot" title={item.members[idx]}>
                      <div
                        className="shop-cast-sprite"
                        style={{ backgroundImage: `url(${u})` }}
                        aria-hidden="true"
                      />
                      <span className="shop-cast-char-name">{item.members[idx]}</span>
                    </div>
                  ))}
                  <span className="shop-corner-badge">{item.badge}</span>
                  {!isUnlocked && (
                    <span className="shop-lock-pill">
                      <Lock size={11} /> {item.cost.toLocaleString()} 点
                    </span>
                  )}
                </div>
                <div className="shop-card-body">
                  <div className="shop-card-title-row">
                    <h4>{item.name}</h4>
                    {isEquipped && (
                      <span className="shop-active-tag">
                        <Check size={12} /> 使用中
                      </span>
                    )}
                  </div>
                  <p className="shop-card-desc">{item.subtitle}</p>
                  {!isUnlocked && !canAfford && (
                    <div className="shop-progress-wrap">
                      <div className="shop-progress-track">
                        <div className="shop-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="shop-progress-text">
                        还差 {(item.cost - availablePoints).toLocaleString()} 点
                      </span>
                    </div>
                  )}
                  <div className="shop-card-actions">
                    {isEquipped ? (
                      <button type="button" className="btn-secondary shop-btn" onClick={onGoToOffice}>
                        当前出场班底
                      </button>
                    ) : isUnlocked ? (
                      <button
                        type="button"
                        className="btn-primary shop-btn"
                        disabled={busy}
                        onClick={() => onEquip("cast", item.id, item.name)}
                      >
                        换这套人物上场
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={canAfford ? "btn-primary shop-btn" : "btn-secondary shop-btn"}
                        disabled={!canAfford || busy}
                        onClick={() => onUnlock(item.itemId, item.name)}
                      >
                        <Sparkles size={13} />
                        <span>
                          {busy
                            ? "兑换中..."
                            : canAfford
                              ? `兑换解锁并上场（${item.cost.toLocaleString()} 点）`
                              : `需 ${item.cost.toLocaleString()} 点`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 3: Office Pets */}
      <section className="shop-section" aria-label="萌宠伙伴图鉴">
        <div className="shop-section-head">
          <h3>
            <PawPrint size={16} /> 萌宠伙伴
          </h3>
          <span>在任意地图里自由巡逻、午睡，点它还会卖萌冒红心</span>
        </div>
        <div className="shop-grid">
          {PET_CATALOG.map((item) => {
            const isUnlocked = unlocked.has(item.itemId);
            const isEquipped = settings.activePet === item.id;
            const canAfford = availablePoints >= item.cost;
            const pct = item.cost > 0 ? Math.min(100, Math.round((availablePoints / item.cost) * 100)) : 100;
            const busy = busyItemId === item.itemId;
            const url = petSheetUrl(item.id as PetId);

            return (
              <article
                key={item.itemId}
                className={`shop-card shop-pet-card ${isEquipped ? "equipped" : ""} ${!isUnlocked ? "locked" : ""}`}
              >
                <div className="shop-pet-preview">
                  <div
                    className="shop-pet-sprite"
                    style={{ backgroundImage: `url(${url})` }}
                    aria-hidden="true"
                  />
                  <span className="shop-corner-badge">{item.badge}</span>
                  {!isUnlocked && (
                    <span className="shop-lock-pill">
                      <Lock size={11} /> {item.cost.toLocaleString()} 点
                    </span>
                  )}
                </div>
                <div className="shop-card-body">
                  <div className="shop-card-title-row">
                    <h4>{item.name}</h4>
                    {isEquipped && (
                      <span className="shop-active-tag">
                        <Check size={12} /> 陪伴中
                      </span>
                    )}
                  </div>
                  <p className="shop-card-desc">{item.subtitle}</p>
                  {!isUnlocked && !canAfford && (
                    <div className="shop-progress-wrap">
                      <div className="shop-progress-track">
                        <div className="shop-progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="shop-progress-text">
                        还差 {(item.cost - availablePoints).toLocaleString()} 点
                      </span>
                    </div>
                  )}
                  <div className="shop-card-actions">
                    {isEquipped ? (
                      <button type="button" className="btn-secondary shop-btn" onClick={onGoToOffice}>
                        正在巡逻卖萌
                      </button>
                    ) : isUnlocked ? (
                      <button
                        type="button"
                        className="btn-primary shop-btn"
                        disabled={busy}
                        onClick={() => onEquip("pet", item.id, item.name)}
                      >
                        带它来上班
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={canAfford ? "btn-primary shop-btn" : "btn-secondary shop-btn"}
                        disabled={!canAfford || busy}
                        onClick={() => onUnlock(item.itemId, item.name)}
                      >
                        <Sparkles size={13} />
                        <span>
                          {busy
                            ? "兑换中..."
                            : canAfford
                              ? `兑换解锁（${item.cost.toLocaleString()} 点）`
                              : `需 ${item.cost.toLocaleString()} 点`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
});
