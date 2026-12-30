import type { AgentStatus } from "../types";
import type { PixelAssetPack } from "./pixelArtRenderer";
import {
  DESK_SLOTS,
  DOOR_TILE,
  KTV_DESK_SLOTS,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  ROOM_COLS,
  ROOM_ROWS,
  TILE_SIZE,
} from "./roomMap";

export interface SceneDrawItem {
  sortY: number;
  draw: () => void;
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

// ============================================================================
// 1. NEON LIVEHOUSE / KTV BOOTH (`ktv`)
// ============================================================================
export function buildKtvBackdrop(
  pack: PixelAssetPack | null,
  dark: boolean
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;

  const pal = dark
    ? {
        outer: "#0e0b1a",
        wallTop: "#1a1330",
        wallLow: "#140f26",
        trim: "#3b2369",
        stagePlankA: "#241936",
        stagePlankB: "#1e142e",
        stageSeam: "#140d21",
        vipCarpet: "#2b163d",
        vipDiamond: "#3a1e52",
        barTileA: "#1b1d33",
        barTileB: "#141628",
      }
    : {
        outer: "#2a1d3d",
        wallTop: "#3b2859",
        wallLow: "#2e1f47",
        trim: "#6d45a6",
        stagePlankA: "#4a335c",
        stagePlankB: "#422d52",
        stageSeam: "#322040",
        vipCarpet: "#572959",
        vipDiamond: "#6b336e",
        barTileA: "#373252",
        barTileB: "#2d2845",
      };

  px(ctx, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, pal.outer);

  // Floor tiles: left livehouse wood stage (cols 1..18), top-right VIP KTV carpet (rows 2..8), bottom-right bar tiles (rows 9..13)
  for (let r = 2; r < ROOM_ROWS - 1; r++) {
    for (let c = 1; c < ROOM_COLS - 1; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      if (c <= 18) {
        px(ctx, x, y, 16, 16, (r + c) % 2 === 0 ? pal.stagePlankA : pal.stagePlankB);
        px(ctx, x, y + 7, 16, 1, pal.stageSeam);
        px(ctx, x, y + 15, 16, 1, pal.stageSeam);
        px(ctx, x + ((r % 2) * 8), y, 1, 7, pal.stageSeam);
      } else if (r <= 8) {
        px(ctx, x, y, 16, 16, pal.vipCarpet);
        px(ctx, x + 7, y + 7, 2, 2, pal.vipDiamond);
        px(ctx, x, y, 2, 2, pal.vipDiamond);
      } else {
        px(ctx, x, y, 16, 16, (r + c) % 2 === 0 ? pal.barTileA : pal.barTileB);
      }
    }
  }

  // Glowing neon zone floor strips
  px(ctx, 19 * TILE_SIZE - 1, 2 * TILE_SIZE, 2, 12 * TILE_SIZE, "#a855f7");
  px(ctx, 19 * TILE_SIZE, 9 * TILE_SIZE - 1, 6 * TILE_SIZE, 2, "#ec4899");

  // Raised Decorative Music Stage replacing Row A (cols 2..16, rows 2..3 => x=32..272, y=32..64)
  const stX = 2 * TILE_SIZE;
  const stY = 2 * TILE_SIZE;
  const stW = 15 * TILE_SIZE;
  const stH = 2 * TILE_SIZE;
  // Dark backstage acoustic velvet curtain along upper edge
  px(ctx, stX, stY - 2, stW, 6, "#160a24");
  for (let cx = stX + 4; cx < stX + stW - 4; cx += 12) {
    px(ctx, cx, stY - 2, 5, 5, "#2b1242");
  }
  // Raised polished stage timber deck
  px(ctx, stX, stY + 2, stW, stH - 6, dark ? "#2a1b42" : "#51356e");
  for (let sx = stX + 2; sx < stX + stW - 2; sx += 16) {
    px(ctx, sx, stY + 2, 1, stH - 6, dark ? "#1d1230" : "#3d2554");
  }
  px(ctx, stX, stY + 14, stW, 1, dark ? "#1d1230" : "#3d2554");
  // Stage front vertical drop apron + bright neon edge strip + side stairs
  px(ctx, stX - 1, stY + stH - 5, stW + 2, 6, "#0f0a1a");
  px(ctx, stX, stY + stH - 5, stW, 2, "#f472b6"); // glowing pink front lip
  px(ctx, stX + 8, stY + stH - 2, stW - 16, 1, "#22d3ee"); // cyan under-glow
  // Left & right stage access steps
  px(ctx, stX - 4, stY + stH - 8, 5, 8, "#31204a");
  px(ctx, stX - 4, stY + stH - 5, 5, 1, "#6d45a6");
  px(ctx, stX + stW - 1, stY + stH - 8, 5, 8, "#31204a");
  px(ctx, stX + stW - 1, stY + stH - 5, 5, 1, "#6d45a6");

  // Top concert acoustic wall (y = 0..31)
  const wallW = (ROOM_COLS - 2) * TILE_SIZE;
  px(ctx, TILE_SIZE, 0, wallW, 4, pal.outer);
  px(ctx, TILE_SIZE, 4, wallW, 16, pal.wallTop);
  px(ctx, TILE_SIZE, 20, wallW, 9, pal.wallLow);
  px(ctx, TILE_SIZE, 29, wallW, 3, pal.trim);

  // Overhead steel lighting truss bar & 4 stage par-can spotlights above stage
  px(ctx, stX + 6, 26, stW - 12, 3, "#18181b");
  px(ctx, stX + 6, 27, stW - 12, 1, "#475569");
  for (const [lx, lc] of [[68, "#f472b6"], [120, "#facc15"], [184, "#38bdf8"], [236, "#ef4444"]] as const) {
    px(ctx, lx - 3, 25, 6, 5, "#0f172a");
    px(ctx, lx - 2, 28, 4, 2, lc);
  }

  // Acoustic foam diamond ribs along concert wall
  for (let wx = 20; wx < 280; wx += 12) {
    px(ctx, wx, 6, 8, 12, "rgba(0,0,0,0.18)");
  }

  // Neon "LIVE" pixel sign centered on the livehouse wall (cols 5..11)
  px(ctx, 84, 6, 108, 18, "#0f0a1e");
  px(ctx, 85, 7, 106, 16, "#1f1238");
  px(ctx, 84, 6, 108, 1, "#f472b6");
  px(ctx, 84, 23, 108, 1, "#22d3ee");
  // Pixel letters "LIVE" + star emblems
  const liveLogo = [
    "..X.....X......XXX..X...X.XXXXX.....X..",
    "XXXXX...X.......X...X...X.X.......XXXXX",
    ".XXX....X.......X...X...X.XXXX.....XXX.",
    "X...X...X.......X....X.X..X.......X...X",
    "........XXXXX..XXX....X...XXXXX........",
  ];
  for (let r = 0; r < liveLogo.length; r++) {
    for (let c = 0; c < liveLogo[r].length; c++) {
      if (liveLogo[r][c] === "X") {
        const isStar = c < 6 || c > 32;
        px(ctx, 99 + c * 2, 10 + r * 2, 2, 2, isStar ? "#fde047" : "#f472b6");
      }
    }
  }

  // Framed vinyl posters on left & right of neon sign
  if (pack) {
    ctx.drawImage(pack.furniture.smallPainting, 2 * TILE_SIZE, -2);
    ctx.drawImage(pack.furniture.smallPainting2, 3 * TILE_SIZE, -2);
    ctx.drawImage(pack.furniture.clock, 14 * TILE_SIZE, -2);
    ctx.drawImage(pack.furniture.largePainting, 15 * TILE_SIZE, -2);
  }

  // Giant KTV Karaoke Lyrics TV Screen on top-right VIP wall (cols 19..23, y=5..26)
  px(ctx, 306, 5, 76, 23, "#09090b");
  px(ctx, 308, 7, 72, 19, "#1e1b4b");
  px(ctx, 306, 5, 76, 1, "#38bdf8");
  px(ctx, 306, 27, 76, 1, "#a855f7");
  // Lyrics bar lines inside KTV TV
  px(ctx, 316, 11, 44, 2, "#f8fafc");
  px(ctx, 322, 15, 32, 2, "#f472b6");
  px(ctx, 314, 21, 56, 2, "#22d3ee");

  // Front entrance VIP red carpet mat
  const doorX = DOOR_TILE.col * TILE_SIZE;
  const doorY = (ROOM_ROWS - 1) * TILE_SIZE;
  px(ctx, doorX - 2, doorY - 4, 24, 6, "#701a75");
  px(ctx, doorX - 1, doorY - 3, 22, 4, "#db2777");
  px(ctx, doorX, doorY, 20, 4, "#3b2369");

  return canvas;
}

export function drawKtvLiveOverlay(ctx: CanvasRenderingContext2D, tick: number): void {
  // Subtle stage spotlight glow + animated KTV TV equalizer
  const phase = Math.floor(tick / 24) % 3;
  const colors = [
    "rgba(236, 72, 153, 0.09)",
    "rgba(34, 211, 238, 0.09)",
    "rgba(250, 204, 21, 0.08)",
  ];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = colors[(i + phase) % 3];
    const sx = 54 + i * 76;
    ctx.fillRect(sx, 31, 34, 30);
  }
  for (let b = 0; b < 8; b++) {
    const h = 2 + ((Math.floor(tick / 6) + b * 3) % 6);
    px(ctx, 312 + b * 8, 25 - h, 5, h, b % 2 === 0 ? "#22d3ee" : "#f472b6");
  }
}

