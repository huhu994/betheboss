import type { AgentCard, SceneId } from "../types";
import { CAST_MEMBER_COUNT, type ActorPose, type Facing } from "./pixelArtRenderer";
import {
  ROOM_COLS,
  ROOM_ROWS,
  TILE_SIZE,
  findPath,
  getSceneMap,
  isWalkable,
  tileCenterPx,
  type HangoutSpot,
  type SceneMapConfig,
  type TilePos,
} from "./roomMap";

export interface SimSubagent {
  id: string;
  role: string;
  active: boolean;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  path: TilePos[];
  facing: Facing;
  walking: boolean;
  leaving: boolean;
}

export interface SimActor {
  id: string;
  card: AgentCard;
  /** Assigned workstation index (>= 0), or -1 when idle / standing on an overflow floor tile. */
  deskIndex: number;
  castIndex: number;
  x: number;
  y: number;
  path: TilePos[];
  facing: Facing;
  pose: ActorPose;
  walkFrame: number;
  walkAccum: number;
  /** Seconds remaining before picking a new idle hangout or thinking pace. */
  behaviorTimer: number;
  hangoutId: string | null;
  /** Exclusive fallback floor tile when all named hangout spots or desks are occupied. */
  overflowTile: TilePos | null;
  overflowFacing: Facing;
  leaving: boolean;
  subagents: SimSubagent[];
}

export interface SimCat {
  x: number;
  y: number;
  path: TilePos[];
  facing: Facing;
  walking: boolean;
  waitTimer: number;
  purrTimer: number;
}

const WALK_SPEED_PX_PER_SEC = 44;
const CAT_SPEED_PX_PER_SEC = 26;
const OVERFLOW_FACINGS: readonly Facing[] = ["down", "left", "right"];

function hashIdx(s: string, mod: number): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (h * 33) ^ s.charCodeAt(i);
  }
  return Math.abs(h) % mod;
}

function tileKey(t: TilePos): string {
  return `${t.col},${t.row}`;
}

function isActiveStatus(status: AgentCard["status"]): boolean {
  return status === "working" || status === "waiting" || status === "thinking";
}

function pickOverflowFacing(seed: string): Facing {
  return OVERFLOW_FACINGS[hashIdx(seed, OVERFLOW_FACINGS.length)];
}

export class OfficeSimulation {
  actors: Map<string, SimActor> = new Map();
  cat: SimCat;
  tick = 0;
  map: SceneMapConfig;
  private elapsedSec = 0;
  private initialized = false;
  private rngState = 1337;

  constructor(sceneId: SceneId = "office") {
    this.map = getSceneMap(sceneId);
    const startCat = tileCenterPx(this.map.catWaypoints[0]);
    this.cat = {
      x: startCat.x,
      y: startCat.y,
      path: [],
      facing: "right",
      walking: false,
      waitTimer: 6,
      purrTimer: 0,
    };
  }

  /** Switch to another unlocked scene map and smoothly place all actors & pet onto distinct valid tiles. */
  setScene(sceneId: SceneId): void {
    if (this.map.id === sceneId) return;
    this.map = getSceneMap(sceneId);

    const remaining: SimActor[] = [];
    for (const [id, actor] of Array.from(this.actors.entries())) {
      if (actor.leaving) {
        this.actors.delete(id);
        continue;
      }
      remaining.push(actor);
    }

    const usedDesks = new Set<number>();
    const usedHangouts = new Set<string>();
    const usedTiles = new Map<string, TilePos>();

    // Phase 1: Active workers claim physical desks first
    const overflowActive: SimActor[] = [];
    const overflowIdle: SimActor[] = [];

    for (const actor of remaining) {
      actor.deskIndex = -1;
      actor.hangoutId = null;
      actor.overflowTile = null;

      if (isActiveStatus(actor.card.status)) {
        const deskIdx = this.pickFreeDesk(actor.id, usedDesks);
        if (deskIdx >= 0) {
          actor.deskIndex = deskIdx;
          const seat = this.map.deskSlots[deskIdx].seat;
          usedTiles.set(tileKey(seat), seat);
        } else {
          overflowActive.push(actor);
        }
      }
    }

    // Phase 2: Idle actors claim named hangout spots next
    for (const actor of remaining) {
      if (isActiveStatus(actor.card.status)) continue;
      const spot = this.pickFreeHangout(actor.id, usedHangouts, usedTiles);
      if (spot) {
        actor.hangoutId = spot.id;
      } else {
        overflowIdle.push(actor);
      }
    }

    // Phase 3: Overflow actors pick open floor tiles knowing every occupied desk & hangout tile
    for (const actor of [...overflowActive, ...overflowIdle]) {
      actor.overflowTile = this.pickFreeFloorTile(actor.id, usedTiles);
      actor.overflowFacing = pickOverflowFacing(actor.id);
    }

    for (const actor of remaining) {
      this.placeActorAtCurrentAssignment(actor);
      this.syncSubagents(actor, true);
    }

    const startCat = tileCenterPx(this.map.catWaypoints[0]);
    this.cat.x = startCat.x;
    this.cat.y = startCat.y;
    this.cat.path = [];
    this.cat.walking = false;
    this.cat.waitTimer = 4;
  }

