import { getActiveSkillCombos } from './builds';
import {
  canAddWithinBudgetDec,
  D,
  Decimal,
  type DecimalSource,
  decFloor,
  decMax,
  decRatio,
  decRound,
  ONE,
  safeDec,
  safeNum,
  ZERO,
} from './mathSafe';
import type {
  ArtifactInscriptionId,
  BountyKind,
  BountyRewardKind,
  BountySaveState,
  BountySlotState,
  CaveAbodeSave,
  CaveArrayFocus,
  ExpeditionZoneId,
  HeavenlyVowId,
  NatalArtifactId,
  NatalArtifactSave,
  SaveData,
  SectDiscipleId,
  SectDoctrineId,
  SectLawId,
  SectSaveState,
  TacticalElixirId,
  TempBuffState,
} from './types';

// ============================================================================
// 通用大数批量升级求解（纯模块内置，零循环依赖）
// ============================================================================

export type WorldBulkMode = '1' | '10' | '100' | 'max';

export interface WorldBulkPlan {
  count: number;
  cost: Decimal;
  canAfford: boolean;
}

const WORLD_BULK_EXACT_TAIL = 24;
const WORLD_LEVEL_CAP = 1_000_000;

function sumWorldRange(
  startLv: number,
  count: number,
  costFn: (lv: number) => Decimal
): Decimal {
  if (count <= 0) return ZERO;
  if (count <= WORLD_BULK_EXACT_TAIL) {
    let sum = ZERO;
    for (let i = 0; i < count; i += 1) {
      sum = sum.add(safeDec(costFn(startLv + i), 0));
    }
    return sum;
  }

  const tailStart = startLv + count - WORLD_BULK_EXACT_TAIL;
  let tailSum = ZERO;
  for (let i = 0; i < WORLD_BULK_EXACT_TAIL; i += 1) {
    tailSum = tailSum.add(safeDec(costFn(tailStart + i), 0));
  }

  const prefixCount = count - WORLD_BULK_EXACT_TAIL;
  const cPrev = safeDec(costFn(tailStart - 1), 0);
  if (prefixCount === 1 || cPrev.lte(0)) {
    return decRound(tailSum.add(cPrev));
  }

  const cPrev2 = safeDec(costFn(tailStart - 2), 0);
  const ratio = cPrev2.gt(0) ? decRatio(cPrev, cPrev2, 100) : 1;
  let prefixSum: Decimal;
  if (ratio > 1.0001) {
    const invRatio = 1 / ratio;
    const decayPow = Math.pow(invRatio, Math.min(prefixCount, 100000));
    const geomFactor = (1 - decayPow) / (1 - invRatio);
    prefixSum = cPrev.mul(geomFactor);
  } else {
    const cFirst = safeDec(costFn(startLv), 0);
    prefixSum = cFirst.add(cPrev).mul(0.5 * prefixCount);
  }
  return decRound(tailSum.add(prefixSum));
}

function calcWorldBulk(
  currentLevel: number,
  budgetSource: DecimalSource,
  mode: WorldBulkMode,
  costFn: (lv: number) => Decimal,
  maxLevel = WORLD_LEVEL_CAP
): WorldBulkPlan {
  const budget = safeDec(budgetSource, 0);
  const startLv = Math.max(0, Math.floor(currentLevel));
  const remaining = Math.max(0, Math.floor(maxLevel) - startLv);
  if (remaining <= 0) {
    return { count: 0, cost: ZERO, canAfford: false };
  }

  if (mode !== 'max') {
    const target = Math.min(remaining, Number(mode));
    const total = sumWorldRange(startLv, target, costFn);
    return { count: target, cost: total, canAfford: total.gt(0) && budget.gte(total) };
  }

  const first = safeDec(costFn(startLv), 0);
  if (first.lte(0)) {
    return { count: 0, cost: ZERO, canAfford: false };
  }
  if (first.gt(budget)) {
    return { count: 1, cost: first, canAfford: false };
  }

  let count = 0;
  let total = ZERO;
  const fastCap = Math.min(remaining, 200);
  while (count < fastCap) {
    const c = safeDec(costFn(startLv + count), 0);
    if (c.lte(0)) break;
    if (!canAddWithinBudgetDec(total, c, budget)) {
      return { count, cost: total, canAfford: count > 0 && budget.gte(total) };
    }
    total = total.add(c);
    count += 1;
  }
  if (count >= remaining) {
    return { count, cost: total, canAfford: count > 0 && budget.gte(total) };
  }

  let loS = 200;
  let hiS = 200;
  while (hiS < remaining) {
    const nextHi = Math.min(remaining, hiS * 2);
    if (safeDec(costFn(startLv + nextHi - 1), 0).lte(budget)) {
      loS = nextHi;
      hiS = nextHi;
    } else {
      hiS = nextHi;
      break;
    }
  }
  while (loS < hiS) {
    const mid = Math.floor((loS + hiS + 1) / 2);
    if (safeDec(costFn(startLv + mid - 1), 0).lte(budget)) {
      loS = mid;
    } else {
      hiS = mid - 1;
    }
  }

  let lo = 200;
  let hi = loS;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (sumWorldRange(startLv, mid, costFn).lte(budget)) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const finalCost = sumWorldRange(startLv, lo, costFn);
  return { count: lo, cost: finalCost, canAfford: lo > 0 && budget.gte(finalCost) };
}

// ============================================================================
// 1. 本命法宝（5 大上古神器 + 8 重器灵品阶 + 无限 Decimal 成长）
// ============================================================================

export interface NatalArtifactStatBonus {
  atkPct: number;
  hpPct: number;
  comboBonus: number;
  dmgReduceBonus: number;
  qiGainBonus: number;
  stoneGainBonus: number;
  dropLuckBonus: number;
  critBonus: number;
  critMultBonus: number;
  pctHpDmgBonus: number;
  petPowerBonus: number;
  shieldBreakBonus: number;
}

export interface NatalArtifactDef {
  id: NatalArtifactId;
  name: string;
  short: string;
  tag: string;
  color: string;
  glow: string;
  icon: string;
  desc: string;
  passiveSummary: string;
  burstName: string;
  burstIntervalSec: number;
  burstDesc: string;
  statBonuses: NatalArtifactStatBonus;
}

export const NATAL_ARTIFACT_ORDER: NatalArtifactId[] = [
  'bamboo_swords',
  'chaos_bell',
  'creation_jade',
  'soul_banner',
  'demon_pot',
];

export const NATAL_ARTIFACTS: Record<NatalArtifactId, NatalArtifactDef> = {
  bamboo_swords: {
    id: 'bamboo_swords',
    name: '青竹蜂云剑',
    short: '青竹剑',
    tag: '剑阵攻伐',
    color: '#5ef2c0',
    glow: '#2cc896',
    icon: '⚔',
    desc: '七十二口金雷竹本命飞剑成阵，剑气如蜂群蔽日，攻伐连击冠绝仙途。',
    passiveSummary: '攻击 +18% · 连击率 +8% · 破防斩击',
    burstName: '青竹剑莲',
    burstIntervalSec: 8,
    burstDesc: '每 8 秒凝出青竹剑莲轰击全场，造成 260% 攻击破防剑伤并削减敌方护盾。',
    statBonuses: {
      atkPct: 0.18,
      hpPct: 0,
      comboBonus: 0.08,
      dmgReduceBonus: 0,
      qiGainBonus: 0,
      stoneGainBonus: 0,
      dropLuckBonus: 0,
      critBonus: 0.03,
      critMultBonus: 0.15,
      pctHpDmgBonus: 0,
      petPowerBonus: 0,
      shieldBreakBonus: 0.25,
    },
  },
  chaos_bell: {
    id: 'chaos_bell',
    name: '混沌东皇钟',
    short: '东皇钟',
    tag: '镇压护道',
    color: '#ffd36b',
    glow: '#d99a26',
    icon: '🔔',
    desc: '鸿蒙太古第一防御至宝，钟声一荡可镇山河、凝金盾、震慑万妖神魂。',
    passiveSummary: '气血 +24% · 御伤减免 +8% · 震波凝盾',
    burstName: '东皇镇魂波',
    burstIntervalSec: 10,
    burstDesc: '每 10 秒敲响鸿蒙钟波，凝聚 28% 最大气血护盾并震晕敌军 1.2 秒。',
    statBonuses: {
      atkPct: 0.04,
      hpPct: 0.24,
      comboBonus: 0,
      dmgReduceBonus: 0.08,
      qiGainBonus: 0,
      stoneGainBonus: 0,
      dropLuckBonus: 0,
      critBonus: 0,
      critMultBonus: 0,
      pctHpDmgBonus: 0,
      petPowerBonus: 0,
      shieldBreakBonus: 0.1,
    },
  },
  creation_jade: {
    id: 'creation_jade',
    name: '造化青莲玉碟',
    short: '造化碟',
    tag: '悟道气运',
    color: '#7fe7ff',
    glow: '#39b6e6',
    icon: '🪷',
    desc: '蕴含三千大道道纹的造化玉碟，悬于丹田自引灵潮，悟道掉宝事半功倍。',
    passiveSummary: '修为 +28% · 灵石 +28% · 气运掉宝 +35%',
    burstName: '造化清光',
    burstIntervalSec: 11,
    burstDesc: '每 11 秒洒下造化清光，回复 15% 气血、缩减全神通冷却 1.2 秒并附带清光追伤。',
    statBonuses: {
      atkPct: 0.06,
      hpPct: 0.08,
      comboBonus: 0,
      dmgReduceBonus: 0.02,
      qiGainBonus: 0.28,
      stoneGainBonus: 0.28,
      dropLuckBonus: 0.35,
      critBonus: 0,
      critMultBonus: 0,
      pctHpDmgBonus: 0,
      petPowerBonus: 0,
      shieldBreakBonus: 0,
    },
  },
  soul_banner: {
    id: 'soul_banner',
    name: '九幽噬魂幡',
    short: '噬魂幡',
    tag: '斩杀摄魂',
    color: '#c988ff',
    glow: '#8e4ae0',
    icon: '⚑',
    desc: '招引九幽玄煞的太古魔幡，每斩一妖皆收其残魂，魂满之时万鬼噬神。',
    passiveSummary: '暴击率 +10% · 爆伤 +35% · 斩神真伤 +1.2%',
    burstName: '九幽噬魂爆',
    burstIntervalSec: 9,
    burstDesc: '每 9 秒或累计摄魂后引爆万魂煞气，造成 280% 攻击暴击真伤并附带目标气血斩杀伤。',
    statBonuses: {
      atkPct: 0.1,
      hpPct: 0,
      comboBonus: 0,
      dmgReduceBonus: 0,
      qiGainBonus: 0,
      stoneGainBonus: 0,
      dropLuckBonus: 0,
      critBonus: 0.1,
      critMultBonus: 0.35,
      pctHpDmgBonus: 0.012,
      petPowerBonus: 0,
      shieldBreakBonus: 0.15,
    },
  },
  demon_pot: {
    id: 'demon_pot',
    name: '太初炼妖壶',
    short: '炼妖壶',
    tag: '御兽破盾',
    color: '#ff9359',
    glow: '#d95b26',
    icon: '🏺',
    desc: '壶中自有万里山河，可温养万灵圣兽，更能强行吞炼妖王玄甲化作己用。',
    passiveSummary: '灵兽威力 +35% · 破盾效率 +45% · 炼盾反哺',
    burstName: '壶天炼盾',
    burstIntervalSec: 9,
    burstDesc: '每 9 秒倾泻壶天灵火，粉碎敌方 40% 当前护盾并令全队出战灵兽即刻提速协攻。',
    statBonuses: {
      atkPct: 0.06,
      hpPct: 0.1,
      comboBonus: 0,
      dmgReduceBonus: 0.02,
      qiGainBonus: 0,
      stoneGainBonus: 0,
      dropLuckBonus: 0.1,
      critBonus: 0,
      critMultBonus: 0,
      pctHpDmgBonus: 0,
      petPowerBonus: 0.35,
      shieldBreakBonus: 0.45,
    },
  },
};

export interface ArtifactRealmTierInfo {
  tierIndex: number;
  name: string;
  color: string;
  minLevel: number;
  nextLevel: number | null;
}

export const ARTIFACT_REALM_TIERS: ReadonlyArray<{
  name: string;
  color: string;
  minLevel: number;
}> = [
  { name: '凡胎', color: '#a9b6c7', minLevel: 0 },
  { name: '通灵', color: '#6be5a8', minLevel: 10 },
  { name: '法宝', color: '#5cc8ff', minLevel: 25 },
  { name: '灵宝', color: '#b888ff', minLevel: 50 },
  { name: '通天灵宝', color: '#ffb347', minLevel: 90 },
  { name: '先天至宝', color: '#ff6e8a', minLevel: 150 },
  { name: '混沌至宝', color: '#ffe066', minLevel: 250 },
  { name: '鸿蒙道器', color: '#80fff4', minLevel: 450 },
];

export function isValidNatalArtifactId(value: unknown): value is NatalArtifactId {
  return typeof value === 'string' && value in NATAL_ARTIFACTS;
}

export function getArtifactRealmTier(level: number): ArtifactRealmTierInfo {
  const lv = Math.max(0, Math.floor(safeNum(level, 0, WORLD_LEVEL_CAP)));
  let idx = 0;
  for (let i = ARTIFACT_REALM_TIERS.length - 1; i >= 0; i -= 1) {
    if (lv >= ARTIFACT_REALM_TIERS[i].minLevel) {
      idx = i;
      break;
    }
  }
  const cur = ARTIFACT_REALM_TIERS[idx];
  const next = ARTIFACT_REALM_TIERS[idx + 1];
  return {
    tierIndex: idx,
    name: cur.name,
    color: cur.color,
    minLevel: cur.minLevel,
    nextLevel: next ? next.minLevel : null,
  };
}

/** 本命法宝单级温养消耗（法宝灵韵，无限 Decimal 平滑递增） */
export function getArtifactUpgradeCost(level: number): Decimal {
  const lv = Math.max(0, Math.floor(safeNum(level, 0, WORLD_LEVEL_CAP)));
  const early = Math.min(lv, 60);
  const late = Math.max(0, lv - 60);
  const raw = D(25 * (1 + lv * 0.42))
    .mul(Decimal.pow(1.135, early))
    .mul(Decimal.pow(1.072, late));
  return decFloor(decMax(1, raw));
}

/** 本命法宝温养倍率（平滑无限 Decimal 增长，随器灵境界跃升） */
export function getArtifactPowerMult(level: number): Decimal {
  const lv = Math.max(0, Math.floor(safeNum(level, 0, WORLD_LEVEL_CAP)));
  if (lv <= 0) return ONE;
  const tier = getArtifactRealmTier(lv);
  const early = Math.min(lv, 80);
  const late = Math.max(0, lv - 80);
  const linearPart = 1 + Math.min(lv, 100) * 0.08 + Math.max(0, lv - 100) * 0.03;
  return D(linearPart)
    .mul(Decimal.pow(1.032, early))
    .mul(Decimal.pow(1.018, late))
    .mul(Decimal.pow(1.15, tier.tierIndex));
}

