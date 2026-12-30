import type { SceneId } from "../types";

export const TILE_SIZE = 16;
export const ROOM_COLS = 26;
export const ROOM_ROWS = 15;
export const LOGICAL_WIDTH = ROOM_COLS * TILE_SIZE; // 416
export const LOGICAL_HEIGHT = ROOM_ROWS * TILE_SIZE; // 240

export interface TilePos {
  col: number;
  row: number;
}

export interface DeskSlot {
  index: number;
  /** Desk furniture top-left tile (station spans 2 tiles wide: col..=col+1). */
  deskCol: number;
  deskRow: number;
  /** Walkable seat tile directly below the station. */
  seat: TilePos;
  /** Nearby walkable helper spot where active subagents stand. */
  helperSpot: TilePos;
  /** Nearby walkable spot for pacing while thinking. */
  paceSpot: TilePos;
}

export interface HangoutSpot {
  id: string;
  label: string;
  tile: TilePos;
  facing: "up" | "down" | "left" | "right";
  hasCoffee: boolean;
  /** When true, character uses the grounded seated pose on the bench/sofa/lounger directly behind this tile. */
  seated?: boolean;
}

export interface SceneMapConfig {
  id: SceneId;
  doorTile: TilePos;
  deskSlots: DeskSlot[];
  hangoutSpots: HangoutSpot[];
  catWaypoints: TilePos[];
  walkableGrid: boolean[][];
}

export const DOOR_TILE: TilePos = { col: 11, row: 13 };

/**
 * 12 roomy work stations arranged in 3 rows x 4 columns with generous walkable aisles.
 * Shared across all 4 scenes so up to 12 concurrent agents always have clean stations & aisles.
 */
export const DESK_SLOTS: DeskSlot[] = [
  // Row A (top bay)
  { index: 0, deskCol: 2, deskRow: 3, seat: { col: 2, row: 4 }, helperSpot: { col: 3, row: 4 }, paceSpot: { col: 2, row: 5 } },
  { index: 1, deskCol: 6, deskRow: 3, seat: { col: 6, row: 4 }, helperSpot: { col: 7, row: 4 }, paceSpot: { col: 6, row: 5 } },
  { index: 2, deskCol: 10, deskRow: 3, seat: { col: 10, row: 4 }, helperSpot: { col: 11, row: 4 }, paceSpot: { col: 10, row: 5 } },
  { index: 3, deskCol: 14, deskRow: 3, seat: { col: 14, row: 4 }, helperSpot: { col: 15, row: 4 }, paceSpot: { col: 14, row: 5 } },
  // Row B (middle bay)
  { index: 4, deskCol: 2, deskRow: 7, seat: { col: 2, row: 8 }, helperSpot: { col: 3, row: 8 }, paceSpot: { col: 2, row: 6 } },
  { index: 5, deskCol: 6, deskRow: 7, seat: { col: 6, row: 8 }, helperSpot: { col: 7, row: 8 }, paceSpot: { col: 6, row: 6 } },
  { index: 6, deskCol: 10, deskRow: 7, seat: { col: 10, row: 8 }, helperSpot: { col: 11, row: 8 }, paceSpot: { col: 10, row: 6 } },
  { index: 7, deskCol: 14, deskRow: 7, seat: { col: 14, row: 8 }, helperSpot: { col: 15, row: 8 }, paceSpot: { col: 14, row: 6 } },
  // Row C (front bay)
  { index: 8, deskCol: 2, deskRow: 11, seat: { col: 2, row: 12 }, helperSpot: { col: 3, row: 12 }, paceSpot: { col: 2, row: 10 } },
  { index: 9, deskCol: 6, deskRow: 11, seat: { col: 6, row: 12 }, helperSpot: { col: 7, row: 12 }, paceSpot: { col: 6, row: 10 } },
  { index: 10, deskCol: 10, deskRow: 11, seat: { col: 10, row: 12 }, helperSpot: { col: 11, row: 12 }, paceSpot: { col: 10, row: 10 } },
  { index: 11, deskCol: 14, deskRow: 11, seat: { col: 14, row: 12 }, helperSpot: { col: 15, row: 12 }, paceSpot: { col: 14, row: 10 } },
];

/**
 * Neon Livehouse / KTV uses Row A (rows 2..3, cols 2..16) as a raised decorative music stage,
 * leaving 8 spacious mixing/band workstations in Row B & Row C.
 */
