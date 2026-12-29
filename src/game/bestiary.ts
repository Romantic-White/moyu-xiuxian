import {
  ENDLESS_SOVEREIGNS,
  HUNT_TRIALS,
  MONSTER_RARITIES,
  SECRET_REALMS,
  SWORD_TRIALS,
  TOWER_STAGES,
} from './data';
import type { MonsterRarity, MonsterSpriteId, SaveData } from './types';

export type BestiaryExclusiveSource = 'tower' | 'sword' | 'hunt' | 'endless';

export interface BestiaryEntry {
  id: string;
  spriteId: MonsterSpriteId;
  name: string;
  title?: string;
  isBoss: boolean;
  isTowerExclusive: boolean;
  exclusiveSource?: BestiaryExclusiveSource;
  monsterRarity: MonsterRarity;
  realmIndex: number;
  realmName: string;
  color: string;
  hue?: number;
  sat?: number;
  towerStage?: number;
}

export interface RealmBestiaryGroup {
  groupKey: string;
  realmOrderIndex: number;
  realmIndex: number;
  realmName: string;
  floorRange: string;
  isTowerGroup?: boolean;
  entries: BestiaryEntry[];
}

export interface BestiaryMilestone {
  target: number;
  name: string;
  dmgBonus: number;
  hpBonus: number;
  resBonus: number;
}

export const STAR_THRESHOLDS = [1, 20, 100, 400, 1500] as const;
export const TOWER_STAR_THRESHOLDS = [1, 3, 10, 25, 60] as const;

/** 28 大秘境古韵卷首诗笺（按 SECRET_REALMS 的 realmIndex 0..27 索引） */
export const REALM_LORE_TAGS: Record<number, string> = {
  0: '松风拂竹涧，青狐踏雾闻钟来',
  1: '幽篁寒潭静，古蛟潜影霜夜寒',
  2: '炉火千年沸，赤羽啼焰炼丹魂',
  3: '万剑埋荒冢，霜锋犹带太古鸣',
  4: '星河垂玉阙，应龙枕月渡太虚',
  5: '朔风吹玉岭，冰凰掠雪照寒穹',
  6: '鬼灯照忘川，白骨执戈守冥关',
  7: '紫电裂苍穹，古雷轰岳震九天',
  8: '鸿蒙未判处，混沌初开气如渊',
  9: '蓬莱仙雾暖，金鹏栖岛戏云霞',
  10: '红潮翻冥岸，修罗浴血泣长风',
  11: '灼桃迷翠谷，暗香深处藏灵狐',
  12: '毒瘴笼千林，碧蝎潜泥噬古藤',
  13: '地心翻赤浪，炎龙吐息熔玄铁',
  14: '珊瑚映碧殿，四海龙吟动沧溟',
  15: '黄沙埋古刹，金蝎巡碑听暮禅',
  16: '青铜封旧殿，剑气穿廊镇千秋',
  17: '罡风凌九阙，云海金凰踏玉霄',
  18: '裂界生紫电，域外天魔窥星途',
  19: '道源初显迹，一气化生万古春',
  20: '昆仑瑶水碧，青鸾衔桃宴玉京',
  21: '万水归幽壑，沧渊古龙卧深冥',
  22: '断岳擎天柱，古猿撼山余怒存',
  23: '紫气绕仙宫，玉清剑阵卫天衡',
  24: '虚空凝万刃，无极剑意断星河',
  25: '冥海浮残灯，血潮拍岸渡轮回',
  26: '古刹琉璃明，金刚镇魔诵梵音',
  27: '天门开玉宇，鸿蒙瑞兽护九重',
};

/** 镇妖塔 12 重至尊古碑铭文（匹配 TOWER_STAGES 的 tower_1..tower_12） */
export const TOWER_SOVEREIGN_LORE: Record<string, string> = {
  tower_1: '九尾生青焰，曾于月下惑尽群仙',
  tower_2: '一尾掀沧海，玄霜锁尽万里寒江',
  tower_3: '九阳焚金羽，浴火重生照彻赤天',
  tower_4: '残碑立剑冢，一剑诛仙万刃臣服',
  tower_5: '庚金生白煞，长啸一声群岳尽崩',
  tower_6: '黄泉执冥册，十殿幽魂皆听号令',
  tower_7: '墨玉踏祥云，太初瑞气化煞为威',
  tower_8: '紫电掌天刑，九霄神雷随念而降',
  tower_9: '血海炼魔躯，万劫杀意铸就修罗',
  tower_10: '星穹盘祖龙，吐纳之间日月易轨',
  tower_11: '无相演混沌，万法皆空独尊魔渊',
  tower_12: '鸿蒙开太初，执掌大道俯瞰万界',
};