/** 本命法宝批量温养计算（支持 ×1 / ×10 / ×100 / 最高） */
export function calcBulkArtifactUpgrade(
  level: number,
  essence: DecimalSource,
  mode: WorldBulkMode,
  maxLevel = WORLD_LEVEL_CAP
): WorldBulkPlan {
  return calcWorldBulk(level, essence, mode, getArtifactUpgradeCost, maxLevel);
}

/** 最大可铭刻法宝真言槽位：基础 1 槽，法宝 Lv.25（法宝境）+1 槽，完成「孤剑登天」誓约 +1 槽（最高 3 槽） */
export function getMaxArtifactInscriptions(save: SaveData): number {
  const lv = save.natalArtifact?.level ?? 0;
  const hasVowSlot = Array.isArray(save.completedVows) && save.completedVows.includes('one_skill');
  return Math.min(3, 1 + (lv >= 25 ? 1 : 0) + (hasVowSlot ? 1 : 0));
}

export function createDefaultNatalArtifact(): NatalArtifactSave {
  return {
    id: 'bamboo_swords',
    level: 0,
    inscriptions: [],
    unlockedInscriptions: [],
  };
}

// ============================================================================
// 2. 法宝真言（12 道质变铭文）
// ============================================================================

export interface ArtifactInscriptionDef {
  id: ArtifactInscriptionId;
  name: string;
  tag: string;
  color: string;
  costEssence: number;
  desc: string;
}

export const INSCRIPTION_ORDER: ArtifactInscriptionId[] = [
  'ten_kill_thunder',
  'immortal_body',
  'gold_touch',
  'shield_devour',
  'combo_master',
  'eternal_intent',
  'beast_frenzy',
  'flame_eternal',
  'star_resonance',
  'blood_harvest',
  'mirror_breaker',
  'lucky_dragon',
];

export const ARTIFACT_INSCRIPTIONS: Record<ArtifactInscriptionId, ArtifactInscriptionDef> = {
  ten_kill_thunder: {
    id: 'ten_kill_thunder',
    name: '十斩天劫',
    tag: '清场真伤',
    color: '#7ee8ff',
    costEssence: 80,
    desc: '每斩杀 10 只妖兽，自动召唤无视防御的鸿蒙神雷轰击全场（420% 攻击真伤）。',
  },
  immortal_body: {
    id: 'immortal_body',
    name: '不灭金身',
    tag: '免死护道',
    color: '#ffe072',
    costEssence: 120,
    desc: '受到致命伤害时免疫死亡、立即回复 50% 气血并无敌 3 秒（60 秒冷却）。',
  },
  gold_touch: {
    id: 'gold_touch',
    name: '点石成金',
    tag: '财源滚滚',
    color: '#f5c84c',
    costEssence: 60,
    desc: '斩杀妖王时，灵石与灵草掉落翻倍（+100%）。',
  },
  shield_devour: {
    id: 'shield_devour',
    name: '吞盾化刃',
    tag: '破甲爆发',
    color: '#ff8a5b',
    costEssence: 110,
    desc: '击破妖王玄甲护盾后，6 秒内全伤害额外 +65%。',
  },
  combo_master: {
    id: 'combo_master',
    name: '器灵连携',
    tag: '神通共振',
    color: '#c884ff',
    costEssence: 140,
    desc: '所有主动神通「法阵连携」额外伤害 +85%。',
  },
  eternal_intent: {
    id: 'eternal_intent',
    name: '剑意永续',
    tag: '剑道巅峰',
    color: '#68f0cf',
    costEssence: 160,
    desc: '剑意叠层跨波次永不衰减，满层剑意爆发额外 +30%。',
  },
  beast_frenzy: {
    id: 'beast_frenzy',
    name: '万兽狂潮',
    tag: '御兽极速',
    color: '#7ef5a8',
    costEssence: 130,
    desc: '全部出战灵兽独立攻速再 +18%，四象合击冷却缩减 2 秒。',
  },
  flame_eternal: {
    id: 'flame_eternal',
    name: '丹火焚天',
    tag: '灼烧强化',
    color: '#ff6b57',
    costEssence: 110,
    desc: '灼烧与易伤持续时间翻倍，灼烧每秒真伤 +60%。',
  },
  star_resonance: {
    id: 'star_resonance',
    name: '星轨共鸣',
    tag: '星器合一',
    color: '#b896ff',
    costEssence: 260,
    desc: '星图独立乘区与法宝乘区互相放大 +25%。',
  },
  blood_harvest: {
    id: 'blood_harvest',
    name: '嗜血收割',
    tag: '残血斩杀',
    color: '#ff526e',
    costEssence: 180,
    desc: '妖王斩杀阈值额外 +5%，吸血转化效率 +30%。',
  },
  mirror_breaker: {
    id: 'mirror_breaker',
    name: '破魔明心',
    tag: '克制词缀',
    color: '#78d8ff',
    costEssence: 220,
    desc: '对携带词缀的妖王与心魔镜像全伤害 +45%。',
  },
  lucky_dragon: {
    id: 'lucky_dragon',
    name: '应龙赐福',
    tag: '气运灵韵',
    color: '#6ef5d6',
    costEssence: 200,
    desc: '气运掉宝 +60%，每次炼化额外获得 +50% 法宝灵韵。',
  },
};

export function isValidInscriptionId(value: unknown): value is ArtifactInscriptionId {
  return typeof value === 'string' && value in ARTIFACT_INSCRIPTIONS;
}

// ============================================================================
// 3. 秘境梦境奇遇（28 篇手工诗意奇遇 + 5 条因果后续链）
// ============================================================================

export const ENCOUNTER_INTERVAL_SEC = 180; // 每 3 分钟凝聚 1 枚奇遇玉简

export interface EncounterOutcomeSpec {
  logText: string;
  resultTitle: string;
  essenceMult?: number;
  stonesMult?: number;
  herbsMult?: number;
  talentPts?: number;
  elixir?: { id: TacticalElixirId; count: number };
  buff?: TempBuffState;
  setKarma?: string;
  karmaBonusNote?: string;
}

export interface EncounterChoiceDef {
  id: string;
  label: string;
  hint: string;
  tone?: 'jade' | 'gold' | 'crimson' | 'violet';
  resolve: (save: SaveData) => EncounterOutcomeSpec;
}

export interface EncounterDef {
  id: string;
  title: string;
  tag: string;
  color: string;
  story: string;
  karmaReq?: string;
  karmaDoneFlag?: string;
  minFloor?: number;
  weight?: number;
  choices: EncounterChoiceDef[];
}

function makeTempBuff(
  id: string,
  label: string,
  color: string,
  remainingSec: number,
  mods: Omit<TempBuffState, 'id' | 'label' | 'color' | 'remainingSec'>
): TempBuffState {
  return { id, label, color, remainingSec, ...mods };
}

