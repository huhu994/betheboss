import type { AgentStatus, CastId, PetId, SceneId } from "../types";
import {
  DOOR_TILE,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  ROOM_COLS,
  ROOM_ROWS,
  TILE_SIZE,
} from "./roomMap";
import {
  buildBeachBackdrop,
  buildKtvBackdrop,
  buildPlaygroundBackdrop,
} from "./extraScenes";

// MIT-licensed 16-bit pixel art sheets (128x96, 3 dirs x 8 frames of 16x32)
// Composed from pablodelucca/pixel-agents modular wardrobe (MIT License)
import tech1Url from "../assets/pixel/chars/tech/tech_1.png";
import tech2Url from "../assets/pixel/chars/tech/tech_2.png";
import tech3Url from "../assets/pixel/chars/tech/tech_3.png";
import tech4Url from "../assets/pixel/chars/tech/tech_4.png";
import tech5Url from "../assets/pixel/chars/tech/tech_5.png";
import tech6Url from "../assets/pixel/chars/tech/tech_6.png";
import tech7Url from "../assets/pixel/chars/tech/tech_7.png";
import techSubUrl from "../assets/pixel/chars/tech/tech_sub.png";

import rpg1Url from "../assets/pixel/chars/rpg/rpg_1.png";
import rpg2Url from "../assets/pixel/chars/rpg/rpg_2.png";
import rpg3Url from "../assets/pixel/chars/rpg/rpg_3.png";
import rpg4Url from "../assets/pixel/chars/rpg/rpg_4.png";
import rpg5Url from "../assets/pixel/chars/rpg/rpg_5.png";
import rpg6Url from "../assets/pixel/chars/rpg/rpg_6.png";
import rpg7Url from "../assets/pixel/chars/rpg/rpg_7.png";
import rpgSubUrl from "../assets/pixel/chars/rpg/rpg_sub.png";

import cyber1Url from "../assets/pixel/chars/cyber/cyber_1.png";
import cyber2Url from "../assets/pixel/chars/cyber/cyber_2.png";
import cyber3Url from "../assets/pixel/chars/cyber/cyber_3.png";
import cyber4Url from "../assets/pixel/chars/cyber/cyber_4.png";
import cyber5Url from "../assets/pixel/chars/cyber/cyber_5.png";
import cyber6Url from "../assets/pixel/chars/cyber/cyber_6.png";
import cyber7Url from "../assets/pixel/chars/cyber/cyber_7.png";
import cyberSubUrl from "../assets/pixel/chars/cyber/cyber_sub.png";

import gitcatUrl from "../assets/pixel/pets/gitcat.png";
import shibaUrl from "../assets/pixel/pets/shiba.png";

import woodLightUrl from "../assets/pixel/tiles/wood_light.png";
import woodDarkUrl from "../assets/pixel/tiles/wood_dark.png";
import pantryLightUrl from "../assets/pixel/tiles/pantry_light.png";
import pantryDarkUrl from "../assets/pixel/tiles/pantry_dark.png";
import loungeLightUrl from "../assets/pixel/tiles/lounge_light.png";
import loungeDarkUrl from "../assets/pixel/tiles/lounge_dark.png";

import desk32Url from "../assets/pixel/furniture/desk_32.png";
import deskFrontUrl from "../assets/pixel/furniture/desk_front.png";
import pcOffUrl from "../assets/pixel/furniture/pc_off.png";
import pcOn1Url from "../assets/pixel/furniture/pc_on_1.png";
import pcOn2Url from "../assets/pixel/furniture/pc_on_2.png";
import pcOn3Url from "../assets/pixel/furniture/pc_on_3.png";
import chairBackUrl from "../assets/pixel/furniture/chair_back.png";
import sofaFrontUrl from "../assets/pixel/furniture/sofa_front.png";
import sofaSideUrl from "../assets/pixel/furniture/sofa_side.png";
import coffeeUrl from "../assets/pixel/furniture/coffee.png";
import coffeeTableUrl from "../assets/pixel/furniture/coffee_table.png";
import smallTableUrl from "../assets/pixel/furniture/small_table.png";
import cushionedBenchUrl from "../assets/pixel/furniture/cushioned_bench.png";
import woodenBenchUrl from "../assets/pixel/furniture/wooden_bench.png";
import whiteboardUrl from "../assets/pixel/furniture/whiteboard.png";
import doubleBookshelfUrl from "../assets/pixel/furniture/double_bookshelf.png";
import bookshelfUrl from "../assets/pixel/furniture/bookshelf.png";
import clockUrl from "../assets/pixel/furniture/clock.png";
import largePaintingUrl from "../assets/pixel/furniture/large_painting.png";
import smallPaintingUrl from "../assets/pixel/furniture/small_painting.png";
import smallPainting2Url from "../assets/pixel/furniture/small_painting_2.png";
import largePlantUrl from "../assets/pixel/furniture/large_plant.png";
import plantUrl from "../assets/pixel/furniture/plant.png";
import plant2Url from "../assets/pixel/furniture/plant_2.png";
import cactusUrl from "../assets/pixel/furniture/cactus.png";
import hangingPlantUrl from "../assets/pixel/furniture/hanging_plant.png";
import potUrl from "../assets/pixel/furniture/pot.png";
import binUrl from "../assets/pixel/furniture/bin.png";

export type Facing = "down" | "up" | "left" | "right";
export type ActorPose = "walk" | "type" | "think" | "wait" | "coffee" | "stand";

const CHAR_CELL_W = 16;
const CHAR_CELL_H = 32;

export const CAST_PACK_URLS: Record<CastId, readonly string[]> = {
  tech: [tech1Url, tech2Url, tech3Url, tech4Url, tech5Url, tech6Url, tech7Url],
  rpg: [rpg1Url, rpg2Url, rpg3Url, rpg4Url, rpg5Url, rpg6Url, rpg7Url],
  cyber: [cyber1Url, cyber2Url, cyber3Url, cyber4Url, cyber5Url, cyber6Url, cyber7Url],
};