/** Draw an upright electric guitar or bass resting on a black A-frame floor stand on the decorative stage. */
function drawStandingGuitar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  body: string,
  bodyHi: string,
  trim: string,
  pickguard: string,
  neck: string,
  isBass: boolean
): void {
  px(ctx, x - 3, y + 4, 2, 3, "#09090b");
  px(ctx, x + 3, y + 4, 2, 3, "#09090b");
  px(ctx, x - 2, y + 3, 6, 2, "#334155");
  px(ctx, x, y - 5, 2, 9, "#1e293b");
  px(ctx, x - 1, y - 6, 4, 1, "#475569");

  const neckH = isBass ? 10 : 8;
  const neckTop = y - 3 - neckH;
  px(ctx, x - 1, neckTop, 4, neckH + 1, "#09090b");
  px(ctx, x, neckTop, 2, neckH, neck);
  for (let fy = neckTop + 1; fy < y - 3; fy += 2) {
    px(ctx, x, fy, 2, 1, "#e2e8f0");
  }
  px(ctx, x - 1, neckTop - 3, 4, 4, "#09090b");
  px(ctx, x, neckTop - 2, 2, 2, body);
  px(ctx, x - 1, neckTop - 2, 1, 1, "#f8fafc");
  px(ctx, x + 2, neckTop - 2, 1, 1, "#f8fafc");

  px(ctx, x - 3, y - 3, 8, 8, "#09090b");
  px(ctx, x - 4, y - 1, 10, 5, "#09090b");
  px(ctx, x - 2, y - 2, 6, 6, body);
  px(ctx, x - 3, y, 8, 3, body);
  px(ctx, x - 2, y - 2, 5, 1, bodyHi);
  px(ctx, x - 3, y + 3, 8, 1, trim);
  px(ctx, x - 1, y - 1, 4, 3, pickguard);
  px(ctx, x, y, 2, 1, trim);
  px(ctx, x, y + 2, 2, 1, "#cbd5e1");
}

function drawFloatingNote(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  px(ctx, x, y + 3, 2, 2, color);
  px(ctx, x + 1, y, 1, 4, color);
  px(ctx, x + 2, y, 2, 1, color);
}