  private rand(): number {
    // Deterministic lightweight LCG so animations feel lively and smooth
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 0xffffffff;
  }

  private actorReservedTile(actor: SimActor): TilePos | null {
    if (actor.leaving) return null;
    if (actor.deskIndex >= 0 && actor.deskIndex < this.map.deskSlots.length) {
      return this.map.deskSlots[actor.deskIndex].seat;
    }
    if (actor.hangoutId) {
      const spot = this.map.hangoutSpots.find((h) => h.id === actor.hangoutId);
      if (spot) return spot.tile;
    }
    if (actor.overflowTile) {
      return actor.overflowTile;
    }
    return null;
  }

  private collectOccupied(excludeId?: string): {
    usedDesks: Set<number>;
    usedHangouts: Set<string>;
    usedTiles: Map<string, TilePos>;
  } {
    const usedDesks = new Set<number>();
    const usedHangouts = new Set<string>();
    const usedTiles = new Map<string, TilePos>();

    for (const other of this.actors.values()) {
      if (other.leaving || other.id === excludeId) continue;
      if (other.deskIndex >= 0 && other.deskIndex < this.map.deskSlots.length) {
        usedDesks.add(other.deskIndex);
      }
      if (other.hangoutId) {
        usedHangouts.add(other.hangoutId);
      }
      const res = this.actorReservedTile(other);
      if (res) {
        usedTiles.set(tileKey(res), res);
      }
      if (other.path.length === 0) {
        const cur = this.currentTile(other);
        usedTiles.set(tileKey(cur), cur);
      } else {
        const dest = other.path[other.path.length - 1];
        usedTiles.set(tileKey(dest), dest);
      }
    }

    return { usedDesks, usedHangouts, usedTiles };
  }

  private pickFreeDesk(id: string, usedDesks: Set<number>): number {
    const desks = this.map.deskSlots;
    if (desks.length === 0) return -1;
    const preferred = hashIdx(id, desks.length);
    for (let offset = 0; offset < desks.length; offset++) {
      const idx = (preferred + offset) % desks.length;
      if (!usedDesks.has(idx)) {
        usedDesks.add(idx);
        return idx;
      }
    }
    return -1;
  }

  private pickFreeHangout(
    id: string,
    usedHangouts: Set<string>,
    usedTiles: Map<string, TilePos>
  ): HangoutSpot | null {
    const spots = this.map.hangoutSpots;
    if (spots.length === 0) return null;
    const preferred = hashIdx(id, spots.length);
    for (let offset = 0; offset < spots.length; offset++) {
      const spot = spots[(preferred + offset) % spots.length];
      if (!usedHangouts.has(spot.id) && !usedTiles.has(tileKey(spot.tile))) {
        usedHangouts.add(spot.id);
        usedTiles.set(tileKey(spot.tile), spot.tile);
        return spot;
      }
    }
    return null;
  }

