import { getRealmEcology } from './builds';
import {
  floorEconScale,
  GEAR_SET_ORDER,
  GEAR_SETS,
  levelScale,
  RARITIES,
  RARITY_ORDER,
  SLOT_ORDER,
  SLOTS,
} from './data';
import { D, decMax, decRound, type Decimal } from './mathSafe';
import { evaluateItemScore } from './stats';
import type { EquipSlot, EquipmentItem, GearSetId, RarityId, SaveData, StatKey, StatModifier } from './types';

let idCounter = 1;

function makeId(): string {
  idCounter += 1;
  return `eq_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

interface AffixTemplate {
  stat: StatKey;
  kind: 'flat' | 'pct';
  min: number;
  max: number;
  rmExp: number;
  scaled?: boolean;
  isInt?: boolean;
  roll: (itemLevel: number, rarityMult: number) => number;
}

export type AffixQualityTierId = 'ji' | 'you' | 'liang' | 'fan';

export interface AffixQualityTier {
  id: AffixQualityTierId;
  label: '极' | '优' | '良' | '凡';
  color: string;
  ratio: number;
}

function makeAffixTemplate(
  stat: StatKey,
  kind: 'flat' | 'pct',
  min: number,
  max: number,
  rmExp: number,
  scaled = false,
  isInt = false
): AffixTemplate {
  return {
    stat,
    kind,
    min,
    max,
    rmExp,
    scaled,
    isInt,
    roll: (lv, rm) => {
      // 自然掉落 10% 概率触发「天工溢档」，产出金色「极」品满溢词条
      const baseVal = Math.random() < 0.1 ? max * randRange(1.05, 1.1) : randRange(min, max);
      const raw = baseVal * (scaled ? levelScale(lv) : 1) * Math.pow(rm, rmExp);
      return isInt ? Math.max(1, Math.round(raw)) : Number(raw.toFixed(3));
    },
  };
}

function rollTemplateReforgeValue(tpl: AffixTemplate, itemLevel: number, rarityMult: number): number {
  const maxTier = tpl.max * (tpl.scaled ? levelScale(itemLevel) : 1) * Math.pow(rarityMult, tpl.rmExp);
  const raw = maxTier * randRange(0.82, 1.18);
  return tpl.isInt ? Math.max(1, Math.round(raw)) : Number(raw.toFixed(3));
}

const AFFIX_POOL: AffixTemplate[] = [
  makeAffixTemplate('atk', 'flat', 2.4, 4.4, 0.75, true, true),
  makeAffixTemplate('atk', 'pct', 0.035, 0.08, 0.42),
  makeAffixTemplate('maxHp', 'flat', 16, 28, 0.75, true, true),
  makeAffixTemplate('maxHp', 'pct', 0.04, 0.09, 0.42),
  makeAffixTemplate('def', 'flat', 2.0, 3.8, 0.75, true, true),
  makeAffixTemplate('critChance', 'flat', 0.016, 0.038, 0.35),
  makeAffixTemplate('critMult', 'flat', 0.05, 0.12, 0.38),
  makeAffixTemplate('atkSpeed', 'pct', 0.028, 0.065, 0.32),
  makeAffixTemplate('lifesteal', 'flat', 0.01, 0.022, 0.32),
  makeAffixTemplate('penetration', 'flat', 0.02, 0.045, 0.35),
  makeAffixTemplate('comboChance', 'flat', 0.018, 0.042, 0.35),
  makeAffixTemplate('dodgeChance', 'flat', 0.022, 0.048, 0.35),
  makeAffixTemplate('dmgReduce', 'flat', 0.024, 0.052, 0.35),
  makeAffixTemplate('finalDmgPct', 'flat', 0.04, 0.105, 0.38),
  makeAffixTemplate('skillPowerPct', 'flat', 0.045, 0.11, 0.38),
  makeAffixTemplate('petPowerPct', 'flat', 0.05, 0.12, 0.38),
  makeAffixTemplate('qiGainPct', 'flat', 0.045, 0.11, 0.36),
  makeAffixTemplate('stoneGainPct', 'flat', 0.045, 0.11, 0.36),
  makeAffixTemplate('dropLuck', 'flat', 0.028, 0.075, 0.35),
];

/** 评估装备单条副词条品质档位（极 / 优 / 良 / 凡） */
export function getAffixQualityTier(
  affix: StatModifier,
  itemLevel: number,
  rarity: RarityId
): AffixQualityTier {
  const tpl =
    AFFIX_POOL.find((t) => t.stat === affix.stat && t.kind === affix.kind) ??
    AFFIX_POOL.find((t) => t.stat === affix.stat);
  if (!tpl) {
    return { id: 'liang', label: '良', color: '#5ee6a8', ratio: 0.8 };
  }
  const rMult = RARITIES[rarity]?.mult ?? 1;
  const tplMax =
    tpl.max * (tpl.scaled ? levelScale(Math.max(1, itemLevel)) : 1) * Math.pow(rMult, tpl.rmExp);
  const ratio = tplMax > 0 ? affix.value / tplMax : 0.8;
  if (ratio >= 1.05) {
    return { id: 'ji', label: '极', color: '#ffd55c', ratio };
  }
  if (ratio >= 0.88) {
    return { id: 'you', label: '优', color: '#c78bff', ratio };
  }
  if (ratio >= 0.7) {
    return { id: 'liang', label: '良', color: '#5ee6a8', ratio };
  }
  return { id: 'fan', label: '凡', color: '#98a8b4', ratio };
}

/**
 * 全层均可掉落全部 12 阶稀有度（不设秘境层数锁死），
 * 仅靠严格稀有权重与气运加成拉开稀缺度。
 */
export function rollRarity(
  save: SaveData,
  luckBonus: number,
  minRarity: RarityId = 0,
  isBossOrForge = false
): RarityId {
  // 温和保底：每 25 次保玄品，每 80 次保地品以上
  if (save.pityHigh >= 80) {
    save.pityHigh = 0;
    save.pityMid = 0;
    return Math.max(minRarity, Math.random() < 0.25 ? 4 : 3) as RarityId;
  }
  if (save.pityMid >= 25) {
    save.pityMid = 0;
    save.pityHigh += 1;
    return Math.max(minRarity, 2) as RarityId;
  }

  const luckFactor = 1 + luckBonus * 0.4 + (isBossOrForge ? 0.3 : 0);
  const weights: Array<{ id: RarityId; w: number }> = RARITY_ORDER.filter(
    (id) => id >= minRarity
  ).map((id) => {
    const baseW = RARITIES[id].weight;
    const boosted = id >= 2 ? baseW * Math.pow(luckFactor, Math.min(3.2, id - 1)) : baseW;
    return { id, w: boosted };
  });

  const total = weights.reduce((acc, item) => acc + item.w, 0);
  let r = Math.random() * total;
  let picked: RarityId = weights[0].id;
  for (const entry of weights) {
    r -= entry.w;
    if (r <= 0) {
      picked = entry.id;
      break;
    }
  }

  if (picked >= 3) {
    save.pityHigh = 0;
    save.pityMid = 0;
  } else if (picked >= 2) {
    save.pityMid = 0;
    save.pityHigh += 1;
  } else {
    save.pityMid += 1;
    save.pityHigh += 1;
  }

  return picked;
}

/** 装备等级与秘境层数同步（支持几千上万层，越层打怪会掉出高过当前道行的装备） */
export function rollItemLevel(floor: number, isBossOrForge = false): number {
  const base = Math.max(1, floor);
  const jitter = Math.floor(Math.random() * 3); // floor .. floor+2
  const bonus = isBossOrForge ? 1 + Math.floor(Math.random() * 3) : 0;
  return base + jitter + bonus;
}

export function generateEquipment(
  save: SaveData,
  floor: number,
  luckBonus: number,
  options?: {
    slot?: EquipSlot;
    minRarity?: RarityId;
    isBossOrForge?: boolean;
    wishSetId?: GearSetId | null;
  }
): EquipmentItem {
  const playerLv = Math.max(1, save.playerLevel);
  const isSlotEffectivelyEmpty = (s: EquipSlot): boolean => {
    const eq = save.equipped[s];
    if (!eq) return true;
    return s === 'weapon' && eq.id === 'starter_sword' && playerLv >= 5;
  };
  const emptySlots = !options?.slot ? SLOT_ORDER.filter((s) => isSlotEffectivelyEmpty(s)) : [];
  const slot =
    options?.slot ??
    (emptySlots.length > 0 && Math.random() < 0.7 ? pick(emptySlots) : pick(SLOT_ORDER));
  const isBossOrForge = options?.isBossOrForge ?? false;
  const rarity = rollRarity(save, luckBonus, options?.minRarity ?? 0, isBossOrForge);
  const rawItemLevel = rollItemLevel(floor, isBossOrForge);
  // 空槽位（含 Lv.5+ 仍装备初始青竹剑的武器槽）保底产出当前道行可直接穿戴的等级，杜绝飞升越层爬塔后空槽长期无装可穿；
  // 已满槽在越层爬塔时保留 35% 贴合道行可穿戴产出，避免行囊全部被穿不上的越级装塞满
  const itemLevel = isSlotEffectivelyEmpty(slot)
    ? Math.min(rawItemLevel, playerLv)
    : rawItemLevel > playerLv && Math.random() < 0.35
      ? Math.max(1, playerLv - Math.floor(Math.random() * 3))
      : rawItemLevel;
  const meta = SLOTS[slot];
  const rMeta = RARITIES[rarity];

  const variance = randRange(0.92, 1.09);
  const baseValue = Math.max(1, Math.round(meta.baseScale * levelScale(itemLevel) * rMeta.mult * variance));

  const baseMod: StatModifier = {
    stat: meta.primaryStat,
    kind: 'flat',
    value: baseValue,
  };

  const pool = [...AFFIX_POOL];
  const affixes: StatModifier[] = [];
  for (let i = 0; i < rMeta.affixCount && pool.length > 0; i += 1) {
    const idx = Math.floor(Math.random() * pool.length);
    const tpl = pool.splice(idx, 1)[0];
    affixes.push({
      stat: tpl.stat,
      kind: tpl.kind,
      value: tpl.roll(itemLevel, rMeta.mult),
    });
  }

  let setId: GearSetId | undefined;
  const setChance = rarity >= 4 ? 1.0 : rarity === 3 ? 0.78 : rarity === 2 ? 0.52 : 0;
  if (Math.random() < setChance) {
    const wish = options?.wishSetId;
    const featured = getRealmEcology(floor).featuredSets;
    if (wish && GEAR_SETS[wish] && Math.random() < 0.4) {
      setId = wish;
    } else if (featured.length > 0 && Math.random() < 0.55) {
      setId = pick(featured);
    } else {
      setId = pick(GEAR_SET_ORDER);
    }
  }

  const rarityPrefix =
    rarity >= 11
      ? '大道·'
      : rarity >= 10
        ? '太初·'
        : rarity >= 9
          ? '混沌·'
          : rarity >= 8
            ? '鸿蒙·'
            : rarity >= 7
              ? '帝蕴·'
              : rarity >= 6
                ? '圣器·'
                : setId
                  ? `${GEAR_SETS[setId].tag}·`
                  : '';

  const name = `${rarityPrefix}${pick(meta.prefixes)}${pick(meta.nouns)}`;
  const power = evaluateItemScore({ baseMod, affixes, setId });

  return {
    id: makeId(),
    name,
    slot,
    rarity,
    itemLevel,
    setId,
    baseMod,
    affixes,
    locked: false,
    power,
    obtainedAt: Date.now(),
  };
}

export function getSalvageValue(item: EquipmentItem): Decimal {
  const rMeta = RARITIES[item.rarity];
  return decMax(4, decRound(D(1.6 * Math.pow(rMeta.salvageMult, 0.55)).mul(floorEconScale(item.itemLevel))));
}

/** 单条词条洗炼消耗：灵石（炼化价值的 85%，最低 50）+ 法宝灵韵 */
export function getReforgeAffixCost(item: EquipmentItem): { stones: Decimal; essence: Decimal } {
  const stones = decMax(50, decRound(getSalvageValue(item).mul(0.85)));
  const essence = D(Math.max(10, Math.round(15 * Math.pow(1.45, item.rarity))));
  return { stones, essence };
}

/**
 * 洗炼装备指定下标的单条副词条：
 * - 避开同装备其余词条已有属性，并尽量避开当前同属性
 * - 保证 0.82~1.18 倍满档的高品质词条roll点
 * - 同步替换该词条并重算装备战力评分
 */
export function rollReforgedAffix(item: EquipmentItem, affixIndex: number): StatModifier | null {
  if (!Number.isInteger(affixIndex) || affixIndex < 0 || affixIndex >= item.affixes.length) {
    return null;
  }
  const current = item.affixes[affixIndex];
  const otherStats = new Set<StatKey>();
  for (let i = 0; i < item.affixes.length; i += 1) {
    if (i !== affixIndex) {
      otherStats.add(item.affixes[i].stat);
    }
  }

  let candidates = AFFIX_POOL.filter(
    (tpl) => !otherStats.has(tpl.stat) && tpl.stat !== current.stat
  );
  if (candidates.length === 0) {
    candidates = AFFIX_POOL.filter((tpl) => !otherStats.has(tpl.stat));
  }
  if (candidates.length === 0) {
    candidates = AFFIX_POOL.filter((tpl) => tpl.stat !== current.stat);
  }
  if (candidates.length === 0) {
    candidates = AFFIX_POOL;
  }

  const tpl = pick(candidates);
  const rMeta = RARITIES[item.rarity];
  const nextMod: StatModifier = {
    stat: tpl.stat,
    kind: tpl.kind,
    value: rollTemplateReforgeValue(tpl, item.itemLevel, rMeta.mult),
  };

  item.affixes[affixIndex] = nextMod;
  item.power = evaluateItemScore({
    baseMod: item.baseMod,
    affixes: item.affixes,
    setId: item.setId,
  });
  return nextMod;
}

export function createStarterWeapon(): EquipmentItem {
  const baseMod: StatModifier = { stat: 'atk', kind: 'flat', value: 10 };
  const affixes: StatModifier[] = [{ stat: 'critChance', kind: 'flat', value: 0.03 }];
  return {
    id: 'starter_sword',
    name: '青竹试炼剑',
    slot: 'weapon',
    rarity: 0,
    itemLevel: 1,
    baseMod,
    affixes,
    locked: false,
    power: evaluateItemScore({ baseMod, affixes }),
    obtainedAt: Date.now(),
  };
}