function drawStageInstruments(drawList: SceneDrawItem[], ctx: CanvasRenderingContext2D): void {
  // 1. Left Guitar Amp Stack
  drawList.push({
    sortY: 46,
    draw: () => {
      const ax = 40;
      const ay = 26;
      px(ctx, ax, ay, 18, 22, "#09090b");
      px(ctx, ax + 1, ay + 1, 16, 6, "#18181b");
      px(ctx, ax + 2, ay + 4, 14, 2, "#d97706");
      px(ctx, ax + 14, ay + 2, 2, 1, "#22c55e");
      px(ctx, ax + 1, ay + 8, 16, 13, "#27272a");
      px(ctx, ax + 3, ay + 10, 5, 5, "#18181b");
      px(ctx, ax + 10, ay + 10, 5, 5, "#18181b");
      px(ctx, ax + 6, ay + 8, 6, 1, "#f8fafc");
    },
  });

  // 1b. Electric Guitar on A-frame stand (stage left)
  drawList.push({
    sortY: 48,
    draw: () => {
      drawStandingGuitar(ctx, 66, 46, "#18181b", "#52525b", "#facc15", "#27272a", "#b45309", false);
    },
  });

  // 2. Right Bass Amp Stack
  drawList.push({
    sortY: 46,
    draw: () => {
      const ax = 246;
      const ay = 26;
      px(ctx, ax, ay, 18, 22, "#09090b");
      px(ctx, ax + 1, ay + 1, 16, 5, "#1e293b");
      px(ctx, ax + 3, ay + 3, 10, 2, "#38bdf8");
      px(ctx, ax + 1, ay + 7, 16, 14, "#1f2937");
      px(ctx, ax + 4, ay + 9, 10, 10, "#111827");
      px(ctx, ax + 6, ay + 11, 6, 6, "#374151");
    },
  });

  // 2b. Sky-Blue Bass on A-frame stand (stage right)
  drawList.push({
    sortY: 48,
    draw: () => {
      drawStandingGuitar(ctx, 234, 46, "#0ea5e9", "#7dd3fc", "#e0f2fe", "#f8fafc", "#d97706", true);
    },
  });

  // 2c. Cherry-Red Rhythm Guitar on A-frame stand beside vocal mic
  drawList.push({
    sortY: 48,
    draw: () => {
      drawStandingGuitar(ctx, 192, 46, "#dc2626", "#f87171", "#fecaca", "#18181b", "#92400e", false);
    },
  });

  // 3. Center-Left Decorative Pixel Drum Kit
  drawList.push({
    sortY: 53,
    draw: () => {
      const dx = 108;
      const dy = 38;
      px(ctx, dx + 2, dy + 4, 1, 14, "#cbd5e1");
      px(ctx, dx - 2, dy + 3, 9, 2, "#eab308");
      px(ctx, dx + 29, dy + 2, 1, 16, "#cbd5e1");
      px(ctx, dx + 24, dy + 1, 10, 2, "#facc15");
      px(ctx, dx + 4, dy + 9, 7, 5, "#e2e8f0");
      px(ctx, dx + 4, dy + 9, 7, 1, "#94a3b8");
      px(ctx, dx + 21, dy + 9, 8, 7, "#facc15");
      px(ctx, dx + 21, dy + 9, 8, 2, "#f8fafc");
      const bdY = dy + 6;
      px(ctx, dx + 10, bdY, 12, 12, "#0f172a");
      px(ctx, dx + 11, bdY + 1, 10, 10, "#f8fafc");
      px(ctx, dx + 11, bdY + 1, 10, 2, "#facc15");
      px(ctx, dx + 15, bdY + 4, 2, 4, "#f472b6");
      px(ctx, dx + 14, bdY + 5, 4, 2, "#f472b6");
    },
  });

  // 4. Center-Right Front Vocal Mic Stand
  drawList.push({
    sortY: 61,
    draw: () => {
      const mx = 174;
      const my = 45;
      px(ctx, mx - 3, my + 14, 7, 2, "#0f172a");
      px(ctx, mx, my + 2, 1, 13, "#94a3b8");
      px(ctx, mx - 1, my, 3, 3, "#e2e8f0");
      px(ctx, mx, my + 1, 1, 1, "#38bdf8");
    },
  });

  // 5. Three Angled Stage Floor Monitor Wedges along the front lip
  for (const wx of [70, 168, 216]) {
    drawList.push({
      sortY: 62,
      draw: () => {
        px(ctx, wx, 56, 12, 6, "#09090b");
        px(ctx, wx + 1, 57, 10, 3, "#27272a");
        px(ctx, wx + 2, 58, 8, 1, "#52525b");
      },
    });
  }
}