  /**
   * Pick an unoccupied walkable floor tile maximizing visual separation (>= 2 tiles apart whenever possible),
   * avoiding desk chairs, helper spots, named hangout spots, and the front door.
   */
  private pickFreeFloorTile(seed: string, usedTiles: Map<string, TilePos>): TilePos {
    const reservedSpecial = new Set<string>([tileKey(this.map.doorTile)]);
    const paceTiles = new Set<string>();
    for (const desk of this.map.deskSlots) {
      reservedSpecial.add(tileKey(desk.seat));
      reservedSpecial.add(tileKey(desk.helperSpot));
      paceTiles.add(tileKey(desk.paceSpot));
    }
    for (const spot of this.map.hangoutSpots) {
      reservedSpecial.add(tileKey(spot.tile));
    }

    const occupiedList = Array.from(usedTiles.values());
    let bestTier = 99;
    let bestScore = -1;
    let bestTile: TilePos | null = null;

    for (let row = 2; row < ROOM_ROWS - 1; row++) {
      for (let col = 1; col < ROOM_COLS - 1; col++) {
        if (!this.map.walkableGrid[row][col]) continue;
        const key = `${col},${row}`;
        if (usedTiles.has(key)) continue;

        let minDistSq = 999;
        let minChebyshev = 999;
        for (const occ of occupiedList) {
          const dc = Math.abs(col - occ.col);
          const dr = Math.abs(row - occ.row);
          const dSq = dc * dc + dr * dr;
          const cheb = Math.max(dc, dr);
          if (dSq < minDistSq) minDistSq = dSq;
          if (cheb < minChebyshev) minChebyshev = cheb;
        }

        const isSpecial = reservedSpecial.has(key);
        const isPace = paceTiles.has(key);

        let tier: number;
        if (!isSpecial && !isPace && minChebyshev >= 2) {
          tier = 0; // Best: open floor, >= 2 tiles (32px+) clear of every other sprite
        } else if (!isSpecial && minDistSq >= 2) {
          tier = 1; // Good: open floor, diagonal or farther (no vertical stacking)
        } else if (!isSpecial) {
          tier = 2; // Distinct open floor tile
        } else {
          tier = 3; // Extreme crowding fallback (>150 actors)
        }

        if (tier > bestTier) continue;
        const score = Math.min(minDistSq, 16) * 100 + hashIdx(`${seed}:${key}`, 97);
        if (tier < bestTier || score > bestScore) {
          bestTier = tier;
          bestScore = score;
          bestTile = { col, row };
        }
      }
    }

    const chosen = bestTile ?? this.map.doorTile;
    usedTiles.set(tileKey(chosen), chosen);
    return chosen;
  }