export const CAST_SUB_URLS: Record<CastId, string> = {
  tech: techSubUrl,
  rpg: rpgSubUrl,
  cyber: cyberSubUrl,
};

export const PET_SHEET_URLS: Record<PetId, string> = {
  gitcat: gitcatUrl,
  shiba: shibaUrl,
};

export const CAST_MEMBER_COUNT = 7;

export const CAT_SHEET_URL = gitcatUrl;

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function charSheetUrlForCast(
  seed: string,
  castIndex?: number,
  castId: CastId = "tech"
): string {
  const list = CAST_PACK_URLS[castId] ?? CAST_PACK_URLS.tech;
  const idx =
    castIndex !== undefined
      ? ((castIndex % list.length) + list.length) % list.length
      : hashStr(seed) % 4;
  return list[idx];
}

export function petSheetUrl(petId: PetId = "gitcat"): string {
  return PET_SHEET_URLS[petId] ?? PET_SHEET_URLS.gitcat;
}

export interface PixelAssetPack {
  casts: Record<CastId, HTMLImageElement[]>;
  subagents: Record<CastId, HTMLImageElement>;
  pets: Record<PetId, HTMLImageElement>;
  tiles: {
    woodLight: HTMLImageElement;
    woodDark: HTMLImageElement;
    pantryLight: HTMLImageElement;
    pantryDark: HTMLImageElement;
    loungeLight: HTMLImageElement;
    loungeDark: HTMLImageElement;
  };
  furniture: {
    desk32: HTMLImageElement;
    deskFront: HTMLImageElement;
    pcOff: HTMLImageElement;
    pcOn: [HTMLImageElement, HTMLImageElement, HTMLImageElement];
    chairBack: HTMLImageElement;
    sofaFront: HTMLImageElement;
    sofaSide: HTMLImageElement;
    coffee: HTMLImageElement;
    coffeeTable: HTMLImageElement;
    smallTable: HTMLImageElement;
    cushionedBench: HTMLImageElement;
    woodenBench: HTMLImageElement;
    whiteboard: HTMLImageElement;
    doubleBookshelf: HTMLImageElement;
    bookshelf: HTMLImageElement;
    clock: HTMLImageElement;
    largePainting: HTMLImageElement;
    smallPainting: HTMLImageElement;
    smallPainting2: HTMLImageElement;
    largePlant: HTMLImageElement;
    plant: HTMLImageElement;
    plant2: HTMLImageElement;
    cactus: HTMLImageElement;
    hangingPlant: HTMLImageElement;
    pot: HTMLImageElement;
    bin: HTMLImageElement;
  };
}

let cachedPackPromise: Promise<PixelAssetPack> | null = null;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

export function loadPixelAssets(): Promise<PixelAssetPack> {
  if (cachedPackPromise) return cachedPackPromise;
  const p: Promise<PixelAssetPack> = (async () => {
    const loadCast = (id: CastId) => Promise.all(CAST_PACK_URLS[id].map(loadImage));
    const [
      techCast,
      rpgCast,
      cyberCast,
      techSub,
      rpgSub,
      cyberSub,
      gitcat,
      shiba,
      woodLight,
      woodDark,
      pantryLight,
      pantryDark,
      loungeLight,
      loungeDark,
      desk32,
      deskFront,
      pcOff,
      pcOn1,
      pcOn2,
      pcOn3,
      chairBack,
      sofaFront,
      sofaSide,
      coffee,
      coffeeTable,
      smallTable,
      cushionedBench,
      woodenBench,
      whiteboard,
      doubleBookshelf,
      bookshelf,
      clock,
      largePainting,
      smallPainting,
      smallPainting2,
      largePlant,
      plant,
      plant2,
      cactus,
      hangingPlant,
      pot,
      bin,
    ] = await Promise.all([
      loadCast("tech"),
      loadCast("rpg"),
      loadCast("cyber"),
      loadImage(CAST_SUB_URLS.tech),
      loadImage(CAST_SUB_URLS.rpg),
      loadImage(CAST_SUB_URLS.cyber),
      loadImage(gitcatUrl),
      loadImage(shibaUrl),
      loadImage(woodLightUrl),
      loadImage(woodDarkUrl),
      loadImage(pantryLightUrl),
      loadImage(pantryDarkUrl),
      loadImage(loungeLightUrl),
      loadImage(loungeDarkUrl),
      loadImage(desk32Url),
      loadImage(deskFrontUrl),
      loadImage(pcOffUrl),
      loadImage(pcOn1Url),
      loadImage(pcOn2Url),
      loadImage(pcOn3Url),
      loadImage(chairBackUrl),
      loadImage(sofaFrontUrl),
      loadImage(sofaSideUrl),
      loadImage(coffeeUrl),
      loadImage(coffeeTableUrl),
      loadImage(smallTableUrl),
      loadImage(cushionedBenchUrl),
      loadImage(woodenBenchUrl),
      loadImage(whiteboardUrl),
      loadImage(doubleBookshelfUrl),
      loadImage(bookshelfUrl),
      loadImage(clockUrl),
      loadImage(largePaintingUrl),
      loadImage(smallPaintingUrl),
      loadImage(smallPainting2Url),
      loadImage(largePlantUrl),
      loadImage(plantUrl),
      loadImage(plant2Url),
      loadImage(cactusUrl),
      loadImage(hangingPlantUrl),
      loadImage(potUrl),
      loadImage(binUrl),
    ]);

    return {
      casts: {
        tech: techCast,
        rpg: rpgCast,
        cyber: cyberCast,
      },
      subagents: {
        tech: techSub,
        rpg: rpgSub,
        cyber: cyberSub,
      },
      pets: {
        gitcat,
        shiba,
      },
      tiles: {
        woodLight,
        woodDark,
        pantryLight,
        pantryDark,
        loungeLight,
        loungeDark,
      },
      furniture: {
        desk32,
        deskFront,
        pcOff,
        pcOn: [pcOn1, pcOn2, pcOn3],
        chairBack,
        sofaFront,
        sofaSide,
        coffee,
        coffeeTable,
        smallTable,
        cushionedBench,
        woodenBench,
        whiteboard,
        doubleBookshelf,
        bookshelf,
        clock,
        largePainting,
        smallPainting,
        smallPainting2,
        largePlant,
        plant,
        plant2,
        cactus,
        hangingPlant,
        pot,
        bin,
      },
    };
  })();

  const wrapped = p.catch((err) => {
    cachedPackPromise = null;
    throw err;
  });
  cachedPackPromise = wrapped;
  return wrapped;
}