export const ENCOUNTERS: EncounterDef[] = [
  // ----- 因果链 1：九尾灵狐 -> 狐仙报恩 -----
  {
    id: 'enc_wounded_fox',
    title: '月下伤狐',
    tag: '因果奇遇',
    color: '#ff9ec7',
    weight: 1.25,
    story:
      '幽篁月色下，一只雪白九尾灵狐被捕妖锁灵网困在古槐根畔，尾尖染血却仍倔强昂首，琥珀眸光直望你腰间灵药囊。',
    choices: [
      {
        id: 'heal_fox',
        label: '分予灵草，斩断锁妖网',
        hint: '结下善因（触发后续因果链）+ 灵韵与气运加持',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '灵狐记恩',
          logText: '你挥剑斩断锁灵网并敷上灵草，白狐轻舔你掌心留下一缕青丘狐火，跃入月雾前频频回首。',
          essenceMult: 1.4,
          buff: makeTempBuff('fox_blessing', '青丘狐佑', '#ff9ec7', 240, {
            dropLuckAdd: 0.6,
            qiMultAdd: 0.35,
          }),
          setKarma: 'saved_fox',
          karmaBonusNote: '已结因果「救狐之恩」，日后秘境再逢必有厚报！',
        }),
      },
      {
        id: 'take_pellet',
        label: '取走散落狐丹，任其自愈',
        hint: '立得丰厚灵石与大量灵草',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '收丹而去',
          logText: '你拾起阵旁散落的妖丹与灵草，白狐挣断残网怨怒遁去，袋中顿时沉甸甸的。',
          stonesMult: 2.2,
          herbsMult: 2.0,
        }),
      },
    ],
  },
  {
    id: 'enc_fox_repay',
    title: '狐仙报恩',
    tag: '因果终章',
    color: '#ffb3d9',
    karmaReq: 'saved_fox',
    karmaDoneFlag: 'fox_repaid',
    weight: 3.5,
    story:
      '漫天樱雪无风自落，一位红衣似火的青丘女仙盈盈踏云而来，袖中九尾轻摇：「当年古槐一剑之恩，小女子已衔来青丘秘库珍藏相报。」',
    choices: [
      {
        id: 'accept_treasure',
        label: '收下青丘秘匣与灵韵',
        hint: '海量法宝灵韵 + 天机寻宝丹×2 + 持久气运',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '青丘厚赠',
          logText: '红衣狐仙奉上满匣太古器韵与寻宝灵丹，临别轻笑：「道友今后摸鱼渡劫，青丘自护气运！」',
          essenceMult: 3.6,
          stonesMult: 2.8,
          elixir: { id: 'fortune_seeker', count: 2 },
          buff: makeTempBuff('fox_grace', '九尾天眷', '#ffb3d9', 360, {
            dropLuckAdd: 1.0,
            stoneMultAdd: 0.45,
          }),
          setKarma: 'fox_repaid',
          karmaBonusNote: '因果圆满「狐仙报恩」达成！',
        }),
      },
      {
        id: 'ask_dao',
        label: '请教青丘幻心悟道诀',
        hint: '获得额外道果星点 + 聚灵悟道丹×2',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '幻心证道',
          logText: '狐仙纤指轻点你眉心，一缕太古青丘悟道灵光融汇星海，神识豁然通明。',
          essenceMult: 2.2,
          talentPts: 3,
          elixir: { id: 'dao_enlightenment', count: 2 },
          setKarma: 'fox_repaid',
          karmaBonusNote: '因果圆满「狐仙报恩」达成，额外领悟道果！',
        }),
      },
    ],
  },

  // ----- 因果链 2：醉酒剑仙 -> 酒剑仙再会 -----
  {
    id: 'enc_drunken_immortal',
    title: '醉卧剑冢',
    tag: '因果奇遇',
    color: '#68f0cf',
    weight: 1.25,
    story:
      '残碑顶上斜躺着一名提葫芦的白衣剑客，半醉半醒地哼着小曲：「小友，可愿陪老夫对饮三碗？喝完教你一招专劈摸鱼偷懒怪的剑法。」',
    choices: [
      {
        id: 'drink_together',
        label: '席地共饮，听其论剑',
        hint: '结下善因（触发后续因果链）+ 强力剑意狂怒',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '醉里挑剑',
          logText: '三碗烈酒下肚，老剑客以指代剑在云端劈开百丈剑痕，你浑身剑意激荡如潮。',
          essenceMult: 1.5,
          buff: makeTempBuff('drunken_sword', '醉剑通明', '#68f0cf', 240, {
            dmgPct: 0.35,
            critBonus: 0.15,
          }),
          setKarma: 'drank_sword',
          karmaBonusNote: '已结因果「酒剑之约」，他日再逢必传真意！',
        }),
      },
      {
        id: 'pick_sword_shards',
        label: '抱拳辞谢，搜集碑下残剑灵韵',
        hint: '稳妥收获法宝灵韵与灵石',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '拾韵辞行',
          logText: '你婉拒烈酒，从古碑缝隙炼化出数缕纯净剑韵，老剑客哈哈一笑翻身继续酣睡。',
          essenceMult: 2.1,
          stonesMult: 1.5,
        }),
      },
    ],
  },
  {
    id: 'enc_sword_reunion',
    title: '酒剑仙再会',
    tag: '因果终章',
    color: '#5ef2c0',
    karmaReq: 'drank_sword',
    karmaDoneFlag: 'sword_reunited',
    weight: 3.5,
    story:
      '九霄云裂，一柄百丈青锋载着昔日白衣醉仙御风而至：「哈哈哈，当年没白请那三碗酒！这葫芦「剑胆仙酿」与太初剑意，今日全数相授！」',
    choices: [
      {
        id: 'inherit_sword',
        label: '接过剑胆仙酿，畅饮证剑',
        hint: '海量灵韵 + 九转狂暴丹×2 + 超强攻速暴击加持',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '剑胆凌霄',
          logText: '仙酿化作滚烫剑气流遍四肢百骸，你手中飞剑铮鸣震天，仿佛一剑可断星河！',
          essenceMult: 3.5,
          elixir: { id: 'berserk_fury', count: 2 },
          buff: makeTempBuff('sword_immortal_will', '酒剑真意', '#5ef2c0', 360, {
            dmgPct: 0.55,
            atkSpeedPct: 0.25,
            critBonus: 0.18,
          }),
          setKarma: 'sword_reunited',
          karmaBonusNote: '因果圆满「酒剑仙再会」达成！',
        }),
      },
      {
        id: 'engrave_star',
        label: '将剑意刻入星海道果',
        hint: '获得额外道果星点 + 丰厚法宝灵韵',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '星海留剑',
          logText: '白衣剑仙一指破空，将毕生剑道感悟凝成星芒烙入你的道果星图。',
          essenceMult: 2.4,
          talentPts: 3,
          stonesMult: 2.2,
          setKarma: 'sword_reunited',
          karmaBonusNote: '因果圆满「酒剑仙再会」达成，道果精进！',
        }),
      },
    ],
  },

  // ----- 因果链 3：低语魔剑 -> 古剑认主 -----
  {
    id: 'enc_whispering_blade',
    title: '低语魔剑',
    tag: '因果奇遇',
    color: '#c988ff',
    weight: 1.2,
    story:
      '幽暗祭坛中央斜插着一柄缠满黑雾的古剑，剑身发出低沉耳语：「拔出我吧，以心神镇压吾之魔性，或将我熔作凡铁灵韵。」',
    choices: [
      {
        id: 'tame_blade',
        label: '以道心镇煞，以灵韵温养剑魂',
        hint: '结下善因（触发后续因果链）+ 破劫护心丹×1',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '镇煞留魂',
          logText: '你守住灵台清明，以本命真元涤荡黑雾，古剑轻颤化作一道紫电没入云霄：「记住了你的气息。」',
          essenceMult: 1.6,
          elixir: { id: 'tribulation_ward', count: 1 },
          setKarma: 'tamed_blade',
          karmaBonusNote: '已结因果「古剑涤煞」，来日必有认主奇缘！',
        }),
      },
      {
        id: 'melt_blade',
        label: '就地炼化黑雾，汲取海量灵韵',
        hint: '直接获取极高法宝灵韵',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '焚煞炼韵',
          logText: '你祭起真火将魔剑煞气尽数炼纯，凝出滚烫的太古器韵归入本命法宝。',
          essenceMult: 2.6,
          buff: makeTempBuff('demon_edge', '煞刃余威', '#c988ff', 180, {
            dmgPct: 0.25,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_blade_oath',
    title: '古剑认主',
    tag: '因果终章',
    color: '#d9a3ff',
    karmaReq: 'tamed_blade',
    karmaDoneFlag: 'blade_oathed',
    weight: 3.5,
    story:
      '昔日被你涤尽魔煞的古剑破空归来，黑雾已蜕变为澄澈紫金霞光，剑灵单膝虚礼：「愿将千年太古器韵尽数反哺道主！」',
    choices: [
      {
        id: 'absorb_oath',
        label: '承接千年器韵，淬炼本命法宝',
        hint: '超海量法宝灵韵 + 全伤害爆增 6 分钟',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '万剑同归',
          logText: '紫金古剑化作璀璨星流融入你的本命法宝，器灵欢鸣不绝，灵韵暴涨！',
          essenceMult: 4.5,
          buff: makeTempBuff('ancient_blade_oath', '古剑共鸣', '#d9a3ff', 360, {
            dmgPct: 0.45,
            critBonus: 0.15,
          }),
          setKarma: 'blade_oathed',
          karmaBonusNote: '因果圆满「古剑认主」达成！',
        }),
      },
      {
        id: 'split_rewards',
        label: '分灵韵养道果，共铸无上剑体',
        hint: '道果星点 + 灵韵 + 九转狂暴丹×2',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '剑道合鸣',
          logText: '古剑灵光一分为二，半入本命法宝、半融星海道果，战力节节攀升。',
          essenceMult: 2.6,
          talentPts: 3,
          elixir: { id: 'berserk_fury', count: 2 },
          setKarma: 'blade_oathed',
          karmaBonusNote: '因果圆满「古剑认主」达成！',
        }),
      },
    ],
  },

  // ----- 因果链 4：幽冥秘市 -> 秘市贵宾 -----
  {
    id: 'enc_black_market',
    title: '雾海鬼市',
    tag: '因果奇遇',
    color: '#f5c84c',
    weight: 1.25,
    story:
      '秘境迷雾忽散，现出灯火幽幽的游方鬼市。一位戴着翡翠算盘面具的掌柜遭妖匪围堵，朝你高喊：「道友搭把手，日后秘市全套珍品随你挑！」',
    choices: [
      {
        id: 'help_merchant',
        label: '拔剑驱散妖匪，护下鬼市商队',
        hint: '结下善因（触发后续因果链）+ 灵石与寻宝丹',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '鬼市结交',
          logText: '你三剑惊退妖匪，面具掌柜拱手递上一枚紫金贵宾令：「下回雾海重逢，请道友任选压箱宝！」',
          stonesMult: 2.0,
          elixir: { id: 'fortune_seeker', count: 1 },
          setKarma: 'helped_merchant',
          karmaBonusNote: '已结因果「秘市之恩」，贵宾特供即将到来！',
        }),
      },
      {
        id: 'bargain_market',
        label: '趁乱扫货低价灵草与残器',
        hint: '立得灵草与法宝灵韵',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '顺手捡漏',
          logText: '你在雾散前眼疾手快淘走几筐极品灵草与古器残片，满载而归。',
          herbsMult: 2.4,
          essenceMult: 1.8,
        }),
      },
    ],
  },
  {
    id: 'enc_merchant_vip',
    title: '秘市贵宾',
    tag: '因果终章',
    color: '#ffe066',
    karmaReq: 'helped_merchant',
    karmaDoneFlag: 'merchant_vip_done',
    weight: 3.5,
    story:
      '紫金贵宾令突然发烫，翡翠面具掌柜率八抬云辇降临面前，掀开红绸笑道：「恩公大驾光临，本市压箱底的三宝，今日免单奉上一份！」',
    choices: [
      {
        id: 'vip_vault',
        label: '挑走「聚宝金库」灵石灵草大礼盒',
        hint: '巨量灵石 + 巨量灵草 + 灵韵',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '财神临门',
          logText: '掌柜笑眯眯地把整车灵石灵草全数倒入你的纳戒，顺手附赠一匣器韵。',
          stonesMult: 5.0,
          herbsMult: 4.0,
          essenceMult: 2.4,
          setKarma: 'merchant_vip_done',
          karmaBonusNote: '因果圆满「秘市贵宾」达成！',
        }),
      },
      {
        id: 'vip_relic',
        label: '挑走「太古器灵匣」与仙丹套组',
        hint: '超量法宝灵韵 + 天机寻宝丹×2 + 持久财运',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '镇市奇珍',
          logText: '匣中涌出璀璨器灵精魄与两枚绝品寻宝丹，掌柜直呼道友好眼光！',
          essenceMult: 4.0,
          elixir: { id: 'fortune_seeker', count: 2 },
          buff: makeTempBuff('vip_fortune', '鬼市财气', '#ffe066', 360, {
            stoneMultAdd: 0.6,
            dropLuckAdd: 0.9,
          }),
          setKarma: 'merchant_vip_done',
          karmaBonusNote: '因果圆满「秘市贵宾」达成！',
        }),
      },
    ],
  },

  // ----- 因果链 5：古丹圣遗炉 -> 丹圣遗炉 -----
  {
    id: 'enc_ancient_furnace',
    title: '残炉守火',
    tag: '因果奇遇',
    color: '#ff8a5b',
    weight: 1.25,
    story:
      '山腹溶洞中，一尊布满裂纹的青铜八卦丹炉将熄未熄，炉魂老者微弱传音：「小友可愿输一丝灵气续我丹火？炉成之时必留造化。」',
    choices: [
      {
        id: 'feed_fire',
        label: '输入真元护住最后一点丹火',
        hint: '结下善因（触发后续因果链）+ 破劫护心丹×1 + 灵草',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '丹火复燃',
          logText: '八卦炉骤燃三昧清焰，炉魂长舒一口气，飞出一枚护心灵丹与满捧温热药草。',
          herbsMult: 2.2,
          elixir: { id: 'tribulation_ward', count: 1 },
          setKarma: 'helped_alchemist',
          karmaBonusNote: '已结因果「续火之德」，丹圣真传指日可待！',
        }),
      },
      {
        id: 'open_early',
        label: '趁热开炉取走半成丹胚',
        hint: '立即获得大量灵草与聚灵悟道丹×1',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '开炉取药',
          logText: '你揭开炉盖收走尚未完全凝形的灵丹药液，清香四溢，倒也实惠。',
          herbsMult: 2.8,
          elixir: { id: 'dao_enlightenment', count: 1 },
        }),
      },
    ],
  },
  {
    id: 'enc_alchemist_legacy',
    title: '丹圣遗炉',
    tag: '因果终章',
    color: '#ff9e66',
    karmaReq: 'helped_alchemist',
    karmaDoneFlag: 'alchemist_legacy_done',
    weight: 3.5,
    story:
      '赤霞满天，当日续火的八卦神炉破空飞来，炉盖轰然开启，九转丹香飘散十里！炉魂大笑：「九转造化丹终于大成，全归恩公所有！」',
    choices: [
      {
        id: 'take_elixirs',
        label: '尽收炉中成丹与万载灵药',
        hint: '聚灵悟道丹×3 + 巨量灵草 + 灵韵',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '丹圣满炉',
          logText: '三枚流光溢彩的聚灵悟道丹落入玉瓶，更有万载仙草如雨倾落。',
          herbsMult: 4.5,
          essenceMult: 2.6,
          elixir: { id: 'dao_enlightenment', count: 3 },
          buff: makeTempBuff('alchemist_aura', '丹圣余香', '#ff9e66', 360, {
            herbMultAdd: 1.0,
            qiMultAdd: 0.75,
          }),
          setKarma: 'alchemist_legacy_done',
          karmaBonusNote: '因果圆满「丹圣遗炉」达成！',
        }),
      },
      {
        id: 'absorb_furnace_dao',
        label: '感悟丹道星纹，反哺道果与护体',
        hint: '道果星点 + 破劫护心丹×2 + 减伤加持',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '丹道入星',
          logText: '炉身八卦道纹化作金芒融入你的神识，不仅悟得道果，渡劫护心更是稳如泰山。',
          talentPts: 3,
          elixir: { id: 'tribulation_ward', count: 2 },
          buff: makeTempBuff('alchemist_ward', '八卦丹甲', '#ff9e66', 360, {
            dmgReduceBonus: 0.16,
            tribulationRateBonus: 0.25,
          }),
          setKarma: 'alchemist_legacy_done',
          karmaBonusNote: '因果圆满「丹圣遗炉」达成！',
        }),
      },
    ],
  },

  // ----- 独立梦境奇遇 11 ~ 28 -----
  {
    id: 'enc_slacking_stele',
    title: '带薪悟道碑',
    tag: '摸鱼奇闻',
    color: '#6ef5d6',
    weight: 1.4,
    story:
      '荒谷之中竟立着一块上古玉碑，碑文龙飞凤舞写着八个大字：「工位如山，我心似水。老板画饼，我自成仙。」碑底灵气竟格外精纯！',
    choices: [
      {
        id: 'slack_meditate',
        label: '端坐碑前，认真带薪打坐十分钟',
        hint: '极高修为增幅 + 聚灵悟道丹×1',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '摸鱼悟道',
          logText: '你心无旁骛地放空摸鱼，竟暗合太上忘情真意，周身灵气倒灌如泉！',
          essenceMult: 1.8,
          elixir: { id: 'dao_enlightenment', count: 1 },
          buff: makeTempBuff('paid_enlightenment', '带薪悟道', '#6ef5d6', 300, {
            qiMultAdd: 0.85,
            stoneMultAdd: 0.35,
          }),
        }),
      },
      {
        id: 'rub_stele',
        label: '拓印碑文发朋友圈炫耀',
        hint: '灵石大涨 + 气运掉宝提升',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '道友点赞',
          logText: '仙界同道纷纷打赏灵石称赞「妙哉」，气运也莫名红火起来。',
          stonesMult: 2.8,
          buff: makeTempBuff('viral_karma', '同道瑞气', '#ffe066', 240, {
            dropLuckAdd: 0.65,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_astral_meteor',
    title: '天外陨星',
    tag: '星海异象',
    color: '#a896ff',
    weight: 1.15,
    story:
      '苍穹忽然划过一道紫银流星，轰然坠落在百丈外，陨坑中躺着一块仍在呼吸脉动的太虚星铁。',
    choices: [
      {
        id: 'refine_meteor',
        label: '引本命法宝吞噬星铁精华',
        hint: '大量法宝灵韵',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '星铁淬器',
          logText: '本命法宝欢快地将星铁吸成齑粉，器身光芒更盛三分。',
          essenceMult: 2.8,
        }),
      },
      {
        id: 'comprehend_star',
        label: '静观星铁道纹，凝练道果',
        hint: '道果星点 +1 ~ 2 + 灵韵',
        tone: 'jade',
        resolve: (save) => ({
          resultTitle: '星陨悟道',
          logText: '你从星铁纹路中窥见周天运转之妙，星海道果凭空增辉。',
          talentPts: save.maxFloor >= 300 ? 2 : 1,
          essenceMult: 1.2,
        }),
      },
    ],
  },
  {
    id: 'enc_drifting_bottle',
    title: '星海漂流瓶',
    tag: '秘境拾遗',
    color: '#78d8ff',
    weight: 1.2,
    story:
      '灵河水面飘来一只封着道符的琉璃瓶，隐约可见里面蜷着一张前辈留书与几颗滚圆灵珠。',
    choices: [
      {
        id: 'open_bottle',
        label: '揭符开瓶，一探究竟',
        hint: '随机获得丰厚灵石、灵韵或灵丹',
        tone: 'jade',
        resolve: (save) => {
          const roll = (save.totalEncounters ?? 0) % 3;
          if (roll === 0) {
            return {
              resultTitle: '前辈私房钱',
              logText: '瓶内纸条写着「飞升前藏于此，有缘人拿去花吧」，灵石哗啦啦涌出！',
              stonesMult: 3.4,
              essenceMult: 1.4,
            };
          }
          if (roll === 1) {
            return {
              resultTitle: '仙丹漂流',
              logText: '瓶里藏着两枚封存完好的破劫护心丹，药香扑鼻。',
              elixir: { id: 'tribulation_ward', count: 2 },
              herbsMult: 1.6,
            };
          }
          return {
            resultTitle: '器灵残魄',
            logText: '一缕精纯上古器韵从瓶口升腾，直奔你本命法宝而去。',
            essenceMult: 2.6,
          };
        },
      },
      {
        id: 'add_wish',
        label: '写下心愿再投回星河',
        hint: '获得持久气运与灵石加持',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '星河回响',
          logText: '琉璃瓶乘风而去，河面泛起金色涟漪反哺你一身福缘。',
          stonesMult: 1.8,
          buff: makeTempBuff('star_wish', '星河福缘', '#78d8ff', 300, {
            dropLuckAdd: 0.75,
            stoneMultAdd: 0.4,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_sect_duel',
    title: '双宗论剑',
    tag: '仙界轶事',
    color: '#ff7b9c',
    weight: 1.15,
    story:
      '云巅之上，青莲剑宗与紫霄雷宫的两位天骄正在切磋斗法，剑光雷影交织漫天，引得不少散修驻足观战。',
    choices: [
      {
        id: 'watch_sword',
        label: '专注观摩青莲剑招',
        hint: '强力全伤与攻速增益 + 灵韵',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '观剑有得',
          logText: '你暗记那记「青莲分影」的发力法门，出剑顿觉行云流水！',
          essenceMult: 1.6,
          buff: makeTempBuff('watch_sword_duel', '观剑悟势', '#68f0cf', 240, {
            dmgPct: 0.38,
            atkSpeedPct: 0.18,
          }),
        }),
      },
      {
        id: 'bet_winner',
        label: '押注紫霄雷宫，顺手赚笔外快',
        hint: '大量灵石 + 九转狂暴丹×1',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '盘口大胜',
          logText: '紫霄天骄一记落雷险胜半招，你喜滋滋揣走大把灵石和彩头仙丹。',
          stonesMult: 3.0,
          elixir: { id: 'berserk_fury', count: 1 },
        }),
      },
    ],
  },
  {
    id: 'enc_thunder_remnant',
    title: '紫霄残雷',
    tag: '天劫遗迹',
    color: '#b896ff',
    weight: 1.1,
    story:
      '焦黑山巅留着一团尚未散尽的紫色劫雷，劈啪作响，似是某位大能渡劫飞升后遗留的余威。',
    choices: [
      {
        id: 'temper_body',
        label: '引雷淬体，以劫炼神',
        hint: '破劫护心丹×1 + 渡劫成功率与减伤加持',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '劫雷炼骨',
          logText: '紫雷游走经脉，虽麻得头发竖起，护体真元却凭空凝实了一大截！',
          essenceMult: 1.7,
          elixir: { id: 'tribulation_ward', count: 1 },
          buff: makeTempBuff('thunder_temper', '雷劫淬体', '#b896ff', 300, {
            dmgReduceBonus: 0.15,
            tribulationRateBonus: 0.2,
          }),
        }),
      },
      {
        id: 'bottle_thunder',
        label: '用法宝收摄雷精',
        hint: '丰厚法宝灵韵',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '收雷入器',
          logText: '你稳稳将紫霄雷精吸入法宝，器灵劈啪作响显得格外精神。',
          essenceMult: 2.5,
        }),
      },
    ],
  },
  {
    id: 'enc_frost_lotus',
    title: '玄冰莲池',
    tag: '洞天奇景',
    color: '#74e4ff',
    weight: 1.15,
    story:
      '寒雾缭绕的幽谷深处，一汪不冻冰池中盛开着七朵晶莹剔透的千年玄冰莲，寒气沁人心脾。',
    choices: [
      {
        id: 'harvest_lotus',
        label: '采摘玄冰莲入药囊',
        hint: '大量灵草 + 聚灵悟道丹×1',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '冰莲满篓',
          logText: '你小心折下七朵玄冰莲，寒香扑面，灵草储量顿时大增。',
          herbsMult: 3.2,
          elixir: { id: 'dao_enlightenment', count: 1 },
        }),
      },
      {
        id: 'bathe_pool',
        label: '临池静悟冰心诀',
        hint: '持久修为与减伤加成 + 灵韵',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '冰心澄澈',
          logText: '一缕寒泉清气洗去心头浮躁，修行运转快若奔马。',
          essenceMult: 1.6,
          buff: makeTempBuff('frost_mind', '玄冰明心', '#74e4ff', 300, {
            qiMultAdd: 0.65,
            dmgReduceBonus: 0.12,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_celestial_tea',
    title: '云端茶肆',
    tag: '闲情偶遇',
    color: '#88e8a8',
    weight: 1.2,
    story:
      '悬崖松下支着一顶青布茶棚，白眉茶翁正烹着一壶「悟道碧螺春」，冲你招手：「道友赶路急什么，来盏仙茶歇歇脚？」',
    choices: [
      {
        id: 'drink_tea',
        label: '慢品一盏悟道仙茶',
        hint: '修为与灵草双倍增益 + 灵草礼赠',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '茶香悟道',
          logText: '碧茶入喉，齿颊生津，浑身毛孔都在欢呼吞吐天地灵气。',
          herbsMult: 1.8,
          buff: makeTempBuff('immortal_tea', '悟道仙茗', '#88e8a8', 300, {
            qiMultAdd: 0.75,
            herbMultAdd: 0.75,
          }),
        }),
      },
      {
        id: 'buy_leaves',
        label: '向茶翁讨一包灵茶带回洞府',
        hint: '聚灵悟道丹×1 + 灵韵与灵石',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '捎茶归府',
          logText: '茶翁爽快塞给你一包头春灵茶与几颗茶灵晶，道：「回洞府泡着喝更香！」',
          stonesMult: 1.8,
          essenceMult: 1.7,
          elixir: { id: 'dao_enlightenment', count: 1 },
        }),
      },
    ],
  },
  {
    id: 'enc_beast_auction',
    title: '灵兽奇货摊',
    tag: '秘境集市',
    color: '#ffe072',
    weight: 1.1,
    story:
      '路旁一只戴着墨镜的灵猿摊主正吆喝着：「上古凶兽退下的逆鳞、祖传灵兽口粮，看中哪个抓紧下手！」',
    choices: [
      {
        id: 'buy_scale',
        label: '换走那枚泛光的真龙逆鳞',
        hint: '大量法宝灵韵 + 全伤增益',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '逆鳞生辉',
          logText: '真龙逆鳞一靠近你的本命法宝便自行融化，灵韵暴涨！',
          essenceMult: 2.5,
          buff: makeTempBuff('dragon_scale_aura', '龙鳞战意', '#ffe072', 240, {
            dmgPct: 0.3,
          }),
        }),
      },
      {
        id: 'buy_snacks',
        label: '买下全套灵兽秘制灵草糕',
        hint: '灵草大增 + 天机寻宝丹×1',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '万兽欢腾',
          logText: '灵兽们闻到香味瞬间精神抖擞，连寻宝干劲都翻了一倍！',
          herbsMult: 2.4,
          elixir: { id: 'fortune_seeker', count: 1 },
        }),
      },
    ],
  },
  {
    id: 'enc_sword_array',
    title: '残破万剑阵',
    tag: '古战场',
    color: '#5ef2c0',
    weight: 1.1,
    story:
      '荒原上插满数百柄锈迹斑斑的古剑，隐约勾连成一座上古剑阵，阵眼处灵光忽明忽暗。',
    choices: [
      {
        id: 'extract_array',
        label: '汲取阵眼残存剑韵',
        hint: '大量法宝灵韵',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '收阵聚韵',
          logText: '百柄古剑齐齐轻鸣，最后一点剑魄化作清流汇入你的本命法宝。',
          essenceMult: 2.6,
        }),
      },
      {
        id: 'trigger_array',
        label: '以身试阵，借锋芒磨砺攻势',
        hint: '高额暴击与攻速加成 + 九转狂暴丹×1',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '剑阵淬锋',
          logText: '你在漫天剑雨中游走自如，出招锋锐程度更上一层楼！',
          elixir: { id: 'berserk_fury', count: 1 },
          buff: makeTempBuff('sword_array_edge', '万剑锋芒', '#5ef2c0', 240, {
            atkSpeedPct: 0.25,
            critBonus: 0.16,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_time_mirror',
    title: '太虚照妖镜',
    tag: '太虚奇境',
    color: '#c8a2ff',
    weight: 1.05,
    story:
      '虚空裂隙中悬着一面古铜铜镜，镜中竟映出你百年后飞升成祖的潇洒模样，正笑盈盈地朝你递来两道虚影光团。',
    choices: [
      {
        id: 'mirror_power',
        label: '接过「未来战意」赤金光团',
        hint: '极强攻击爆发加持 + 法宝灵韵',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '借力未来',
          logText: '一缕百年后的道祖威压贯注己身，一时之间神挡杀神！',
          essenceMult: 2.0,
          buff: makeTempBuff('future_might', '未来道威', '#ff8a5b', 240, {
            dmgPct: 0.5,
            critBonus: 0.15,
          }),
        }),
      },
      {
        id: 'mirror_wealth',
        label: '接过「未来气运」青碧光团',
        hint: '海量灵石 + 掉宝暴涨',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '预支鸿运',
          logText: '镜中道祖笑道「早花早享受」，一捧星辉灵石穿透虚空落入囊中。',
          stonesMult: 3.2,
          buff: makeTempBuff('future_luck', '鸿运当头', '#6ef5d6', 300, {
            dropLuckAdd: 0.9,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_sleeping_dragon',
    title: '寒潭潜龙',
    tag: '山海秘闻',
    color: '#6ec8ff',
    weight: 1.1,
    story:
      '深潭之下盘踞着一头沉睡千年的青鳞蛟龙，吞吐间竟在潭边凝结出满岸灵髓珠与护心龙涎草。',
    choices: [
      {
        id: 'quiet_gather',
        label: '屏息轻手采集潭边灵髓与龙涎草',
        hint: '稳拿大量灵草与灵石',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '潜龙赠宝',
          logText: '你脚步轻如鸿毛，装满整整两袋龙涎灵草后从容退去，蛟龙甚至打了个舒服的呼噜。',
          herbsMult: 2.8,
          stonesMult: 2.0,
        }),
      },
      {
        id: 'resonate_dragon',
        label: '催动本命法宝与龙息共鸣',
        hint: '丰厚法宝灵韵 + 破劫护心丹×1',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '龙息温器',
          logText: '潜龙吐息裹挟太古龙威拂过你的法宝，器灵顿时精气满满！',
          essenceMult: 2.4,
          elixir: { id: 'tribulation_ward', count: 1 },
        }),
      },
    ],
  },
  {
    id: 'enc_bamboo_hermit',
    title: '竹林弈棋翁',
    tag: '隐士高人',
    color: '#7ef5a8',
    weight: 1.15,
    story:
      '翠竹深处石桌旁，一名灰袍老翁正独自打谱，见你经过便拈起一枚白子笑道：「这局珍珑残棋，小友可愿替老夫落上一子？」',
    choices: [
      {
        id: 'play_aggressive',
        label: '落子天元，以杀止杀',
        hint: '全伤暴击加持 + 法宝灵韵',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '棋破天元',
          logText: '老翁抚须赞叹「好一股锐气」，挥袖将棋盘上的灵晶尽数赠你。',
          essenceMult: 2.1,
          buff: makeTempBuff('chess_sharp', '天元锐势', '#ff7b9c', 240, {
            dmgPct: 0.35,
            critBonus: 0.14,
          }),
        }),
      },
      {
        id: 'play_steady',
        label: '落子金角，徐图大道',
        hint: '道果星点 +1 + 聚灵悟道丹×1',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '棋悟长生',
          logText: '黑白子落处暗合星图运转，你竟在方寸棋盘间悟出一缕星海道果！',
          talentPts: 1,
          elixir: { id: 'dao_enlightenment', count: 1 },
        }),
      },
    ],
  },
  {
    id: 'enc_jade_spring',
    title: '洗髓灵泉',
    tag: '天材地宝',
    color: '#68f0cf',
    weight: 1.2,
    story:
      '岩壁缝隙渗出乳白色的千年灵乳，聚成一洼碧玉小池，池底沉着数块晶莹灵韵石。',
    choices: [
      {
        id: 'drink_spring',
        label: '掬水畅饮，洗练经脉',
        hint: '长效修为与攻速提升 + 灵草',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '灵乳洗髓',
          logText: '清甜灵乳下肚，全身筋骨噼啪轻响，出剑与纳气俱快了一大截。',
          herbsMult: 2.0,
          buff: makeTempBuff('jade_spring', '洗髓灵韵', '#68f0cf', 300, {
            qiMultAdd: 0.65,
            atkSpeedPct: 0.16,
          }),
        }),
      },
      {
        id: 'collect_stones',
        label: '打捞池底灵韵石与灵乳',
        hint: '灵韵与灵石双丰收',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '玉池满载',
          logText: '你把池底灵韵晶捞了个干净，本命法宝与钱袋一齐鼓了起来。',
          essenceMult: 2.2,
          stonesMult: 2.2,
        }),
      },
    ],
  },
  {
    id: 'enc_demon_altar',
    title: '古魔祭坛',
    tag: '险中求富',
    color: '#ff5e78',
    weight: 1.05,
    story:
      '断崖上残存一座猩红古魔祭坛，坛中供奉着一匣沾染魔气的上古奇珍，若能压住反噬便是一笔横财。',
    choices: [
      {
        id: 'purify_altar',
        label: '浩然剑意净化祭坛，稳取灵韵',
        hint: '法宝灵韵 + 破劫护心丹×1',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '剑清魔障',
          logText: '青莲剑光扫净残魔，祭坛碎裂后露出纯净无瑕的上古灵韵。',
          essenceMult: 2.3,
          elixir: { id: 'tribulation_ward', count: 1 },
        }),
      },
      {
        id: 'seize_power',
        label: '强吞魔坛战血，换取狂暴神威',
        hint: '高额全伤与暴击 + 九转狂暴丹×1',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '以魔养战',
          logText: '炽热战意瞬间点燃全身经脉，接下来几分钟里妖王见了你也得绕道！',
          stonesMult: 2.0,
          elixir: { id: 'berserk_fury', count: 1 },
          buff: makeTempBuff('altar_fury', '古魔战血', '#ff5e78', 240, {
            dmgPct: 0.55,
            critBonus: 0.18,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_cloud_ferry',
    title: '渡劫云舟',
    tag: '仙舟奇遇',
    color: '#ffd36b',
    weight: 1.15,
    story:
      '一艘雕梁画栋的蓬莱云舟泊在云端，舟头童子朝你招手：「仙长，顺风搭一程不？船上正搞特价灵丹清仓！」',
    choices: [
      {
        id: 'board_ferry',
        label: '登舟歇脚，顺手收两瓶护心丹',
        hint: '破劫护心丹×1 + 天机寻宝丹×1',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '蓬莱仙赠',
          logText: '云舟主人见你谈吐不俗，干脆挥手免单，塞给你两瓶精品战术灵丹！',
          elixir: { id: 'tribulation_ward', count: 1 },
          stonesMult: 1.8,
          buff: makeTempBuff('cloud_ferry_luck', '蓬莱仙风', '#ffd36b', 240, {
            dropLuckAdd: 0.7,
            qiMultAdd: 0.4,
          }),
        }),
      },
      {
        id: 'trade_stories',
        label: '与舟中修士交流秘境心得',
        hint: '大量灵韵 + 修为加速',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '云舟论道',
          logText: '众修畅谈秘境避坑与摸鱼心得，你顿觉豁然开朗，法宝灵韵亦有所得。',
          essenceMult: 2.1,
          herbsMult: 1.8,
        }),
      },
    ],
  },
  {
    id: 'enc_phoenix_feather',
    title: '梧桐落羽',
    tag: '神兽祥瑞',
    color: '#ff9359',
    weight: 1.15,
    story:
      '焦桐古树之巅飘落一根燃烧着柔和金焰的凤翎，落地无声，四周枯草竟瞬间抽出翠芽。',
    choices: [
      {
        id: 'fuse_feather',
        label: '以凤翎温养本命法宝',
        hint: '高额法宝灵韵 + 全伤加持',
        tone: 'crimson',
        resolve: () => ({
          resultTitle: '凤焰淬宝',
          logText: '金焰凤翎化作流火缠绕法宝三匝，灼热灵韵令器灵威能大盛！',
          essenceMult: 2.7,
          buff: makeTempBuff('phoenix_flame', '凤翎真火', '#ff9359', 240, {
            dmgPct: 0.35,
          }),
        }),
      },
      {
        id: 'plant_herbs',
        label: '借凤焰生机催熟灵草',
        hint: '海量灵草 + 灵草产出翻倍',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '枯木逢春',
          logText: '凤羽生机化雨洒落，灵草疯长成片，够炼好几炉仙丹了！',
          herbsMult: 3.4,
          buff: makeTempBuff('phoenix_bloom', '梧桐生机', '#88e8a8', 300, {
            herbMultAdd: 0.9,
          }),
        }),
      },
    ],
  },
  {
    id: 'enc_lost_scripture',
    title: '藏经阁残页',
    tag: '失落秘籍',
    color: '#96c8ff',
    weight: 1.15,
    story:
      '废墟石龛中夹着半卷金丝玉简，残存的字迹记载着早已失传的《太初御气总纲》。',
    choices: [
      {
        id: 'study_scripture',
        label: '原地参悟残卷奥义',
        hint: '道果星点 +1 + 长效修为提升',
        tone: 'violet',
        resolve: () => ({
          resultTitle: '残卷通玄',
          logText: '寥寥数百字却字字珠玑，你不仅明悟一丝道果，运转周天亦如臂使指。',
          talentPts: 1,
          buff: makeTempBuff('lost_scripture', '太初残卷', '#96c8ff', 300, {
            qiMultAdd: 0.8,
          }),
        }),
      },
      {
        id: 'sell_copy',
        label: '复刻数份高价转售宗门藏书阁',
        hint: '极高灵石 + 法宝灵韵',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '版权大卖',
          logText: '各大宗门争相竞价购入抄本，你的灵石袋瞬间鼓成小山！',
          stonesMult: 3.5,
          essenceMult: 1.5,
        }),
      },
    ],
  },
  {
    id: 'enc_coffee_immortal',
    title: '续命灵露摊',
    tag: '摸鱼特供',
    color: '#d4a373',
    weight: 1.35,
    story:
      '秘境转角不知谁摆了个木质小摊，招牌写着「三界手冲冰美式灵露 · 喝完通宵渡劫不犯困」，摊主熊猫妖正熟练地摇着雪克杯。',
    choices: [
      {
        id: 'order_iced',
        label: '来杯双份浓缩「冰美式灵露」',
        hint: '超高攻速 + 全伤 + 修为全面提神',
        tone: 'gold',
        resolve: () => ({
          resultTitle: '神清气爽',
          logText: '一口冰爽苦香直冲天灵盖，原本昏昏欲睡的剑招瞬间快出残影！',
          essenceMult: 1.6,
          buff: makeTempBuff('iced_americano', '双倍浓缩灵露', '#d4a373', 300, {
            atkSpeedPct: 0.3,
            dmgPct: 0.28,
            qiMultAdd: 0.5,
          }),
        }),
      },
      {
        id: 'order_latte',
        label: '点杯加灵草珍珠的「厚乳灵茶」',
        hint: '灵草 + 灵石 + 天机寻宝丹×1',
        tone: 'jade',
        resolve: () => ({
          resultTitle: '摸鱼快乐水',
          logText: '甜丝丝的灵茶下肚，心情大好，摊主熊猫妖还顺手送你一枚寻宝丹！',
          herbsMult: 2.2,
          stonesMult: 2.0,
          elixir: { id: 'fortune_seeker', count: 1 },
        }),
      },
    ],
  },
];

