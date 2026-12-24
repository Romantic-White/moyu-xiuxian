import { MONSTER_RARITIES, SECRET_REALMS, TOWER_STAGES } from './data';
import type { MonsterRarity, MonsterSpriteId, SaveData } from './types';

export interface BestiaryEntry {
  id: string;
  spriteId: MonsterSpriteId;
  name: string;
  title?: string;
  isBoss: boolean;
  isTowerExclusive: boolean;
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

export const STAR_THRESHOLDS = [1, 20, 100, 400, 1500] as const;
export const TOWER_STAR_THRESHOLDS = [1, 3, 10, 25, 60] as const;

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

/** 按 20 大秘境（120 种）+ 1 镇妖塔专属试炼组（12 尊至尊 Boss）= 132 种可收录妖兽 */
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
      monsterRarity: 'sovereign' as const,
      realmIndex: t.realmIndex,
      realmName: '镇妖塔',
      color: t.color,
      hue: t.hue,
      sat: t.sat,
      towerStage: t.stage,
    })),
  },
];

/** 全局去重后的 132 种独立妖兽与镇妖至尊清单 */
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
}

interface BestiaryCacheEntry {
  totalKills: number;
  towerCleared: number;
  value: BestiarySummary;
}

const bestiarySummaryCache = new WeakMap<Record<string, number>, BestiaryCacheEntry>();

export function computeBestiarySummary(save: SaveData): BestiarySummary {
  const bestiaryRef = save.bestiary;
  const totalKills = save.totalKills ?? 0;
  const towerCleared = save.towerCleared ?? 0;
  if (bestiaryRef) {
    const cached = bestiarySummaryCache.get(bestiaryRef);
    if (cached && cached.totalKills === totalKills && cached.towerCleared === towerCleared) {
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
  let towerCompleted = false;
  let towerMastered = false;

  for (const group of REALM_BESTIARY_GROUPS) {
    const allUnlocked = group.entries.every((e) => (record[e.id] ?? 0) >= 1);
    const allMastered = group.entries.every(
      (e) => getBestiaryStar(record[e.id] ?? 0, e.isTowerExclusive) >= 3
    );
    if (group.isTowerGroup) {
      towerCompleted = allUnlocked;
      towerMastered = allMastered;
    } else {
      if (allUnlocked) completedRealms += 1;
      if (allMastered) masteredRealms += 1;
    }
  }

  const realmDmgMult = 1 + completedRealms * 0.08 + masteredRealms * 0.1;
  const towerBonus = (towerCompleted ? 0.25 : 0) + (towerMastered ? 0.35 : 0);
  const rawDmg = dmgBonus + (realmDmgMult - 1) + towerBonus;
  const rawHp = hpBonus + completedRealms * 0.05 + (towerCompleted ? 0.15 : 0);
  const rawRes = resBonus + completedRealms * 0.04 + (towerCompleted ? 0.12 : 0);

  const dmgMult = 1 + Math.min(3.5, Math.pow(Math.max(0, rawDmg), 0.62) * 0.85);
  const hpMult = 1 + Math.min(3.5, Math.pow(Math.max(0, rawHp), 0.62) * 0.85);
  const resMult = 1 + Math.min(2.5, Math.pow(Math.max(0, rawRes), 0.6) * 0.7);
  const dropLuckBonus =
    completedRealms * 0.05 +
    masteredRealms * 0.06 +
    (towerCompleted ? 0.15 : 0) +
    (towerMastered ? 0.2 : 0);

  const summary: BestiarySummary = {
    unlockedCount,
    totalUnique: UNIQUE_BESTIARY_ENTRIES.length,
    towerUnlockedCount,
    towerTotal: TOWER_STAGES.length,
    totalStars,
    maxStars: UNIQUE_BESTIARY_ENTRIES.length * STAR_THRESHOLDS.length,
    completedRealms,
    masteredRealms,
    dmgMult,
    hpMult,
    resMult,
    dropLuckBonus,
  };

  if (bestiaryRef) {
    bestiarySummaryCache.set(bestiaryRef, { totalKills, towerCleared, value: summary });
  }
  return summary;
}