function pxRect(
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

/** Dispatch offscreen 416x240 pixel backdrop builder by active scene ID. */
export function buildSceneBackdrop(
  sceneId: SceneId,
  pack: PixelAssetPack | null,
  dark: boolean
): HTMLCanvasElement {
  switch (sceneId) {
    case "ktv":
      return buildKtvBackdrop(pack, dark);
    case "playground":
      return buildPlaygroundBackdrop(pack, dark);
    case "beach":
      return buildBeachBackdrop(pack, dark);
    case "office":
    default:
      return buildPixelBackdrop(pack, dark);
  }
}

/**
 * Render the static pixel-art office floor, architectural walls, windows, rugs,
 * cat food station, mini-fridge, water cooler, and wall art gallery onto a cached
 * offscreen 416x240 canvas (strictly nearest-neighbor pixel crisp).
 */
export function buildPixelBackdrop(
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
        wallOuter: "#171c2b",
        wallUpper: "#242c42",
        wallLower: "#1e2538",
        wallTrim: "#35405c",
        baseboard: "#121622",
        divider: "#121622",
        rugFill: "#4a366b",
        rugBorder: "#34244f",
        rugInner: "#6e4e96",
        runnerFill: "#2a3554",
        runnerBorder: "#46588a",
        winFrame: "#3f4c6b",
        winSkyTop: "#0f172a",
        winSkyBot: "#1e293b",
        winAccent: "#fde68a",
        matBg: "#312e59",
        matBorder: "#4f46e5",
      }
    : {
        wallOuter: "#5c4a3a",
        wallUpper: "#f4ead5",
        wallLower: "#e7d8bc",
        wallTrim: "#cbb796",
        baseboard: "#8f7153",
        divider: "#b8966e",
        rugFill: "#cf8592",
        rugBorder: "#9e4d5d",
        rugInner: "#e6abb5",
        runnerFill: "#7b93a8",
        runnerBorder: "#4f677d",
        winFrame: "#8c6d52",
        winSkyTop: "#7dd3fc",
        winSkyBot: "#e0f2fe",
        winAccent: "#ffffff",
        matBg: "#b96a4b",
        matBorder: "#7a3f28",
      };

  // 1. Outer architectural frame
  pxRect(ctx, 0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, pal.wallOuter);

  // 2. Tile interior floor (cols 1..24, rows 2..13) using MIT floor PNGs
  for (let r = 2; r < ROOM_ROWS - 1; r++) {
    for (let c = 1; c < ROOM_COLS - 1; c++) {
      const tx = c * TILE_SIZE;
      const ty = r * TILE_SIZE;
      if (pack) {
        let tileImg: HTMLImageElement;
        if (c >= 19 && r <= 7) {
          tileImg = dark ? pack.tiles.pantryDark : pack.tiles.pantryLight;
        } else if (c >= 19) {
          tileImg = dark ? pack.tiles.loungeDark : pack.tiles.loungeLight;
        } else {
          tileImg = dark ? pack.tiles.woodDark : pack.tiles.woodLight;
        }
        ctx.drawImage(tileImg, tx, ty, TILE_SIZE, TILE_SIZE);
      } else {
        pxRect(ctx, tx, ty, TILE_SIZE, TILE_SIZE, dark ? "#1d2438" : "#dfc6a1");
      }
    }
  }

  // Subtle floor zone transition trims
  pxRect(ctx, 19 * TILE_SIZE - 1, 2 * TILE_SIZE, 2, 12 * TILE_SIZE, pal.divider);
  pxRect(ctx, 19 * TILE_SIZE, 8 * TILE_SIZE - 1, 6 * TILE_SIZE, 2, pal.divider);

  // 3. Cozy woven corridor runner rug in main work aisle (col 17, rows 4..10 — walkable floor)
  const runX = 17 * TILE_SIZE + 5;
  const runY = 4 * TILE_SIZE + 2;
  const runW = 16;
  const runH = 6 * TILE_SIZE + 8;
  pxRect(ctx, runX, runY, runW, runH, pal.runnerFill);
  pxRect(ctx, runX, runY, runW, 1, pal.runnerBorder);
  pxRect(ctx, runX, runY + runH - 1, runW, 1, pal.runnerBorder);
  pxRect(ctx, runX, runY, 1, runH, pal.runnerBorder);
  pxRect(ctx, runX + runW - 1, runY, 1, runH, pal.runnerBorder);
  pxRect(ctx, runX + 2, runY + 2, runW - 4, 1, pal.rugInner);
  pxRect(ctx, runX + 2, runY + runH - 3, runW - 4, 1, pal.rugInner);
  pxRect(ctx, runX + 2, runY + 2, 1, runH - 4, pal.runnerBorder);
  pxRect(ctx, runX + runW - 3, runY + 2, 1, runH - 4, pal.runnerBorder);
  // Subtle woven diamond motifs & end fringe ticks
  for (let ry = runY + 8; ry < runY + runH - 8; ry += 12) {
    pxRect(ctx, runX + 7, ry, 2, 2, pal.rugInner);
    pxRect(ctx, runX + 6, ry + 1, 4, 1, pal.runnerBorder);
  }
  for (let fx = runX + 2; fx < runX + runW - 2; fx += 3) {
    pxRect(ctx, fx, runY - 1, 1, 1, pal.rugInner);
    pxRect(ctx, fx, runY + runH, 1, 1, pal.rugInner);
  }

  // 4. Cozy seamless woven lounge rug (cols 20..22, rows 10..12)
  const rugX = 20 * TILE_SIZE;
  const rugY = 10 * TILE_SIZE;
  const rugW = 3 * TILE_SIZE;
  const rugH = 3 * TILE_SIZE;
  pxRect(ctx, rugX, rugY, rugW, rugH, pal.rugFill);
  pxRect(ctx, rugX, rugY, rugW, 1, pal.rugBorder);
  pxRect(ctx, rugX, rugY + rugH - 1, rugW, 1, pal.rugBorder);
  pxRect(ctx, rugX, rugY, 1, rugH, pal.rugBorder);
  pxRect(ctx, rugX + rugW - 1, rugY, 1, rugH, pal.rugBorder);
  pxRect(ctx, rugX + 2, rugY + 2, rugW - 4, 1, pal.rugInner);
  pxRect(ctx, rugX + 2, rugY + rugH - 3, rugW - 4, 1, pal.rugInner);
  pxRect(ctx, rugX + 2, rugY + 2, 1, rugH - 4, pal.rugInner);
  pxRect(ctx, rugX + rugW - 3, rugY + 2, 1, rugH - 4, pal.rugInner);
  for (let fy = rugY + 3; fy < rugY + rugH - 2; fy += 3) {
    pxRect(ctx, rugX - 1, fy, 1, 1, pal.rugInner);
    pxRect(ctx, rugX + rugW, fy, 1, 1, pal.rugInner);
  }

  // Cute flat cat cushion + food/water bowl tucked in lounge floor corner (col 19, row 13)
  drawCatCornerMat(ctx, 19 * TILE_SIZE + 2, 13 * TILE_SIZE + 2, dark);

  // 5. Top interior wall (cols 1..24, rows 0..1 -> y = 0..31)
  const wallX = TILE_SIZE;
  const wallW = (ROOM_COLS - 2) * TILE_SIZE;
  pxRect(ctx, wallX, 0, wallW, 4, pal.wallOuter);
  pxRect(ctx, wallX, 4, wallW, 15, pal.wallUpper);
  pxRect(ctx, wallX, 19, wallW, 1, pal.wallTrim);
  pxRect(ctx, wallX, 20, wallW, 9, pal.wallLower);
  pxRect(ctx, wallX, 29, wallW, 3, pal.baseboard);
  ctx.fillStyle = dark ? "rgba(0,0,0,0.34)" : "rgba(70,48,28,0.14)";
  ctx.fillRect(wallX, 32, wallW, 2);

  // Side & bottom cutaway walls
  pxRect(ctx, TILE_SIZE - 2, 4, 2, (ROOM_ROWS - 1) * TILE_SIZE - 4, pal.baseboard);
  pxRect(
    ctx,
    (ROOM_COLS - 1) * TILE_SIZE,
    4,
    2,
    (ROOM_ROWS - 1) * TILE_SIZE - 4,
    pal.baseboard
  );
  pxRect(ctx, TILE_SIZE, (ROOM_ROWS - 1) * TILE_SIZE, wallW, 2, pal.baseboard);

  // 6. Two crisp 16-bit pixel windows on the top wall (cols 4..6 and cols 10..12)
  for (const wx of [4 * TILE_SIZE, 10 * TILE_SIZE]) {
    const ww = 3 * TILE_SIZE;
    const wy = 6;
    const wh = 20;
    pxRect(ctx, wx, wy, ww, wh, pal.winFrame);
    pxRect(ctx, wx + 2, wy + 2, ww - 4, 8, pal.winSkyTop);
    pxRect(ctx, wx + 2, wy + 10, ww - 4, wh - 12, pal.winSkyBot);
    if (dark) {
      pxRect(ctx, wx + 8, wy + 5, 1, 1, pal.winAccent);
      pxRect(ctx, wx + 18, wy + 8, 1, 1, pal.winAccent);
      pxRect(ctx, wx + 33, wy + 5, 2, 2, pal.winAccent);
      pxRect(ctx, wx + 38, wy + 11, 1, 1, "#94a3b8");
    } else {
      pxRect(ctx, wx + 7, wy + 6, 8, 3, pal.winAccent);
      pxRect(ctx, wx + 9, wy + 5, 4, 1, pal.winAccent);
      pxRect(ctx, wx + 29, wy + 8, 9, 3, pal.winAccent);
      pxRect(ctx, wx + 31, wy + 7, 5, 1, pal.winAccent);
      ctx.fillStyle = "rgba(255, 248, 210, 0.13)";
      ctx.fillRect(wx + 2, 32, ww - 4, 14);
    }
    pxRect(ctx, wx + ww / 2 - 1, wy + 2, 2, wh - 4, pal.winFrame);
    pxRect(ctx, wx + 2, wy + 11, ww - 4, 1, pal.winFrame);
    pxRect(ctx, wx - 1, wy + wh, ww + 2, 2, pal.baseboard);
  }

  // 7. Rich wall-mounted MIT pixel art gallery (zero overlaps with corner plants)
  if (pack) {
    const f = pack.furniture;
    ctx.drawImage(f.doubleBookshelf, 2 * TILE_SIZE, 5); // cols 2..3
    ctx.drawImage(f.smallPainting, 7 * TILE_SIZE, -2); // col 7 (Mona Lisa)
    ctx.drawImage(f.clock, 8 * TILE_SIZE, -2); // col 8
    ctx.drawImage(f.smallPainting2, 9 * TILE_SIZE, -2); // col 9 (Pearl Earring)
    ctx.drawImage(f.largePainting, 14 * TILE_SIZE, -2); // cols 14..15
    ctx.drawImage(f.hangingPlant, 17 * TILE_SIZE, -2); // col 17
    ctx.drawImage(f.whiteboard, 18 * TILE_SIZE, 3); // cols 18..19
    ctx.drawImage(f.bookshelf, 21 * TILE_SIZE, 11); // cols 21..22
  }

  // 8. Front entrance welcome mat (at DOOR_TILE bottom edge)
  const doorX = DOOR_TILE.col * TILE_SIZE;
  const doorY = (ROOM_ROWS - 1) * TILE_SIZE;
  pxRect(ctx, doorX - 2, doorY - 4, 24, 6, pal.matBorder);
  pxRect(ctx, doorX - 1, doorY - 3, 22, 4, pal.matBg);
  pxRect(ctx, doorX, doorY, 20, 4, dark ? "#2a3147" : "#cbb393");

  // 9. Pantry mini-fridge (col 24, rows 3..4) & water cooler (col 24, row 5)
  drawPixelFridge(ctx, 24 * TILE_SIZE + 1, 3 * TILE_SIZE - 4);
  drawPixelWaterCooler(ctx, 24 * TILE_SIZE + 2, 5 * TILE_SIZE - 5);

  return canvas;
}