export const ENCOUNTER_BY_ID: Record<string, EncounterDef> = Object.fromEntries(
  ENCOUNTERS.map((e) => [e.id, e])
);

/** 最大可囤积奇遇玉简上限：基础 3 枚，完成「天劫连绵」誓约后扩至 5 枚 */
export function getMaxEncounterSlips(save: SaveData): number {
  const hasBonus =
    Array.isArray(save.completedVows) && save.completedVows.includes('mirror_gauntlet');
  return hasBonus ? 5 : 3;
}

/** 按当前存档因果链与层数权重随机抽取一篇梦境奇遇 */
export function pickRandomEncounter(save: SaveData): EncounterDef {
  const history = new Set(save.encounterHistory ?? []);
  const floor = Math.max(1, save.maxFloor ?? 1);
  const lastId = save.activeEncounterId ?? null;

  const pool: Array<{ enc: EncounterDef; weight: number }> = [];
  for (const enc of ENCOUNTERS) {
    if (enc.minFloor && floor < enc.minFloor) continue;
    if (enc.karmaReq && !history.has(enc.karmaReq)) continue;
    if (enc.karmaDoneFlag && history.has(enc.karmaDoneFlag)) continue;
    // 因果链起手事件若已结因，降低重复出现权重避免刷屏
    let w = enc.weight ?? 1;
    if (enc.karmaReq) {
      w *= 3.0; // 已结善因，优先迎来因果终章！
    } else if (enc.id === lastId) {
      w *= 0.15;
    }
    pool.push({ enc, weight: Math.max(0.05, w) });
  }

  if (pool.length === 0) return ENCOUNTERS[0];
  let totalW = 0;
  for (const item of pool) totalW += item.weight;
  let r = Math.random() * totalW;
  for (const item of pool) {
    r -= item.weight;
    if (r <= 0) return item.enc;
  }
  return pool[pool.length - 1].enc;
}