  /** Reconcile live backend AgentCards with walking actors (strictly 1 actor per tile; zero stacking). */
  syncAgents(agents: AgentCard[], instant = false): void {
    const activeIds = new Set(agents.map((a) => a.id));
    const desks = this.map.deskSlots;
    const usedDesks = new Set<number>();
    const usedCast = new Set<number>();
    const usedHangouts = new Set<string>();
    const usedTiles = new Map<string, TilePos>();
    const prevOverflowById = new Map<string, TilePos>();

    // Pass 1: Validate & preserve existing non-colliding assignments (freeing desks when idle)
    for (const card of agents) {
      const existing = this.actors.get(card.id);
      if (!existing) continue;

      existing.leaving = false;
      usedCast.add(existing.castIndex);
      if (existing.overflowTile) {
        prevOverflowById.set(card.id, existing.overflowTile);
      }

      if (isActiveStatus(card.status)) {
        existing.hangoutId = null;
        if (
          existing.deskIndex >= 0 &&
          existing.deskIndex < desks.length &&
          !usedDesks.has(existing.deskIndex)
        ) {
          usedDesks.add(existing.deskIndex);
          const seat = desks[existing.deskIndex].seat;
          usedTiles.set(tileKey(seat), seat);
          existing.overflowTile = null;
        } else {
          // Will claim a free desk in Pass 2 if one opened up, else reuse/pick an overflow tile
          existing.deskIndex = -1;
          existing.overflowTile = null;
        }
      } else {
        // Idle actors release their workstation so active workers never collide on desks
        existing.deskIndex = -1;
        if (existing.hangoutId) {
          const spot = this.map.hangoutSpots.find((h) => h.id === existing.hangoutId);
          if (spot && !usedHangouts.has(spot.id) && !usedTiles.has(tileKey(spot.tile))) {
            usedHangouts.add(spot.id);
            usedTiles.set(tileKey(spot.tile), spot.tile);
            existing.overflowTile = null;
          } else {
            existing.hangoutId = null;
          }
        }
        if (!existing.hangoutId && existing.overflowTile) {
          const ov = existing.overflowTile;
          if (isWalkable(ov.col, ov.row, this.map) && !usedTiles.has(tileKey(ov))) {
            usedTiles.set(tileKey(ov), ov);
          } else {
            existing.overflowTile = null;
          }
        }
      }
    }

    const pickCast = (id: string): number => {
      // Fill the 4 main leads (0..3) first, then crew (4..6)
      for (let slot = 0; slot < CAST_MEMBER_COUNT; slot++) {
        if (!usedCast.has(slot)) {
          usedCast.add(slot);
          return slot;
        }
      }
      return hashIdx(id, CAST_MEMBER_COUNT);
    };

    const doorPx = tileCenterPx(this.map.doorTile);

    // Pass 2a: Ensure every card has a SimActor entry, and claim physical desks / named hangouts first
    // so Pass 2b overflow floor picks know all claimed desks & hangouts and maintain full clearance.
    const statusChangedIds = new Set<string>();
    const reassignedIds = new Set<string>();
    const newlyCreatedIds = new Set<string>();
    const pendingOverflow: AgentCard[] = [];

    for (const card of agents) {
      let actor = this.actors.get(card.id);
      if (actor) {
        if (actor.card.status !== card.status) {
          statusChangedIds.add(card.id);
        }
        actor.card = card;
      } else {
        actor = {
          id: card.id,
          card,
          deskIndex: -1,
          castIndex: pickCast(card.id),
          x: doorPx.x,
          y: doorPx.y,
          path: [],
          facing: "up",
          pose: "stand",
          walkFrame: 0,
          walkAccum: 0,
          behaviorTimer: 4 + this.rand() * 5,
          hangoutId: null,
          overflowTile: null,
          overflowFacing: pickOverflowFacing(card.id),
          leaving: false,
          subagents: [],
        };
        this.actors.set(card.id, actor);
        newlyCreatedIds.add(card.id);
      }

      if (isActiveStatus(card.status)) {
        if (actor.deskIndex === -1) {
          const deskIdx = this.pickFreeDesk(card.id, usedDesks);
          if (deskIdx >= 0) {
            actor.deskIndex = deskIdx;
            actor.hangoutId = null;
            actor.overflowTile = null;
            const seat = desks[deskIdx].seat;
            usedTiles.set(tileKey(seat), seat);
            reassignedIds.add(card.id);
          } else {
            pendingOverflow.push(card);
          }
        }
      } else if (!actor.hangoutId && !actor.overflowTile) {
        const spot = this.pickFreeHangout(card.id, usedHangouts, usedTiles);
        if (spot) {
          actor.hangoutId = spot.id;
          actor.overflowTile = null;
          reassignedIds.add(card.id);
        } else {
          pendingOverflow.push(card);
        }
      }
    }

    // Pass 2b: Assign overflow floor tiles (active overflow first, then idle overflow)
    const orderedOverflow = [
      ...pendingOverflow.filter((c) => isActiveStatus(c.status)),
      ...pendingOverflow.filter((c) => !isActiveStatus(c.status)),
    ];
    for (const card of orderedOverflow) {
      const actor = this.actors.get(card.id);
      if (!actor) continue;
      if (isActiveStatus(card.status)) {
        const prevOv = prevOverflowById.get(card.id);
        if (
          prevOv &&
          isWalkable(prevOv.col, prevOv.row, this.map) &&
          !usedTiles.has(tileKey(prevOv))
        ) {
          actor.overflowTile = prevOv;
          usedTiles.set(tileKey(prevOv), prevOv);
        } else {
          actor.overflowTile = this.pickFreeFloorTile(card.id, usedTiles);
          actor.overflowFacing = pickOverflowFacing(card.id);
          reassignedIds.add(card.id);
        }
      } else {
        actor.hangoutId = null;
        actor.overflowTile = this.pickFreeFloorTile(card.id, usedTiles);
        actor.overflowFacing = pickOverflowFacing(card.id);
        reassignedIds.add(card.id);
      }
    }

    // Pass 2c: Apply movement / initial placement and sync subagents for all active cards
    for (const card of agents) {
      const actor = this.actors.get(card.id);
      if (!actor) continue;
      const isNew = newlyCreatedIds.has(card.id);
      const statusChanged = statusChangedIds.has(card.id);
      const reassigned = reassignedIds.has(card.id);

      if (isNew) {
        if (!this.initialized || instant) {
          this.placeActorAtCurrentAssignment(actor);
        } else {
          const dest = this.actorReservedTile(actor);
          actor.path = dest ? findPath(this.map.doorTile, dest, this.map) : [];
          actor.pose = "walk";
          actor.facing = "up";
        }
      } else if (instant && (statusChanged || reassigned)) {
        this.placeActorAtCurrentAssignment(actor);
      } else if (statusChanged || reassigned) {
        const dest = this.actorReservedTile(actor);
        if (dest) {
          actor.path = findPath(this.currentTile(actor), dest, this.map);
        }
        if (!isActiveStatus(card.status)) {
          actor.behaviorTimer = 5.5 + this.rand() * 6.5;
        }
      }

      this.syncSubagents(actor, instant);
    }

    // Agents no longer in office walk gracefully to the door (or disappear immediately when paused)
    for (const [id, actor] of Array.from(this.actors.entries())) {
      if (!activeIds.has(id)) {
        if (instant) {
          this.actors.delete(id);
        } else if (!actor.leaving) {
          actor.leaving = true;
          actor.deskIndex = -1;
          actor.hangoutId = null;
          actor.overflowTile = null;
          actor.path = findPath(this.currentTile(actor), this.map.doorTile, this.map);
          for (const sub of actor.subagents) {
            if (!sub.leaving) {
              sub.leaving = true;
              sub.active = false;
              sub.targetX = doorPx.x;
              sub.targetY = doorPx.y;
              sub.path = findPath(this.currentTile(sub), this.map.doorTile, this.map);
            }
          }
        }
      }
    }

    this.initialized = true;
  }