function drawCatCornerMat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dark: boolean
) {
  // Small plaid pet mat
  pxRect(ctx, x, y + 3, 12, 8, dark ? "#3b2f54" : "#d9a066");
  pxRect(ctx, x + 1, y + 4, 10, 6, dark ? "#534278" : "#f3cc9b");
  // Fish kibble bowl + water bowl
  pxRect(ctx, x + 2, y + 5, 4, 3, "#334155");
  pxRect(ctx, x + 3, y + 6, 2, 1, "#d97706");
  pxRect(ctx, x + 7, y + 5, 4, 3, "#334155");
  pxRect(ctx, x + 8, y + 6, 2, 1, "#38bdf8");
}

function drawPixelFridge(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(x + 1, y + 29, 13, 3);
  pxRect(ctx, x, y, 14, 30, "#1e293b");
  pxRect(ctx, x + 1, y + 1, 12, 28, "#e2e8f0");
  pxRect(ctx, x + 1, y + 1, 12, 3, "#f8fafc"); // top highlight
  pxRect(ctx, x + 1, y + 11, 12, 1, "#94a3b8"); // freezer seam
  pxRect(ctx, x + 2, y + 6, 1, 4, "#64748b"); // top handle
  pxRect(ctx, x + 2, y + 14, 1, 6, "#64748b"); // bottom handle
  // Colorful fridge magnets
  pxRect(ctx, x + 6, y + 5, 2, 2, "#ef4444");
  pxRect(ctx, x + 9, y + 7, 2, 2, "#facc15");
  pxRect(ctx, x + 7, y + 15, 3, 2, "#38bdf8");
}