export const KTV_DESK_SLOTS: DeskSlot[] = [
  // Row B (middle bay)
  { index: 0, deskCol: 2, deskRow: 7, seat: { col: 2, row: 8 }, helperSpot: { col: 3, row: 8 }, paceSpot: { col: 2, row: 6 } },
  { index: 1, deskCol: 6, deskRow: 7, seat: { col: 6, row: 8 }, helperSpot: { col: 7, row: 8 }, paceSpot: { col: 6, row: 6 } },
  { index: 2, deskCol: 10, deskRow: 7, seat: { col: 10, row: 8 }, helperSpot: { col: 11, row: 8 }, paceSpot: { col: 10, row: 6 } },
  { index: 3, deskCol: 14, deskRow: 7, seat: { col: 14, row: 8 }, helperSpot: { col: 15, row: 8 }, paceSpot: { col: 14, row: 6 } },
  // Row C (front bay)
  { index: 4, deskCol: 2, deskRow: 11, seat: { col: 2, row: 12 }, helperSpot: { col: 3, row: 12 }, paceSpot: { col: 2, row: 10 } },
  { index: 5, deskCol: 6, deskRow: 11, seat: { col: 6, row: 12 }, helperSpot: { col: 7, row: 12 }, paceSpot: { col: 6, row: 10 } },
  { index: 6, deskCol: 10, deskRow: 11, seat: { col: 10, row: 12 }, helperSpot: { col: 11, row: 12 }, paceSpot: { col: 10, row: 10 } },
  { index: 7, deskCol: 14, deskRow: 11, seat: { col: 14, row: 12 }, helperSpot: { col: 15, row: 12 }, paceSpot: { col: 14, row: 10 } },
];

function createBaseGrid(desks: DeskSlot[] = DESK_SLOTS): boolean[][] {
  const grid: boolean[][] = Array.from({ length: ROOM_ROWS }, (_, r) =>
    Array.from({ length: ROOM_COLS }, (_, c) => {
      if (r <= 1 || r >= ROOM_ROWS - 1 || c === 0 || c === ROOM_COLS - 1) {
        return false;
      }
      return true;
    })
  );
  for (const desk of desks) {
    grid[desk.deskRow][desk.deskCol] = false;
    grid[desk.deskRow][desk.deskCol + 1] = false;
  }
  return grid;
}

// 1. Classic Pixel Office
function buildOfficeMap(): SceneMapConfig {
  const grid = createBaseGrid();
  for (let c = 20; c <= 23; c++) grid[3][c] = false; // pantry counter
  grid[3][24] = false; // mini-fridge
  grid[4][24] = false;
  grid[5][24] = false; // water cooler
  grid[6][21] = false; // bistro table + right stool
  grid[6][22] = false;
  grid[6][23] = false;
  grid[8][21] = false; // divider shelf + bin
  grid[8][22] = false;
  grid[8][23] = false;
  grid[9][20] = false; // 3-seater sofa
  grid[9][21] = false;
  grid[9][22] = false;
  grid[9][24] = false; // side armchair
  grid[10][24] = false;
  grid[12][20] = false; // coffee table
  grid[12][21] = false;
  grid[13][4] = false; // bottom shelves & bench
  grid[13][5] = false;
  grid[13][15] = false;
  grid[13][16] = false;
  grid[2][1] = false;
  grid[2][24] = false;
  grid[13][1] = false;
  grid[13][23] = false;
  grid[13][24] = false;

  return {
    id: "office",
    doorTile: DOOR_TILE,
    deskSlots: DESK_SLOTS,
    hangoutSpots: [
      { id: "coffee_1", label: "茶水间倒咖啡", tile: { col: 20, row: 4 }, facing: "up", hasCoffee: true },
      { id: "coffee_2", label: "茶水间聊两句", tile: { col: 22, row: 4 }, facing: "up", hasCoffee: true },
      { id: "water_cooler", label: "饮水机接水", tile: { col: 23, row: 5 }, facing: "right", hasCoffee: true },
      { id: "bistro_left", label: "茶水间小桌歇会儿", tile: { col: 20, row: 6 }, facing: "right", hasCoffee: true },
      { id: "whiteboard", label: "白板前发呆", tile: { col: 19, row: 2 }, facing: "up", hasCoffee: false },
      { id: "sofa_1", label: "沙发区摸鱼", tile: { col: 20, row: 10 }, facing: "down", hasCoffee: true, seated: true },
      { id: "sofa_2", label: "沙发区刷会儿手机", tile: { col: 22, row: 10 }, facing: "down", hasCoffee: false, seated: true },
      { id: "lounge_rug", label: "休息区伸懒腰", tile: { col: 19, row: 11 }, facing: "right", hasCoffee: true },
      { id: "window_view", label: "窗边看风景", tile: { col: 8, row: 2 }, facing: "up", hasCoffee: true },
      { id: "aisle_stroll", label: "走廊巡视", tile: { col: 17, row: 6 }, facing: "left", hasCoffee: false },
    ],
    catWaypoints: [
      { col: 21, row: 11 },
      { col: 18, row: 5 },
      { col: 8, row: 6 },
      { col: 13, row: 9 },
      { col: 4, row: 2 },
      { col: 20, row: 5 },
    ],
    walkableGrid: grid,
  };
}