export function appendKtvFurniture(
  drawList: SceneDrawItem[],
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  tick: number,
  deskStatus: Map<number, AgentStatus>,
  deskSeated: Set<number>
): void {
  // 0. Decorative Livehouse Stage Instruments (amps, standing guitars, drums, vocal mic, monitors)
  drawStageInstruments(drawList, ctx);

  // 1. 8 Concert Mixing / Sound Workstations in Row B & Row C
  for (const desk of KTV_DESK_SLOTS) {
    const status = deskStatus.get(desk.index) ?? null;
    const dx = desk.deskCol * TILE_SIZE;
    const dy = (desk.deskRow - 1) * TILE_SIZE + 2;
    drawList.push({
      sortY: desk.deskRow * TILE_SIZE + 14,
      draw: () => {
        px(ctx, dx + 2, dy + 11, 28, 20, "#18181b");
        px(ctx, dx + 3, dy + 12, 26, 12, "#2e2a4a");
        px(ctx, dx + 3, dy + 24, 26, 3, "#1f1b33");
        px(ctx, dx + 4, dy + 27, 3, 4, "#0f0f14");
        px(ctx, dx + 25, dy + 27, 3, 4, "#0f0f14");
        const active = status === "working" || status === "thinking" || status === "waiting";
        px(
          ctx,
          dx + 4,
          dy + 23,
          24,
          1,
          active ? (tick % 20 < 10 ? "#22d3ee" : "#f472b6") : "#4c1d95"
        );
        if (pack) {
          const pcImg = active
            ? pack.furniture.pcOn[(Math.floor(tick / 16) + desk.index) % 3]
            : pack.furniture.pcOff;
          ctx.drawImage(pcImg, dx + 2, dy - 5);
        }
        for (let f = 0; f < 3; f++) {
          px(ctx, dx + 20 + f * 3, dy + 14, 1, 7, "#09090b");
          const knobY = dy + 15 + ((desk.index + f + (active ? Math.floor(tick / 12) : 0)) % 4);
          px(ctx, dx + 19 + f * 3, knobY, 3, 2, f === 1 ? "#f472b6" : "#38bdf8");
        }
      },
    });
    const chairSortY = deskSeated.has(desk.index)
      ? desk.seat.row * TILE_SIZE + 13
      : desk.seat.row * TILE_SIZE + 10;
    drawList.push({
      sortY: chairSortY,
      draw: () => {
        const cx = desk.seat.col * TILE_SIZE;
        const cy = desk.seat.row * TILE_SIZE - 4;
        px(ctx, cx + 2, cy + 4, 12, 10, "#1e1b4b");
        px(ctx, cx + 3, cy + 5, 10, 8, "#6d28d9");
        px(ctx, cx + 4, cy + 6, 8, 5, "#8b5cf6");
        px(ctx, cx + 3, cy + 14, 2, 2, "#0f0f14");
        px(ctx, cx + 11, cy + 14, 2, 2, "#0f0f14");
      },
    });
  }

  // 2. Standing Vocal Mic (20,3), Decorative KTV Song Kiosk (23,3), VIP Sofa, Glass KTV Table
  drawList.push({
    sortY: 3 * TILE_SIZE + 14,
    draw: () => {
      const mx = 20 * TILE_SIZE + 6;
      const my = 3 * TILE_SIZE - 4;
      px(ctx, mx - 2, my + 16, 8, 3, "#18181b");
      px(ctx, mx + 1, my + 4, 2, 13, "#94a3b8");
      px(ctx, mx, my + 1, 4, 4, "#e2e8f0");
      px(ctx, mx + 1, my + 2, 2, 2, "#38bdf8");
      const kx = 23 * TILE_SIZE + 1;
      const ky = 3 * TILE_SIZE - 5;
      px(ctx, kx + 2, ky + 14, 10, 7, "#1e293b");
      px(ctx, kx + 5, ky + 10, 4, 6, "#475569");
      const glowBorder = tick % 40 < 20 ? "#38bdf8" : "#f472b6";
      px(ctx, kx - 1, ky, 16, 13, glowBorder);
      px(ctx, kx, ky + 1, 14, 11, "#0f172a");
      px(ctx, kx + 1, ky + 2, 12, 9, "#0284c7");
      px(ctx, kx + 2, ky + 4, 8, 2, "#f472b6");
      px(ctx, kx + 2, ky + 7, 10, 2, "#fde047");
      const noteBob = tick % 30 < 15 ? 0 : -1;
      drawFloatingNote(ctx, kx + 5, ky - 7 + noteBob, "#38bdf8");
    },
  });

  // VIP 3-seater crimson KTV sofa at row 5, cols 20..22 + side armchair at col 24, rows 5..6
  drawList.push({
    sortY: 5 * TILE_SIZE + 14,
    draw: () => {
      if (!pack) return;
      const img = pack.furniture.sofaFront;
      const x = 20 * TILE_SIZE;
      const y = 5 * TILE_SIZE + 2;
      ctx.drawImage(img, 0, 0, 16, 16, x, y, 16, 16);
      ctx.drawImage(img, 8, 0, 16, 16, x + 16, y, 16, 16);
      ctx.drawImage(img, 16, 0, 16, 16, x + 32, y, 16, 16);
    },
  });
  drawList.push({
    sortY: 6 * TILE_SIZE + 14,
    draw: () => {
      if (!pack) return;
      ctx.save();
      ctx.translate(24 * TILE_SIZE + 16, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(pack.furniture.sofaSide, 0, 5 * TILE_SIZE + 1);
      ctx.restore();
    },
  });

  // Glowing Glass KTV Fruit-Platter & Drinks Table (row 7, cols 20..21)
  drawList.push({
    sortY: 7 * TILE_SIZE + 14,
    draw: () => {
      const tx = 20 * TILE_SIZE + 2;
      const ty = 7 * TILE_SIZE;
      px(ctx, tx, ty + 2, 28, 14, "#1e1b4b");
      px(ctx, tx + 1, ty + 3, 26, 10, "#312e81");
      px(ctx, tx + 2, ty + 4, 24, 8, "#4c1d95");
      // Fruit platter & wireless mics
      px(ctx, tx + 5, ty + 5, 10, 6, "#f8fafc");
      px(ctx, tx + 6, ty + 6, 3, 3, "#ef4444"); // watermelon
      px(ctx, tx + 10, ty + 6, 3, 3, "#fde047"); // pineapple
      px(ctx, tx + 18, ty + 6, 5, 2, "#cbd5e1"); // mic 1
      px(ctx, tx + 22, ty + 6, 2, 2, "#22d3ee");
      px(ctx, tx + 19, ty + 9, 5, 2, "#cbd5e1"); // mic 2
      px(ctx, tx + 23, ty + 9, 2, 2, "#f472b6");
    },
  });

  // Livehouse Cocktail Bar Counter (row 10, cols 20..23) + Guitar Amp Stack (24, 10..11)
  drawList.push({
    sortY: 10 * TILE_SIZE + 14,
    draw: () => {
      if (pack) ctx.drawImage(pack.furniture.deskFront, 20 * TILE_SIZE, 9 * TILE_SIZE + 2);
      // Neon cocktail drinks & bottles along bar
      const bx = 20 * TILE_SIZE;
      const by = 9 * TILE_SIZE + 12;
      px(ctx, bx + 6, by, 3, 6, "#22d3ee");
      px(ctx, bx + 11, by + 1, 3, 5, "#f472b6");
      px(ctx, bx + 16, by, 3, 6, "#facc15");
      px(ctx, bx + 26, by + 2, 5, 4, "#fb923c"); // orange soda pitcher
      // Mini drinks dispenser on col 23, row 10
      const dx = 23 * TILE_SIZE + 1;
      const dy = 10 * TILE_SIZE - 4;
      px(ctx, dx, dy + 4, 14, 16, "#1e1b4b");
      px(ctx, dx + 2, dy + 6, 10, 10, "#38bdf8");
      px(ctx, dx + 3, dy + 7, 3, 8, "#f472b6");
      px(ctx, dx + 8, dy + 7, 3, 8, "#fde047");
    },
  });

  // Concert Speaker Towers & Guitar Amps in corners & bottom wall
  const drawAmp = (x: number, y: number, w = 14, h = 24) => {
    px(ctx, x, y, w, h, "#09090b");
    px(ctx, x + 1, y + 1, w - 2, h - 2, "#27272a");
    px(ctx, x + 2, y + 3, w - 4, 8, "#18181b");
    px(ctx, x + 4, y + 5, w - 8, 4, "#52525b");
    px(ctx, x + 2, y + 13, w - 4, 8, "#18181b");
    px(ctx, x + 4, y + 15, w - 8, 4, "#52525b");
    px(ctx, x + 2, y + 2, 2, 1, "#ef4444");
  };
  drawList.push({ sortY: 2 * TILE_SIZE + 14, draw: () => drawAmp(1 * TILE_SIZE + 1, 1 * TILE_SIZE + 6) });
  drawList.push({ sortY: 2 * TILE_SIZE + 14, draw: () => drawAmp(24 * TILE_SIZE + 1, 1 * TILE_SIZE + 6) });
  drawList.push({ sortY: 11 * TILE_SIZE + 14, draw: () => drawAmp(24 * TILE_SIZE + 1, 10 * TILE_SIZE + 2, 14, 28) });
  drawList.push({ sortY: 13 * TILE_SIZE + 14, draw: () => drawAmp(1 * TILE_SIZE + 1, 12 * TILE_SIZE + 6) });
  drawList.push({ sortY: 13 * TILE_SIZE + 14, draw: () => drawAmp(24 * TILE_SIZE + 1, 12 * TILE_SIZE + 6) });
  drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawAmp(4 * TILE_SIZE + 1, 13 * TILE_SIZE - 4, 30, 18) });
  drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => drawAmp(15 * TILE_SIZE + 1, 13 * TILE_SIZE - 4, 30, 18) });
}