function drawPixelWaterCooler(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(x + 1, y + 19, 10, 3);
  pxRect(ctx, x + 1, y + 8, 10, 12, "#1f2430");
  pxRect(ctx, x + 2, y + 9, 8, 10, "#e2e8f0");
  pxRect(ctx, x + 3, y + 11, 6, 4, "#94a3b8");
  pxRect(ctx, x + 4, y + 12, 1, 2, "#ef4444");
  pxRect(ctx, x + 7, y + 12, 1, 2, "#3b82f6");
  pxRect(ctx, x + 2, y, 8, 9, "#1e3a5f");
  pxRect(ctx, x + 3, y + 1, 6, 7, "#7dd3fc");
  pxRect(ctx, x + 4, y + 2, 2, 4, "#e0f2fe");
}

/** Draw the Pantry counter + espresso machine + donut tray + mugs (Y-sortable). */
export function drawPantryCounter(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  tick: number
): void {
  const cx = 20 * TILE_SIZE;
  const cy = 2 * TILE_SIZE + 2;
  if (!pack) return;

  // 48x32 oak counter spanning cols 20..22, row 3
  ctx.drawImage(pack.furniture.deskFront, cx, cy);
  // Coffee mugs on counter
  ctx.drawImage(pack.furniture.coffee, cx + 1, cy + 7);
  ctx.drawImage(pack.furniture.coffee, cx + 27, cy + 8);
  // Colorful pastry / donut tray in center of pantry counter
  pxRect(ctx, cx + 17, cy + 12, 12, 7, "#cbd5e1");
  pxRect(ctx, cx + 18, cy + 13, 10, 5, "#f8fafc");
  pxRect(ctx, cx + 19, cy + 14, 3, 3, "#f472b6"); // pink donut
  pxRect(ctx, cx + 20, cy + 15, 1, 1, "#f8fafc");
  pxRect(ctx, cx + 24, cy + 14, 3, 3, "#d97706"); // glazed croissant
  pxRect(ctx, cx + 25, cy + 15, 1, 1, "#fef3c7");

  // Small espresso brewer on col 23, row 3
  const ex = 23 * TILE_SIZE;
  const ey = 3 * TILE_SIZE - 4;
  pxRect(ctx, ex + 1, ey + 6, 14, 14, "#27272a");
  pxRect(ctx, ex + 2, ey + 7, 12, 12, "#52525b");
  pxRect(ctx, ex + 4, ey + 9, 8, 5, "#18181b");
  pxRect(ctx, ex + 6, ey + 11, 4, 3, "#f8fafc");
  pxRect(ctx, ex + 3, ey + 8, 2, 1, "#22c55e");

  // Animated 1px pixel steam wisps
  const phase = Math.floor(tick / 14) % 4;
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.fillRect(ex + 7, ey + 4 - phase, 1, 2);
  ctx.fillRect(ex + 9, ey + 3 - ((phase + 2) % 4), 1, 2);
  ctx.fillRect(cx + 11, cy + 5 - ((phase + 1) % 3), 1, 2);
}