  private placeActorAtCurrentAssignment(actor: SimActor): void {
    actor.path = [];
    if (actor.deskIndex >= 0 && actor.deskIndex < this.map.deskSlots.length) {
      const desk = this.map.deskSlots[actor.deskIndex];
      const px = tileCenterPx(desk.seat);
      actor.x = px.x;
      actor.y = px.y;
      actor.facing = "up";
      actor.pose =
        actor.card.status === "waiting"
          ? "wait"
          : actor.card.status === "thinking"
            ? "think"
            : "type";
      return;
    }

    if (actor.hangoutId) {
      const spot = this.map.hangoutSpots.find((h) => h.id === actor.hangoutId);
      if (spot) {
        const px = tileCenterPx(spot.tile);
        actor.x = px.x;
        actor.y = px.y;
        actor.facing = spot.facing;
        actor.pose = spot.hasCoffee ? "coffee" : "stand";
        return;
      }
    }

    const tile = actor.overflowTile ?? this.map.doorTile;
    const px = tileCenterPx(tile);
    actor.x = px.x;
    actor.y = px.y;
    actor.facing = actor.overflowFacing;
    if (isActiveStatus(actor.card.status)) {
      actor.pose = actor.card.status === "waiting" ? "stand" : "think";
    } else {
      actor.pose = "coffee";
    }
  }

  private helperTileFor(actor: SimActor): TilePos {
    if (actor.deskIndex >= 0 && actor.deskIndex < this.map.deskSlots.length) {
      return this.map.deskSlots[actor.deskIndex].helperSpot;
    }
    const base = actor.overflowTile ?? this.actorReservedTile(actor) ?? this.map.doorTile;
    const neighbors: TilePos[] = [
      { col: base.col + 1, row: base.row },
      { col: base.col - 1, row: base.row },
      { col: base.col, row: base.row + 1 },
      { col: base.col, row: base.row - 1 },
    ];
    for (const n of neighbors) {
      if (isWalkable(n.col, n.row, this.map)) return n;
    }
    return base;
  }