// ============================================================================
// 2. ATHLETIC PLAYGROUND / SPORTS FIELD (`playground`)
// ============================================================================
export function buildPlaygroundBackdrop(
  _pack: PixelAssetPack | null,
  dark: boolean
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;

  const pal = dark
    ? {
        skyTop: "#0b132b",
        skyBot: "#1c2541",
        fence: "#334155",
        trackA: "#7c3024",
        trackB: "#6e2a1f",
        lane: "rgba(241, 245, 249, 0.5)",
        grassA: "#1c5234",
        grassB: "#17472c",
        court: "#2b3a4f",
        courtKey: "#7c3b28",
        chalk: "rgba(248, 250, 252, 0.65)",
      }
    : {
        skyTop: "#38bdf8",
        skyBot: "#bae6fd",
        fence: "#64748b",
        trackA: "#c85a3b",
        trackB: "#b84e32",
        lane: "rgba(255, 255, 255, 0.72)",
        grassA: "#48bb78",
        grassB: "#38a169",
        court: "#d99b66",
        courtKey: "#b45309",
        chalk: "rgba(255, 255, 255, 0.85)",
      };

  // Outer perimeter grass/wall
  px(ctx, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, dark ? "#102b1c" : "#2f855a");

  // Sky backdrop along top rows 0..1 (y = 0..31)
  px(ctx, TILE_SIZE, 0, (ROOM_COLS - 2) * TILE_SIZE, 16, pal.skyTop);
  px(ctx, TILE_SIZE, 16, (ROOM_COLS - 2) * TILE_SIZE, 16, pal.skyBot);
  if (dark) {
    // Stars + bright stadium floodlight poles
    for (const [sx, sy] of [[42, 6], [96, 10], [160, 5], [260, 8], [330, 6], [372, 12]]) {
      px(ctx, sx, sy, 2, 2, "#fde68a");
    }
    for (const fx of [54, 246, 368]) {
      px(ctx, fx, 4, 2, 26, "#475569");
      px(ctx, fx - 5, 3, 12, 4, "#fef08a");
      ctx.fillStyle = "rgba(254, 240, 138, 0.14)";
      ctx.fillRect(fx - 14, 7, 30, 25);
    }
  } else {
    // Fluffy clouds + distant green treeline
    for (const cx of [36, 128, 268, 344]) {
      px(ctx, cx, 6, 22, 5, "#ffffff");
      px(ctx, cx + 4, 4, 14, 3, "#ffffff");
    }
    for (let tx = 18; tx < 396; tx += 14) {
      px(ctx, tx, 21, 12, 10, "#2f855a");
      px(ctx, tx + 2, 19, 8, 4, "#38a169");
    }
  }

  // Chain-link stadium fence along y = 26..31
  px(ctx, TILE_SIZE, 26, (ROOM_COLS - 2) * TILE_SIZE, 1, pal.fence);
  px(ctx, TILE_SIZE, 31, (ROOM_COLS - 2) * TILE_SIZE, 1, pal.fence);
  for (let fx = TILE_SIZE; fx < LOGICAL_WIDTH - TILE_SIZE; fx += 8) {
    px(ctx, fx, 26, 1, 6, pal.fence);
  }

  // Digital pixel scoreboard mounted on top fence (cols 8..12)
  px(ctx, 132, 6, 68, 20, "#0f172a");
  px(ctx, 134, 8, 64, 16, "#1e293b");
  px(ctx, 138, 10, 18, 4, "#ef4444"); // HOME bar
  px(ctx, 176, 10, 18, 4, "#3b82f6"); // GUEST bar
  px(ctx, 144, 16, 6, 6, "#fde047");
  px(ctx, 164, 17, 4, 4, "#94a3b8");
  px(ctx, 182, 16, 6, 6, "#4ade80");

  // Left & Center (cols 1..17, rows 2..13): Red running track outer ring + striped green soccer pitch inside!
  for (let r = 2; r < ROOM_ROWS - 1; r++) {
    for (let c = 1; c <= 17; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      const isTrack = r === 2 || r === 13 || c === 1 || c === 17;
      if (isTrack) {
        px(ctx, x, y, 16, 16, (r + c) % 2 === 0 ? pal.trackA : pal.trackB);
      } else {
        // Alternating mowed grass stripes
        px(ctx, x, y, 16, 16, c % 2 === 0 ? pal.grassA : pal.grassB);
      }
    }
  }
  // Crisp white running-track lane dividers
  px(ctx, 1 * TILE_SIZE + 8, 2 * TILE_SIZE + 8, 16 * TILE_SIZE, 1, pal.lane);
  px(ctx, 1 * TILE_SIZE + 8, 13 * TILE_SIZE + 8, 16 * TILE_SIZE, 1, pal.lane);
  px(ctx, 1 * TILE_SIZE + 8, 2 * TILE_SIZE + 8, 1, 11 * TILE_SIZE, pal.lane);
  px(ctx, 17 * TILE_SIZE + 8, 2 * TILE_SIZE + 8, 1, 11 * TILE_SIZE, pal.lane);

  // Soccer field chalk boundary & center line
  const fx0 = 2 * TILE_SIZE + 1;
  const fy0 = 3 * TILE_SIZE + 1;
  const fw = 15 * TILE_SIZE - 2;
  const fh = 10 * TILE_SIZE - 2;
  px(ctx, fx0, fy0, fw, 1, pal.chalk);
  px(ctx, fx0, fy0 + fh, fw, 1, pal.chalk);
  px(ctx, fx0, fy0, 1, fh, pal.chalk);
  px(ctx, fx0 + fw, fy0, 1, fh, pal.chalk);
  px(ctx, fx0 + Math.floor(fw / 2), fy0, 1, fh, pal.chalk);
  // Center pitch box
  px(ctx, fx0 + Math.floor(fw / 2) - 10, fy0 + Math.floor(fh / 2) - 10, 21, 1, pal.chalk);
  px(ctx, fx0 + Math.floor(fw / 2) - 10, fy0 + Math.floor(fh / 2) + 10, 21, 1, pal.chalk);
  px(ctx, fx0 + Math.floor(fw / 2) - 10, fy0 + Math.floor(fh / 2) - 10, 1, 21, pal.chalk);
  px(ctx, fx0 + Math.floor(fw / 2) + 10, fy0 + Math.floor(fh / 2) - 10, 1, 21, pal.chalk);

  // Right Wing: Top = Basketball Half-Court (cols 18..24, rows 2..7), Bottom = Bleachers Turf (rows 8..13)
  for (let r = 2; r < ROOM_ROWS - 1; r++) {
    for (let c = 18; c < ROOM_COLS - 1; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      if (r <= 7) {
        px(ctx, x, y, 16, 16, pal.court);
      } else {
        px(ctx, x, y, 16, 16, (r + c) % 2 === 0 ? pal.grassA : pal.grassB);
      }
    }
  }
  // Basketball court painted key & crisp boundary lines
  const bx0 = 18 * TILE_SIZE + 2;
  const by0 = 2 * TILE_SIZE + 2;
  const bw = 7 * TILE_SIZE - 4;
  const bh = 6 * TILE_SIZE - 4;
  px(ctx, bx0 + 34, by0, 40, 44, pal.courtKey);
  px(ctx, bx0, by0, bw, 1, pal.chalk);
  px(ctx, bx0, by0 + bh, bw, 1, pal.chalk);
  px(ctx, bx0, by0, 1, bh, pal.chalk);
  px(ctx, bx0 + bw, by0, 1, bh, pal.chalk);
  px(ctx, bx0 + 34, by0 + 44, 40, 1, pal.chalk);
  px(ctx, bx0 + 34, by0, 1, 44, pal.chalk);
  px(ctx, bx0 + 74, by0, 1, 44, pal.chalk);

  // Stadium entry gate mat at DOOR_TILE
  const doorX = DOOR_TILE.col * TILE_SIZE;
  const doorY = (ROOM_ROWS - 1) * TILE_SIZE;
  px(ctx, doorX - 2, doorY - 4, 24, 6, "#1e293b");
  px(ctx, doorX - 1, doorY - 3, 22, 4, "#f59e0b");

  return canvas;
}