/** Draw the Pantry café bistro table with snacks & tea cups (cols 21..22, row 6). */
export function drawPantryBistroTable(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null
): void {
  if (!pack) return;
  const tx = 21 * TILE_SIZE;
  const ty = 5 * TILE_SIZE + 2;
  ctx.drawImage(pack.furniture.smallTable, tx, ty);
  ctx.drawImage(pack.furniture.coffee, tx - 2, ty + 7);
  ctx.drawImage(pack.furniture.coffee, tx + 15, ty + 11);
  // Mini fruit/snack bowl in center
  pxRect(ctx, tx + 11, ty + 13, 7, 4, "#92400e");
  pxRect(ctx, tx + 12, ty + 12, 2, 2, "#ef4444"); // apple
  pxRect(ctx, tx + 15, ty + 12, 2, 2, "#facc15"); // lemon
}

/** Draw a single 2-tile wooden desk + animated CRT monitor + individualized office props. */
export function drawPixelWorkstation(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  deskCol: number,
  deskRow: number,
  status: AgentStatus | null,
  deskIndex: number,
  tick: number,
  dark: boolean
): void {
  const dx = deskCol * TILE_SIZE;
  const dy = (deskRow - 1) * TILE_SIZE + 2;
  if (!pack) {
    pxRect(ctx, dx + 2, dy + 11, 28, 20, "#a87749");
    return;
  }

  ctx.drawImage(pack.furniture.desk32, dx, dy);

  const active = status === "working" || status === "thinking" || status === "waiting";
  const pcImg = active
    ? pack.furniture.pcOn[(Math.floor(tick / 18) + deskIndex) % 3]
    : pack.furniture.pcOff;
  ctx.drawImage(pcImg, dx + 2, dy - 5);

  // Individualized crisp pixel desk items on the right half of each desk so every seat feels lived-in
  const variant = deskIndex % 4;
  if (variant === 0) {
    // Coffee mug + yellow sticky note pad
    ctx.drawImage(pack.furniture.coffee, dx + 13, dy + 7);
    pxRect(ctx, dx + 19, dy + 15, 6, 5, "#b45309");
    pxRect(ctx, dx + 20, dy + 16, 4, 3, "#fde047");
  } else if (variant === 1) {
    // Stacked colorful tech books + mini succulent
    pxRect(ctx, dx + 19, dy + 12, 8, 4, "#1d4ed8");
    pxRect(ctx, dx + 20, dy + 13, 6, 1, "#93c5fd");
    pxRect(ctx, dx + 20, dy + 10, 7, 3, "#b91c1c");
    pxRect(ctx, dx + 21, dy + 11, 5, 1, "#fca5a5");
    // Tiny potted plant
    pxRect(ctx, dx + 22, dy + 17, 4, 3, "#9a3412");
    pxRect(ctx, dx + 22, dy + 15, 4, 2, "#22c55e");
    pxRect(ctx, dx + 23, dy + 14, 2, 1, "#4ade80");
  } else if (variant === 2) {
    // Warm architectural desk lamp (glows softly in dark mode!) + coffee mug
    if (dark) {
      ctx.fillStyle = "rgba(253, 224, 71, 0.14)";
      ctx.fillRect(dx + 15, dy + 11, 14, 10);
    }
    pxRect(ctx, dx + 23, dy + 16, 4, 2, "#334155"); // base
    pxRect(ctx, dx + 25, dy + 10, 1, 6, "#64748b"); // arm
    pxRect(ctx, dx + 21, dy + 9, 5, 3, "#475569"); // shade
    pxRect(ctx, dx + 22, dy + 12, 3, 1, "#fef08a"); // bulb
    ctx.drawImage(pack.furniture.coffee, dx + 11, dy + 12);
  } else {
    // Open notebook + pen cup + mini succulent
    pxRect(ctx, dx + 19, dy + 14, 7, 5, "#475569");
    pxRect(ctx, dx + 20, dy + 15, 2, 3, "#f8fafc");
    pxRect(ctx, dx + 23, dy + 15, 2, 3, "#f8fafc");
    // Pen holder
    pxRect(ctx, dx + 23, dy + 10, 3, 3, "#0f766e");
    pxRect(ctx, dx + 23, dy + 8, 1, 2, "#facc15");
    pxRect(ctx, dx + 25, dy + 9, 1, 1, "#fb7185");
  }

  // Tiny status LED pixel on the PC bezel
  if (status === "working") {
    pxRect(ctx, dx + 14, dy + 7, 2, 1, tick % 24 < 12 ? "#4ade80" : "#16a34a");
  } else if (status === "waiting") {
    pxRect(ctx, dx + 14, dy + 7, 2, 1, tick % 18 < 9 ? "#fbbf24" : "#d97706");
  } else if (status === "thinking") {
    pxRect(ctx, dx + 14, dy + 7, 2, 1, tick % 26 < 13 ? "#60a5fa" : "#2563eb");
  }
}

/** Draw an emerald cushioned office chair backrest at the desk seat (Y-sortable). */
export function drawPixelChair(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  seatCol: number,
  seatRow: number
): void {
  if (!pack) return;
  ctx.drawImage(pack.furniture.chairBack, seatCol * TILE_SIZE, seatRow * TILE_SIZE - 4);
}