// ============================================================================
// 4. 洞府体系（灵脉温养 + 4 大护洞阵法 + 4 处灵兽巡山秘境 + 4 味战术灵丹）
// ============================================================================

export interface CaveArrayDef {
  id: CaveArrayFocus;
  name: string;
  short: string;
  color: string;
  desc: string;
  qiGainBonus: number;
  cdReduceBonus: number;
  encounterSpeedBonus: number;
  stoneGainBonus: number;
  dropLuckBonus: number;
  essenceGainBonus: number;
  gearEnhanceBonus: number;
  dmgBonus: number;
  shieldBreakBonus: number;
}

export const CAVE_ARRAY_ORDER: CaveArrayFocus[] = ['qi', 'fortune', 'forge', 'combat'];

export const CAVE_ARRAYS: Record<CaveArrayFocus, CaveArrayDef> = {
  qi: {
    id: 'qi',
    name: '聚气悟道阵',
    short: '聚气阵',
    color: '#68f0cf',
    desc: '修为获取 +35%、主动神通冷却 -6%、奇遇玉简凝聚速度 +15%。',
    qiGainBonus: 0.35,
    cdReduceBonus: 0.06,
    encounterSpeedBonus: 0.15,
    stoneGainBonus: 0,
    dropLuckBonus: 0,
    essenceGainBonus: 0,
    gearEnhanceBonus: 0,
    dmgBonus: 0,
    shieldBreakBonus: 0,
  },
  fortune: {
    id: 'fortune',
    name: '聚宝生财阵',
    short: '聚宝阵',
    color: '#ffd36b',
    desc: '灵石获取 +35%、气运掉宝 +45%，最宜挂机扫图攒宝。',
    qiGainBonus: 0,
    cdReduceBonus: 0,
    encounterSpeedBonus: 0,
    stoneGainBonus: 0.35,
    dropLuckBonus: 0.45,
    essenceGainBonus: 0,
    gearEnhanceBonus: 0,
    dmgBonus: 0,
    shieldBreakBonus: 0,
  },
  forge: {
    id: 'forge',
    name: '淬器温养阵',
    short: '淬器阵',
    color: '#c988ff',
    desc: '法宝灵韵获取 +60%、六槽装备淬炼共鸣 +20%。',
    qiGainBonus: 0,
    cdReduceBonus: 0,
    encounterSpeedBonus: 0,
    stoneGainBonus: 0,
    dropLuckBonus: 0,
    essenceGainBonus: 0.6,
    gearEnhanceBonus: 0.2,
    dmgBonus: 0,
    shieldBreakBonus: 0,
  },
  combat: {
    id: 'combat',
    name: '太古杀阵',
    short: '杀阵',
    color: '#ff7b9c',
    desc: '全伤害 +25%、破盾效率 +35%，专破高阶妖王与誓约难关。',
    qiGainBonus: 0,
    cdReduceBonus: 0,
    encounterSpeedBonus: 0,
    stoneGainBonus: 0,
    dropLuckBonus: 0,
    essenceGainBonus: 0,
    gearEnhanceBonus: 0,
    dmgBonus: 0.25,
    shieldBreakBonus: 0.35,
  },
};

export function isValidCaveArrayFocus(value: unknown): value is CaveArrayFocus {
  return typeof value === 'string' && value in CAVE_ARRAYS;
}

/** 洞府灵脉单级灵石消耗（平滑无限 Decimal 递增） */
export function getCaveVeinCost(level: number): Decimal {
  const lv = Math.max(0, Math.floor(safeNum(level, 0, WORLD_LEVEL_CAP)));
  const early = Math.min(lv, 40);
  const late = Math.max(0, lv - 40);
  const raw = D(120 * (1 + lv * 0.5))
    .mul(Decimal.pow(1.22, early))
    .mul(Decimal.pow(1.105, late));
  return decFloor(decMax(1, raw));
}

/** 洞府灵脉底蕴倍率（平滑无限 Decimal 增幅） */
export function getCaveVeinMult(level: number): Decimal {
  const lv = Math.max(0, Math.floor(safeNum(level, 0, WORLD_LEVEL_CAP)));
  if (lv <= 0) return ONE;
  const early = Math.min(lv, 60);
  const late = Math.max(0, lv - 60);
  const linearPart = 1 + Math.min(lv, 80) * 0.06 + Math.max(0, lv - 80) * 0.025;
  return D(linearPart)
    .mul(Decimal.pow(1.024, early))
    .mul(Decimal.pow(1.012, late));
}

/** 洞府灵脉批量升级求解 */
export function calcBulkCaveVeinUpgrade(
  level: number,
  stones: DecimalSource,
  mode: WorldBulkMode,
  maxLevel = WORLD_LEVEL_CAP
): WorldBulkPlan {
  return calcWorldBulk(level, stones, mode, getCaveVeinCost, maxLevel);
}

/** 灵兽巡山槽位上限：基础 1 槽，洞府灵脉 Lv.10 +1 槽，完成「无丹问道」誓约 +1 槽（最高 3 槽） */
export function getMaxExpeditionSlots(save: SaveData): number {
  const veinLv = save.cave?.veinLevel ?? 0;
  const hasVowSlot = Array.isArray(save.completedVows) && save.completedVows.includes('no_pills');
  return Math.min(3, 1 + (veinLv >= 10 ? 1 : 0) + (hasVowSlot ? 1 : 0));
}

export interface ExpeditionZoneDef {
  id: ExpeditionZoneId;
  name: string;
  color: string;
  durationSec: number;
  desc: string;
  rewardSummary: string;
  herbMult: number;
  stoneMult: number;
  essenceMult: number;
  elixirChance: number;
  slipChance: number;
}

export const EXPEDITION_ZONE_ORDER: ExpeditionZoneId[] = [
  'herb_valley',
  'sword_tomb',
  'lava_abyss',
  'astral_sea',
];

export const EXPEDITION_ZONES: Record<ExpeditionZoneId, ExpeditionZoneDef> = {
  herb_valley: {
    id: 'herb_valley',
    name: '百草幽谷',
    color: '#7ef5a8',
    durationSec: 180,
    desc: '灵雾氤氲的远古药谷，闲置灵兽可轻松采撷大量珍稀灵草与零散器韵。',
    rewardSummary: '主产灵草 + 少量法宝灵韵',
    herbMult: 2.6,
    stoneMult: 0.6,
    essenceMult: 0.7,
    elixirChance: 0.12,
    slipChance: 0,
  },
  sword_tomb: {
    id: 'sword_tomb',
    name: '古剑残冢',
    color: '#5ef2c0',
    durationSec: 300,
    desc: '遍地残剑断戟的上古战场，蕴含丰沛法宝灵韵与遗落灵石。',
    rewardSummary: '主产法宝灵韵 + 灵石',
    herbMult: 0.4,
    stoneMult: 2.2,
    essenceMult: 2.0,
    elixirChance: 0.18,
    slipChance: 0.08,
  },
  lava_abyss: {
    id: 'lava_abyss',
    name: '焚天火窟',
    color: '#ff8a5b',
    durationSec: 480,
    desc: '地火翻涌的古丹炉秘窟，灵兽归来常衔回完整战术灵丹与炽热灵草。',
    rewardSummary: '主产战术灵丹 + 灵草 + 灵韵',
    herbMult: 2.4,
    stoneMult: 1.5,
    essenceMult: 2.4,
    elixirChance: 0.75,
    slipChance: 0.15,
  },
  astral_sea: {
    id: 'astral_sea',
    name: '太虚星海',
    color: '#b896ff',
    durationSec: 720,
    desc: '星辰漂浮的太虚之境，巡游归来必带回海量灵韵，更有极高概率带回奇遇玉简。',
    rewardSummary: '主产奇遇玉简 + 大量灵韵 + 战术灵丹',
    herbMult: 1.8,
    stoneMult: 2.4,
    essenceMult: 3.6,
    elixirChance: 0.85,
    slipChance: 0.65,
  },
};

export function isValidExpeditionZoneId(value: unknown): value is ExpeditionZoneId {
  return typeof value === 'string' && value in EXPEDITION_ZONES;
}

export interface TacticalElixirDef {
  id: TacticalElixirId;
  name: string;
  short: string;
  color: string;
  durationSec: number;
  desc: string;
  baseHerbs: number;
  baseStones: number;
  createBuff: () => TempBuffState;
}

export const TACTICAL_ELIXIR_ORDER: TacticalElixirId[] = [
  'tribulation_ward',
  'berserk_fury',
  'fortune_seeker',
  'dao_enlightenment',
];

export const TACTICAL_ELIXIRS: Record<TacticalElixirId, TacticalElixirDef> = {
  tribulation_ward: {
    id: 'tribulation_ward',
    name: '破劫护心丹',
    short: '护心丹',
    color: '#74e4ff',
    durationSec: 300,
    desc: '5 分钟内御伤减免 +20%，且下次渡劫成功率额外 +25%。',
    baseHerbs: 12,
    baseStones: 180,
    createBuff: () =>
      makeTempBuff('elixir_tribulation_ward', '破劫护心', '#74e4ff', 300, {
        dmgReduceBonus: 0.2,
        tribulationRateBonus: 0.25,
      }),
  },
  berserk_fury: {
    id: 'berserk_fury',
    name: '九转狂暴丹',
    short: '狂暴丹',
    color: '#ff6b7a',
    durationSec: 180,
    desc: '3 分钟内全伤害 +50%，暴击率 +20%，冲层破关必备。',
    baseHerbs: 10,
    baseStones: 150,
    createBuff: () =>
      makeTempBuff('elixir_berserk_fury', '九转狂暴', '#ff6b7a', 180, {
        dmgPct: 0.5,
        critBonus: 0.2,
      }),
  },
  fortune_seeker: {
    id: 'fortune_seeker',
    name: '天机寻宝丹',
    short: '寻宝丹',
    color: '#ffe066',
    durationSec: 300,
    desc: '5 分钟内气运掉宝 +100%，灵石收益 +40%。',
    baseHerbs: 14,
    baseStones: 220,
    createBuff: () =>
      makeTempBuff('elixir_fortune_seeker', '天机寻宝', '#ffe066', 300, {
        dropLuckAdd: 1.0,
        stoneMultAdd: 0.4,
      }),
  },
  dao_enlightenment: {
    id: 'dao_enlightenment',
    name: '聚灵悟道丹',
    short: '悟道丹',
    color: '#68f0cf',
    durationSec: 300,
    desc: '5 分钟内修为获取 ×2（+100%），灵草掉落 ×2（+100%）。',
    baseHerbs: 16,
    baseStones: 250,
    createBuff: () =>
      makeTempBuff('elixir_dao_enlightenment', '聚灵悟道', '#68f0cf', 300, {
        qiMultAdd: 1.0,
        herbMultAdd: 1.0,
      }),
  },
};

export function isValidTacticalElixirId(value: unknown): value is TacticalElixirId {
  return typeof value === 'string' && value in TACTICAL_ELIXIRS;
}

/** 温和的层数经济缩放，确保前期炼得起、万层以后亦具仪式感 */
function gentleFloorEconScale(floor: number): Decimal {
  const f = Math.max(1, Math.floor(safeNum(floor, 1, 1e9))) - 1;
  const s0 = Math.min(f, 100);
  const s1 = Math.min(Math.max(0, f - 100), 500);
  const s2 = Math.min(Math.max(0, f - 600), 2100);
  const s3 = Math.max(0, f - 2700);
  return D(1 + f * 0.06)
    .mul(Decimal.pow(1.006, s0))
    .mul(Decimal.pow(1.0028, s1))
    .mul(Decimal.pow(1.0012, s2))
    .mul(Decimal.pow(1.00035, s3));
}

export function getElixirBrewCost(
  id: TacticalElixirId,
  floor: number
): { herbs: Decimal; stones: Decimal } {
  const def = TACTICAL_ELIXIRS[id];
  const scale = gentleFloorEconScale(floor);
  return {
    herbs: decFloor(decMax(1, scale.mul(def.baseHerbs))),
    stones: decFloor(decMax(10, scale.mul(def.baseStones))),
  };
}