  private syncSubagents(actor: SimActor, instant: boolean): void {
    const helperTile = this.helperTileFor(actor);
    const helperBase = tileCenterPx(helperTile);
    const doorPx = tileCenterPx(this.map.doorTile);
    const prevById = new Map(actor.subagents.map((s) => [s.id, s]));

    // Only physically display subagents that are actively working/thinking/waiting right now (up to 2)
    const liveSubs = actor.card.subagents
      .filter((sub) => sub.status !== "idle")
      .slice(0, 2);
    const liveIds = new Set(liveSubs.map((s) => s.id));

    const nextSubs: SimSubagent[] = liveSubs.map((sub, idx) => {
      const targetX = helperBase.x + idx * 8;
      const targetY = helperBase.y + (idx === 1 ? 4 : 0);
      const prev = prevById.get(sub.id);

      if (instant) {
        return {
          id: sub.id,
          role: sub.role,
          active: true,
          x: targetX,
          y: targetY,
          targetX,
          targetY,
          path: [],
          facing: "up",
          walking: false,
          leaving: false,
        };
      }

      if (prev) {
        const returning = prev.leaving;
        const movedTarget =
          Math.abs(prev.targetX - targetX) > 2 || Math.abs(prev.targetY - targetY) > 2;
        return {
          ...prev,
          role: sub.role,
          active: true,
          targetX,
          targetY,
          path:
            returning || movedTarget
              ? findPath(this.currentTile(prev), helperTile, this.map)
              : prev.path,
          leaving: false,
        };
      }

      const spawnAtDoor = this.initialized;
      return {
        id: sub.id,
        role: sub.role,
        active: true,
        x: spawnAtDoor ? doorPx.x : targetX,
        y: spawnAtDoor ? doorPx.y : targetY,
        targetX,
        targetY,
        path: spawnAtDoor ? findPath(this.map.doorTile, helperTile, this.map) : [],
        facing: "up",
        walking: spawnAtDoor,
        leaving: false,
      };
    });

    // Previously active subagents that just finished walk cleanly out the door
    if (!instant) {
      for (const prev of actor.subagents) {
        if (liveIds.has(prev.id)) continue;
        if (!prev.leaving) {
          nextSubs.push({
            ...prev,
            active: false,
            targetX: doorPx.x,
            targetY: doorPx.y,
            path: findPath(this.currentTile(prev), this.map.doorTile, this.map),
            leaving: true,
          });
        } else {
          nextSubs.push(prev);
        }
      }
    }

    actor.subagents = nextSubs;
  }

  private currentTile(actor: { x: number; y: number }): TilePos {
    return {
      col: Math.floor(actor.x / TILE_SIZE),
      row: Math.floor(actor.y / TILE_SIZE),
    };
  }

  private walkOrSnapToTile(actor: SimActor, target: TilePos): boolean {
    const px = tileCenterPx(target);
    if (Math.hypot(actor.x - px.x, actor.y - px.y) <= 4) {
      return true;
    }
    const path = findPath(this.currentTile(actor), target, this.map);
    if (path.length > 0) {
      actor.path = path;
      return false;
    }
    actor.x = px.x;
    actor.y = px.y;
    return true;
  }

  petCat(): void {
    this.cat.purrTimer = 2.6;
    this.cat.walking = false;
    this.cat.path = [];
    this.cat.waitTimer = 4;
  }

  /** Returns true when any sprite is actively walking or reacting (used for adaptive 60fps vs 20fps). */
  isAnyMoving(): boolean {
    if (this.cat.path.length > 0 || this.cat.walking || this.cat.purrTimer > 0) {
      return true;
    }
    for (const actor of this.actors.values()) {
      if (actor.path.length > 0 || actor.pose === "walk") return true;
      for (const sub of actor.subagents) {
        if (sub.path.length > 0 || sub.walking) return true;
      }
    }
    return false;
  }