/** Draw the plush 3-seater ruby lounge sofa spanning cols 20..22, row 9 (Y-sortable). */
export function drawLoungeSofa(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null
): void {
  if (!pack) return;
  const img = pack.furniture.sofaFront;
  const x = 20 * TILE_SIZE;
  const y = 9 * TILE_SIZE + 2;
  ctx.drawImage(img, 0, 0, 16, 16, x, y, 16, 16);
  ctx.drawImage(img, 8, 0, 16, 16, x + 16, y, 16, 16);
  ctx.drawImage(img, 16, 0, 16, 16, x + 32, y, 16, 16);
}

/** Draw the matching ruby side armchair flipped left against the lounge right wall (col 24, rows 9..10). */
export function drawLoungeSideSofa(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null
): void {
  if (!pack) return;
  const img = pack.furniture.sofaSide;
  const x = 24 * TILE_SIZE;
  const y = 9 * TILE_SIZE + 1;
  ctx.save();
  ctx.translate(x + 16, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, 0, y);
  ctx.restore();
}

/** Draw the wooden lounge coffee table with coffee mugs & open magazine (cols 20..21, row 12). */
export function drawLoungeCoffeeTable(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null
): void {
  if (!pack) return;
  const tx = 20 * TILE_SIZE;
  const ty = 12 * TILE_SIZE - 9;
  ctx.drawImage(pack.furniture.coffeeTable, tx, ty);
  ctx.drawImage(pack.furniture.coffee, tx + 1, ty + 6);
  // Colorful open magazine on coffee table
  pxRect(ctx, tx + 17, ty + 12, 9, 6, "#1e3a8a");
  pxRect(ctx, tx + 18, ty + 13, 3, 4, "#f8fafc");
  pxRect(ctx, tx + 22, ty + 13, 3, 4, "#fde68a");
}

/** Draw a decorative furniture/plant sprite at exact pixel coordinates (Y-sortable). */
export function drawDecorSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number
): void {
  if (!img) return;
  ctx.drawImage(img, Math.round(x), Math.round(y));
}

/**
 * Draw a genuine 4-direction, multi-frame MIT pixel-art employee sprite (16x32 cell
 * from 128x96 sheet: rows 0=down, 1=up, 2=right [flipped for left];
 * cols 0..2=walk, 3..4=type, 5..6=read, 7=seated).
 */
export function drawPixelEmployee(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  x: number,
  y: number,
  seed: string,
  castIndex: number,
  facing: Facing,
  pose: ActorPose,
  walkFrame: number,
  tick: number,
  selected: boolean,
  seatedOnSofa = false,
  seatedAtDesk = false,
  castId: CastId = "tech"
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);

  // Pick row (0=down, 1=up, 2=right/flipped-left), frame column (0..7), and grounded Y offset
  let effectiveFacing: Facing = facing;
  let col = 1; // neutral stand
  let yOffset = -26;
  let shadowY: number | null = iy + 3;

  if (pose === "walk") {
    const walkCols = [0, 1, 2, 1];
    col = walkCols[walkFrame % 4];
  } else if (pose === "type") {
    effectiveFacing = "up";
    col = Math.floor(tick / 10) % 2 === 0 ? 3 : 4;
    yOffset = -23; // seated snugly in chair, hands on desk keyboard
    shadowY = null; // chair rests on floor; no floating shadow below chair
  } else if (pose === "wait") {
    // Stay facing the computer screen while seated at desk (never turn back on computer!)
    effectiveFacing = "up";
    col = Math.floor(tick / 24) % 2 === 0 ? 5 : 7;
    yOffset = -24;
    shadowY = null;
  } else if (pose === "think") {
    effectiveFacing = seatedAtDesk ? "up" : facing;
    col = Math.floor(tick / 28) % 2 === 0 ? 5 : 6; // holding paper + reading glasses
    yOffset = seatedAtDesk ? -24 : -26;
    shadowY = seatedAtDesk ? null : iy + 3;
  } else if (seatedOnSofa) {
    // Butt sits directly on sofa cushion (y=157) with shoes planted flat on floor (y=161) flush with sofa legs!
    effectiveFacing = "down";
    col = 7;
    yOffset = -38;
    shadowY = iy + yOffset + 31; // directly touching shoe soles on the rug, zero floating gap
  } else {
    col = 1;
  }

  // Subtle selection highlight on the pixel floor (aligned to actual grounded position)
  if (selected) {
    const ringY = seatedOnSofa ? iy - 9 : iy + 1;
    ctx.fillStyle = "rgba(99, 102, 241, 0.28)";
    ctx.fillRect(ix - 8, ringY, 16, 6);
    ctx.fillStyle = "#818cf8";
    ctx.fillRect(ix - 8, ringY, 16, 1);
    ctx.fillRect(ix - 8, ringY + 5, 16, 1);
    ctx.fillRect(ix - 8, ringY, 1, 6);
    ctx.fillRect(ix + 7, ringY, 1, 6);
  }

  // Crisp pixel ground shadow (only when grounded, right under shoes)
  if (shadowY !== null) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
    ctx.fillRect(ix - 5, shadowY, 10, 2);
  }

  const castList = pack?.casts[castId] ?? pack?.casts.tech;
  const idx =
    castList && castList.length > 0
      ? ((castIndex % castList.length) + castList.length) % castList.length
      : hashStr(seed) % 4;
  const sheet = castList ? castList[idx] : null;
  if (!sheet) {
    pxRect(ctx, ix - 4, iy - 16, 8, 18, "#f472b6");
    return;
  }

  const row = effectiveFacing === "down" ? 0 : effectiveFacing === "up" ? 1 : 2;
  const flipX = effectiveFacing === "left";
  const sx = col * CHAR_CELL_W;
  const sy = row * CHAR_CELL_H;

  if (flipX) {
    ctx.save();
    ctx.translate(ix, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(
      sheet,
      sx,
      sy,
      CHAR_CELL_W,
      CHAR_CELL_H,
      -8,
      iy + yOffset,
      CHAR_CELL_W,
      CHAR_CELL_H
    );
    ctx.restore();
  } else {
    ctx.drawImage(
      sheet,
      sx,
      sy,
      CHAR_CELL_W,
      CHAR_CELL_H,
      ix - 8,
      iy + yOffset,
      CHAR_CELL_W,
      CHAR_CELL_H
    );
  }

  // Crisp pixel coffee mug beside employee while on coffee break (coffee.png pixels sit at x=8..15)
  if (pose === "coffee" && !seatedOnSofa && pack) {
    const cupX = effectiveFacing === "left" ? ix - 17 : ix - 1;
    ctx.drawImage(pack.furniture.coffee, cupX, iy - 13);
  }

  // Bright bobbing pixel amber `!` alert beside head when Waiting for Boss (keeps CRT monitor visible)
  if (pose === "wait") {
    const bob = tick % 30 < 15 ? 0 : -1;
    const bx = ix + 5;
    const by = iy - 30 + bob;
    pxRect(ctx, bx, by, 9, 9, "#92400e");
    pxRect(ctx, bx + 1, by + 1, 7, 7, "#fbbf24");
    pxRect(ctx, bx + 4, by + 2, 1, 3, "#78350f");
    pxRect(ctx, bx + 4, by + 6, 1, 1, "#78350f");
  }
}