export function createDefaultCaveAbode(): CaveAbodeSave {
  return {
    veinLevel: 0,
    arrayFocus: 'qi',
    elixirs: {
      tribulation_ward: 0,
      berserk_fury: 0,
      fortune_seeker: 0,
      dao_enlightenment: 0,
    },
    autoElixirs: {
      tribulation_ward: false,
      berserk_fury: false,
      fortune_seeker: false,
      dao_enlightenment: false,
    },
    expeditions: [],
  };
}

// ============================================================================
// 5. 天道誓约（6 大改写规则挑战 + 永久特权与全局 ×1.45^n 誓约倍率）
// ============================================================================

export interface HeavenlyVowDef {
  id: HeavenlyVowId;
  name: string;
  short: string;
  tag: string;
  color: string;
  restrictionText: string;
  rewardText: string;
  baseTargetFloor: number;
  pushDelta: number;
  startFloorFactor: number;
}

export const HEAVENLY_VOW_ORDER: HeavenlyVowId[] = [
  'no_pills',
  'one_skill',
  'three_gear',
  'swift_horde',
  'no_pets',
  'mirror_gauntlet',
];

export const HEAVENLY_VOWS: Record<HeavenlyVowId, HeavenlyVowDef> = {
  no_pills: {
    id: 'no_pills',
    name: '无丹问道',
    short: '无丹',
    tag: '禁丹砺心',
    color: '#7ef5a8',
    restrictionText: '誓约期间禁用全部永久丹道加成。',
    rewardText: '洞府灵兽巡山槽位 +1、永久丹道增幅 ×1.35',
    baseTargetFloor: 60,
    pushDelta: 25,
    startFloorFactor: 0.72,
  },
  one_skill: {
    id: 'one_skill',
    name: '孤剑登天',
    short: '孤剑',
    tag: '一技破万法',
    color: '#5ef2c0',
    restrictionText: '誓约期间仅生效第 1 枚出战主动神通。',
    rewardText: '本命法宝真言槽位 +1（最高 3 槽）、法阵连携伤 +40%',
    baseTargetFloor: 80,
    pushDelta: 30,
    startFloorFactor: 0.72,
  },
  three_gear: {
    id: 'three_gear',
    name: '凡躯逆天',
    short: '凡躯',
    tag: '轻装上阵',
    color: '#ffd36b',
    restrictionText: '誓约期间仅生效前 3 槽装备（飞剑 / 法袍 / 法印）。',
    rewardText: '全装备基础属性 +30%、秘境特产掉率翻倍',
    baseTargetFloor: 100,
    pushDelta: 30,
    startFloorFactor: 0.7,
  },
  swift_horde: {
    id: 'swift_horde',
    name: '极速妖潮',
    short: '极速',
    tag: '双词缀狂潮',
    color: '#ff7b9c',
    restrictionText: '誓约期间全敌攻速 ×1.8 且所有妖王必带双词缀。',
    rewardText: '破盾瘫痪易伤翻倍、妖王必掉海量法宝灵韵',
    baseTargetFloor: 120,
    pushDelta: 35,
    startFloorFactor: 0.72,
  },
  no_pets: {
    id: 'no_pets',
    name: '无兽独行',
    short: '无兽',
    tag: '孤身斩妖',
    color: '#74e4ff',
    restrictionText: '誓约期间封印全部出战灵兽。',
    rewardText: '主角普攻必带剑气溅射、剑意叠层速度翻倍',
    baseTargetFloor: 90,
    pushDelta: 30,
    startFloorFactor: 0.72,
  },
  mirror_gauntlet: {
    id: 'mirror_gauntlet',
    name: '天劫连绵',
    short: '心魔',
    tag: '五层一镜像',
    color: '#c988ff',
    restrictionText: '誓约期间每 5 层必遇心魔镜像阻道。',
    rewardText: '奇遇玉简上限 3→5 枚、奇遇奖励 ×1.5',
    baseTargetFloor: 140,
    pushDelta: 40,
    startFloorFactor: 0.72,
  },
};

export function isValidHeavenlyVowId(value: unknown): value is HeavenlyVowId {
  return typeof value === 'string' && value in HEAVENLY_VOWS;
}

/** 计算开启天道誓约时的起跑层（不清空装备/境界，平滑衔接当前进度） */
export function calcVowStartFloor(vowId: HeavenlyVowId, save: SaveData): number {
  const def = HEAVENLY_VOWS[vowId];
  const curMax = Math.max(1, Math.floor(save.maxFloor ?? 1));
  return Math.max(1, Math.floor(curMax * def.startFloorFactor));
}

/** 计算天道誓约的目标通关层数（兼顾 F100 与 F27000+ 各阶段，随时可无损放弃） */
export function calcVowTargetFloor(vowId: HeavenlyVowId, save: SaveData): number {
  const def = HEAVENLY_VOWS[vowId];
  const curMax = Math.max(1, Math.floor(save.maxFloor ?? 1));
  return Math.max(def.baseTargetFloor, curMax + def.pushDelta);
}

/** 每完成 1 项天道誓约，永久获得 ×1.45 全局誓约倍率 */
export function getVowCompletionMult(completedCount: number): Decimal {
  const n = Math.max(0, Math.floor(safeNum(completedCount, 0, HEAVENLY_VOW_ORDER.length)));
  if (n <= 0) return ONE;
  return Decimal.pow(1.45, n);
}

export function hasCompletedVow(save: SaveData, vowId: HeavenlyVowId): boolean {
  return Array.isArray(save.completedVows) && save.completedVows.includes(vowId);
}

export function isVowActive(save: SaveData, vowId: HeavenlyVowId): boolean {
  return save.activeVow?.id === vowId;
}

// ============================================================================
// 6. 临时丹药/奇遇 Buff 汇总辅助
// ============================================================================

export interface AggregatedTempBuffs {
  dmgPct: number;
  atkSpeedPct: number;
  critBonus: number;
  dmgReduceBonus: number;
  qiMultAdd: number;
  herbMultAdd: number;
  dropLuckAdd: number;
  stoneMultAdd: number;
  tribulationRateBonus: number;
}

export function summarizeTempBuffs(buffs?: TempBuffState[] | null): AggregatedTempBuffs {
  const out: AggregatedTempBuffs = {
    dmgPct: 0,
    atkSpeedPct: 0,
    critBonus: 0,
    dmgReduceBonus: 0,
    qiMultAdd: 0,
    herbMultAdd: 0,
    dropLuckAdd: 0,
    stoneMultAdd: 0,
    tribulationRateBonus: 0,
  };
  if (!Array.isArray(buffs) || buffs.length === 0) return out;
  for (const b of buffs) {
    if (!b || b.remainingSec <= 0) continue;
    if (b.dmgPct) out.dmgPct += b.dmgPct;
    if (b.atkSpeedPct) out.atkSpeedPct += b.atkSpeedPct;
    if (b.critBonus) out.critBonus += b.critBonus;
    if (b.dmgReduceBonus) out.dmgReduceBonus += b.dmgReduceBonus;
    if (b.qiMultAdd) out.qiMultAdd += b.qiMultAdd;
    if (b.herbMultAdd) out.herbMultAdd += b.herbMultAdd;
    if (b.dropLuckAdd) out.dropLuckAdd += b.dropLuckAdd;
    if (b.stoneMultAdd) out.stoneMultAdd += b.stoneMultAdd;
    if (b.tribulationRateBonus) out.tribulationRateBonus += b.tribulationRateBonus;
  }
  return out;
}

// ============================================================================
// 7. V1.0 开宗立派（5 大宗门宗旨 + 5 位内门弟子 + 6 条自动化法则 + 纯大数公式）
// ============================================================================

export const SECT_UNLOCK_FLOOR = 200;
export const SECT_FOUND_WELCOME_DAOYUN = 80;
export const DEFAULT_SECT_NAME = '青云摸鱼宗';

export interface SectDoctrineDef {
  id: SectDoctrineId;
  name: string;
  short: string;
  tag: string;
  icon: string;
  color: string;
  summary: string;
  desc: string;
  dmgBonus: number;
  comboBonus: number;
  qiGainBonus: number;
  herbGainBonus: number;
  stoneGainBonus: number;
  essenceGainBonus: number;
  daoYunBonus: number;
  elixirDurationMult: number;
  reforgeCostMult: number;
  gearBaseBonus: number;
  petPowerBonus: number;
  expeditionSpeedBonus: number;
  stealthBonus: number;
}

export const SECT_DOCTRINE_ORDER: SectDoctrineId[] = [
  'sword_sect',
  'alchemy_sect',
  'forge_sect',
  'beast_sect',
  'slack_sect',
];

export const SECT_DOCTRINES: Record<SectDoctrineId, SectDoctrineDef> = {
  sword_sect: {
    id: 'sword_sect',
    name: '青莲剑宗',
    short: '剑宗',
    tag: '剑道攻伐',
    icon: '⚔',
    color: '#68f0cf',
    summary: '全伤害 +30%、飞剑连击 +10%',
    desc: '一剑破万法，专精极致输出与高频飞剑连击。',
    dmgBonus: 0.3,
    comboBonus: 0.1,
    qiGainBonus: 0,
    herbGainBonus: 0,
    stoneGainBonus: 0,
    essenceGainBonus: 0,
    daoYunBonus: 0,
    elixirDurationMult: 1,
    reforgeCostMult: 1,
    gearBaseBonus: 0,
    petPowerBonus: 0,
    expeditionSpeedBonus: 0,
    stealthBonus: 0,
  },
  alchemy_sect: {
    id: 'alchemy_sect',
    name: '太虚丹阁',
    short: '丹阁',
    tag: '丹道悟修',
    icon: '⚗',
    color: '#82e6a8',
    summary: '修为与灵草 +40%、战术灵丹持续时间翻倍',
    desc: '炉火常明丹香千里，修为灵草暴涨且灵丹药效绵长翻倍。',
    dmgBonus: 0,
    comboBonus: 0,
    qiGainBonus: 0.4,
    herbGainBonus: 0.4,
    stoneGainBonus: 0,
    essenceGainBonus: 0,
    daoYunBonus: 0,
    elixirDurationMult: 2,
    reforgeCostMult: 1,
    gearBaseBonus: 0,
    petPowerBonus: 0,
    expeditionSpeedBonus: 0,
    stealthBonus: 0,
  },
  forge_sect: {
    id: 'forge_sect',
    name: '天工器宗',
    short: '器宗',
    tag: '神兵炼器',
    icon: '🔨',
    color: '#f4c868',
    summary: '法宝灵韵 +60%、洗炼费用减半、装备基础属性 +20%',
    desc: '神炉百炼天工开物，洗炼折半、器韵井喷、法宝战力节节攀升。',
    dmgBonus: 0,
    comboBonus: 0,
    qiGainBonus: 0,
    herbGainBonus: 0,
    stoneGainBonus: 0,
    essenceGainBonus: 0.6,
    daoYunBonus: 0,
    elixirDurationMult: 1,
    reforgeCostMult: 0.5,
    gearBaseBonus: 0.2,
    petPowerBonus: 0,
    expeditionSpeedBonus: 0,
    stealthBonus: 0,
  },
  beast_sect: {
    id: 'beast_sect',
    name: '万兽灵山',
    short: '兽山',
    tag: '御兽巡山',
    icon: '🐾',
    color: '#ff9c6e',
    summary: '灵兽威力 +50%、巡山速度 +35%',
    desc: '百兽齐鸣共赴仙途，本命灵兽威力飙升且巡山收菜极速往返。',
    dmgBonus: 0,
    comboBonus: 0,
    qiGainBonus: 0,
    herbGainBonus: 0,
    stoneGainBonus: 0,
    essenceGainBonus: 0,
    daoYunBonus: 0,
    elixirDurationMult: 1,
    reforgeCostMult: 1,
    gearBaseBonus: 0,
    petPowerBonus: 0.5,
    expeditionSpeedBonus: 0.35,
    stealthBonus: 0,
  },
  slack_sect: {
    id: 'slack_sect',
    name: '摸鱼隐宗',
    short: '摸鱼宗',
    tag: '躺赢全能',
    icon: '🐟',
    color: '#c99dff',
    summary: '全资源收益 +25%、老板键潜修增益翻倍至 +30%',
    desc: '大隐隐于工位，全线资源稳健增幅，开启老板键潜修收益直接翻倍。',
    dmgBonus: 0,
    comboBonus: 0,
    qiGainBonus: 0.25,
    herbGainBonus: 0.25,
    stoneGainBonus: 0.25,
    essenceGainBonus: 0.25,
    daoYunBonus: 0.25,
    elixirDurationMult: 1,
    reforgeCostMult: 1,
    gearBaseBonus: 0,
    petPowerBonus: 0,
    expeditionSpeedBonus: 0,
    stealthBonus: 0.3,
  },
};

export interface SectDiscipleDef {
  id: SectDiscipleId;
  name: string;
  title: string;
  fullLabel: string;
  icon: string;
  color: string;
  desc: string;
  effectPerLevelText: string;
  daoYunPerLevel: number;
}

export const SECT_DISCIPLE_ORDER: SectDiscipleId[] = [
  'disciple_sword',
  'disciple_pill',
  'disciple_forge',
  'disciple_beast',
  'disciple_slack',
];

export const SECT_DISCIPLES: Record<SectDiscipleId, SectDiscipleDef> = {
  disciple_sword: {
    id: 'disciple_sword',
    name: '林青锋',
    title: '剑道首徒',
    fullLabel: '林青锋 · 剑道首徒',
    icon: '⚔',
    color: '#68f0cf',
    desc: '提升宗门攻伐乘区与道韵产出',
    effectPerLevelText: '每重 宗门攻伐权重 +50%、基础道韵 +3/分',
    daoYunPerLevel: 3,
  },
  disciple_pill: {
    id: 'disciple_pill',
    name: '苏云烟',
    title: '丹阁长老',
    fullLabel: '苏云烟 · 丹阁长老',
    icon: '🌿',
    color: '#82e6a8',
    desc: '提升灵草与修为产出倍率',
    effectPerLevelText: '每重 修为与灵草 +4%、基础道韵 +2.5/分',
    daoYunPerLevel: 2.5,
  },
  disciple_forge: {
    id: 'disciple_forge',
    name: '铁无心',
    title: '炼器宗师',
    fullLabel: '铁无心 · 炼器宗师',
    icon: '🔥',
    color: '#f4c868',
    desc: '提升法宝灵韵获取与器灵共鸣',
    effectPerLevelText: '每重 法宝灵韵 +5%、器灵共鸣 +2%、基础道韵 +2.5/分',
    daoYunPerLevel: 2.5,
  },
  disciple_beast: {
    id: 'disciple_beast',
    name: '白灵儿',
    title: '御兽圣女',
    fullLabel: '白灵儿 · 御兽圣女',
    icon: '🦊',
    color: '#ff9c6e',
    desc: '提升灵兽威力与巡山额外收获',
    effectPerLevelText: '每重 灵兽威力 +5%、巡山收获 +4%、基础道韵 +2.5/分',
    daoYunPerLevel: 2.5,
  },
  disciple_slack: {
    id: 'disciple_slack',
    name: '莫问薪',
    title: '摸鱼执事',
    fullLabel: '莫问薪 · 摸鱼执事',
    icon: '🍵',
    color: '#c99dff',
    desc: '放大全宗道韵产出 + 提升离线效率',
    effectPerLevelText: '每重 全宗道韵 +8%、离线效率 +3%（上限 +150%）',
    daoYunPerLevel: 3.5,
  },
};