  /** Advance simulation by `dtSec` seconds (clamped for tab switches). */
  step(dtSec: number): void {
    const dt = Math.min(dtSec, 0.1);
    this.elapsedSec += dt;
    this.tick = Math.floor(this.elapsedSec * 60);

    const toRemove: string[] = [];

    for (const actor of this.actors.values()) {
      // 1. Move along BFS path if walking
      if (actor.path.length > 0) {
        const nextTile = actor.path[0];
        const target = tileCenterPx(nextTile);
        const dx = target.x - actor.x;
        const dy = target.y - actor.y;
        const dist = Math.hypot(dx, dy);
        const move = WALK_SPEED_PX_PER_SEC * dt;

        actor.pose = "walk";
        if (Math.abs(dx) > Math.abs(dy)) {
          actor.facing = dx > 0 ? "right" : "left";
        } else if (Math.abs(dy) > 0.1) {
          actor.facing = dy > 0 ? "down" : "up";
        }

        actor.walkAccum += dt;
        if (actor.walkAccum >= 0.14) {
          actor.walkAccum = 0;
          actor.walkFrame = (actor.walkFrame + 1) % 4;
        }

        if (dist <= move) {
          actor.x = target.x;
          actor.y = target.y;
          actor.path.shift();
        } else {
          actor.x += (dx / dist) * move;
          actor.y += (dy / dist) * move;
        }
      } else {
        // Arrived!
        if (actor.leaving) {
          toRemove.push(actor.id);
          continue;
        }

        const status = actor.card.status;

        if (isActiveStatus(status)) {
          if (actor.deskIndex >= 0 && actor.deskIndex < this.map.deskSlots.length) {
            const desk = this.map.deskSlots[actor.deskIndex];
            if (status === "working") {
              if (this.walkOrSnapToTile(actor, desk.seat)) {
                actor.pose = "type";
                actor.facing = "up";
              }
            } else if (status === "waiting") {
              if (this.walkOrSnapToTile(actor, desk.seat)) {
                actor.pose = "wait";
                actor.facing = "up";
              }
            } else {
              // Thinking: gently pace between desk seat and paceSpot (only if paceSpot is unoccupied!)
              const cur = this.currentTile(actor);
              const atSeat = cur.col === desk.seat.col && cur.row === desk.seat.row;
              const atPace = cur.col === desk.paceSpot.col && cur.row === desk.paceSpot.row;
              if (!atSeat && !atPace) {
                this.walkOrSnapToTile(actor, desk.seat);
              } else {
                actor.pose = "think";
                actor.facing = atSeat
                  ? "up"
                  : desk.paceSpot.row > desk.deskRow
                    ? "up"
                    : "down";
                actor.behaviorTimer -= dt;
                if (actor.behaviorTimer <= 0) {
                  if (atSeat) {
                    const { usedTiles } = this.collectOccupied(actor.id);
                    if (!usedTiles.has(tileKey(desk.paceSpot))) {
                      actor.path = findPath(cur, desk.paceSpot, this.map);
                    }
                  } else {
                    actor.path = findPath(cur, desk.seat, this.map);
                  }
                  actor.behaviorTimer = 3.5 + this.rand() * 3.5;
                }
              }
            }
          } else {
            // Overflow active worker (all desks occupied): stand grounded at exclusive floor tile
            const tile = actor.overflowTile;
            if (tile && this.walkOrSnapToTile(actor, tile)) {
              actor.pose = status === "waiting" ? "stand" : "think";
              actor.facing = actor.overflowFacing;
            }
          }
        } else {
          // IDLE: relax exclusively at assigned hangout spot or spaced open floor tile!
          const spot = actor.hangoutId
            ? this.map.hangoutSpots.find((h) => h.id === actor.hangoutId)
            : undefined;
          const targetTile = spot ? spot.tile : actor.overflowTile;

          if (targetTile && !this.walkOrSnapToTile(actor, targetTile)) {
            // Walking back to assigned spot
          } else {
            if (spot) {
              actor.facing = spot.facing;
              actor.pose = spot.hasCoffee ? "coffee" : "stand";
            } else {
              actor.facing = actor.overflowFacing;
              actor.pose = "coffee";
            }

            actor.behaviorTimer -= dt;
            if (actor.behaviorTimer <= 0) {
              const { usedHangouts, usedTiles } = this.collectOccupied(actor.id);
              const freeSpots = this.map.hangoutSpots.filter(
                (h) =>
                  h.id !== actor.hangoutId &&
                  !usedHangouts.has(h.id) &&
                  !usedTiles.has(tileKey(h.tile))
              );
              if (freeSpots.length > 0) {
                const chosen = freeSpots[Math.floor(this.rand() * freeSpots.length)];
                actor.hangoutId = chosen.id;
                actor.overflowTile = null;
                actor.path = findPath(this.currentTile(actor), chosen.tile, this.map);
              } else if (!actor.hangoutId) {
                // Overflow idle actor can stroll to another unoccupied spaced floor tile
                if (actor.overflowTile) {
                  usedTiles.set(tileKey(actor.overflowTile), actor.overflowTile);
                }
                const nextFloor = this.pickFreeFloorTile(`${actor.id}:${this.tick}`, usedTiles);
                if (!actor.overflowTile || tileKey(nextFloor) !== tileKey(actor.overflowTile)) {
                  actor.overflowTile = nextFloor;
                  actor.overflowFacing = pickOverflowFacing(`${actor.id}:${this.tick}`);
                  actor.path = findPath(this.currentTile(actor), nextFloor, this.map);
                }
              }
              actor.behaviorTimer = 5.5 + this.rand() * 6.5;
            }
          }
        }
      }

      // Walk subagents along BFS aisles to helper spot (or out the door once done)
      const keptSubs: SimSubagent[] = [];
      for (const sub of actor.subagents) {
        if (sub.path.length > 0) {
          const next = tileCenterPx(sub.path[0]);
          const sdx = next.x - sub.x;
          const sdy = next.y - sub.y;
          const sdist = Math.hypot(sdx, sdy);
          const smove = WALK_SPEED_PX_PER_SEC * dt;
          sub.walking = true;
          if (Math.abs(sdx) > Math.abs(sdy)) {
            sub.facing = sdx > 0 ? "right" : "left";
          } else if (Math.abs(sdy) > 0.1) {
            sub.facing = sdy > 0 ? "down" : "up";
          }
          if (sdist <= smove) {
            sub.x = next.x;
            sub.y = next.y;
            sub.path.shift();
          } else {
            sub.x += (sdx / sdist) * smove;
            sub.y += (sdy / sdist) * smove;
          }
          keptSubs.push(sub);
          continue;
        }

        if (sub.leaving) {
          // Reached the door — depart cleanly
          continue;
        }

        // Final micro-alignment to exact helper slot coordinates
        const sdx = sub.targetX - sub.x;
        const sdy = sub.targetY - sub.y;
        const sdist = Math.hypot(sdx, sdy);
        if (sdist > 1) {
          const smove = Math.min(sdist, WALK_SPEED_PX_PER_SEC * dt);
          sub.x += (sdx / sdist) * smove;
          sub.y += (sdy / sdist) * smove;
          sub.walking = true;
          if (Math.abs(sdx) > Math.abs(sdy)) {
            sub.facing = sdx > 0 ? "right" : "left";
          } else {
            sub.facing = sdy > 0 ? "down" : "up";
          }
        } else {
          sub.x = sub.targetX;
          sub.y = sub.targetY;
          sub.walking = false;
          sub.facing = "up";
        }
        keptSubs.push(sub);
      }
      actor.subagents = keptSubs;
    }

    for (const id of toRemove) {
      this.actors.delete(id);
    }

    // 2. Autonomous Office Cat loop
    if (this.cat.purrTimer > 0) {
      this.cat.purrTimer = Math.max(0, this.cat.purrTimer - dt);
    }
    if (this.cat.path.length > 0) {
      this.cat.walking = true;
      const next = tileCenterPx(this.cat.path[0]);
      const dx = next.x - this.cat.x;
      const dy = next.y - this.cat.y;
      const dist = Math.hypot(dx, dy);
      const move = CAT_SPEED_PX_PER_SEC * dt;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.cat.facing = dx > 0 ? "right" : "left";
      } else if (Math.abs(dy) > 0.1) {
        this.cat.facing = dy > 0 ? "down" : "up";
      }
      if (dist <= move) {
        this.cat.x = next.x;
        this.cat.y = next.y;
        this.cat.path.shift();
      } else {
        this.cat.x += (dx / dist) * move;
        this.cat.y += (dy / dist) * move;
      }
    } else {
      this.cat.walking = false;
      this.cat.waitTimer -= dt;
      if (this.cat.waitTimer <= 0) {
        const wps = this.map.catWaypoints;
        const dest = wps[Math.floor(this.rand() * wps.length)];
        this.cat.path = findPath(this.currentTile(this.cat), dest, this.map);
        this.cat.waitTimer = 7 + this.rand() * 9;
      }
    }
  }
}
