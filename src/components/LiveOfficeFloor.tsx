import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentCard, AgentStatus, CastId, PetId, SceneId } from "../types";
import { getPetMeta, getSceneMeta } from "../office/catalog";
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
  buildSceneBackdrop,
  drawDecorSprite,
  drawLoungeCoffeeTable,
  drawLoungeSideSofa,
  drawLoungeSofa,
  drawPantryBistroTable,
  drawPantryCounter,
  drawPixelCat,
  drawPixelChair,
  drawPixelEmployee,
  drawPixelSubagent,
  drawPixelWorkstation,
  loadPixelAssets,
  type PixelAssetPack,
} from "../office/pixelArtRenderer";
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  TILE_SIZE,
  getSceneMap,
  tileCenterPx,
} from "../office/roomMap";
import { OfficeSimulation } from "../office/simulation";

interface LiveOfficeFloorProps {
  agents: AgentCard[];
  selectedId: string | null;
  sceneId: SceneId;
  castId: CastId;
  petId: PetId;
  dark: boolean;
  motionEnabled: boolean;
  visible: boolean;
  onSelect: (agent: AgentCard) => void;
  onClearSelection: () => void;
  onPetCat?: () => void;
}

export function LiveOfficeFloor({
  agents,
  selectedId,
  sceneId,
  castId,
  petId,
  dark,
  motionEnabled,
  visible,
  onSelect,
  onClearSelection,
  onPetCat,
}: LiveOfficeFloorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<OfficeSimulation | null>(null);
  const backdropRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<PixelAssetPack | null>(null);
  const bubbleRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const bubbleSizesRef = useRef<Map<string, { w: number; h: number }>>(new Map());
  const bubbleLastStyleRef = useRef<Map<string, string>>(new Map());
  const stageSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const catHintRef = useRef<HTMLDivElement | null>(null);
  const catLastStyleRef = useRef<string>("");
  const selectedIdRef = useRef<string | null>(selectedId);
  const darkRef = useRef<boolean>(dark);
  const sceneIdRef = useRef<SceneId>(sceneId);
  const castIdRef = useRef<CastId>(castId);
  const petIdRef = useRef<PetId>(petId);
  const visibleRef = useRef<boolean>(visible);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  selectedIdRef.current = selectedId;
  darkRef.current = dark;
  sceneIdRef.current = sceneId;
  castIdRef.current = castId;
  petIdRef.current = petId;
  visibleRef.current = visible;

  if (!simRef.current) {
    simRef.current = new OfficeSimulation(sceneId);
  }

  const renderFrame = useCallback(() => {
    if (!visibleRef.current) return;
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const pack = assetsRef.current;
    const curScene = sceneIdRef.current;
    const curCast = castIdRef.current;
    const curPet = petIdRef.current;

    if (!backdropRef.current) {
      backdropRef.current = buildSceneBackdrop(curScene, pack, darkRef.current);
    }

    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.drawImage(backdropRef.current, 0, 0);

    // Scene-specific animated floor/atmosphere overlays (spotlights, ocean waves, scoreboard)
    if (curScene === "ktv") {
      drawKtvLiveOverlay(ctx, sim.tick);
    } else if (curScene === "playground") {
      drawPlaygroundLiveOverlay(ctx, sim.tick);
    } else if (curScene === "beach") {
      drawBeachLiveOverlay(ctx, sim.tick);
    }

    // Map each station to its active employee status & whether someone is seated in its chair
    const deskStatus = new Map<number, AgentStatus>();
    const deskSeated = new Set<number>();
    const actorSeatedAtDesk = new Set<string>();
    const actorSeatedBench = new Set<string>();
    const spots = sim.map.hangoutSpots;

    for (const actor of sim.actors.values()) {
      if (actor.leaving) continue;
      const hasDesk =
        actor.deskIndex >= 0 && actor.deskIndex < sim.map.deskSlots.length;
      if (hasDesk && actor.card.status !== "idle") {
        deskStatus.set(actor.deskIndex, actor.card.status);
        const desk = sim.map.deskSlots[actor.deskIndex];
        if (desk && actor.pose !== "walk") {
          const seatPx = tileCenterPx(desk.seat);
          const atSeat = Math.hypot(actor.x - seatPx.x, actor.y - seatPx.y) <= 5;
          if (
            atSeat &&
            (actor.pose === "type" || actor.pose === "wait" || actor.pose === "think")
          ) {
            deskSeated.add(actor.deskIndex);
            actorSeatedAtDesk.add(actor.id);
          }
        }
      }
      if (actor.pose !== "walk" && actor.hangoutId) {
        const spot = spots.find((h) => h.id === actor.hangoutId);
        if (spot?.seated) {
          const spotPx = tileCenterPx(spot.tile);
          if (Math.hypot(actor.x - spotPx.x, actor.y - spotPx.y) <= 5) {
            actorSeatedBench.add(actor.id);
          }
        }
      }
    }

    // Y-sort all standing furniture + employees + active subagents + pet for authentic RPG depth
    const drawList: SceneDrawItem[] = [];

    if (curScene === "ktv") {
      appendKtvFurniture(drawList, ctx, pack, sim.tick, deskStatus, deskSeated);
    } else if (curScene === "playground") {
      appendPlaygroundFurniture(drawList, ctx, pack, sim.tick, deskStatus, deskSeated);
    } else if (curScene === "beach") {
      appendBeachFurniture(drawList, ctx, pack, sim.tick, deskStatus, deskSeated);
    } else {
      // Classic Pixel Office furniture
      for (const desk of sim.map.deskSlots) {
        const status = deskStatus.get(desk.index) ?? null;
        drawList.push({
          sortY: desk.deskRow * TILE_SIZE + 14,
          draw: () =>
            drawPixelWorkstation(
              ctx,
              pack,
              desk.deskCol,
              desk.deskRow,
              status,
              desk.index,
              sim.tick,
              darkRef.current
            ),
        });
        const chairSortY = deskSeated.has(desk.index)
          ? desk.seat.row * TILE_SIZE + 13
          : desk.seat.row * TILE_SIZE + 10;
        drawList.push({
          sortY: chairSortY,
          draw: () => drawPixelChair(ctx, pack, desk.seat.col, desk.seat.row),
        });
      }

      drawList.push({ sortY: 3 * TILE_SIZE + 14, draw: () => drawPantryCounter(ctx, pack, sim.tick) });
      drawList.push({ sortY: 6 * TILE_SIZE + 14, draw: () => drawPantryBistroTable(ctx, pack) });
      drawList.push({ sortY: 9 * TILE_SIZE + 14, draw: () => drawLoungeSofa(ctx, pack) });
      drawList.push({ sortY: 10 * TILE_SIZE + 14, draw: () => drawLoungeSideSofa(ctx, pack) });
      drawList.push({ sortY: 12 * TILE_SIZE + 14, draw: () => drawLoungeCoffeeTable(ctx, pack) });
      if (pack) {
        const f = pack.furniture;
        drawList.push({ sortY: 6 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.cushionedBench, 23 * TILE_SIZE, 6 * TILE_SIZE) });
        drawList.push({ sortY: 8 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.bookshelf, 21 * TILE_SIZE, 8 * TILE_SIZE - 1) });
        drawList.push({ sortY: 8 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.bin, 23 * TILE_SIZE, 8 * TILE_SIZE) });
        drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.bookshelf, 4 * TILE_SIZE, 13 * TILE_SIZE - 1) });
        drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.woodenBench, 15 * TILE_SIZE, 13 * TILE_SIZE) });
        drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.pot, 16 * TILE_SIZE, 13 * TILE_SIZE) });
        drawList.push({ sortY: 2 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.plant, 1 * TILE_SIZE, 1 * TILE_SIZE + 2) });
        drawList.push({ sortY: 2 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.cactus, 24 * TILE_SIZE, 1 * TILE_SIZE + 2) });
        drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawDecorSprite(ctx, f.plant2, 1 * TILE_SIZE, 12 * TILE_SIZE + 2) });
        drawList.push({ sortY: 13 * TILE_SIZE + 14, draw: () => drawDecorSprite(ctx, f.largePlant, 23 * TILE_SIZE, 11 * TILE_SIZE + 2) });
      }
    }

    // Autonomous Pet (`gitcat` or `shiba`)
    drawList.push({
      sortY: sim.cat.y + 4,
      draw: () =>
        drawPixelCat(
          ctx,
          pack,
          sim.cat.x,
          sim.cat.y,
          sim.cat.walking,
          sim.cat.facing,
          sim.tick,
          sim.cat.purrTimer > 0,
          curPet
        ),
    });

    // Walking / Typing / Reading / Lounging Employees
    for (const actor of sim.actors.values()) {
      const seatedOnBench = actorSeatedBench.has(actor.id);
      const seatedAtDesk = actorSeatedAtDesk.has(actor.id);
      drawList.push({
        sortY: actor.y + 4,
        draw: () =>
          drawPixelEmployee(
            ctx,
            pack,
            actor.x,
            actor.y,
            actor.id,
            actor.castIndex,
            actor.facing,
            actor.pose,
            actor.walkFrame,
            sim.tick,
            selectedIdRef.current === actor.id,
            seatedOnBench,
            seatedAtDesk,
            curCast
          ),
      });
      for (const sub of actor.subagents) {
        drawList.push({
          sortY: sub.y + 4,
          draw: () =>
            drawPixelSubagent(
              ctx,
              pack,
              sub.x,
              sub.y,
              sub.facing,
              sub.walking,
              sub.active,
              sim.tick,
              curCast
            ),
        });
      }
    }

    drawList.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawList) {
      item.draw();
    }

    // Synchronize crisp Retina HTML speech bubbles using cached dimensions (zero layout thrashing in RAF!)
    const { w, h } = stageSizeRef.current;
    if (w > 0 && h > 0) {
      const scaleX = w / LOGICAL_WIDTH;
      const scaleY = h / LOGICAL_HEIGHT;
      for (const [id, el] of bubbleRefs.current.entries()) {
        const actor = sim.actors.get(id);
        if (!actor || actor.leaving) {
          if (bubbleLastStyleRef.current.get(id) !== "hidden") {
            el.style.opacity = "0";
            bubbleLastStyleRef.current.set(id, "hidden");
          }
          continue;
        }
        const sz = bubbleSizesRef.current.get(id);
        const halfW = Math.max(40, (sz?.w ?? 140) / 2 + 6);
        const minTop = Math.max(28, (sz?.h ?? 36) + 6);
        const seatedBench = actorSeatedBench.has(actor.id);
        const rawX = actor.x * scaleX;
        const rawY = (actor.y - (seatedBench ? 35 : 28)) * scaleY;
        const clampedX = Math.max(halfW, Math.min(w - halfW, rawX));
        const clampedY = Math.max(minTop, Math.min(h - 6, rawY));
        const key = `${clampedX.toFixed(1)},${clampedY.toFixed(1)}`;
        if (bubbleLastStyleRef.current.get(id) !== key) {
          el.style.opacity = "1";
          el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
          bubbleLastStyleRef.current.set(id, key);
        }
      }

      if (catHintRef.current) {
        if (sim.cat.purrTimer > 0) {
          const cx = Math.max(42, Math.min(w - 42, sim.cat.x * scaleX));
          const cy = Math.max(26, (sim.cat.y - 18) * scaleY);
          const ckey = `${cx.toFixed(1)},${cy.toFixed(1)}`;
          if (catLastStyleRef.current !== ckey) {
            catHintRef.current.style.opacity = "1";
            catHintRef.current.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -100%)`;
            catLastStyleRef.current = ckey;
          }
        } else if (catLastStyleRef.current !== "hidden") {
          catHintRef.current.style.opacity = "0";
          catLastStyleRef.current = "hidden";
        }
      }
    }
  }, []);

  // Load MIT pixel sprite pack once, rebuild active scene backdrop, and repaint
  useEffect(() => {
    let mounted = true;
    loadPixelAssets()
      .then((pack) => {
        if (!mounted) return;
        assetsRef.current = pack;
        backdropRef.current = buildSceneBackdrop(sceneIdRef.current, pack, darkRef.current);
        renderFrame();
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [renderFrame]);

  // Switch scene cleanly & rebuild cached backdrop when scene or theme changes
  useEffect(() => {
    simRef.current?.setScene(sceneId);
    backdropRef.current = buildSceneBackdrop(sceneId, assetsRef.current, dark);
    renderFrame();
  }, [sceneId, dark, renderFrame]);

  // Repaint immediately when cast or pet skin changes
  useEffect(() => {
    renderFrame();
  }, [castId, petId, renderFrame]);

  // Batch-measure bubble dimensions ONLY when React renders bubble content (never inside 60fps RAF)
  useLayoutEffect(() => {
    if (!visible) return;
    const stage = stageRef.current;
    if (stage) {
      stageSizeRef.current = { w: stage.clientWidth, h: stage.clientHeight };
    }
    const nextSizes = new Map<string, { w: number; h: number }>();
    for (const [id, el] of bubbleRefs.current.entries()) {
      nextSizes.set(id, { w: el.offsetWidth, h: el.offsetHeight });
    }
    bubbleSizesRef.current = nextSizes;
    bubbleLastStyleRef.current.clear();
    catLastStyleRef.current = "";
    renderFrame();
  }, [agents, selectedId, hoveredId, sceneId, visible, renderFrame]);

  // Sync live AgentCards into simulation (snapping cleanly when paused) and repaint immediately if visible
  useEffect(() => {
    const sim = simRef.current!;
    sim.syncAgents(agents, !motionEnabled);
    if (visible) renderFrame();
  }, [agents, motionEnabled, visible, renderFrame]);

  // Keep stage size & bubbles aligned on window/drawer resize even when animation is paused
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const updateSize = () => {
      stageSizeRef.current = { w: stage.clientWidth, h: stage.clientHeight };
      bubbleLastStyleRef.current.clear();
      catLastStyleRef.current = "";
      renderFrame();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [renderFrame]);

  // Adaptive RAF loop: full 60fps while walking, 20fps while stationary; stopped when hidden/paused
  useEffect(() => {
    if (!motionEnabled || !visible) return;
    const sim = simRef.current;
    if (!sim) return;

    let rafId = 0;
    let lastTime = performance.now();
    let accumIdleMs = 0;

    const loop = (now: number) => {
      const elapsedMs = now - lastTime;
      lastTime = now;
      const dt = elapsedMs / 1000;
      sim.step(dt);

      if (sim.isAnyMoving()) {
        accumIdleMs = 0;
        renderFrame();
      } else {
        accumIdleMs += elapsedMs;
        if (accumIdleMs >= 50) {
          accumIdleMs = 0;
          renderFrame();
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    const start = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(loop);
    };

    const stop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };

    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [motionEnabled, visible, renderFrame]);

  // Hit-testing when clicking directly on pixel characters or the pet
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas || !sim) return;
    const rect = canvas.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;

    if (Math.hypot(lx - sim.cat.x, ly - (sim.cat.y - 6)) <= 13) {
      sim.petCat();
      renderFrame();
      onPetCat?.();
      return;
    }

    const activeActors = Array.from(sim.actors.values()).filter((a) => !a.leaving);
    const spots = sim.map.hangoutSpots;
    const sorted = activeActors.sort((a, b) => b.y - a.y);
    for (const actor of sorted) {
      const spot = actor.hangoutId ? spots.find((h) => h.id === actor.hangoutId) : undefined;
      const seatedBench =
        actor.pose !== "walk" &&
        !!spot?.seated &&
        Math.hypot(actor.x - tileCenterPx(spot.tile).x, actor.y - tileCenterPx(spot.tile).y) <= 5;
      const topY = seatedBench ? actor.y - 34 : actor.y - 26;
      const botY = seatedBench ? actor.y - 3 : actor.y + 5;
      if (Math.abs(lx - actor.x) <= 10 && ly >= topY && ly <= botY) {
        onSelect(actor.card);
        return;
      }
    }

    onClearSelection();
  };

  const sceneMeta = getSceneMeta(sceneId);
  const petMeta = getPetMeta(petId);
  const activeSpots = getSceneMap(sceneId).hangoutSpots;

  return (
    <div className="pixel-office-shell">
      <div ref={stageRef} className="pixel-stage">
        <canvas
          ref={canvasRef}
          width={LOGICAL_WIDTH}
          height={LOGICAL_HEIGHT}
          className="pixel-canvas"
          onClick={handleCanvasClick}
          aria-label={`像素风 2D ${sceneMeta.name}`}
        />

        {/* Retina Native-Font Speech Bubbles Glued Above Walking Pixel Employees */}
        <div className="pixel-overlay" aria-label="在岗员工实时气泡">
          {agents.map((agent) => {
            const isSelected = selectedId === agent.id;
            const isHovered = hoveredId === agent.id;
            const showFull = agent.status !== "idle" || isSelected || isHovered;
            const simActor = simRef.current?.actors.get(agent.id);
            const hangoutLabel = simActor?.hangoutId
              ? activeSpots.find((h) => h.id === simActor.hangoutId)?.label
              : null;
            const subLine =
              agent.status === "idle" && hangoutLabel
                ? `☕ ${hangoutLabel}`
                : agent.actionText;

            return (
              <button
                key={agent.id}
                type="button"
                ref={(el) => {
                  if (el) bubbleRefs.current.set(agent.id, el);
                  else bubbleRefs.current.delete(agent.id);
                }}
                className={`pixel-bubble status-${agent.status} ${
                  isSelected ? "selected" : ""
                } ${showFull ? "expanded" : "compact"}`}
                onMouseEnter={() => setHoveredId(agent.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === agent.id ? null : cur))}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(agent);
                }}
                aria-label={`${agent.title} — ${agent.actionText}`}
              >
                <div className="pixel-bubble-top">
                  <span className={`source-dot ${agent.source}`} />
                  <span className="pixel-bubble-title">{agent.title}</span>
                  {agent.subagents.length > 0 && (
                    <span className="pixel-sub-count">+{agent.subagents.length}</span>
                  )}
                </div>
                {showFull && <div className="pixel-bubble-action">{subLine}</div>}
              </button>
            );
          })}

          <div ref={catHintRef} className="cat-purr-bubble" aria-hidden="true">
            {petMeta.purrBubble}
          </div>
        </div>
      </div>

      <div className="pixel-legend">
        <span>
          <i className="source-dot antigravity" /> Antigravity
        </span>
        <span>
          <i className="source-dot codex" /> Codex
        </span>
        <span>
          <i className="source-dot claude-code" /> Claude Code
        </span>
        <span className="pixel-legend-tip">
          · 干活自动入座 · 思考看文档/踱步 · 空闲四处摸鱼 · {petMeta.legendTip} · 点任意小人看详情
        </span>
      </div>
    </div>
  );
}