export function drawPlaygroundLiveOverlay(ctx: CanvasRenderingContext2D, tick: number): void {
  // Subtle blinking scoreboard clock colon & bouncing orange basketball on court!
  if (tick % 30 < 15) {
    px(ctx, 165, 18, 2, 2, "#ef4444");
  }
  const bounce = Math.abs((Math.floor(tick / 6) % 6) - 3);
  const bx = 20 * TILE_SIZE + 6;
  const by = 5 * TILE_SIZE + 4 - bounce;
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(bx, 5 * TILE_SIZE + 10, 7, 2);
  px(ctx, bx + 1, by, 5, 5, "#ea580c");
  px(ctx, bx, by + 1, 7, 3, "#f97316");
  px(ctx, bx + 3, by, 1, 5, "#7c2d12");
  px(ctx, bx, by + 2, 7, 1, "#7c2d12");
}

export function appendPlaygroundFurniture(
  drawList: SceneDrawItem[],
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  tick: number,
  deskStatus: Map<number, AgentStatus>,
  deskSeated: Set<number>
): void {
  // 1. 12 Coach Tactical / Timing Desks on the athletic field
  for (const desk of DESK_SLOTS) {
    const status = deskStatus.get(desk.index) ?? null;
    const dx = desk.deskCol * TILE_SIZE;
    const dy = (desk.deskRow - 1) * TILE_SIZE + 2;
    drawList.push({
      sortY: desk.deskRow * TILE_SIZE + 14,
      draw: () => {
        if (pack) ctx.drawImage(pack.furniture.desk32, dx, dy);
        const active = status === "working" || status === "thinking" || status === "waiting";
        if (pack) {
          const pcImg = active
            ? pack.furniture.pcOn[(Math.floor(tick / 18) + desk.index) % 3]
            : pack.furniture.pcOff;
          ctx.drawImage(pcImg, dx + 2, dy - 5);
        }
        // Sports bottle & clipboard on desk right
        px(ctx, dx + 20, dy + 13, 4, 7, "#0284c7");
        px(ctx, dx + 21, dy + 11, 2, 2, "#f8fafc");
        px(ctx, dx + 25, dy + 14, 4, 5, "#f59e0b");
      },
    });
    const chairSortY = deskSeated.has(desk.index)
      ? desk.seat.row * TILE_SIZE + 13
      : desk.seat.row * TILE_SIZE + 10;
    drawList.push({
      sortY: chairSortY,
      draw: () => {
        if (pack) ctx.drawImage(pack.furniture.chairBack, desk.seat.col * TILE_SIZE, desk.seat.row * TILE_SIZE - 4);
      },
    });
  }

  // 2. Basketball Hoop & Glass Backboard (centered cleanly over painted key x=324..364 -> center 344) + Ball Rack (col 24, rows 3..4)
  drawList.push({
    sortY: 2 * TILE_SIZE + 14,
    draw: () => {
      const hx = 21 * TILE_SIZE - 2;
      const hy = 1 * TILE_SIZE + 2;
      px(ctx, hx + 8, hy + 16, 4, 15, "#334155"); // pole
      px(ctx, hx + 5, hy + 29, 10, 4, "#1e293b"); // base
      px(ctx, hx, hy + 2, 20, 13, "#e2e8f0"); // backboard
      px(ctx, hx + 1, hy + 3, 18, 11, "#f8fafc");
      px(ctx, hx + 6, hy + 7, 8, 6, "#ef4444"); // shooter square
      px(ctx, hx + 7, hy + 8, 6, 4, "#f8fafc");
      px(ctx, hx + 6, hy + 13, 8, 2, "#ea580c"); // rim
      // White net pixels
      px(ctx, hx + 7, hy + 15, 1, 4, "#ffffff");
      px(ctx, hx + 10, hy + 15, 1, 4, "#ffffff");
      px(ctx, hx + 12, hy + 15, 1, 4, "#ffffff");
    },
  });
  drawList.push({
    sortY: 4 * TILE_SIZE + 14,
    draw: () => {
      // Ball rack at (24, 3..4)
      const rx = 24 * TILE_SIZE + 2;
      const ry = 3 * TILE_SIZE + 2;
      px(ctx, rx, ry, 12, 26, "#334155");
      px(ctx, rx + 2, ry + 2, 8, 22, "#1e293b");
      px(ctx, rx + 3, ry + 4, 6, 6, "#f97316"); // basketball
      px(ctx, rx + 3, ry + 13, 6, 6, "#f8fafc"); // soccer ball
      px(ctx, rx + 5, ry + 15, 2, 2, "#0f172a");
    },
  });

  // 3. Wooden Stadium Bleachers (row 9, cols 20..22 — grounded seated bleachers!)
  drawList.push({
    sortY: 9 * TILE_SIZE + 14,
    draw: () => {
      const bx = 20 * TILE_SIZE;
      const by = 9 * TILE_SIZE + 2;
      px(ctx, bx, by, 48, 16, "#78350f");
      px(ctx, bx + 1, by + 1, 46, 5, "#d97706"); // upper tier
      px(ctx, bx + 1, by + 7, 46, 6, "#f59e0b"); // lower seat tier
      px(ctx, bx + 2, by + 13, 44, 2, "#451a03");
    },
  });

  // 4. Hydration Cooler Station (row 12, cols 20..21)
  drawList.push({
    sortY: 12 * TILE_SIZE + 14,
    draw: () => {
      if (pack) ctx.drawImage(pack.furniture.smallTable, 20 * TILE_SIZE, 11 * TILE_SIZE + 2);
      // Orange sports drink jug + blue water bottles
      const hx = 20 * TILE_SIZE + 4;
      const hy = 11 * TILE_SIZE + 8;
      px(ctx, hx, hy, 9, 10, "#ea580c");
      px(ctx, hx + 1, hy - 1, 7, 2, "#f8fafc");
      px(ctx, hx + 13, hy + 4, 4, 6, "#38bdf8");
      px(ctx, hx + 19, hy + 4, 4, 6, "#22c55e");
    },
  });

  // 5. Dugout benches & outdoor trees/plants
  if (pack) {
    const f = pack.furniture;
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.woodenBench, 4 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.woodenBench, 5 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.woodenBench, 15 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.bin, 16 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 2 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.plant, 1 * TILE_SIZE, 1 * TILE_SIZE + 2) });
    drawList.push({ sortY: 2 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.plant2, 24 * TILE_SIZE, 1 * TILE_SIZE + 2) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.plant2, 1 * TILE_SIZE, 12 * TILE_SIZE + 2) });
    drawList.push({ sortY: 13 * TILE_SIZE + 14, draw: () => ctx.drawImage(f.largePlant, 23 * TILE_SIZE, 11 * TILE_SIZE + 2) });
  }
}