export function getRealmLoreTag(realmIndex: number): string {
  return REALM_LORE_TAGS[realmIndex] ?? '山海无尽处，剑影长伴仙途行';
}

export function getTowerSovereignLore(entryId: string): string | null {
  return TOWER_SOVEREIGN_LORE[entryId] ?? null;
}

/** 万妖图鉴 6 阶收集里程碑（每达成一阶叠加永久独立攻血与收益倍率） */
export const BESTIARY_MILESTONES: readonly BestiaryMilestone[] = [
  { target: 30, name: '山海初览', dmgBonus: 0.06, hpBonus: 0.06, resBonus: 0.05 },
  { target: 60, name: '群妖入册', dmgBonus: 0.08, hpBonus: 0.08, resBonus: 0.06 },
  { target: 100, name: '百妖图录', dmgBonus: 0.1, hpBonus: 0.1, resBonus: 0.08 },
  { target: 140, name: '洪荒通鉴', dmgBonus: 0.12, hpBonus: 0.12, resBonus: 0.1 },
  { target: 175, name: '万妖谱主', dmgBonus: 0.15, hpBonus: 0.15, resBonus: 0.12 },
  { target: 204, name: '大道全谱', dmgBonus: 0.2, hpBonus: 0.2, resBonus: 0.15 },
] as const;

export function getBestiaryStar(kills: number, isTowerExclusive = false): number {
  const thresholds = isTowerExclusive ? TOWER_STAR_THRESHOLDS : STAR_THRESHOLDS;
  let stars = 0;
  for (const req of thresholds) {
    if (kills >= req) stars += 1;
  }
  return stars;
}

export function getNextStarKills(kills: number, isTowerExclusive = false): number | null {
  const thresholds = isTowerExclusive ? TOWER_STAR_THRESHOLDS : STAR_THRESHOLDS;
  for (const req of thresholds) {
    if (kills < req) return req;
  }
  return null;
}

/** 按 28 大秘境（168 种）+ 4 大专属试炼组（镇妖12 + 古剑6 + 洪荒12 + 无尽6 = 36 种）= 204 种可收录妖兽 */
export const REALM_BESTIARY_GROUPS: RealmBestiaryGroup[] = [
  ...SECRET_REALMS.map((realm, idx) => {
    const startFloor = idx * 10 + 1;
    const endFloor = (idx + 1) * 10;
    const entries: BestiaryEntry[] = [
      ...realm.mobs.map((m) => ({
        id: m.id,
        spriteId: m.spriteId,
        name: m.name,
        isBoss: false,
        isTowerExclusive: false,
        monsterRarity: m.rarity,
        realmIndex: realm.realmIndex,
        realmName: realm.name,
        color: m.color,
        hue: m.hue,
        sat: m.sat,
      })),
      ...realm.bosses.map((b) => ({
        id: b.id,
        spriteId: b.spriteId,
        name: b.name,
        title: b.title,
        isBoss: true,
        isTowerExclusive: false,
        monsterRarity: b.rarity,
        realmIndex: realm.realmIndex,
        realmName: realm.name,
        color: b.color,
        hue: b.hue,
        sat: b.sat,
      })),
    ];
    return {
      groupKey: `realm_${idx}`,
      realmOrderIndex: idx,
      realmIndex: realm.realmIndex,
      realmName: realm.name,
      floorRange: `${startFloor}-${endFloor}层`,
      entries,
    };
  }),
  {
    groupKey: 'tower_exclusive',
    realmOrderIndex: SECRET_REALMS.length,
    realmIndex: 99,
    realmName: '镇妖塔至尊',
    floorRange: '专属试炼 1-12重',
    isTowerGroup: true,
    entries: TOWER_STAGES.map((t) => ({
      id: t.id,
      spriteId: t.spriteId,
      name: t.name,
      title: t.title,
      isBoss: true,
      isTowerExclusive: true,
      exclusiveSource: 'tower' as const,
      monsterRarity: 'sovereign' as const,
      realmIndex: t.realmIndex,
      realmName: '镇妖塔',
      color: t.color,
      hue: t.hue,
      sat: t.sat,
      towerStage: t.stage,
    })),
  },
  {
    groupKey: 'sword_exclusive',
    realmOrderIndex: SECRET_REALMS.length + 1,
    realmIndex: 100,
    realmName: '古剑六碑',
    floorRange: '古剑试炼 1-6碑',
    isTowerGroup: true,
    entries: SWORD_TRIALS.map((s) => ({
      id: `sword_trial_${s.stage}`,
      spriteId: s.spriteId,
      name: s.name,
      title: s.title,
      isBoss: true,
      isTowerExclusive: true,
      exclusiveSource: 'sword' as const,
      monsterRarity: 'ancient' as const,
      realmIndex: s.realmIndex,
      realmName: '古剑试炼',
      color: s.color,
      hue: s.hue,
      sat: s.sat,
      towerStage: s.stage,
    })),
  },
  {
    groupKey: 'hunt_exclusive',
    realmOrderIndex: SECRET_REALMS.length + 2,
    realmIndex: 101,
    realmName: '洪荒双王',
    floorRange: '洪荒猎场 1-6阶',
    isTowerGroup: true,
    entries: HUNT_TRIALS.flatMap((h) => [
      {
        id: `hunt_${h.stage}a`,
        spriteId: h.bossA.spriteId,
        name: h.bossA.name,
        title: `${h.title} · 左王`,
        isBoss: true,
        isTowerExclusive: true,
        exclusiveSource: 'hunt' as const,
        monsterRarity: 'ancient' as const,
        realmIndex: h.realmIndex,
        realmName: '洪荒猎场',
        color: h.bossA.color,
        hue: h.bossA.hue,
        sat: h.bossA.sat,
        towerStage: h.stage,
      },
      {
        id: `hunt_${h.stage}b`,
        spriteId: h.bossB.spriteId,
        name: h.bossB.name,
        title: `${h.title} · 右王`,
        isBoss: true,
        isTowerExclusive: true,
        exclusiveSource: 'hunt' as const,
        monsterRarity: 'ancient' as const,
        realmIndex: h.realmIndex,
        realmName: '洪荒猎场',
        color: h.bossB.color,
        hue: h.bossB.hue,
        sat: h.bossB.sat,
        towerStage: h.stage,
      },
    ]),
  },
  {
    groupKey: 'endless_exclusive',
    realmOrderIndex: SECRET_REALMS.length + 3,
    realmIndex: 102,
    realmName: '无尽天尊',
    floorRange: '无尽历练专属',
    isTowerGroup: true,
    entries: ENDLESS_SOVEREIGNS.map((sov) => ({
      id: sov.id,
      spriteId: sov.spriteId,
      name: sov.name,
      title: sov.title,
      isBoss: true,
      isTowerExclusive: true,
      exclusiveSource: 'endless' as const,
      monsterRarity: 'sovereign' as const,
      realmIndex: sov.realmIndex,
      realmName: '无尽历练',
      color: sov.color,
      hue: sov.hue,
      sat: sov.sat,
      towerStage: sov.index,
    })),
  },
];