// 2. Neon Livehouse / KTV Booth (Raised decorative stage at rows 2..3, cols 2..16 + 8 workstations below)
function buildKtvMap(): SceneMapConfig {
  const grid = createBaseGrid(KTV_DESK_SLOTS);
  // Raised decorative stage platform (rows 2..3, cols 2..16)
  for (let r = 2; r <= 3; r++) {
    for (let c = 2; c <= 16; c++) {
      grid[r][c] = false;
    }
  }
  // Top-right VIP KTV stage mic (20,3), song kiosk (23,3), corner speakers (1,2), (24,2), (1,13), (24,13)
  grid[3][20] = false; // standing vocal mic
  grid[3][23] = false; // touchscreen song kiosk
  grid[5][20] = false; // VIP KTV 3-seat crimson sofa (row 5, cols 20..22 -> seated at row 6!)
  grid[5][21] = false;
  grid[5][22] = false;
  grid[5][24] = false; // side VIP sofa
  grid[6][24] = false;
  grid[7][20] = false; // glowing glass KTV fruit/drinks table
  grid[7][21] = false;
  // Bottom-right livehouse drink bar (row 10, cols 20..23) + amp rack (24,10..11)
  for (let c = 20; c <= 23; c++) grid[10][c] = false;
  grid[10][24] = false;
  grid[11][24] = false;
  // Stage guitar amps along bottom-left/right (row 13)
  grid[13][4] = false;
  grid[13][5] = false;
  grid[13][15] = false;
  grid[13][16] = false;
  grid[2][1] = false;
  grid[2][24] = false;
  grid[13][1] = false;
  grid[13][24] = false;

  return {
    id: "ktv",
    doorTile: DOOR_TILE,
    deskSlots: KTV_DESK_SLOTS,
    hangoutSpots: [
      { id: "ktv_mic", label: "KTV 抢麦飙歌", tile: { col: 20, row: 4 }, facing: "up", hasCoffee: false },
      { id: "ktv_kiosk", label: "点歌台挑首摇滚", tile: { col: 23, row: 4 }, facing: "up", hasCoffee: false },
      { id: "ktv_sofa_1", label: "VIP 卡座歇会儿", tile: { col: 20, row: 6 }, facing: "down", hasCoffee: true, seated: true },
      { id: "ktv_sofa_2", label: "沙发区啃果盘", tile: { col: 22, row: 6 }, facing: "down", hasCoffee: false, seated: true },
      { id: "bar_1", label: "吧台点杯冰汽水", tile: { col: 20, row: 11 }, facing: "up", hasCoffee: true },
      { id: "bar_2", label: "吧台聊音乐", tile: { col: 22, row: 11 }, facing: "up", hasCoffee: true },
      { id: "stage_front", label: "舞台前试音围观", tile: { col: 8, row: 4 }, facing: "up", hasCoffee: false },
      { id: "stage_left", label: "舞台旁调音箱", tile: { col: 4, row: 4 }, facing: "up", hasCoffee: false },
      { id: "sound_walk", label: "演出厅巡场", tile: { col: 17, row: 6 }, facing: "left", hasCoffee: false },
    ],
    catWaypoints: [
      { col: 21, row: 8 },
      { col: 18, row: 5 },
      { col: 8, row: 6 },
      { col: 19, row: 12 },
      { col: 5, row: 5 },
      { col: 13, row: 9 },
    ],
    walkableGrid: grid,
  };
}