/** Draw an active subagent helper beside their lead engineer's workstation (native 16x32 pixel crisp). */
export function drawPixelSubagent(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  x: number,
  y: number,
  facing: Facing,
  walking: boolean,
  active: boolean,
  tick: number,
  castId: CastId = "tech"
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
  ctx.fillRect(ix - 5, iy + 3, 10, 2);

  const sheet = pack?.subagents[castId] ?? pack?.subagents.tech;
  if (!sheet) {
    pxRect(ctx, ix - 3, iy - 14, 6, 16, "#14b8a6");
    return;
  }

  let row: number;
  let col: number;
  let flipX = false;

  if (walking) {
    row = facing === "down" ? 0 : facing === "up" ? 1 : 2;
    flipX = facing === "left";
    const walkCols = [0, 1, 2, 1];
    col = walkCols[Math.floor(tick / 9) % 4];
  } else if (active) {
    row = 1; // facing up assisting lead's desk
    col = Math.floor(tick / 14) % 2 === 0 ? 5 : 6;
  } else {
    row = 0;
    col = 1;
  }

  const sx = col * CHAR_CELL_W;
  const sy = row * CHAR_CELL_H;

  if (flipX) {
    ctx.save();
    ctx.translate(ix, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, sx, sy, CHAR_CELL_W, CHAR_CELL_H, -8, iy - 26, CHAR_CELL_W, CHAR_CELL_H);
    ctx.restore();
  } else {
    ctx.drawImage(sheet, sx, sy, CHAR_CELL_W, CHAR_CELL_H, ix - 8, iy - 26, CHAR_CELL_W, CHAR_CELL_H);
  }
}

/**
 * Draw the MIT pixel office cat (`gitcat/pet.png`, 96x96):
 * - Row 0 (y=0): 6 cells of 16x32 (0..2 walk down, 3..5 sit/blink down)
 * - Row 1 (y=32): 6 cells of 16x32 (0..2 walk up, 3..5 sit up)
 * - Row 2 (y=64): 3 cells of 32x32 (walk right; flip horizontally for left)
 */
export function drawPixelCat(
  ctx: CanvasRenderingContext2D,
  pack: PixelAssetPack | null,
  x: number,
  y: number,
  walking: boolean,
  facing: Facing,
  tick: number,
  purring: boolean,
  petId: PetId = "gitcat"
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const sheet = pack?.pets[petId] ?? pack?.pets.gitcat;

  ctx.fillStyle = "rgba(15, 23, 42, 0.22)";
  ctx.fillRect(ix - 6, iy + 3, 12, 2);

  if (!sheet) {
    pxRect(ctx, ix - 4, iy - 8, 8, 10, "#1f2937");
    return;
  }

  if (walking && (facing === "left" || facing === "right")) {
    const frame = Math.floor(tick / 10) % 3;
    const sx = frame * 32;
    const sy = 64;
    if (facing === "left") {
      ctx.save();
      ctx.translate(ix, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(sheet, sx, sy, 32, 32, -15, iy - 24, 32, 32);
      ctx.restore();
    } else {
      ctx.drawImage(sheet, sx, sy, 32, 32, ix - 15, iy - 24, 32, 32);
    }
  } else {
    const row = facing === "up" && !purring ? 1 : 0;
    const col = walking
      ? Math.floor(tick / 10) % 3
      : 3 + (Math.floor(tick / (purring ? 10 : 34)) % 3);
    ctx.drawImage(sheet, col * 16, row * 32, 16, 32, ix - 8, iy - 25, 16, 32);
  }

  // Hand-crafted 7x6 pixel heart floating when petted
  if (purring) {
    const hy = iy - 21 - (Math.floor(tick / 8) % 3);
    const hx = ix - 3;
    const heart = [
      ".XX.XX.",
      "XXXXXXX",
      "XXXXXXX",
      ".XXXXX.",
      "..XXX..",
      "...X...",
    ];
    ctx.fillStyle = "#f43f5e";
    for (let r = 0; r < heart.length; r++) {
      for (let c = 0; c < heart[r].length; c++) {
        if (heart[r][c] === "X") {
          ctx.fillRect(hx + c, hy + r, 1, 1);
        }
      }
    }
  }
}