// ============================================================================
// 3. SUNNY SEASIDE TERRACE & BEACH (`beach`)
// ============================================================================
export function buildBeachBackdrop(
  _pack: PixelAssetPack | null,
  dark: boolean
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = LOGICAL_WIDTH;
  canvas.height = LOGICAL_HEIGHT;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;

  const pal = dark
    ? {
        skyTop: "#13102a",
        skyMid: "#3b1d5e",
        skyHorizon: "#8c3b5b",
        seaDeep: "#0f2c59",
        seaMid: "#1b4965",
        deckA: "#544034",
        deckB: "#4a382d",
        deckSeam: "#33251d",
        sandA: "#9c8563",
        sandB: "#917a58",
        rail: "#36271f",
      }
    : {
        skyTop: "#38bdf8",
        skyMid: "#7dd3fc",
        skyHorizon: "#e0f2fe",
        seaDeep: "#0284c7",
        seaMid: "#06b6d4",
        deckA: "#d4a977",
        deckB: "#c99d6b",
        deckSeam: "#9e7448",
        sandA: "#f5dfad",
        sandB: "#edd39a",
        rail: "#8f6239",
      };

  px(ctx, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, pal.rail);

  // Ocean & Sky Panorama along top rows 0..1 (y = 0..31)
  const w = (ROOM_COLS - 2) * TILE_SIZE;
  px(ctx, TILE_SIZE, 0, w, 7, pal.skyTop);
  px(ctx, TILE_SIZE, 7, w, 6, pal.skyMid);
  px(ctx, TILE_SIZE, 13, w, 5, pal.skyHorizon);
  // Distant coastal island & lighthouse silhouette
  px(ctx, 290, 13, 38, 5, dark ? "#1f1638" : "#64748b");
  px(ctx, 298, 10, 22, 4, dark ? "#1f1638" : "#64748b");
  px(ctx, 308, 4, 3, 7, "#f8fafc"); // lighthouse tower
  px(ctx, 307, 3, 5, 2, "#fde047"); // beacon light
  if (dark) {
    // Glowing moon & reflection
    px(ctx, 88, 3, 6, 6, "#fef08a");
    for (const [sx, sy] of [[42, 4], [140, 3], [210, 5], [360, 4]]) {
      px(ctx, sx, sy, 2, 2, "#fde68a");
    }
  } else {
    px(ctx, 64, 4, 18, 4, "#ffffff");
    px(ctx, 186, 5, 22, 4, "#ffffff");
  }
  // Sparkling ocean water (y = 18..31)
  px(ctx, TILE_SIZE, 18, w, 7, pal.seaDeep);
  px(ctx, TILE_SIZE, 25, w, 7, pal.seaMid);

  // Interior floor: Left cedar boardwalk deck (cols 1..17), Right golden beach sand (cols 18..24)
  for (let r = 2; r < ROOM_ROWS - 1; r++) {
    for (let c = 1; c < ROOM_COLS - 1; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      if (c <= 17) {
        px(ctx, x, y, 16, 16, r % 2 === 0 ? pal.deckA : pal.deckB);
        px(ctx, x, y + 7, 16, 1, pal.deckSeam);
        px(ctx, x, y + 15, 16, 1, pal.deckSeam);
      } else {
        px(ctx, x, y, 16, 16, (r + c) % 2 === 0 ? pal.sandA : pal.sandB);
        if ((r * 7 + c * 11) % 5 === 0) {
          px(ctx, x + 5, y + 6, 2, 1, dark ? "#7a6649" : "#d9ba7b");
        }
      }
    }
  }
  // Boardwalk wooden edge trim & seaside railing along oceanfront
  px(ctx, 18 * TILE_SIZE - 2, 2 * TILE_SIZE, 3, 12 * TILE_SIZE, pal.rail);
  px(ctx, TILE_SIZE, 31, 17 * TILE_SIZE, 2, pal.rail);
  for (let rx = TILE_SIZE; rx <= 18 * TILE_SIZE; rx += 16) {
    px(ctx, rx, 27, 2, 6, pal.rail);
  }

  // Cute shells & starfish scattered on golden beach sand
  px(ctx, 19 * TILE_SIZE + 4, 8 * TILE_SIZE + 5, 3, 3, "#fb7185"); // starfish
  px(ctx, 22 * TILE_SIZE + 9, 13 * TILE_SIZE + 4, 3, 2, "#fef3c7"); // shell
  px(ctx, 19 * TILE_SIZE + 6, 12 * TILE_SIZE + 7, 3, 2, "#fda4af");

  // Boardwalk welcome entrance mat
  const doorX = DOOR_TILE.col * TILE_SIZE;
  const doorY = (ROOM_ROWS - 1) * TILE_SIZE;
  px(ctx, doorX - 2, doorY - 4, 24, 6, "#0284c7");
  px(ctx, doorX - 1, doorY - 3, 22, 4, "#38bdf8");

  return canvas;
}

export function drawBeachLiveOverlay(ctx: CanvasRenderingContext2D, tick: number): void {
  // Animated sparkling white pixel seafoam rolling along the ocean shoreline!
  const shift = Math.floor(tick / 12) % 16;
  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  for (let wx = 18; wx < 392; wx += 24) {
    const x = wx + (shift % 8);
    ctx.fillRect(x, 22, 8, 1);
    ctx.fillRect(x + 6, 28, 10, 2);
  }
  // Gently blinking lighthouse beacon
  if (tick % 40 < 20) {
    px(ctx, 307, 2, 5, 3, "#fef08a");
  }
}