// 3. Athletic Playground / Sports Field
function buildPlaygroundMap(): SceneMapConfig {
  const grid = createBaseGrid();
  // Basketball hoop pole (21..22, 2) + equipment rack (24, 3..4)
  grid[2][21] = false;
  grid[2][22] = false;
  grid[3][24] = false;
  grid[4][24] = false;
  // Spectator bleachers (row 9, cols 20..22 -> seated at row 10!)
  grid[9][20] = false;
  grid[9][21] = false;
  grid[9][22] = false;
  // Hydration drink cooler table (row 12, cols 20..21)
  grid[12][20] = false;
  grid[12][21] = false;
  // Dugout gear bench (row 13, cols 4..5, 15..16) & perimeter trees
  grid[13][4] = false;
  grid[13][5] = false;
  grid[13][15] = false;
  grid[13][16] = false;
  grid[2][1] = false;
  grid[2][24] = false;
  grid[13][1] = false;
  grid[13][23] = false;
  grid[13][24] = false;

  return {
    id: "playground",
    doorTile: DOOR_TILE,
    deskSlots: DESK_SLOTS,
    hangoutSpots: [
      { id: "hoop_shot", label: "篮筐下练三分球", tile: { col: 21, row: 4 }, facing: "up", hasCoffee: false },
      { id: "free_throw", label: "罚球线热身投篮", tile: { col: 22, row: 6 }, facing: "up", hasCoffee: false },
      { id: "track_jog", label: "塑胶跑道慢跑", tile: { col: 17, row: 5 }, facing: "down", hasCoffee: false },
      { id: "track_top", label: "跑道边压腿拉伸", tile: { col: 8, row: 2 }, facing: "down", hasCoffee: false },
      { id: "bleacher_1", label: "看台晒太阳", tile: { col: 20, row: 10 }, facing: "down", hasCoffee: true, seated: true },
      { id: "bleacher_2", label: "看台喝彩摸鱼", tile: { col: 22, row: 10 }, facing: "down", hasCoffee: false, seated: true },
      { id: "hydrate", label: "补给站喝运动饮料", tile: { col: 20, row: 11 }, facing: "down", hasCoffee: true },
      { id: "midfield", label: "绿茵场颠球放松", tile: { col: 17, row: 9 }, facing: "left", hasCoffee: false },
    ],
    catWaypoints: [
      { col: 21, row: 5 },
      { col: 17, row: 4 },
      { col: 8, row: 6 },
      { col: 21, row: 11 },
      { col: 4, row: 2 },
      { col: 13, row: 9 },
    ],
    walkableGrid: grid,
  };
}

// 4. Sunny Seaside Terrace & Beach
function buildBeachMap(): SceneMapConfig {
  const grid = createBaseGrid();
  // Tiki shaved-ice counter (row 3, cols 20..23) + surfboards (col 24, rows 3..4)
  for (let c = 20; c <= 23; c++) grid[3][c] = false;
  grid[3][24] = false;
  grid[4][24] = false;
  // Sandcastle (col 23, row 6)
  grid[6][23] = false;
  // Sun loungers (row 9, cols 20..22 -> seated at row 10!)
  grid[9][20] = false;
  grid[9][21] = false;
  grid[9][22] = false;
  // Beach cooler & striped parasol table (row 12, cols 20..21)
  grid[12][20] = false;
  grid[12][21] = false;
  // Boardwalk flower boxes & palm trees
  grid[13][4] = false;
  grid[13][5] = false;
  grid[13][15] = false;
  grid[13][16] = false;
  grid[2][1] = false;
  grid[2][24] = false;
  grid[13][1] = false;
  grid[13][23] = false;
  grid[13][24] = false;

  return {
    id: "beach",
    doorTile: DOOR_TILE,
    deskSlots: DESK_SLOTS,
    hangoutSpots: [
      { id: "shaved_ice", label: "刨冰摊点草莓冰", tile: { col: 20, row: 4 }, facing: "up", hasCoffee: true },
      { id: "tiki_drink", label: "海风吧台喝椰汁", tile: { col: 22, row: 4 }, facing: "up", hasCoffee: true },
      { id: "sandcastle", label: "沙滩上堆沙堡", tile: { col: 22, row: 6 }, facing: "right", hasCoffee: false },
      { id: "lounger_1", label: "沙滩躺椅晒太阳", tile: { col: 20, row: 10 }, facing: "down", hasCoffee: true, seated: true },
      { id: "lounger_2", label: "遮阳伞下听海浪", tile: { col: 22, row: 10 }, facing: "down", hasCoffee: false, seated: true },
      { id: "ocean_rail", label: "栈道凭栏看海", tile: { col: 8, row: 2 }, facing: "up", hasCoffee: true },
      { id: "surf_spot", label: "冲浪板旁打卡", tile: { col: 23, row: 5 }, facing: "right", hasCoffee: false },
      { id: "boardwalk_stroll", label: "海边木栈道吹风", tile: { col: 17, row: 6 }, facing: "right", hasCoffee: false },
    ],
    catWaypoints: [
      { col: 21, row: 11 },
      { col: 20, row: 7 },
      { col: 8, row: 6 },
      { col: 17, row: 9 },
      { col: 4, row: 2 },
      { col: 13, row: 9 },
    ],
    walkableGrid: grid,
  };
}