export interface SectLawDef {
  id: SectLawId;
  name: string;
  short: string;
  tag: string;
  icon: string;
  color: string;
  costDaoYun: number;
  desc: string;
}

export const SECT_LAW_ORDER: SectLawId[] = [
  'auto_expedition',
  'auto_encounter_refine',
  'dual_artifact',
  'auto_sect_tribute',
  'sect_leap_boost',
  'sect_grand_array',
];

export const SECT_LAWS: Record<SectLawId, SectLawDef> = {
  auto_expedition: {
    id: 'auto_expedition',
    name: '自动巡山重派',
    short: '自动巡山',
    tag: '巡山解放',
    icon: '🧭',
    color: '#82e6a8',
    costDaoYun: 120,
    desc: '灵兽巡山完成自动收菜并立刻原路再派，永不空转！',
  },
  auto_encounter_refine: {
    id: 'auto_encounter_refine',
    name: '奇遇溢流化韵',
    short: '玉简化韵',
    tag: '溢流变现',
    icon: '📜',
    color: '#7fe7ff',
    costDaoYun: 260,
    desc: '奇遇玉简满额后，溢出玉简自动炼化为海量灵韵与灵草！',
  },
  dual_artifact: {
    id: 'dual_artifact',
    name: '本命双宝共鸣',
    short: '双宝共鸣',
    tag: '副宝槽位',
    icon: '☯',
    color: '#f4c868',
    costDaoYun: 480,
    desc: '解锁副至宝槽位，额外获得副至宝 50% 专属属性加持！',
  },
  auto_sect_tribute: {
    id: 'auto_sect_tribute',
    name: '宗门秘库供奉',
    short: '秘库供奉',
    tag: '神装进贡',
    icon: '🎁',
    color: '#ff9c6e',
    costDaoYun: 800,
    desc: '每 30 秒自动供奉 1 件同层高品装备入囊（兼容自动炼化）！',
  },
  sect_leap_boost: {
    id: 'sect_leap_boost',
    name: '无尽御剑跃迁',
    short: '御剑跃迁',
    tag: '极速重爬',
    icon: '⚡',
    color: '#68f0cf',
    costDaoYun: 1400,
    desc: '飞升重爬跃层速度 +35%，且每 5 秒自动凝练额外道韵！',
  },
  sect_grand_array: {
    id: 'sect_grand_array',
    name: '护宗仙界大阵',
    short: '护宗大阵',
    tag: '终极乘区',
    icon: '🏯',
    color: '#c99dff',
    costDaoYun: 2400,
    desc: '宗门全局乘区额外 ×1.8 并随弟子总重阶梯跃升！',
  },
};

export function isValidSectDoctrineId(value: unknown): value is SectDoctrineId {
  return typeof value === 'string' && value in SECT_DOCTRINES;
}

export function isValidSectDiscipleId(value: unknown): value is SectDiscipleId {
  return typeof value === 'string' && value in SECT_DISCIPLES;
}

export function isValidSectLawId(value: unknown): value is SectLawId {
  return typeof value === 'string' && value in SECT_LAWS;
}

export function isSectUnlocked(save: SaveData): boolean {
  return (save.ascensionCount ?? 0) >= 1 || (save.maxFloor ?? 1) >= SECT_UNLOCK_FLOOR;
}

export function createDefaultSectState(): SectSaveState {
  return {
    founded: false,
    name: DEFAULT_SECT_NAME,
    doctrine: 'slack_sect',
    daoYun: ZERO,
    disciples: {
      disciple_sword: 0,
      disciple_pill: 0,
      disciple_forge: 0,
      disciple_beast: 0,
      disciple_slack: 0,
    },
    laws: [],
    subArtifactId: null,
  };
}

export function hasSectLaw(save: SaveData, lawId: SectLawId): boolean {
  return Boolean(
    save.sect?.founded && Array.isArray(save.sect.laws) && save.sect.laws.includes(lawId)
  );
}

export function getSectTotalDiscipleLevels(sect?: SectSaveState | null): number {
  if (!sect?.disciples) return 0;
  let total = 0;
  for (const id of SECT_DISCIPLE_ORDER) {
    total += Math.max(0, Math.floor(safeNum(sect.disciples[id], 0, WORLD_LEVEL_CAP)));
  }
  return total;
}

export interface SectDiscipleBonuses {
  totalLevels: number;
  swordLevel: number;
  pillQiHerbBonus: number;
  forgeEssenceBonus: number;
  forgeArtifactBonus: number;
  beastPowerBonus: number;
  beastExpeditionBonus: number;
  slackDaoYunBonus: number;
  slackOfflineBonus: number;
}

export function getSectDiscipleBonuses(sect?: SectSaveState | null): SectDiscipleBonuses {
  if (!sect || !sect.founded) {
    return {
      totalLevels: 0,
      swordLevel: 0,
      pillQiHerbBonus: 0,
      forgeEssenceBonus: 0,
      forgeArtifactBonus: 0,
      beastPowerBonus: 0,
      beastExpeditionBonus: 0,
      slackDaoYunBonus: 0,
      slackOfflineBonus: 0,
    };
  }
  const swordLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_sword, 0, WORLD_LEVEL_CAP)));
  const pillLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_pill, 0, WORLD_LEVEL_CAP)));
  const forgeLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_forge, 0, WORLD_LEVEL_CAP)));
  const beastLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_beast, 0, WORLD_LEVEL_CAP)));
  const slackLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_slack, 0, WORLD_LEVEL_CAP)));
  return {
    totalLevels: swordLv + pillLv + forgeLv + beastLv + slackLv,
    swordLevel: swordLv,
    pillQiHerbBonus: pillLv * 0.04,
    forgeEssenceBonus: forgeLv * 0.05,
    forgeArtifactBonus: forgeLv * 0.02,
    beastPowerBonus: beastLv * 0.05,
    beastExpeditionBonus: beastLv * 0.04,
    slackDaoYunBonus: slackLv * 0.08,
    slackOfflineBonus: Math.min(1.5, slackLv * 0.03),
  };
}

/** 内门弟子单重升级消耗（宗门道韵，Lv.0 仅需 15 道韵，开宗即享连续养成爽感） */
export function getDiscipleUpgradeCost(level: number): Decimal {
  const lv = Math.max(0, Math.floor(safeNum(level, 0, WORLD_LEVEL_CAP)));
  const early = Math.min(lv, 40);
  const late = Math.max(0, lv - 40);
  const raw = D(15 * (1 + lv * 0.25))
    .mul(Decimal.pow(1.14, early))
    .mul(Decimal.pow(1.075, late));
  return decFloor(decMax(1, raw));
}

/** 内门弟子批量升级求解（支持 ×1 / ×10 / ×100 / 最高） */
export function calcBulkDiscipleUpgrade(
  level: number,
  budgetDaoYun: DecimalSource,
  mode: WorldBulkMode,
  maxLevel = WORLD_LEVEL_CAP
): WorldBulkPlan {
  return calcWorldBulk(level, budgetDaoYun, mode, getDiscipleUpgradeCost, maxLevel);
}

/** 宗门每分钟道韵产出（开宗 Lv.0 即约 18~35 道韵/分，随弟子总重、摸鱼执事、摸鱼隐宗与最高层平滑放大） */
export function getSectDaoYunPerMin(sect: SectSaveState | null | undefined, maxFloor: number): Decimal {
  if (!sect || !sect.founded) return ZERO;
  const floor = Math.max(1, Math.floor(safeNum(maxFloor, 1, 1e9)));
  const floorFactor =
    1 + Math.log10(1 + floor / 100) * 0.9 + Math.min(floor, 5000) / 2500;

  let totalLv = 0;
  let discipleBase = 0;
  for (const id of SECT_DISCIPLE_ORDER) {
    const lv = Math.max(0, Math.floor(safeNum(sect.disciples?.[id], 0, WORLD_LEVEL_CAP)));
    totalLv += lv;
    discipleBase += lv * SECT_DISCIPLES[id].daoYunPerLevel;
  }

  const slackLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_slack, 0, WORLD_LEVEL_CAP)));
  const slackMult = 1 + slackLv * 0.08;
  const doctrineMult = 1 + (SECT_DOCTRINES[sect.doctrine]?.daoYunBonus ?? 0);
  const earlyExp = Math.min(totalLv, 150);
  const lateExp = Math.max(0, totalLv - 150);

  return D(16 + discipleBase)
    .mul(floorFactor)
    .mul(slackMult)
    .mul(doctrineMult)
    .mul(Decimal.pow(1.02, earlyExp))
    .mul(Decimal.pow(1.01, lateExp));
}

/** 开宗后斩杀妖王额外掉落的宗门道韵（+3 ~ +25，随层数温和递增） */
export function getSectBossDaoYunDrop(floor: number): Decimal {
  const f = Math.max(1, Math.floor(safeNum(floor, 1, 1e9)));
  const val = Math.min(25, Math.floor(3 + Math.log10(1 + f / 10) * 6.5));
  return D(Math.max(3, val));
}

/** 宗门全局攻血乘区（未开宗为 1；开宗随弟子总重平滑无限递增，护宗大阵额外 ×1.8 并阶梯跃升） */
export function getSectPowerMult(sect: SectSaveState | null | undefined): Decimal {
  if (!sect || !sect.founded) return ONE;
  const totalLv = getSectTotalDiscipleLevels(sect);
  const swordLv = Math.max(0, Math.floor(safeNum(sect.disciples?.disciple_sword, 0, WORLD_LEVEL_CAP)));
  const effectiveLv = totalLv + Math.floor(swordLv * 0.5);
  const early = Math.min(effectiveLv, 100);
  const late = Math.max(0, effectiveLv - 100);
  const linearPart = 1.15 + Math.min(effectiveLv, 120) * 0.045 + Math.max(0, effectiveLv - 120) * 0.02;

  let mult = D(linearPart)
    .mul(Decimal.pow(1.016, early))
    .mul(Decimal.pow(1.008, late));

  if (Array.isArray(sect.laws) && sect.laws.includes('sect_grand_array')) {
    const arrayTiers = Math.floor(totalLv / 25);
    mult = mult.mul(1.8).mul(Decimal.pow(1.12, arrayTiers));
  }
  return mult;
}

// ============================================================================
// 8. V1.1 仙途三槽悬赏（智能防卡死生成 + 随层缩放奖励计算与预览）
// ============================================================================

export const BOUNTY_KIND_ORDER: BountyKind[] = [
  'kill_mobs',
  'kill_boss',
  'combo_or_crit',
  'shield_break',
  'reforge_once',
  'encounter_once',
  'spend_upgrade',
  'fever_trigger',
];

export const BOUNTY_REWARD_KIND_ORDER: BountyRewardKind[] = [
  'essence',
  'daoyun',
  'elixir',
  'slip',
];

const BOUNTY_KIND_SET = new Set<string>(BOUNTY_KIND_ORDER);
const BOUNTY_REWARD_KIND_SET = new Set<string>(BOUNTY_REWARD_KIND_ORDER);
let bountyIdSeq = 1;

export function isValidBountyKind(value: unknown): value is BountyKind {
  return typeof value === 'string' && BOUNTY_KIND_SET.has(value);
}

export function isValidBountyRewardKind(value: unknown): value is BountyRewardKind {
  return typeof value === 'string' && BOUNTY_REWARD_KIND_SET.has(value);
}

function calcBountyWorldEssenceBase(floor: number): Decimal {
  const f = Math.max(1, Math.floor(safeNum(floor, 1, 1e9)));
  const early = Math.min(f, 100);
  const mid = Math.min(Math.max(0, f - 100), 500);
  const late = Math.max(0, f - 600);
  return D(20 + f * 0.85)
    .mul(Decimal.pow(1.005, early))
    .mul(Decimal.pow(1.002, mid))
    .mul(Decimal.pow(1.0005, late));
}

function formatBountyCompactNum(d: Decimal): string {
  const abs = safeDec(d, 0);
  if (abs.lt(1e4)) return String(Math.round(abs.toNumber()));
  if (abs.gte(1e24)) {
    const e = Math.floor(abs.exponent);
    const m = abs.mantissa;
    return `${m.toFixed(1)}e${e}`;
  }
  const n = abs.toNumber();
  const units: Array<[number, string]> = [
    [1e20, '垓'],
    [1e16, '京'],
    [1e12, '兆'],
    [1e8, '亿'],
    [1e4, '万'],
  ];
  for (const [threshold, suffix] of units) {
    if (n >= threshold) {
      const val = n / threshold;
      const str = val >= 100 ? val.toFixed(0) : val.toFixed(1).replace(/\.0$/, '');
      return `${str}${suffix}`;
    }
  }
  return String(Math.round(n));
}

export interface BountyRewardResult {
  kind: BountyRewardKind;
  amount: Decimal;
  count: number;
  text: string;
  shortText: string;
}

/** 统一计算悬赏实际可领取奖励与展示文案（供引擎发奖与 UI 预览共用同一真相源） */
export function calcBountyReward(
  save: SaveData,
  slot: BountySlotState,
  isDoubleBonus = false
): BountyRewardResult {
  const bonusMult = isDoubleBonus ? 2 : 1;
  const rawAmt = safeNum(slot.rewardAmt, 1, 1e6);
  const tierMult = rawAmt > 10 ? rawAmt / 100 : Math.max(1, rawAmt);
  const floor = Math.max(1, save.floor ?? 1);

  if (slot.rewardKind === 'elixir') {
    const count = Math.max(1, Math.min(20, Math.floor(rawAmt || 1))) * bonusMult;
    return {
      kind: 'elixir',
      amount: D(count),
      count,
      text: `随机战术灵丹 ×${count}`,
      shortText: `灵丹×${count}`,
    };
  }

  if (slot.rewardKind === 'slip') {
    const count = Math.max(1, Math.min(5, Math.floor(rawAmt || 1))) * bonusMult;
    return {
      kind: 'slip',
      amount: D(count),
      count,
      text: `奇遇玉简 ×${count}`,
      shortText: `玉简×${count}`,
    };
  }

  if (slot.rewardKind === 'daoyun' && save.sect?.founded) {
    const dyPerMin = getSectDaoYunPerMin(
      save.sect,
      Math.max(save.maxFloor ?? 1, save.ascensionBestFloor ?? 0)
    );
    const dyBoss = getSectBossDaoYunDrop(floor);
    const baseDy = decMax(dyBoss.mul(2.5), dyPerMin.mul(0.8));
    const amount = decMax(12, decRound(baseDy.mul(tierMult * bonusMult)));
    const fmt = formatBountyCompactNum(amount);
    return {
      kind: 'daoyun',
      amount,
      count: 1,
      text: `宗门道韵 +${fmt}`,
      shortText: `道韵+${fmt}`,
    };
  }

  const essAmount = decMax(
    15,
    decRound(calcBountyWorldEssenceBase(floor).mul(1.8 * tierMult * bonusMult))
  );
  const fmt = formatBountyCompactNum(essAmount);
  return {
    kind: 'essence',
    amount: essAmount,
    count: 1,
    text: `法宝灵韵 +${fmt}`,
    shortText: `灵韵+${fmt}`,
  };
}