/** 全局去重后的 204 种独立妖兽与历练至尊清单 */
export const UNIQUE_BESTIARY_ENTRIES: BestiaryEntry[] = (() => {
  const seen = new Map<string, BestiaryEntry>();
  for (const group of REALM_BESTIARY_GROUPS) {
    for (const entry of group.entries) {
      if (!seen.has(entry.id)) {
        seen.set(entry.id, entry);
      }
    }
  }
  return Array.from(seen.values());
})();

const EXCLUSIVE_TOTAL = UNIQUE_BESTIARY_ENTRIES.filter((e) => e.isTowerExclusive).length;

export interface BestiarySummary {
  unlockedCount: number;
  totalUnique: number;
  towerUnlockedCount: number;
  towerTotal: number;
  totalStars: number;
  maxStars: number;
  completedRealms: number;
  masteredRealms: number;
  dmgMult: number;
  hpMult: number;
  resMult: number;
  dropLuckBonus: number;
  milestones: readonly BestiaryMilestone[];
  unlockedMilestones: BestiaryMilestone[];
  milestoneDmgMult: number;
  milestoneHpMult: number;
  milestoneResMult: number;
}

interface BestiaryCacheEntry {
  version: number;
  keyCount: number;
  towerCleared: number;
  swordCleared: number;
  huntCleared: number;
  value: BestiarySummary;
}

const bestiaryVersionMap = new WeakMap<Record<string, number>, number>();
const bestiarySummaryCache = new WeakMap<Record<string, number>, BestiaryCacheEntry>();

/** 当图鉴升星、离线批量结算或导入存档变动时主动递增版本，避免按 totalKills 每击杀必失效 */
export function invalidateBestiaryCache(bestiary?: Record<string, number> | null): void {
  if (!bestiary) return;
  bestiaryVersionMap.set(bestiary, (bestiaryVersionMap.get(bestiary) ?? 0) + 1);
}

