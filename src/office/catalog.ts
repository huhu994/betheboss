import type { CastId, PetId, SceneId } from "../types";

export type ShopCategory = "scene" | "cast" | "pet";

export interface SceneCatalogItem {
  itemId: `scene:${SceneId}`;
  id: SceneId;
  category: "scene";
  name: string;
  subtitle: string;
  cost: number;
  badge: string;
  swatch: [string, string, string];
}

export interface CastCatalogItem {
  itemId: `cast:${CastId}`;
  id: CastId;
  category: "cast";
  name: string;
  subtitle: string;
  cost: number;
  badge: string;
  members: string[];
}

export interface PetCatalogItem {
  itemId: `pet:${PetId}`;
  id: PetId;
  category: "pet";
  name: string;
  subtitle: string;
  cost: number;
  badge: string;
  petToast: string;
  purrBubble: string;
  legendTip: string;
}

export const TOKENS_PER_POINT = 1_000_000;

export const SCENE_CATALOG: SceneCatalogItem[] = [
  {
    itemId: "scene:office",
    id: "office",
    category: "scene",
    name: "像素办公室",
    subtitle: "经典暖木工作室：12 工位 CRT、茶水间小冰箱与甜甜圈、深红沙发与名画墙",
    cost: 0,
    badge: "默认自带",
    swatch: ["#dfc6a1", "#cf8592", "#4f46e5"],
  },
  {
    itemId: "scene:ktv",
    id: "ktv",
    category: "scene",
    name: "霓虹 Livehouse / KTV",
    subtitle: "地下霓虹演出厅与休息包厢：脉冲聚光灯、架子鼓与吉他装饰舞台、卡座沙发与吧台",
    cost: 2_500,
    badge: "人气地图",
    swatch: ["#2e1b4b", "#ec4899", "#22d3ee"],
  },
  {
    itemId: "scene:playground",
    id: "playground",
    category: "scene",
    name: "热血操场 / 运动场",
    subtitle: "塑胶跑道、绿茵足球场、半场篮球架、电子计分板与看台补给站，思考时还会绕跑道散步",
    cost: 4_500,
    badge: "户外地图",
    swatch: ["#c85a3b", "#38a169", "#f59e0b"],
  },
  {
    itemId: "scene:beach",
    id: "beach",
    category: "scene",
    name: "阳光海边露台",
    subtitle: "海风木栈道露台：动态海浪、条纹遮阳伞、刨冰饮品吧、沙滩躺椅与棕榈树",
    cost: 12_000,
    badge: "典藏限定",
    swatch: ["#38bdf8", "#f4d28c", "#fb7185"],
  },
];

export const CAST_CATALOG: CastCatalogItem[] = [
  {
    itemId: "cast:tech",
    id: "tech",
    category: "cast",
    name: "硅谷极客天团",
    subtitle: "经典现代工程师穿搭：黑框眼镜西装、连帽飞行夹克、棒球帽、工牌与实习生小助手",
    cost: 0,
    badge: "默认自带",
    members: ["全栈", "架构", "终端", "设计", "系统", "后端", "前端"],
  },
  {
    itemId: "cast:rpg",
    id: "rpg",
    category: "cast",
    name: "像素奇幻勇者团",
    subtitle: "圣骑士、星空尖顶帽大法师、翡翠精灵游侠、皇冠公主、吟游诗人、白袍祭司与炼金术士",
    cost: 3_500,
    badge: "RPG 冒险",
    members: ["圣骑", "法师", "精灵", "公主", "诗人", "祭司", "炼金"],
  },
  {
    itemId: "cast:cyber",
    id: "cyber",
    category: "cast",
    name: "赛博霓虹特工队",
    subtitle: "荧光青/洋红霓虹挑染、发光战术护目镜、暗夜风衣与未来机能装备",
    cost: 8_000,
    badge: "高阶限定",
    members: ["黑客", "刀客", "全息", "技师", "暗影", "DJ", "浪人"],
  },
];

export const PET_CATALOG: PetCatalogItem[] = [
  {
    itemId: "pet:gitcat",
    id: "gitcat",
    category: "pet",
    name: "办公室小黑猫",
    subtitle: "自带粉红小鼻子与四方向巡逻动画，点它会乖乖坐下呼噜冒红心",
    cost: 0,
    badge: "默认自带",
    petToast: "摸了摸小黑猫，呼噜呼噜~ 🐈‍⬛",
    purrBubble: "喵~ ♥",
    legendTip: "点黑猫可撸猫",
  },
  {
    itemId: "pet:shiba",
    id: "shiba",
    category: "pet",
    name: "办公室柴犬",
    subtitle: "温顺呆萌的金黄色像素小柴犬，四方向晃尾巴巡逻，点它会开心摇尾巴冒红心",
    cost: 1_200,
    badge: "人气萌宠",
    petToast: "摸了摸小柴犬，开心摇尾巴~ 🐕",
    purrBubble: "汪~ ♥",
    legendTip: "点柴犬可撸狗",
  },
];

export function getSceneMeta(id: SceneId): SceneCatalogItem {
  return SCENE_CATALOG.find((s) => s.id === id) ?? SCENE_CATALOG[0];
}

export function getCastMeta(id: CastId): CastCatalogItem {
  return CAST_CATALOG.find((c) => c.id === id) ?? CAST_CATALOG[0];
}

export function getPetMeta(id: PetId): PetCatalogItem {
  return PET_CATALOG.find((p) => p.id === id) ?? PET_CATALOG[0];
}
