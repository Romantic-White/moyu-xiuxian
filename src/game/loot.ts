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
  roll: (itemLevel: number, rarityMult: number) => number;
}

const AFFIX_POOL: AffixTemplate[] = [
  {
    stat: 'atk',
    kind: 'flat',
    roll: (lv, rm) => Math.round(randRange(2.4, 4.4) * levelScale(lv) * Math.pow(rm, 0.75)),
  },
  {
    stat: 'atk',
    kind: 'pct',
    roll: (_lv, rm) => Number((randRange(0.035, 0.08) * Math.pow(rm, 0.42)).toFixed(3)),
  },
  {
    stat: 'maxHp',
    kind: 'flat',
    roll: (lv, rm) => Math.round(randRange(16, 28) * levelScale(lv) * Math.pow(rm, 0.75)),
  },
  {
    stat: 'maxHp',
    kind: 'pct',
    roll: (_lv, rm) => Number((randRange(0.04, 0.09) * Math.pow(rm, 0.42)).toFixed(3)),
  },
  {
    stat: 'def',
    kind: 'flat',
    roll: (lv, rm) => Math.round(randRange(2.0, 3.8) * levelScale(lv) * Math.pow(rm, 0.75)),
  },
  {
    stat: 'critChance',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.016, 0.038) * Math.pow(rm, 0.35)).toFixed(3)),
  },
  {
    stat: 'critMult',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.05, 0.12) * Math.pow(rm, 0.38)).toFixed(3)),
  },
  {
    stat: 'atkSpeed',
    kind: 'pct',
    roll: (_lv, rm) => Number((randRange(0.028, 0.065) * Math.pow(rm, 0.32)).toFixed(3)),
  },
  {
    stat: 'lifesteal',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.01, 0.022) * Math.pow(rm, 0.32)).toFixed(3)),
  },
  {
    stat: 'penetration',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.02, 0.045) * Math.pow(rm, 0.35)).toFixed(3)),
  },
  {
    stat: 'comboChance',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.018, 0.042) * Math.pow(rm, 0.35)).toFixed(3)),
  },
  {
    stat: 'dodgeChance',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.022, 0.048) * Math.pow(rm, 0.35)).toFixed(3)),
  },
  {
    stat: 'dmgReduce',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.024, 0.052) * Math.pow(rm, 0.35)).toFixed(3)),
  },
  {
    stat: 'finalDmgPct',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.04, 0.105) * Math.pow(rm, 0.38)).toFixed(3)),
  },
  {
    stat: 'skillPowerPct',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.045, 0.11) * Math.pow(rm, 0.38)).toFixed(3)),
  },
  {
    stat: 'petPowerPct',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.05, 0.12) * Math.pow(rm, 0.38)).toFixed(3)),
  },
  {
    stat: 'qiGainPct',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.045, 0.11) * Math.pow(rm, 0.36)).toFixed(3)),
  },
  {
    stat: 'stoneGainPct',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.045, 0.11) * Math.pow(rm, 0.36)).toFixed(3)),
  },
  {
    stat: 'dropLuck',
    kind: 'flat',
    roll: (_lv, rm) => Number((randRange(0.028, 0.075) * Math.pow(rm, 0.35)).toFixed(3)),
  },
];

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