/** 获取单条悬赏随当前层数缩放的奖励预览文案 */
export function getBountyRewardPreview(
  save: SaveData,
  slot: BountySlotState,
  isDoubleBonus = false
): { text: string; shortText: string } {
  const res = calcBountyReward(save, slot, isDoubleBonus);
  return { text: res.text, shortText: res.shortText };
}

function defaultBountyLabel(kind: BountyKind, target: number, hasCombo: boolean): string {
  switch (kind) {
    case 'kill_mobs':
      return `斩杀 ${target} 只妖兽`;
    case 'kill_boss':
      return `斩杀 ${target} 位妖王`;
    case 'combo_or_crit':
      return hasCombo || target <= 5
        ? `触发 ${target} 次神通连携`
        : `触发 ${target} 次会心斩击`;
    case 'shield_break':
      return `击破 ${target} 次妖王护盾`;
    case 'reforge_once':
      return `洗炼 ${target} 次装备词条`;
    case 'encounter_once':
      return `完成 ${target} 次秘境奇遇`;
    case 'spend_upgrade':
      return '灵石升级任意项目';
    case 'fever_trigger':
      return `触发 ${target} 次万剑天威`;
  }
}

function hasReforgeableEquippedItem(save: SaveData): boolean {
  const eq = save.equipped;
  if (!eq) return false;
  for (const item of Object.values(eq)) {
    if (item && Array.isArray(item.affixes) && item.affixes.length > 0) {
      return true;
    }
  }
  return false;
}

/** 智能防卡死生成下一条仙途悬赏（同池不重样，严格校验解锁/资源前置） */
export function rollNextBounty(
  save: SaveData,
  existingKinds?: ReadonlySet<BountyKind>,
  seqHint?: number
): BountySlotState {
  const hasCombo = getActiveSkillCombos(save.equippedSkills ?? []).length > 0;
  const maxFloor = Math.max(1, save.maxFloor ?? 1);
  const canReforge =
    hasReforgeableEquippedItem(save) && safeDec(save.artifactEssence, 0).gte(15);
  const hasSlip = (save.encounterSlips ?? 0) >= 1;

  const eligible: BountyKind[] = [];
  const tryPush = (k: BountyKind): void => {
    if (existingKinds && existingKinds.has(k)) return;
    eligible.push(k);
  };

  tryPush('kill_mobs');
  tryPush('kill_boss');
  tryPush('combo_or_crit');
  if (maxFloor >= 15) tryPush('shield_break');
  if (canReforge) tryPush('reforge_once');
  if (hasSlip) tryPush('encounter_once');
  tryPush('spend_upgrade');
  tryPush('fever_trigger');

  const kind: BountyKind =
    eligible.length > 0
      ? eligible[Math.floor(Math.random() * eligible.length)]
      : 'kill_mobs';

  let target = 1;
  switch (kind) {
    case 'kill_mobs': {
      const choices = [20, 35, 50] as const;
      target = choices[Math.floor(Math.random() * choices.length)];
      break;
    }
    case 'kill_boss': {
      const choices = [2, 3] as const;
      target = choices[Math.floor(Math.random() * choices.length)];
      break;
    }
    case 'combo_or_crit':
      target = hasCombo ? 3 : 18;
      break;
    default:
      target = 1;
      break;
  }

  const label = defaultBountyLabel(kind, target, hasCombo);

  // 奖励类型权重：45% 灵韵 / 20% 道韵（未开宗转灵韵） / 20% 战术灵丹 / 15% 奇遇玉简（满上限转灵韵）
  const roll = Math.random();
  let rewardKind: BountyRewardKind = 'essence';
  if (roll < 0.45) {
    rewardKind = 'essence';
  } else if (roll < 0.65) {
    rewardKind = save.sect?.founded ? 'daoyun' : 'essence';
  } else if (roll < 0.85) {
    rewardKind = 'elixir';
  } else {
    rewardKind = (save.encounterSlips ?? 0) < getMaxEncounterSlips(save) ? 'slip' : 'essence';
  }

  bountyIdSeq += 1;
  const seqToken = (seqHint !== undefined ? seqHint : bountyIdSeq).toString(36);
  return {
    id: `bty_${Date.now().toString(36)}_${seqToken}_${Math.random().toString(36).slice(2, 5)}`,
    kind,
    label,
    target,
    progress: 0,
    rewardKind,
    rewardAmt: 1,
  };
}

/** 初始化 3 槽互不重复的仙途悬赏 */
export function createInitialBounties(save: SaveData): BountySaveState {
  const slots: BountySlotState[] = [];
  const used = new Set<BountyKind>();
  for (let i = 0; i < 3; i += 1) {
    const slot = rollNextBounty(save, used, i + 1);
    used.add(slot.kind);
    slots.push(slot);
  }
  return { slots, completedCount: 0 };
}

/** 清洗并补齐 3 槽仙途悬赏（100% 兼容旧档与异常存档） */
export function sanitizeBounties(raw: unknown, save: SaveData): BountySaveState {
  if (!raw || typeof raw !== 'object') {
    return createInitialBounties(save);
  }
  const obj = raw as Partial<BountySaveState>;
  const completedCount = Math.max(0, Math.floor(safeNum(obj.completedCount, 0, 1e12)));
  const hasCombo = getActiveSkillCombos(save.equippedSkills ?? []).length > 0;
  const cleanSlots: BountySlotState[] = [];
  const usedKinds = new Set<BountyKind>();

  if (Array.isArray(obj.slots)) {
    for (let i = 0; i < obj.slots.length && cleanSlots.length < 3; i += 1) {
      const s = obj.slots[i];
      if (!s || typeof s !== 'object') continue;
      if (!isValidBountyKind(s.kind) || usedKinds.has(s.kind)) continue;
      const target = Math.max(1, Math.floor(safeNum(s.target, 1, 10000)));
      const progress = Math.max(0, Math.min(target, Math.floor(safeNum(s.progress, 0, target))));
      const rewardKind: BountyRewardKind = isValidBountyRewardKind(s.rewardKind)
        ? s.rewardKind === 'daoyun' && !save.sect?.founded
          ? 'essence'
          : s.rewardKind
        : 'essence';
      const rewardAmt = Math.max(1, Math.floor(safeNum(s.rewardAmt, 1, 10000)));
      const rawId = typeof s.id === 'string' ? s.id.trim().slice(0, 48) : '';
      const rawLabel = typeof s.label === 'string' ? s.label.trim().slice(0, 32) : '';
      usedKinds.add(s.kind);
      cleanSlots.push({
        id: rawId || `bty_s_${i}_${s.kind}`,
        kind: s.kind,
        label: rawLabel || defaultBountyLabel(s.kind, target, hasCombo),
        target,
        progress,
        rewardKind,
        rewardAmt,
      });
    }
  }

  while (cleanSlots.length < 3) {
    const next = rollNextBounty(save, usedKinds, cleanSlots.length + 1);
    usedKinds.add(next.kind);
    cleanSlots.push(next);
  }

  return { slots: cleanSlots, completedCount };
}

// ============================================================================
// 9. V1.1 宗门人间烟火 · 24 条鲜活日常轶事（宗旨 & 高重弟子加权 + 确定性种子）
// ============================================================================

export interface SectAnecdoteDef {
  id: string;
  template: string;
  doctrine?: SectDoctrineId;
  disciple?: SectDiscipleId;
}

export const SECT_ANECDOTES: readonly SectAnecdoteDef[] = [
  {
    id: 'anec_sword_1',
    doctrine: 'sword_sect',
    disciple: 'disciple_sword',
    template: '{disciple}在后山竹林练剑三千式，顺手把隔壁峰飘来的落叶削成了{sect}门规。',
  },
  {
    id: 'anec_sword_2',
    doctrine: 'sword_sect',
    disciple: 'disciple_sword',
    template: '{sect}演武坪剑气冲霄，{disciple}表示这回真没加班，纯属剑意自己想练。',
  },
  {
    id: 'anec_sword_3',
    doctrine: 'sword_sect',
    template: '外门弟子拿木剑比划第{floor}层妖王招式，结果把食堂大锅劈成了两半。',
  },
  {
    id: 'anec_sword_4',
    disciple: 'disciple_sword',
    template: '{disciple}擦拭飞剑时顿悟一式「带薪斩」，号称一剑劈开周报与妖潮。',
  },
  {
    id: 'anec_alchemy_1',
    doctrine: 'alchemy_sect',
    disciple: 'disciple_pill',
    template: '{disciple}开炉炼出九转灵丹，药香飘满{sect}，连屋檐打盹的灵雀都胖了三斤。',
  },
  {
    id: 'anec_alchemy_2',
    doctrine: 'alchemy_sect',
    disciple: 'disciple_pill',
    template: '{disciple}悄悄往续命灵茶里添了两滴灵泉，全宗弟子下午悟道效率暴涨。',
  },
  {
    id: 'anec_alchemy_3',
    doctrine: 'alchemy_sect',
    template: '丹房火候正旺，{sect}新酿的「防困悟道膏」在邻宗黑市已被炒至天价。',
  },
  {
    id: 'anec_alchemy_4',
    disciple: 'disciple_pill',
    template: '{disciple}整理第{floor}层带回的灵草账簿，顺手记下：今日无炸炉，大吉。',
  },
  {
    id: 'anec_forge_1',
    doctrine: 'forge_sect',
    disciple: 'disciple_forge',
    template: '{disciple}抡锤锻器三百响，火星溅出「天工极品」四字，吓得炉灵当场鞠躬。',
  },
  {
    id: 'anec_forge_2',
    doctrine: 'forge_sect',
    disciple: 'disciple_forge',
    template: '{sect}器堂彻夜叮当，{disciple}宣称只要灵韵够足，木剑也能锤出大道光。',
  },
  {
    id: 'anec_forge_3',
    doctrine: 'forge_sect',
    template: '炼器坊给第{floor}层前线送去新磨飞剑，附言：砍钝了免费回炉包售后。',
  },
  {
    id: 'anec_forge_4',
    disciple: 'disciple_forge',
    template: '{disciple}盯着一块玄铁发呆半晌，默默刻上了「{sect}出品，必属极品」。',
  },
  {
    id: 'anec_beast_1',
    doctrine: 'beast_sect',
    disciple: 'disciple_beast',
    template: '{disciple}带着灵兽群巡山归来，小狐狸叼着半截灵草炫耀了整整一炷香。',
  },
  {
    id: 'anec_beast_2',
    doctrine: 'beast_sect',
    disciple: 'disciple_beast',
    template: '{sect}灵兽苑今日召开午睡大赛，{disciple}和玄甲灵龟并列第一名。',
  },
  {
    id: 'anec_beast_3',
    doctrine: 'beast_sect',
    template: '巡山灵兽听说掌教已打到第{floor}层，连夜多衔回两筐灵果以示敬意。',
  },
  {
    id: 'anec_beast_4',
    disciple: 'disciple_beast',
    template: '{disciple}教幼鹤认字，幼鹤第一句学会的竟然是「掌教早点下班」。',
  },
  {
    id: 'anec_slack_1',
    doctrine: 'slack_sect',
    disciple: 'disciple_slack',
    template: '{disciple}在藏经阁挂出横幅：「心若静，工位亦是{sect}洞天福地」。',
  },
  {
    id: 'anec_slack_2',
    doctrine: 'slack_sect',
    disciple: 'disciple_slack',
    template: '{disciple}研发出「一键切表格」护宗心法，全宗弟子纷纷点赞收藏。',
  },
  {
    id: 'anec_slack_3',
    doctrine: 'slack_sect',
    template: '{sect}今日议事纪要：上午品茗、下午晒太阳、顺便帮掌教收完第{floor}层道韵。',
  },
  {
    id: 'anec_slack_4',
    disciple: 'disciple_slack',
    template: '{disciple}摇着蒲扇算账：哪怕掌教去倒杯水，咱{sect}道韵也一文不会少。',
  },
  {
    id: 'anec_general_1',
    template: '山门石碑清晨凝出瑞霞，路过散修叹道：{sect}如今已是仙界顶流大派！',
  },
  {
    id: 'anec_general_2',
    template: '听说掌教已横推第{floor}层秘境，{sect}新收的外门小徒弟激动得连夜多打两套拳。',
  },
  {
    id: 'anec_general_3',
    template: '云海邮鹤衔来邻宗拜帖，打听{sect}究竟是如何做到「挂机也能飞升」的。',
  },
  {
    id: 'anec_general_4',
    template: '暮色漫过{sect}飞檐，灯火与剑光交织，众弟子齐声高呼：掌教仙福永享！',
  },
];

function hashSeed(input: string, seed: number): number {
  let h = (2166136261 ^ Math.floor(seed)) >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeSeededRand(initialSeed: number): () => number {
  let s = initialSeed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 按宗门宗旨与最高重弟子加权挑选宗门日常轶事（同一 seed 下结果完全确定） */
export function pickSectAnecdotes(save: SaveData, count = 2, seed = 0): string[] {
  const targetCount = Math.max(1, Math.min(SECT_ANECDOTES.length, Math.floor(count)));
  const sect = save.sect;
  const sectName = sect?.name?.trim() || DEFAULT_SECT_NAME;
  const doctrine = sect?.doctrine ?? 'slack_sect';
  const floorStr = String(Math.max(1, Math.floor(save.floor ?? 1)));

  let topDiscipleId: SectDiscipleId = 'disciple_sword';
  let topLv = -1;
  for (const did of SECT_DISCIPLE_ORDER) {
    const lv = Math.max(0, Math.floor(safeNum(sect?.disciples?.[did], 0, WORLD_LEVEL_CAP)));
    if (lv > topLv) {
      topLv = lv;
      topDiscipleId = did;
    }
  }
  const topDiscipleName = SECT_DISCIPLES[topDiscipleId]?.name ?? '林青锋';

  const rand = makeSeededRand(hashSeed(`${sectName}|${doctrine}|${topDiscipleId}`, seed));
  const pool = SECT_ANECDOTES.map((item) => {
    let w = 1;
    if (item.doctrine === doctrine) w += 2.5;
    if (item.disciple) {
      const lv = Math.max(0, Math.floor(safeNum(sect?.disciples?.[item.disciple], 0, WORLD_LEVEL_CAP)));
      if (item.disciple === topDiscipleId && topLv > 0) {
        w += 2.2;
      } else if (lv > 0) {
        w += 0.9;
      }
    }
    return { item, weight: w };
  });

  const picked: string[] = [];
  for (let k = 0; k < targetCount && pool.length > 0; k += 1) {
    let totalW = 0;
    for (const entry of pool) totalW += entry.weight;
    let r = rand() * totalW;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      r -= pool[i].weight;
      if (r <= 0) {
        chosenIdx = i;
        break;
      }
    }
    const chosen = pool.splice(chosenIdx, 1)[0].item;
    const discName = chosen.disciple
      ? (SECT_DISCIPLES[chosen.disciple]?.name ?? topDiscipleName)
      : topDiscipleName;
    const text = chosen.template
      .replace(/\{sect\}/g, sectName)
      .replace(/\{floor\}/g, floorStr)
      .replace(/\{disciple\}/g, discName);
    picked.push(text);
  }
  return picked;
}