export const SCENE_MAPS: Record<SceneId, SceneMapConfig> = {
  office: buildOfficeMap(),
  ktv: buildKtvMap(),
  playground: buildPlaygroundMap(),
  beach: buildBeachMap(),
};

export function getSceneMap(id: SceneId): SceneMapConfig {
  return SCENE_MAPS[id] ?? SCENE_MAPS.office;
}

// Keep legacy default exports pointing at the default office map for convenience
export const HANGOUT_SPOTS = SCENE_MAPS.office.hangoutSpots;
export const CAT_WAYPOINTS = SCENE_MAPS.office.catWaypoints;
export const WALKABLE_GRID = SCENE_MAPS.office.walkableGrid;

export function isWalkable(
  col: number,
  row: number,
  map: SceneMapConfig = SCENE_MAPS.office
): boolean {
  if (row < 0 || row >= ROOM_ROWS || col < 0 || col >= ROOM_COLS) return false;
  return map.walkableGrid[row][col];
}

export function tileCenterPx(tile: TilePos): { x: number; y: number } {
  return {
    x: tile.col * TILE_SIZE + TILE_SIZE / 2,
    y: tile.row * TILE_SIZE + TILE_SIZE / 2,
  };
}

/** 4-directional BFS shortest path over walkable tiles of the given scene map. */
export function findPath(
  start: TilePos,
  goal: TilePos,
  map: SceneMapConfig = SCENE_MAPS.office
): TilePos[] {
  const sCol = Math.max(1, Math.min(ROOM_COLS - 2, Math.round(start.col)));
  const sRow = Math.max(2, Math.min(ROOM_ROWS - 2, Math.round(start.row)));
  const gCol = Math.max(1, Math.min(ROOM_COLS - 2, Math.round(goal.col)));
  const gRow = Math.max(2, Math.min(ROOM_ROWS - 2, Math.round(goal.row)));

  if (sCol === gCol && sRow === gRow) return [];

  const target = isWalkable(gCol, gRow, map)
    ? { col: gCol, row: gRow }
    : nearestWalkable(gCol, gRow, map);

  const key = (c: number, r: number) => r * ROOM_COLS + c;
  const visited = new Uint8Array(ROOM_COLS * ROOM_ROWS);
  const parent = new Int32Array(ROOM_COLS * ROOM_ROWS).fill(-1);
  const queue: number[] = [];

  const startKey = key(sCol, sRow);
  const goalKey = key(target.col, target.row);
  visited[startKey] = 1;
  queue.push(startKey);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const curr = queue[head++];
    if (curr === goalKey) {
      found = true;
      break;
    }
    const cc = curr % ROOM_COLS;
    const cr = Math.floor(curr / ROOM_COLS);
    for (const [dc, dr] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (!isWalkable(nc, nr, map)) continue;
      const nk = key(nc, nr);
      if (visited[nk]) continue;
      visited[nk] = 1;
      parent[nk] = curr;
      queue.push(nk);
    }
  }

  if (!found) return [];

  const path: TilePos[] = [];
  let cur = goalKey;
  while (cur !== startKey && cur !== -1) {
    path.push({ col: cur % ROOM_COLS, row: Math.floor(cur / ROOM_COLS) });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}

function nearestWalkable(col: number, row: number, map: SceneMapConfig): TilePos {
  for (let radius = 1; radius <= 4; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (isWalkable(col + dc, row + dr, map)) {
          return { col: col + dc, row: row + dr };
        }
      }
    }
  }
  return map.doorTile;
}