export function computeBestiarySummary(save: SaveData): BestiarySummary {
  const bestiaryRef = save.bestiary;
  const version = bestiaryRef ? (bestiaryVersionMap.get(bestiaryRef) ?? 0) : 0;
  const keyCount = bestiaryRef ? Object.keys(bestiaryRef).length : 0;
  const towerCleared = save.towerCleared ?? 0;
  const swordCleared = save.swordCleared ?? 0;
  const huntCleared = save.huntCleared ?? 0;
  if (bestiaryRef) {
    const cached = bestiarySummaryCache.get(bestiaryRef);
    if (
      cached &&
      cached.version === version &&
      cached.keyCount === keyCount &&
      cached.towerCleared === towerCleared &&
      cached.swordCleared === swordCleared &&
      cached.huntCleared === huntCleared
    ) {
      return cached.value;
    }
  }

  const record = bestiaryRef ?? {};
  let unlockedCount = 0;
  let towerUnlockedCount = 0;
  let totalStars = 0;
  let dmgBonus = 0;
  let hpBonus = 0;
  let resBonus = 0;

  for (const entry of UNIQUE_BESTIARY_ENTRIES) {
    const kills = record[entry.id] ?? 0;
    const stars = getBestiaryStar(kills, entry.isTowerExclusive);
    if (stars > 0) {
      unlockedCount += 1;
      if (entry.isTowerExclusive) towerUnlockedCount += 1;
    }
    totalStars += stars;
    const meta = MONSTER_RARITIES[entry.monsterRarity];
    dmgBonus += stars * meta.starDmg;
    hpBonus += stars * meta.starHp;
    resBonus += stars * meta.starRes;
  }

  let completedRealms = 0;
  let masteredRealms = 0;
  let completedExclusiveGroups = 0;
  let masteredExclusiveGroups = 0;

  for (const group of REALM_BESTIARY_GROUPS) {
    const allUnlocked = group.entries.every((e) => (record[e.id] ?? 0) >= 1);
    const allMastered = group.entries.every(
      (e) => getBestiaryStar(record[e.id] ?? 0, e.isTowerExclusive) >= 3
    );
    if (group.isTowerGroup) {
      if (allUnlocked) completedExclusiveGroups += 1;
      if (allMastered) masteredExclusiveGroups += 1;
    } else {
      if (allUnlocked) completedRealms += 1;
      if (allMastered) masteredRealms += 1;
    }
  }

  const realmDmgMult = 1 + completedRealms * 0.08 + masteredRealms * 0.1;
  const exclusiveBonus = completedExclusiveGroups * 0.2 + masteredExclusiveGroups * 0.25;
  const rawDmg = dmgBonus + (realmDmgMult - 1) + exclusiveBonus;
  const rawHp = hpBonus + completedRealms * 0.05 + completedExclusiveGroups * 0.12;
  const rawRes = resBonus + completedRealms * 0.04 + completedExclusiveGroups * 0.1;

  const baseDmgMult = 1 + Math.min(3.5, Math.pow(Math.max(0, rawDmg), 0.62) * 0.85);
  const baseHpMult = 1 + Math.min(3.5, Math.pow(Math.max(0, rawHp), 0.62) * 0.85);
  const baseResMult = 1 + Math.min(2.5, Math.pow(Math.max(0, rawRes), 0.6) * 0.7);

  const unlockedMilestones = BESTIARY_MILESTONES.filter((m) => unlockedCount >= m.target);
  let milestoneDmgMult = 1;
  let milestoneHpMult = 1;
  let milestoneResMult = 1;
  for (const m of unlockedMilestones) {
    milestoneDmgMult *= 1 + m.dmgBonus;
    milestoneHpMult *= 1 + m.hpBonus;
    milestoneResMult *= 1 + m.resBonus;
  }

  const dmgMult = baseDmgMult * milestoneDmgMult;
  const hpMult = baseHpMult * milestoneHpMult;
  const resMult = baseResMult * milestoneResMult;
  const dropLuckBonus =
    completedRealms * 0.05 +
    masteredRealms * 0.06 +
    completedExclusiveGroups * 0.12 +
    masteredExclusiveGroups * 0.15;

  const summary: BestiarySummary = {
    unlockedCount,
    totalUnique: UNIQUE_BESTIARY_ENTRIES.length,
    towerUnlockedCount,
    towerTotal: EXCLUSIVE_TOTAL,
    totalStars,
    maxStars: UNIQUE_BESTIARY_ENTRIES.length * STAR_THRESHOLDS.length,
    completedRealms,
    masteredRealms,
    dmgMult,
    hpMult,
    resMult,
    dropLuckBonus,
    milestones: BESTIARY_MILESTONES,
    unlockedMilestones,
    milestoneDmgMult,
    milestoneHpMult,
    milestoneResMult,
  };

  if (bestiaryRef) {
    bestiarySummaryCache.set(bestiaryRef, {
      version,
      keyCount,
      towerCleared,
      swordCleared,
      huntCleared,
      value: summary,
    });
  }
  return summary;
}