export function appendBeachFurniture(
  drawList: SceneDrawItem[],
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  tick: number,
  deskStatus: Map<number, AgentStatus>,
  deskSeated: Set<number>
): void {
  // 1. 12 Seaside Boardwalk Café Tables + Laptops + Tropical Coconut Drinks
  for (const desk of DESK_SLOTS) {
    const status = deskStatus.get(desk.index) ?? null;
    const dx = desk.deskCol * TILE_SIZE;
    const dy = (desk.deskRow - 1) * TILE_SIZE + 2;
    drawList.push({
      sortY: desk.deskRow * TILE_SIZE + 14,
      draw: () => {
        if (pack) ctx.drawImage(pack.furniture.desk32, dx, dy);
        const active = status === "working" || status === "thinking" || status === "waiting";
        if (pack) {
          const pcImg = active
            ? pack.furniture.pcOn[(Math.floor(tick / 18) + desk.index) % 3]
            : pack.furniture.pcOff;
          ctx.drawImage(pcImg, dx + 2, dy - 5);
        }
        // Tropical drink with mini straw + sunglasses
        px(ctx, dx + 20, dy + 13, 5, 6, desk.index % 2 === 0 ? "#fb7185" : "#38bdf8");
        px(ctx, dx + 22, dy + 10, 1, 4, "#fde047"); // straw
        px(ctx, dx + 26, dy + 16, 3, 2, "#0f172a"); // shades
      },
    });
    const chairSortY = deskSeated.has(desk.index)
      ? desk.seat.row * TILE_SIZE + 13
      : desk.seat.row * TILE_SIZE + 10;
    drawList.push({
      sortY: chairSortY,
      draw: () => {
        // Turquoise/coral striped beach folding chairs
        const cx = desk.seat.col * TILE_SIZE;
        const cy = desk.seat.row * TILE_SIZE - 4;
        px(ctx, cx + 2, cy + 4, 12, 10, "#0c4a6e");
        px(ctx, cx + 3, cy + 5, 10, 8, desk.index % 2 === 0 ? "#06b6d4" : "#fb7185");
        px(ctx, cx + 5, cy + 5, 2, 8, "#ffffff");
        px(ctx, cx + 9, cy + 5, 2, 8, "#ffffff");
      },
    });
  }

  // 2. Bamboo Shaved-Ice Tiki Bar (row 3, cols 20..23) + Surfboards (col 24, rows 3..4)
  drawList.push({
    sortY: 3 * TILE_SIZE + 14,
    draw: () => {
      if (pack) ctx.drawImage(pack.furniture.deskFront, 20 * TILE_SIZE, 2 * TILE_SIZE + 2);
      const bx = 20 * TILE_SIZE;
      const by = 2 * TILE_SIZE + 11;
      // Rainbow shaved ice bowls (strawberry, blue Hawaii, mango!)
      px(ctx, bx + 6, by + 2, 6, 4, "#f8fafc");
      px(ctx, bx + 7, by, 4, 3, "#f43f5e");
      px(ctx, bx + 18, by + 2, 6, 4, "#f8fafc");
      px(ctx, bx + 19, by, 4, 3, "#38bdf8");
      px(ctx, bx + 30, by + 2, 6, 4, "#f8fafc");
      px(ctx, bx + 31, by, 4, 3, "#facc15");
      // Shaved-ice machine on col 23, row 3
      const mx = 23 * TILE_SIZE + 2;
      const my = 3 * TILE_SIZE - 3;
      px(ctx, mx, my + 2, 12, 16, "#0369a1");
      px(ctx, mx + 2, my + 4, 8, 9, "#e0f2fe");
      px(ctx, mx + 4, my + 10, 4, 3, "#fb7185");
    },
  });
  drawList.push({
    sortY: 4 * TILE_SIZE + 14,
    draw: () => {
      // Standing colorful surfboards at (24, 3..4)
      const sx = 24 * TILE_SIZE + 2;
      const sy = 3 * TILE_SIZE - 2;
      px(ctx, sx + 1, sy, 4, 28, "#fb7185");
      px(ctx, sx + 2, sy + 2, 2, 24, "#fef08a");
      px(ctx, sx + 7, sy + 2, 4, 26, "#06b6d4");
      px(ctx, sx + 8, sy + 4, 2, 22, "#ffffff");
    },
  });

  // 3. Cute Sandcastle at (23, 6)
  drawList.push({
    sortY: 6 * TILE_SIZE + 13,
    draw: () => {
      const cx = 23 * TILE_SIZE + 2;
      const cy = 6 * TILE_SIZE + 2;
      px(ctx, cx, cy + 5, 12, 8, "#d9a959");
      px(ctx, cx + 1, cy + 2, 3, 5, "#e6be73");
      px(ctx, cx + 8, cy + 2, 3, 5, "#e6be73");
      px(ctx, cx + 4, cy + 7, 4, 6, "#8c6239"); // gate
      px(ctx, cx + 2, cy - 1, 1, 3, "#ef4444"); // tiny red flag
      px(ctx, cx + 3, cy - 1, 2, 2, "#ef4444");
    },
  });

  // 4. Striped Beach Sun Loungers (row 9, cols 20..22 — grounded seated!)
  drawList.push({
    sortY: 9 * TILE_SIZE + 14,
    draw: () => {
      const lx = 20 * TILE_SIZE;
      const ly = 9 * TILE_SIZE + 2;
      px(ctx, lx, ly, 48, 16, "#92400e");
      px(ctx, lx + 1, ly + 1, 46, 13, "#06b6d4");
      for (let sx = lx + 4; sx < lx + 46; sx += 6) {
        px(ctx, sx, ly + 1, 3, 13, "#f8fafc");
      }
      px(ctx, lx + 1, ly + 13, 46, 2, "#78350f");
    },
  });

  // 5. Striped Beach Umbrella & Ice Cooler Table (row 12, cols 20..21)
  drawList.push({
    sortY: 12 * TILE_SIZE + 14,
    draw: () => {
      const ux = 20 * TILE_SIZE + 2;
      const uy = 11 * TILE_SIZE + 2;
      // Cooler box
      px(ctx, ux + 2, uy + 18, 14, 10, "#0284c7");
      px(ctx, ux + 2, uy + 16, 14, 3, "#f8fafc");
      // Striped beach parasol canopy
      px(ctx, ux + 14, uy + 8, 2, 18, "#78350f"); // pole
      px(ctx, ux + 3, uy + 2, 24, 9, "#ef4444");
      px(ctx, ux + 7, uy + 2, 4, 9, "#ffffff");
      px(ctx, ux + 15, uy + 2, 4, 9, "#ffffff");
      px(ctx, ux + 23, uy + 2, 4, 9, "#ef4444");
      px(ctx, ux + 6, uy, 18, 3, "#f87171");
    },
  });

  // 6. Tropical Palm / Lush Corner Plants & Boardwalk Benches
  if (pack) {
    const f = pack.furniture;
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.woodenBench, 4 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.woodenBench, 5 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.woodenBench, 15 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.pot, 16 * TILE_SIZE, 13 * TILE_SIZE) });
    drawList.push({ sortY: 2 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.plant, 1 * TILE_SIZE, 1 * TILE_SIZE + 2) });
    drawList.push({ sortY: 2 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.cactus, 24 * TILE_SIZE, 1 * TILE_SIZE + 2) });
    drawList.push({ sortY: 13 * TILE_SIZE + 13, draw: () => ctx.drawImage(f.plant2, 1 * TILE_SIZE, 12 * TILE_SIZE + 2) });
    drawList.push({ sortY: 13 * TILE_SIZE + 14, draw: () => ctx.drawImage(f.largePlant, 23 * TILE_SIZE, 11 * TILE_SIZE + 2) });
  }
}
