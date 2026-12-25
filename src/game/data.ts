import {
  canAddWithinBudgetDec,
  D,
  Decimal,
  type DecimalSource,
  decLog10,
  decMax,
  decRatio,
  decRound,
  ONE,
  SAFE_STAT_CAP,
  safeDec,
  safeMul,
  safeNum,
  safePow,
  ZERO,
} from './mathSafe';
import type {
  ActiveSkillId,
  ChallengeMode,
  ElementRootId,
  EquipSlot,
  GearSetId,
  MonsterRarity,
  MonsterShape,
  MonsterSpriteId,
  PassiveSkillId,
  PetId,
  PillId,
  RarityId,
  SaveData,
  SkillDefinition,
  SkillId,
  StatKey,
  StatModifier,
} from './types';

export const MAJOR_REALMS = [
  '炼气',
  '筑基',
  '金丹',
  '元婴',
  '化神',
  '炼虚',
  '合体',
  '大乘',
  '渡劫',
] as const;

export const REALM_STAGES = [
  '一重',
  '二重',
  '三重',
  '四重',
  '五重',
  '六重',
  '七重',
  '八重',
  '九重',
] as const;

/** 经典九大境界总等级跨度：9 大境 × 9 重 × 100 级 = 8100（0~8099） */
export const CLASSIC_REALM_LEVEL_CAP = MAJOR_REALMS.length * REALM_STAGES.length * 100; // 8100
export const LEVELS_PER_MAJOR_REALM = REALM_STAGES.length * 100; // 900

/**
 * 万层通用安全多项式成长曲线：
 * - 温和幂律骨架，配合阶梯曲线支撑 F1..F50000+ 全浏览器数值不溢出
 */
export function levelScale(lv: number): number {
  const n = Math.max(1, safeNum(lv, 1, 1e9));
  return Math.min(SAFE_STAT_CAP, Math.pow(n, 1.3) * (1 + 0.01 * n));
}

/**
 * 时代匹配单源拟合曲线 + 清晰锯齿门槛（F1..F100000+ 无界 Decimal、严格单调、零倒挂、绝不溢出）：
 * - F1..F2700 保持原系数完全不变，保护前中期精准节奏
 * - F2700..F15000 与 F15000+ 采用融合 A+B 缓和分段，配合无限大数支撑无尽层数冲层
 * - 怪物血量额外叠加 getEnemyHpGapMult(floor) 吸收攻速/会心/神通/灵兽/星图机制等纯输出乘区，彻底根治「秒怪或被秒」互秒僵局
 */
export function enemyPowerMult(floor: number): Decimal {
  const f = Math.max(1, Math.floor(safeNum(floor, 1, 1e9))) - 1;
  const seg0 = Math.min(f, 100);
  const seg1 = Math.min(Math.max(0, f - 100), 500);
  const seg2 = Math.min(Math.max(0, f - 600), 2100);
  const seg3 = Math.min(Math.max(0, f - 2700), 12300);
  const seg4 = Math.max(0, f - 15000);

  const smooth = Decimal.pow(1.021, seg0)
    .mul(Decimal.pow(1.0102, seg1))
    .mul(Decimal.pow(1.0044, seg2))
    .mul(Decimal.pow(1.00125, seg3))
    .mul(Decimal.pow(1.00088, seg4));

  const c100 = Math.floor(f / 100);
  const s100 = Decimal.pow(1.36, Math.min(c100, 6))
    .mul(Decimal.pow(1.16, Math.min(Math.max(0, c100 - 6), 21)))
    .mul(Decimal.pow(1.058, Math.min(Math.max(0, c100 - 27), 123)))
    .mul(Decimal.pow(1.044, Math.max(0, c100 - 150)));

  const c300 = Math.floor(f / 300);
  const s300 = Decimal.pow(1.24, Math.min(c300, 2))
    .mul(Decimal.pow(1.14, Math.min(Math.max(0, c300 - 2), 7)))
    .mul(Decimal.pow(1.052, Math.min(Math.max(0, c300 - 9), 41)))
    .mul(Decimal.pow(1.038, Math.max(0, c300 - 50)));

  const c1000 = Math.floor(f / 1000);
  const s1000 = Decimal.pow(1.22, Math.min(c1000, 3))
    .mul(Decimal.pow(1.09, Math.min(Math.max(0, c1000 - 3), 12)))
    .mul(Decimal.pow(1.065, Math.max(0, c1000 - 15)));

  return smooth.mul(s100).mul(s300).mul(s1000);
}

/**
 * 敌方气血独立补偿系数（根治 RPG 经典「攻血剪刀差」互秒问题）：
 * 玩家输出同时叠加攻速/会心/连击/神通/灵兽/终伤/星图机制，在 F1→F5000 相对自身气血膨胀数十倍；
 * 仅放大敌方血量（不放大敌方攻击），保证全段妖王击杀耗时 3~18 秒且单次承伤温和可控。
 */
export function getEnemyHpGapMult(floor: number): number {
  const f = Math.max(1, floor);
  if (f <= 10) return 1.0;
  // 平滑收敛：F50≈2.0×, F100≈3.4×, F300≈9.5×, F1000≈30×, F5000≈115×, F10000+ 趋近 210×
  const x = Math.min(f - 10, 25000);
  return 1 + Math.pow(x, 0.82) * 0.068 * (1 / (1 + Math.pow(x / 8500, 0.82)));
}

/** 前 100 层新手期平滑过渡系数（F1 起步 0.022，确保 1 级无装新号稳过第 1 层与首层妖王，F100 起归 1.0 不影响中后期），战斗与推荐战力共用 */
export function getEarlyHpRamp(floor: number): number {
  const f = Math.max(1, floor);
  return f < 100 ? 0.022 + 0.978 * Math.pow((f - 1) / 99, 1.55) : 1.0;
}

/** 前 100 层敌方护甲同步过渡系数（与 getEarlyHpRamp 同源，避免前期裸装新手被满额护甲吞掉 40%+ 伤害，F100 起归 1.0） */
export function getEarlyDefRamp(floor: number): number {
  const f = Math.max(1, floor);
  return f < 100 ? 0.2 + 0.8 * getEarlyHpRamp(f) : 1.0;
}

/**
 * 玩家护体同量纲参考锚点（NGU/Melvor 比值缓和模型）：
 * 与玩家防御的真实骨架（等级×淬炼×境界×飞升）同频缩放，防止 1000 层后护体归零或飙到满顶，遵守“防御与总气血解耦”。
 */
export function getPlayerDefReferenceK(floor: number): Decimal {
  const f = Math.max(1, floor);
  return decMax(30, D(120 * levelScale(f)).mul(enemyPowerMult(f).pow(0.79)));
}

/**
 * 统一护甲承伤系数计算（战斗实战与战力评估共用同一真相源，支持任意大数同量纲比值）：
 * - usePowerLaw=true 用于玩家护体：比值 0.72 次幂缓和，保持 F1..F100000+ 减伤稳定在 25%~72% 有效区间
 * - usePowerLaw=false 用于敌方护甲：经典双曲 1/(1+effDef/kRef)，让玩家破甲收益直观线性
 */
export function calcArmorMitigation(
  targetDef: DecimalSource,
  kRef: DecimalSource,
  penetration = 0,
  usePowerLaw = false
): number {
  const effDef = safeDec(targetDef, 0).mul(1 - Math.min(0.92, Math.max(0, penetration)));
  if (effDef.lte(0)) return 1;
  const k = decMax(1, safeDec(kRef, 1));
  const ratio = decRatio(effDef, k, 1e12);
  if (usePowerLaw) {
    const damp = Math.pow(ratio, 0.72);
    return Math.max(0.18, 1 - Math.min(0.82, damp / (1 + damp)));
  }
  return 1 / (1 + ratio);
}

/** 无限高阶技能/灵兽倍率曲线阶梯软缩：Lv.1~10 线性，Lv.10+ 温和对数并叠加 25/50/100/200/350/500/750/1000+ 破境阶梯突变（×1.14/阶） */
const ACTION_MILESTONES = [25, 50, 100, 200, 350, 500, 750, 1000] as const;

export function softActionScale(lv: number): number {
  const n = Math.max(0, lv);
  const base = n <= 10 ? n : 10 + Math.log1p(n - 10) * 3.8;
  let stepMult = 1;
  for (const m of ACTION_MILESTONES) {
    if (n >= m) stepMult *= 1.14;
  }
  if (n > 1000) {
    stepMult = safeMul(stepMult, safePow(1.12, Math.floor((n - 1000) / 250), 1e60), 1e60);
  }
  return safeMul(base, stepMult, 1e60);
}

/** 槽位淬炼十阶曲线阶梯（1/2/3 → 10级灵淬突变 → 25级玄淬 → 50级地淬 → 100级百炼 → 200级天淬 → 350级仙锻 → 500级圣铸 → 750级混沌 → 1000+大道） */
const ENHANCE_STAIRCASE = [
  { minLv: 0, name: '凡淬', basePct: 0, stepPct: 0.02 },
  { minLv: 10, name: '灵淬', basePct: 0.45, stepPct: 0.05 },
  { minLv: 25, name: '玄淬', basePct: 1.7, stepPct: 0.1 },
  { minLv: 50, name: '地淬', basePct: 5.5, stepPct: 0.18 },
  { minLv: 100, name: '百炼', basePct: 19.0, stepPct: 0.3 },
  { minLv: 200, name: '天淬', basePct: 62.0, stepPct: 0.5 },
  { minLv: 350, name: '仙锻', basePct: 175.0, stepPct: 0.85 },
  { minLv: 500, name: '圣铸', basePct: 380.0, stepPct: 1.4 },
  { minLv: 750, name: '混沌', basePct: 920.0, stepPct: 2.4 },
  { minLv: 1000, name: '大道', basePct: 1900.0, stepPct: 4.0 },
] as const;

export interface SlotEnhanceInfo {
  tierName: string;
  pctBonus: Decimal;
  mult: Decimal;
  nextMilestone: number;
  nextTierName: string;
  toNext: number;
}

export function getSlotEnhanceInfo(lv: number): SlotEnhanceInfo {
  const n = Math.max(0, Math.floor(lv));
  if (n >= 1000) {
    const extra = Math.floor((n - 1000) / 250);
    const rem = (n - 1000) % 250;
    const scale = Decimal.pow(1.35, extra);
    const pctBonus = D(1900 + rem * 4.0).mul(scale);
    const mult = pctBonus.add(1);
    const nextMilestone = 1000 + (extra + 1) * 250;
    return {
      tierName: extra > 0 ? `大道·${extra + 1}阶` : '大道',
      pctBonus,
      mult,
      nextMilestone,
      nextTierName: `大道·${extra + 2}阶`,
      toNext: nextMilestone - n,
    };
  }
  let idx = 0;
  for (let i = ENHANCE_STAIRCASE.length - 1; i >= 0; i -= 1) {
    if (n >= ENHANCE_STAIRCASE[i].minLv) {
      idx = i;
      break;
    }
  }
  const cur = ENHANCE_STAIRCASE[idx];
  const nxt = ENHANCE_STAIRCASE[idx + 1];
  const pctBonus = D(cur.basePct + (n - cur.minLv) * cur.stepPct);
  return {
    tierName: cur.name,
    pctBonus,
    mult: pctBonus.add(1),
    nextMilestone: nxt.minLv,
    nextTierName: nxt.name,
    toNext: nxt.minLv - n,
  };
}

/** 灵根/丹道/灵兽/被动心法统一阶梯质变（每满 25/50/100/200/350/500/750/1000 及后续每 +300 级触发独立台阶跃升） */
const CULT_MILESTONES = [25, 50, 100, 200, 350, 500, 750, 1000] as const;
const CULT_TIER_NAMES = ['初成', '小成', '精通', '大成', '圆满', '通玄', '化境', '破虚', '造化', '大道'] as const;

export interface CultivationStaircaseInfo {
  stage: number;
  tierName: string;
  mult: Decimal;
  nextMilestone: number;
  toNext: number;
}

export function getCultivationStaircaseInfo(
  totalLv: number,
  stepRate = 1.06
): CultivationStaircaseInfo {
  const n = Math.max(0, Math.floor(totalLv));
  let stage = 0;
  let mult: Decimal = ONE;
  for (const m of CULT_MILESTONES) {
    if (n >= m) {
      stage += 1;
      mult = mult.mul(1.12);
    } else {
      return {
        stage,
        tierName: CULT_TIER_NAMES[Math.min(stage, CULT_TIER_NAMES.length - 1)],
        mult,
        nextMilestone: m,
        toNext: m - n,
      };
    }
  }
  const extra = Math.floor((n - 1000) / 300);
  stage += extra;
  mult = mult.mul(Decimal.pow(stepRate, extra));
  const nextMilestone = 1000 + (extra + 1) * 300;
  return {
    stage,
    tierName: extra > 0 ? `大道·${extra + 1}重` : CULT_TIER_NAMES[CULT_TIER_NAMES.length - 1],
    mult,
    nextMilestone,
    toNext: nextMilestone - n,
  };
}

/** 层数经济基准缩放：与阶梯难度平滑耦合，无界 Decimal 驱动全层灵石、修为、炼宝与炼化 */
export function floorEconScale(floor: number): Decimal {
  return D(levelScale(floor)).mul(enemyPowerMult(floor).pow(0.34));
}

/** 越级刷低层修为衰减：超过当前层软上限（floor*1.02+12）后平滑递减，防止同层挂机等级失控 */
export function getFloorQiDecay(playerLevel: number, floor: number): number {
  const softLimit = Math.floor(Math.max(1, floor) * 1.02 + 12);
  const gap = Math.max(0, playerLevel - softLimit);
  if (gap <= 0) return 1;
  return 1 / (1 + Math.pow(gap / 8, 2.4));
}

/**
 * 安全的分数幂律战力评分（在对数空间直接计算，支持无界 Decimal，F1..F100000+ 全程零溢出且严格单调）：
 * - Lv.1 新手约 230，F50~F100 约 2,200~6,300，F500 约 14万，F1500 约 460万，
 *   F3000 约 1.6亿，并可无封顶延伸至 1e80 / 1e500 / 1e10000+。
 */
export function calcCombatPowerFromLogStrength(log10Strength: number): Decimal {
  const logS = Number.isFinite(log10Strength) ? Math.max(0, log10Strength) : 0;
  const scaledLog = 0.34 * logS + 1.24;
  if (scaledLog < 15) {
    const total = 180 * (1 - Math.exp(-0.9 * logS)) + Math.pow(10, scaledLog);
    return D(Math.max(1, Math.round(total)));
  }
  return Decimal.pow(10, scaledLog);
}

/**
 * 分数幂律战力评分（严格单调，与对数空间评分完全同源）：
 * 将真实攻防综合强度 rawStrength 映射为道果战力评分。
 */
export function calcCombatPowerScore(rawStrength: DecimalSource): Decimal {
  return calcCombatPowerFromLogStrength(decLog10(decMax(rawStrength, 1)));
}

/** 计算第 floor 层的标准战力锚点（与玩家 combatPower、四大历练推荐战力及试炼奖励共用同一标尺） */
export function getFloorPowerAnchor(floor: number, modeFactor = 1): Decimal {
  const f = Math.max(1, safeNum(floor, 1, 1e9));
  const hpRamp = getEarlyHpRamp(f);
  const hpGapRoot = Math.sqrt(getEnemyHpGapMult(f));
  const logBase =
    Math.log10(2600 * hpRamp * hpGapRoot * Math.max(0.1, modeFactor)) +
    Math.log10(Math.max(1, levelScale(f))) +
    decLog10(enemyPowerMult(f));
  return calcCombatPowerFromLogStrength(logBase);
}

function getTrialModePowerFactor(mode: ChallengeMode): number {
  if (mode === 'sword') return 1.85;
  if (mode === 'hunt') return 1.4;
  if (mode === 'herb') return 1.12;
  return 1.1;
}

/** 按层数与试炼类型计算战力锚定的灵石奖励基准 */
export function getFloorTrialStoneReward(floor: number, mode: ChallengeMode = 'tower'): Decimal {
  const recPow = getFloorPowerAnchor(floor, getTrialModePowerFactor(mode));
  const stoneMult = mode === 'sword' ? 3.2 : mode === 'hunt' ? 2.8 : mode === 'tower' ? 2.4 : 1.8;
  return decMax(120, decRound(recPow.mul(stoneMult)));
}

/** 按层数与试炼类型计算战力锚定的修为奖励基准 */
export function getFloorTrialQiReward(floor: number, mode: ChallengeMode = 'tower'): Decimal {
  const recPow = getFloorPowerAnchor(floor, getTrialModePowerFactor(mode));
  const qiMult = mode === 'sword' ? 3.0 : mode === 'hunt' ? 3.0 : mode === 'tower' ? 2.8 : 2.0;
  return decMax(120, decRound(recPow.mul(qiMult)));
}

/** 灵药秘境重复通关灵草奖励基准：严格锚定该层战力锚点，杜绝跨数量级通胀 */
export function getHerbTrialRepeatReward(floor: number): Decimal {
  const anchor = getFloorPowerAnchor(floor);
  return decMax(60, decRound(anchor.pow(0.94).mul(0.08)));
}

/** 灵药秘境首通灵草奖励基准（重复奖励的 4 倍） */
export function getHerbTrialFirstReward(floor: number): Decimal {
  return decRound(getHerbTrialRepeatReward(floor).mul(4));
}

/** 野外妖兽基础灵草掉落基准：锚定同层灵药秘境重复奖励的 2.5%（1 趟药境 ≈ 40 只野外妖兽灵草） */
export function getFieldMobHerb(floor: number): Decimal {
  return decMax(1, decRound(getHerbTrialRepeatReward(floor).mul(0.025)));
}

/** 根据无限道行等级返回纯境界名：0~8099 每 100 级一重、每 900 级（一重~九重）一大境，8100+ 统一为鸿蒙 */
export function getRealmNameByLevel(playerLevel: number): string {
  const lv = Math.max(0, Math.floor(playerLevel));
  if (lv >= CLASSIC_REALM_LEVEL_CAP) {
    return '鸿蒙';
  }
  const major = MAJOR_REALMS[Math.floor(lv / LEVELS_PER_MAJOR_REALM)];
  const stage = REALM_STAGES[Math.floor((lv % LEVELS_PER_MAJOR_REALM) / 100)];
  return `${major}${stage}`;
}

/** 顶部与日志统一境界展示：如「炼气一重 Lv.68」「筑基一重 Lv.900」「鸿蒙 Lv.99999」 */
export function getRealmDisplay(playerLevel: number): string {
  const lv = Math.max(1, Math.floor(playerLevel));
  return `${getRealmNameByLevel(lv)} Lv.${lv}`;
}

export function getRealmMajorIndexByLevel(playerLevel: number): number {
  return Math.floor(Math.max(0, playerLevel) / 100);
}

/** 是否停在每 100 级的阶段渡劫瓶颈（Lv.99, 199, 299 ... 8099）；进入 8100 鸿蒙后无限自动升级 */
export function isAtTribulationCap(playerLevel: number, tribulationStage: number): boolean {
  if (playerLevel >= CLASSIC_REALM_LEVEL_CAP) return false;
  const capLevel = (tribulationStage + 1) * 100 - 1;
  return playerLevel >= capLevel;
}

/** 炼气二重（Lv.100）解锁自动渡劫 */
export const AUTO_BREAKTHROUGH_UNLOCK_LEVEL = 100;

export interface BreakthroughConfig {
  isMajor: boolean;
  baseRate: number; // 基础成功率
  successRate: number; // 含连败保底后的当前成功率
  failLossRatio: number; // 失败损耗突破所需修为比例
}

/** 获取当前渡劫节点的成功率（含每次连败 +15% 保底直至必成）与失败损耗；每九重圆满（899, 1799...）为大境渡劫 */
export function getBreakthroughConfig(playerLevel: number, failStreak = 0): BreakthroughConfig {
  const isMajor = playerLevel % LEVELS_PER_MAJOR_REALM === LEVELS_PER_MAJOR_REALM - 1;
  const streak = Math.max(0, Math.floor(failStreak));
  const baseRate = isMajor ? 0.55 : 0.7;
  const successRate = Math.min(1, baseRate + streak * 0.15);
  return {
    isMajor,
    baseRate,
    successRate,
    failLossRatio: isMajor ? 0.22 : 0.15,
  };
}

/** 升级到下一道行等级（或冲破当前百级阶段瓶颈）所需的修为；全层紧贴 0.65~1.05 级/前线层节奏 */
export function getQiRequired(playerLevel: number, tribulationStage: number): Decimal {
  const n = Math.max(1, playerLevel);
  const atCap = isAtTribulationCap(n, tribulationStage);
  const isMajorJump = atCap && n % LEVELS_PER_MAJOR_REALM === LEVELS_PER_MAJOR_REALM - 1;
  const base = floorEconScale(n).mul(95 * (1 + Math.log1p(n) * 0.62));
  return decRound(base.mul(isMajorJump ? 2.6 : atCap ? 1.8 : 1));
}

export const BASE_BAG_CAPACITY = 24;
export const BAG_EXPAND_STEP = 8;
export const MAX_BAG_CAPACITY = 120;

export function getBagExpandCost(currentCapacity: number): Decimal {
  const stepIndex = Math.max(0, Math.floor((currentCapacity - BASE_BAG_CAPACITY) / BAG_EXPAND_STEP));
  return decRound(D(120).mul(Decimal.pow(1.75, stepIndex)));
}

export interface RarityMeta {
  id: RarityId;
  name: string;
  short: string;
  color: string;
  bgTint: string;
  border: string;
  mult: number;
  affixCount: number;
  salvageMult: number;
  weight: number;
}

export const RARITY_ORDER: RarityId[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

/**
 * 12 阶稀有度（全层皆有概率掉落，高稀有度全凭气运与低概率权重）：
 * 配合 levelScale(lv)，低等级高稀有度可在数十层内压制高等级低稀有度，
 * 随着层数推高，高等级普通/灵品最终在基础面板上追平并超越低等级旧神装。
 */
export const RARITIES: Record<RarityId, RarityMeta> = {
  0: {
    id: 0,
    name: '凡品',
    short: '凡',
    color: '#9fb0b5',
    bgTint: 'rgba(159, 176, 181, 0.08)',
    border: 'rgba(159, 176, 181, 0.30)',
    mult: 1.0,
    affixCount: 1,
    salvageMult: 1,
    weight: 60,
  },
  1: {
    id: 1,
    name: '灵品',
    short: '灵',
    color: '#5ec28f',
    bgTint: 'rgba(94, 194, 143, 0.10)',
    border: 'rgba(94, 194, 143, 0.38)',
    mult: 1.3,
    affixCount: 2,
    salvageMult: 2,
    weight: 25,
  },
  2: {
    id: 2,
    name: '玄品',
    short: '玄',
    color: '#5ca9e6',
    bgTint: 'rgba(92, 169, 230, 0.11)',
    border: 'rgba(92, 169, 230, 0.44)',
    mult: 1.65,
    affixCount: 2,
    salvageMult: 4,
    weight: 9.5,
  },
  3: {
    id: 3,
    name: '地品',
    short: '地',
    color: '#b684e8',
    bgTint: 'rgba(182, 132, 232, 0.12)',
    border: 'rgba(182, 132, 232, 0.48)',
    mult: 2.1,
    affixCount: 3,
    salvageMult: 8,
    weight: 3.6,
  },
  4: {
    id: 4,
    name: '天品',
    short: '天',
    color: '#e5ae4d',
    bgTint: 'rgba(229, 174, 77, 0.13)',
    border: 'rgba(229, 174, 77, 0.56)',
    mult: 2.7,
    affixCount: 4,
    salvageMult: 16,
    weight: 1.25,
  },
  5: {
    id: 5,
    name: '仙品',
    short: '仙',
    color: '#f06b60',
    bgTint: 'rgba(240, 107, 96, 0.14)',
    border: 'rgba(240, 107, 96, 0.62)',
    mult: 3.4,
    affixCount: 4,
    salvageMult: 32,
    weight: 0.45,
  },
  6: {
    id: 6,
    name: '圣品',
    short: '圣',
    color: '#ff964f',
    bgTint: 'rgba(255, 150, 79, 0.15)',
    border: 'rgba(255, 150, 79, 0.68)',
    mult: 4.3,
    affixCount: 5,
    salvageMult: 64,
    weight: 0.14,
  },
  7: {
    id: 7,
    name: '帝品',
    short: '帝',
    color: '#f56cb3',
    bgTint: 'rgba(245, 108, 179, 0.15)',
    border: 'rgba(245, 108, 179, 0.72)',
    mult: 5.4,
    affixCount: 5,
    salvageMult: 130,
    weight: 0.045,
  },
  8: {
    id: 8,
    name: '鸿蒙',
    short: '蒙',
    color: '#5ef2e6',
    bgTint: 'rgba(94, 242, 230, 0.15)',
    border: 'rgba(94, 242, 230, 0.78)',
    mult: 6.8,
    affixCount: 6,
    salvageMult: 280,
    weight: 0.015,
  },
  9: {
    id: 9,
    name: '混沌',
    short: '混',
    color: '#ff5e8e',
    bgTint: 'rgba(255, 94, 142, 0.16)',
    border: 'rgba(255, 94, 142, 0.82)',
    mult: 8.4,
    affixCount: 7,
    salvageMult: 620,
    weight: 0.0055,
  },
  10: {
    id: 10,
    name: '太初',
    short: '初',
    color: '#ffe875',
    bgTint: 'rgba(255, 232, 117, 0.16)',
    border: 'rgba(255, 232, 117, 0.86)',
    mult: 10.2,
    affixCount: 8,
    salvageMult: 1400,
    weight: 0.002,
  },
  11: {
    id: 11,
    name: '大道',
    short: '道',
    color: '#d4fff8',
    bgTint: 'rgba(212, 255, 248, 0.18)',
    border: 'rgba(212, 255, 248, 0.92)',
    mult: 12.0,
    affixCount: 9,
    salvageMult: 3200,
    weight: 0.0007,
  },
};

export interface GearSetMeta {
  id: GearSetId;
  name: string;
  tag: string;
  color: string;
  bonus2Text: string;
  bonus4Text: string;
  bonus6Text: string;
  mods2: StatModifier[];
  mods4: StatModifier[];
  mods6: StatModifier[];
}

export const GEAR_SET_ORDER: GearSetId[] = [
  'qinglian',
  'jiuxiao',
  'xuanwu',
  'taixu',
  'chiyan',
  'youming',
  'xuanbing',
  'hongmeng',
];

export const GEAR_SETS: Record<GearSetId, GearSetMeta> = {
  qinglian: {
    id: 'qinglian',
    name: '青莲剑宗',
    tag: '青莲',
    color: '#5ed6ac',
    bonus2Text: '连击+12% 攻速+15% 终伤+10%',
    bonus4Text: '会伤+45% · 独立终伤×1.40 · 斩神真伤+1.8%',
    bonus6Text: '连击+15% 攻速+20% · 独立终伤再×1.65 · 额外剑影+15% · 斩神+2.4%',
    mods2: [
      { stat: 'comboChance', kind: 'flat', value: 0.12 },
      { stat: 'atkSpeed', kind: 'pct', value: 0.15 },
      { stat: 'finalDmgPct', kind: 'flat', value: 0.1 },
    ],
    mods4: [{ stat: 'critMult', kind: 'flat', value: 0.45 }],
    mods6: [
      { stat: 'comboChance', kind: 'flat', value: 0.15 },
      { stat: 'atkSpeed', kind: 'pct', value: 0.2 },
    ],
  },
  jiuxiao: {
    id: 'jiuxiao',
    name: '九霄雷殿',
    tag: '九霄',
    color: '#6bb8f0',
    bonus2Text: '破甲+16% 神通+25% 终伤+8%',
    bonus4Text: '会心+12% · 独立神通×1.45 · 返冷+15% · 斩神+2.2%',
    bonus6Text: '破甲+18% 会伤+55% · 独立神通再×1.75 · 返冷+12% · 斩神+2.8%',
    mods2: [
      { stat: 'penetration', kind: 'flat', value: 0.16 },
      { stat: 'skillPowerPct', kind: 'flat', value: 0.25 },
      { stat: 'finalDmgPct', kind: 'flat', value: 0.08 },
    ],
    mods4: [{ stat: 'critChance', kind: 'flat', value: 0.12 }],
    mods6: [
      { stat: 'penetration', kind: 'flat', value: 0.18 },
      { stat: 'critMult', kind: 'flat', value: 0.55 },
    ],
  },
  xuanwu: {
    id: 'xuanwu',
    name: '玄武镇岳',
    tag: '玄武',
    color: '#b684e8',
    bonus2Text: '减伤+14% 闪避+12% 气血+25%',
    bonus4Text: '吸血+8% · 独立气血护体×1.45 · 受击25%转盾 · 反震4%',
    bonus6Text: '减伤+16% 气血+40% · 独立气血护体再×1.75 · 独立终伤×1.35 · 反震+6%',
    mods2: [
      { stat: 'dmgReduce', kind: 'flat', value: 0.14 },
      { stat: 'dodgeChance', kind: 'flat', value: 0.12 },
      { stat: 'maxHp', kind: 'pct', value: 0.25 },
    ],
    mods4: [{ stat: 'lifesteal', kind: 'flat', value: 0.08 }],
    mods6: [
      { stat: 'dmgReduce', kind: 'flat', value: 0.16 },
      { stat: 'maxHp', kind: 'pct', value: 0.4 },
    ],
  },
  taixu: {
    id: 'taixu',
    name: '太虚丹阁',
    tag: '太虚',
    color: '#e5ae4d',
    bonus2Text: '修为+30% 财运+25% 气运+25%',
    bonus4Text: '气运+30% · 独立灵兽×1.50 · 修为灵石增幅+40% · 斩神+1.6%',
    bonus6Text: '气运+45% · 独立灵兽再×1.85 · 独立攻血×1.30 · 修为灵石再+60% · 斩神+2.0%',
    mods2: [
      { stat: 'qiGainPct', kind: 'flat', value: 0.3 },
      { stat: 'stoneGainPct', kind: 'flat', value: 0.25 },
      { stat: 'dropLuck', kind: 'flat', value: 0.25 },
    ],
    mods4: [{ stat: 'dropLuck', kind: 'flat', value: 0.3 }],
    mods6: [{ stat: 'dropLuck', kind: 'flat', value: 0.45 }],
  },
  chiyan: {
    id: 'chiyan',
    name: '赤炎焚天',
    tag: '赤炎',
    color: '#f07452',
    bonus2Text: '会心+10% 会伤+35% 破甲+12%',
    bonus4Text: '终伤+14% · 独立终伤×1.38 · 斩神真伤+2.0%',
    bonus6Text: '会心+16% 会伤+65% · 独立终伤再×1.68 · 斩神真伤+2.6%',
    mods2: [
      { stat: 'critChance', kind: 'flat', value: 0.1 },
      { stat: 'critMult', kind: 'flat', value: 0.35 },
      { stat: 'penetration', kind: 'flat', value: 0.12 },
    ],
    mods4: [{ stat: 'finalDmgPct', kind: 'flat', value: 0.14 }],
    mods6: [
      { stat: 'critChance', kind: 'flat', value: 0.16 },
      { stat: 'critMult', kind: 'flat', value: 0.65 },
    ],
  },
  youming: {
    id: 'youming',
    name: '幽冥血煞',
    tag: '幽冥',
    color: '#e05b8e',
    bonus2Text: '吸血+10% 气血+22% 终伤+10%',
    bonus4Text: '减伤+10% · 独立攻血×1.28 · 斩神真伤+1.8%',
    bonus6Text: '吸血+12% 终伤+20% · 独立攻血再×1.55 · 斩神真伤+2.5%',
    mods2: [
      { stat: 'lifesteal', kind: 'flat', value: 0.1 },
      { stat: 'maxHp', kind: 'pct', value: 0.22 },
      { stat: 'finalDmgPct', kind: 'flat', value: 0.1 },
    ],
    mods4: [{ stat: 'dmgReduce', kind: 'flat', value: 0.1 }],
    mods6: [
      { stat: 'lifesteal', kind: 'flat', value: 0.12 },
      { stat: 'finalDmgPct', kind: 'flat', value: 0.2 },
    ],
  },
  xuanbing: {
    id: 'xuanbing',
    name: '玄冰凌霄',
    tag: '玄冰',
    color: '#68e1e8',
    bonus2Text: '攻速+18% 闪避+12% 连击+10%',
    bonus4Text: '神通+30% · 独立神通×1.40 · 独立终伤×1.18 · 返冷+18%',
    bonus6Text: '闪避+16% 攻速+22% · 独立神通再×1.65 · 独立终伤再×1.35 · 返冷+14%',
    mods2: [
      { stat: 'atkSpeed', kind: 'pct', value: 0.18 },
      { stat: 'dodgeChance', kind: 'flat', value: 0.12 },
      { stat: 'comboChance', kind: 'flat', value: 0.1 },
    ],
    mods4: [{ stat: 'skillPowerPct', kind: 'flat', value: 0.3 }],
    mods6: [
      { stat: 'dodgeChance', kind: 'flat', value: 0.16 },
      { stat: 'atkSpeed', kind: 'pct', value: 0.22 },
    ],
  },
  hongmeng: {
    id: 'hongmeng',
    name: '鸿蒙道源',
    tag: '鸿蒙',
    color: '#ffe07d',
    bonus2Text: '攻击+18% 气血+18% 护体+18% 气运+20%',
    bonus4Text: '终伤+12% · 独立攻血×1.26 · 灵兽神通×1.24 · 修为灵石+30%',
    bonus6Text: '终伤+18% 气运+35% · 独立攻血再×1.48 · 灵兽神通再×1.45 · 修为灵石再+45% · 斩神+2.0%',
    mods2: [
      { stat: 'atk', kind: 'pct', value: 0.18 },
      { stat: 'maxHp', kind: 'pct', value: 0.18 },
      { stat: 'def', kind: 'pct', value: 0.18 },
      { stat: 'dropLuck', kind: 'flat', value: 0.2 },
    ],
    mods4: [{ stat: 'finalDmgPct', kind: 'flat', value: 0.12 }],
    mods6: [
      { stat: 'finalDmgPct', kind: 'flat', value: 0.18 },
      { stat: 'dropLuck', kind: 'flat', value: 0.35 },
    ],
  },
};

export interface SlotMeta {
  slot: EquipSlot;
  name: string;
  short: string;
  primaryStat: StatKey;
  enhanceStatLabel: string;
  baseScale: number;
  prefixes: string[];
  nouns: string[];
}

export const SLOT_ORDER: EquipSlot[] = [
  'weapon',
  'armor',
  'seal',
  'jade',
  'boots',
  'artifact',
];

export const SLOTS: Record<EquipSlot, SlotMeta> = {
  weapon: {
    slot: 'weapon',
    name: '飞剑',
    short: '剑',
    primaryStat: 'atk',
    enhanceStatLabel: '攻击',
    baseScale: 8,
    prefixes: [
      '青冥', '霜华', '太阿', '紫霄', '赤虹', '玄霜', '流光', '诛仙', '青莲', '惊鸿',
      '斩龙', '承影', '干将', '含光', '赤霄', '沧澜', '焚天', '破军', '星陨', '问天',
    ],
    nouns: ['长剑', '飞剑', '灵刃', '古剑', '剑匣', '寒锋', '道剑', '仙锋', '神剑', '剑魄', '重剑', '霜刃'],
  },
  armor: {
    slot: 'armor',
    name: '法袍',
    short: '袍',
    primaryStat: 'maxHp',
    enhanceStatLabel: '气血',
    baseScale: 48,
    prefixes: [
      '云纹', '玄墨', '青丝', '天蚕', '星纱', '沧溟', '太虚', '九华', '素雪', '金缕',
      '紫霞', '霓裳', '玄冥', '赤凰', '冰蚕', '流云', '龙鳞', '八卦', '碧霄', '太清',
    ],
    nouns: ['道袍', '法衣', '鹤氅', '仙裳', '灵甲', '云衣', '羽衣', '战袍', '神铠', '玄衫', '道衣', '霞帔'],
  },
  seal: {
    slot: 'seal',
    name: '法印',
    short: '印',
    primaryStat: 'def',
    enhanceStatLabel: '护体',
    baseScale: 6.5,
    prefixes: [
      '镇岳', '八卦', '灵龟', '玄武', '护心', '乾坤', '青铜', '赤铜', '不动', '金刚',
      '山河', '镇海', '昊天', '玄黄', '伏魔', '昆仑', '盘古', '天罡', '镇魂', '九鼎',
    ],
    nouns: ['法印', '护心镜', '宝镜', '灵盾', '番天印', '道徽', '镇魂碑', '天印', '玄鉴', '玉玺', '金印', '阵盘'],
  },
  jade: {
    slot: 'jade',
    name: '灵玉',
    short: '玉',
    primaryStat: 'atk',
    enhanceStatLabel: '攻击',
    baseScale: 5.2,
    prefixes: [
      '温润', '冰心', '墨翠', '凝神', '碧落', '瑶池', '太清', '灵犀', '九窍', '苍穹',
      '寒髓', '赤炎', '星辰', '紫薇', '清虚', '天机', '青龙', '白虎', '朱雀', '玄冰',
    ],
    nouns: ['玉佩', '灵珏', '玉符', '道坠', '魂玉', '玉环', '玉简', '心珏', '神璧', '玉髓', '道珠', '灵圭'],
  },
  boots: {
    slot: 'boots',
    name: '灵履',
    short: '履',
    primaryStat: 'def',
    enhanceStatLabel: '护体',
    baseScale: 4.8,
    prefixes: [
      '御风', '踏云', '缩地', '惊雷', '青冥', '逐月', '流云', '凌波', '轻鸿', '逍遥',
      '踏星', '追电', '步虚', '乘风', '登霄', '幻影', '疾风', '鹤影', '游龙', '御虚',
    ],
    nouns: ['云履', '仙靴', '道履', '风靴', '灵履', '星靴', '神靴', '流履', '步靴', '飞履', '轻靴', '霞履'],
  },
  artifact: {
    slot: 'artifact',
    name: '法宝',
    short: '宝',
    primaryStat: 'maxHp',
    enhanceStatLabel: '气血',
    baseScale: 38,
    prefixes: [
      '聚灵', '太极', '紫金', '混元', '山河', '东皇', '青灯', '玄黄', '玲珑', '九幽',
      '乾坤', '造化', '阴阳', '星河', '混沌', '落宝', '紫微', '万寿', '定海', '天机',
    ],
    nouns: ['葫芦', '丹鼎', '宝塔', '浮尘', '玉笛', '星盘', '神钟', '仙幡', '宝莲', '道图', '神灯', '乾坤袋'],
  },
};

export const STAT_LABELS: Record<StatKey, string> = {
  maxHp: '气血',
  atk: '攻击',
  def: '护体',
  critChance: '会心率',
  critMult: '会心伤害',
  atkSpeed: '攻速',
  lifesteal: '气血吸取',
  penetration: '破甲穿透',
  comboChance: '飞剑连击',
  dodgeChance: '身法闪避',
  dmgReduce: '御伤减免',
  qiGainPct: '悟性修为',
  stoneGainPct: '灵石财运',
  dropLuck: '气运掉宝',
  skillPowerPct: '神通威力',
  petPowerPct: '灵兽威力',
  finalDmgPct: '最终伤害',
};

export const MAX_EQUIPPED_SKILLS = 4;

/** 主动神通出战槽：基础 4 槽 + 星图 4 颗基石(每颗+1) → 最高 8 槽 */
export function getMaxEquippedSkills(talentBonus = 0): number {
  return Math.min(8, 4 + Math.max(0, talentBonus));
}

/** 本命灵兽同屏出战位：基础 1 只 + 星图 4 颗基石(每颗+1) → 最高 5 只同战 */
export function getMaxActivePets(talentBonus = 0): number {
  return Math.min(5, 1 + Math.max(0, talentBonus));
}

/** 无限养成统一上限（10 亿级，功能上彻底无尽） */
export const INFINITE_UPGRADE_CAP = 1_000_000_000;

/** 真正无限的分段温和指数费用曲线（基于 Decimal，永不溢出 Infinity） */
function softExpScaleBig(level: number, rate: number, pivot = 14): Decimal {
  const lv = Math.max(0, Math.floor(level));
  if (lv <= pivot) return Decimal.pow(rate, lv);
  const extra = lv - pivot;
  const s1 = Math.min(extra, Math.max(0, 500 - pivot));
  const s2 = Math.min(Math.max(0, lv - 500), 2500);
  const s3 = Math.max(0, lv - 3000);
  const poly = 1 + 0.02 * Math.min(extra, 500);
  return Decimal.pow(rate, pivot)
    .mul(Decimal.pow(1.062, s1))
    .mul(Decimal.pow(1.028, s2))
    .mul(Decimal.pow(1.0115, s3))
    .mul(poly);
}

export const ACTIVE_SKILL_ORDER: ActiveSkillId[] = [
  'sword_slash',
  'sky_thunder',
  'lotus_guard',
  'flame_ring',
  'myriad_swords',
  'blood_blade',
  'frost_bind',
  'star_fall',
  'void_cleave',
  'nether_flames',
  'dao_aegis',
  'heaven_tribulation',
  'beast_roar',
  'primordial_slash',
];

export const PASSIVE_SKILL_ORDER: PassiveSkillId[] = [
  'spirit_focus',
  'pass_fortune_vein',
  'iron_body',
  'pass_aegis_wall',
  'pass_blade_edge',
  'pass_swift_wind',
  'pass_keen_eye',
  'pass_armor_pierce',
  'pass_zen_cd',
  'pass_lucky_star',
  'pass_final_dao',
  'tower_pass_fox',
  'tower_pass_flame',
  'tower_pass_sword',
  'tower_pass_soul',
  'tower_pass_thunder',
  'tower_pass_star',
  'tower_pass_dao',
  'hunt_pass_slayer',
  'hunt_pass_devour',
];

export const SKILL_ORDER: SkillId[] = [
  ...ACTIVE_SKILL_ORDER,
  ...PASSIVE_SKILL_ORDER,
];

export const SKILLS: Record<SkillId, SkillDefinition> = {
  sword_slash: {
    id: 'sword_slash',
    name: '青莲剑诀',
    tag: '溅射',
    kind: 'active',
    cooldown: 4.8,
    unlockLevel: 1,
    baseCost: 50,
    costGrowth: 1.62,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `主目标 ${Math.round(165 + lv * 18)}% 伤，溅射2体 55%，会心+12%`,
  },
  sky_thunder: {
    id: 'sky_thunder',
    name: '九霄引雷',
    tag: '破防',
    kind: 'active',
    cooldown: 8.0,
    unlockLevel: 4,
    baseCost: 110,
    costGrowth: 1.65,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `连锁3体 ${Math.round(180 + lv * 22)}% 伤，附5秒+30%易伤`,
  },
  lotus_guard: {
    id: 'lotus_guard',
    name: '太虚吐纳',
    tag: '护盾',
    kind: 'active',
    cooldown: 11.0,
    unlockLevel: 8,
    baseCost: 150,
    costGrowth: 1.64,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `回血 ${Math.round(15 + lv * 1.4)}% + 护盾 ${Math.round(18 + lv * 1.6)}%`,
  },
  flame_ring: {
    id: 'flame_ring',
    name: '红莲业火',
    tag: '灼烧',
    kind: 'active',
    cooldown: 6.5,
    unlockLevel: 12,
    baseCost: 220,
    costGrowth: 1.65,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场灼烧 ${Math.round(145 + lv * 18)}% 伤，短冷却群清`,
  },
  myriad_swords: {
    id: 'myriad_swords',
    name: '万剑归宗',
    tag: '剑雨',
    kind: 'active',
    cooldown: 13.5,
    unlockLevel: 18,
    baseCost: 300,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场剑雨 ${Math.round(235 + lv * 28)}% 伤，会心+10%`,
  },
  blood_blade: {
    id: 'blood_blade',
    name: '嗜血魔剑',
    tag: '吸血',
    kind: 'active',
    cooldown: 9.0,
    unlockLevel: 24,
    baseCost: 380,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `单体 ${Math.round(310 + lv * 36)}% 伤，45% 伤害化为气血`,
  },
  frost_bind: {
    id: 'frost_bind',
    name: '玄冰镇狱',
    tag: '控场',
    kind: 'active',
    cooldown: 11.5,
    unlockLevel: 35,
    baseCost: 520,
    costGrowth: 1.7,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场 ${Math.round(170 + lv * 22)}% 伤，冰封延迟敌攻 1.8s`,
  },
  star_fall: {
    id: 'star_fall',
    name: '太虚星陨',
    tag: '破甲',
    kind: 'active',
    cooldown: 15.0,
    unlockLevel: 50,
    baseCost: 850,
    costGrowth: 1.72,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `无视50%防御，全场星陨 ${Math.round(320 + lv * 38)}% 伤`,
  },
  void_cleave: {
    id: 'void_cleave',
    name: '裂空斩仙剑',
    tag: '斩仙',
    kind: 'active',
    cooldown: 5.5,
    unlockLevel: 1,
    unlockSwordStage: 1,
    baseCost: 960,
    costGrowth: 1.66,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `极速单体 ${Math.round((5.8 + lv * 0.48) * 100)}% 伤，无视35%防御，会心+18%`,
  },
  nether_flames: {
    id: 'nether_flames',
    name: '九幽冥火阵',
    tag: '冥火',
    kind: 'active',
    cooldown: 9.5,
    unlockLevel: 1,
    unlockSwordStage: 2,
    baseCost: 1450,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场冥火 ${Math.round((4.0 + lv * 0.38) * 100)}% 伤，附6s易伤并吸血20%`,
  },
  dao_aegis: {
    id: 'dao_aegis',
    name: '太清护道剑阵',
    tag: '护道',
    kind: 'active',
    cooldown: 12.0,
    unlockLevel: 1,
    unlockSwordStage: 3,
    baseCost: 2100,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `回血25%+护盾32%，反击全场 ${Math.round((3.6 + lv * 0.34) * 100)}% 伤`,
  },
  heaven_tribulation: {
    id: 'heaven_tribulation',
    name: '天劫紫霄神雷',
    tag: '天劫',
    kind: 'active',
    cooldown: 11.0,
    unlockLevel: 1,
    unlockSwordStage: 4,
    baseCost: 2900,
    costGrowth: 1.7,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场天劫 ${Math.round((5.5 + lv * 0.46) * 100)}% 伤，无视60%防御并冰封1.2s`,
  },
  beast_roar: {
    id: 'beast_roar',
    name: '万兽共鸣天啸',
    tag: '兽啸',
    kind: 'active',
    cooldown: 10.0,
    unlockLevel: 1,
    unlockSwordStage: 5,
    baseCost: 3900,
    costGrowth: 1.7,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场 ${Math.round((4.8 + lv * 0.44) * 100)}%×灵兽威力伤害，并立即重置灵兽攻冷`,
  },
  primordial_slash: {
    id: 'primordial_slash',
    name: '鸿蒙开天一剑',
    tag: '开天',
    kind: 'active',
    cooldown: 16.0,
    unlockLevel: 1,
    unlockSwordStage: 6,
    baseCost: 5600,
    costGrowth: 1.72,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `全场开天 ${Math.round((7.8 + lv * 0.65) * 100)}% 伤，无视75%防御，会心+25%`,
  },
  spirit_focus: {
    id: 'spirit_focus',
    name: '聚灵心法',
    tag: '修为',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    baseCost: 85,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `悟性修为 +${lv * 8}%`,
  },
  pass_fortune_vein: {
    id: 'pass_fortune_vein',
    name: '点石聚财诀',
    tag: '财运',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 10,
    baseCost: 140,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `灵石财运 +${lv * 8}%`,
  },
  iron_body: {
    id: 'iron_body',
    name: '金刚锻体',
    tag: '气血',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 15,
    baseCost: 220,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `最大气血 +${lv * 7}%`,
  },
  pass_aegis_wall: {
    id: 'pass_aegis_wall',
    name: '玄岳护身功',
    tag: '护体',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 35,
    baseCost: 340,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `护体防御 +${lv * 8}% · 御伤减免 +${(lv * 0.7).toFixed(1)}%`,
  },
  pass_blade_edge: {
    id: 'pass_blade_edge',
    name: '养剑淬锋诀',
    tag: '攻击',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 60,
    baseCost: 480,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `基础攻击 +${lv * 6}%`,
  },
  pass_swift_wind: {
    id: 'pass_swift_wind',
    name: '御风疾影诀',
    tag: '攻速',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 90,
    baseCost: 660,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `攻击速度 +${(lv * 2.8).toFixed(1)}%`,
  },
  pass_keen_eye: {
    id: 'pass_keen_eye',
    name: '明心破妄瞳',
    tag: '会心',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 150,
    baseCost: 920,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `会心率 +${(lv * 1.1).toFixed(1)}%`,
  },
  pass_armor_pierce: {
    id: 'pass_armor_pierce',
    name: '碎甲穿云诀',
    tag: '破甲',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 240,
    baseCost: 1300,
    costGrowth: 1.69,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `破甲穿透 +${(lv * 1.6).toFixed(1)}%`,
  },
  pass_zen_cd: {
    id: 'pass_zen_cd',
    name: '太清息脉诀',
    tag: '冷却',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 400,
    baseCost: 1850,
    costGrowth: 1.7,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `冷却缩减 -${(lv * 0.9).toFixed(1)}%`,
  },
  pass_lucky_star: {
    id: 'pass_lucky_star',
    name: '紫微纳福经',
    tag: '气运',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 650,
    baseCost: 2600,
    costGrowth: 1.71,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `气运掉宝 +${lv * 5}%`,
  },
  pass_final_dao: {
    id: 'pass_final_dao',
    name: '太初终道诀',
    tag: '终伤',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1200,
    baseCost: 3900,
    costGrowth: 1.72,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `最终伤害 +${(lv * 1.5).toFixed(1)}%`,
  },
  tower_pass_fox: {
    id: 'tower_pass_fox',
    name: '青丘幻影诀',
    tag: '身法',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 1,
    baseCost: 420,
    costGrowth: 1.66,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `身法闪避 +${(lv * 1.4).toFixed(1)}%`,
  },
  tower_pass_flame: {
    id: 'tower_pass_flame',
    name: '焚天烈阳功',
    tag: '爆伤',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 3,
    baseCost: 780,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `会心伤害 +${lv * 7}%`,
  },
  tower_pass_sword: {
    id: 'tower_pass_sword',
    name: '诛仙剑心经',
    tag: '连击',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 4,
    baseCost: 1100,
    costGrowth: 1.68,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `飞剑连击 +${(lv * 1.5).toFixed(1)}%`,
  },
  tower_pass_soul: {
    id: 'tower_pass_soul',
    name: '九幽噬魂诀',
    tag: '吸血',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 6,
    baseCost: 1600,
    costGrowth: 1.7,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `气血吸取 +${(lv * 0.9).toFixed(1)}%`,
  },
  tower_pass_thunder: {
    id: 'tower_pass_thunder',
    name: '九霄御雷法',
    tag: '神通',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 8,
    baseCost: 2200,
    costGrowth: 1.7,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `神通威力 +${lv * 7}%`,
  },
  tower_pass_star: {
    id: 'tower_pass_star',
    name: '太虚星河录',
    tag: '灵兽',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 10,
    baseCost: 3000,
    costGrowth: 1.72,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `灵兽威力 +${lv * 8}%`,
  },
  tower_pass_dao: {
    id: 'tower_pass_dao',
    name: '鸿蒙大道诀',
    tag: '大道',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockTowerStage: 12,
    baseCost: 4500,
    costGrowth: 1.74,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `最终伤害 +${(lv * 1.8).toFixed(1)}% · 悟性修为 +${lv * 4}%`,
  },
  hunt_pass_slayer: {
    id: 'hunt_pass_slayer',
    name: '猎妖战意诀',
    tag: '战意',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockHuntStage: 1,
    baseCost: 920,
    costGrowth: 1.67,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `基础攻击 +${lv * 7}% · 会心伤害 +${lv * 5}%`,
  },
  hunt_pass_devour: {
    id: 'hunt_pass_devour',
    name: '洪荒吞天功',
    tag: '吞天',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    unlockHuntStage: 4,
    baseCost: 2600,
    costGrowth: 1.71,
    maxLevel: INFINITE_UPGRADE_CAP,
    description: (lv) => `气血吸取 +${(lv * 0.8).toFixed(1)}% · 气运掉宝 +${lv * 4}%`,
  },
};

export function isSkillUnlocked(save: SaveData, skillId: SkillId): boolean {
  const def = SKILLS[skillId];
  if ((save.skills[skillId] ?? 0) > 0) return true;
  if (save.playerLevel < def.unlockLevel) return false;
  if (def.unlockTowerStage && (save.towerCleared ?? 0) < def.unlockTowerStage) return false;
  if (def.unlockSwordStage && (save.swordCleared ?? 0) < def.unlockSwordStage) return false;
  if (def.unlockHuntStage && (save.huntCleared ?? 0) < def.unlockHuntStage) return false;
  return true;
}

export function getSkillUnlockText(skillId: SkillId): string {
  const def = SKILLS[skillId];
  if (def.unlockTowerStage) return `镇妖${def.unlockTowerStage}重`;
  if (def.unlockSwordStage) return `剑碑${def.unlockSwordStage}碑`;
  if (def.unlockHuntStage) return `猎场${def.unlockHuntStage}阶`;
  return `Lv.${def.unlockLevel}`;
}

export interface ElementRootMeta {
  id: ElementRootId;
  name: string;
  glyph: string;
  color: string;
  summary: (lv: number) => string;
}

export const ELEMENT_ROOT_ORDER: ElementRootId[] = ['metal', 'wood', 'water', 'fire', 'earth'];

export interface ElementSynergyMeta {
  main: ElementRootId;
  sub: ElementRootId;
  pairLabel: string;
  name: string;
  color: string;
  /** 根据相生重数 min(主脉, 辅脉) 计算精准实战参数（100% 与战斗公式同源） */
  getParams: (synergyLv: number) => {
    primaryVal: number;
    secondaryVal: number;
    desc: string;
  };
}

export const ELEMENT_SYNERGY_MAP: Record<ElementRootId, ElementSynergyMeta> = {
  metal: {
    main: 'metal',
    sub: 'water',
    pairLabel: '金生水',
    name: '断流剑阵',
    color: '#6ad8f5',
    getParams: (lv) => {
      const s = Math.max(0, lv);
      const cdCut = Number((0.25 + Math.min(0.75, Math.pow(s, 0.65) * 0.045)).toFixed(2));
      const waveMult = Number((0.65 + Math.min(0.85, Math.pow(s, 0.58) * 0.055)).toFixed(2));
      return {
        primaryVal: cdCut,
        secondaryVal: waveMult,
        desc: `连击/剑影触发：缩减全神通冷却 ${cdCut}s 并追加 ${Math.round(waveMult * 100)}% 攻水剑气`,
      };
    },
  },
  water: {
    main: 'water',
    sub: 'wood',
    pairLabel: '水生木',
    name: '灵泉润生',
    color: '#63e3a6',
    getParams: (lv) => {
      const s = Math.max(0, lv);
      const healPct = Number((0.05 + Math.min(0.08, Math.pow(s, 0.55) * 0.005)).toFixed(3));
      const petAmp = Number((0.55 + Math.min(0.95, Math.pow(s, 0.58) * 0.06)).toFixed(2));
      return {
        primaryVal: healPct,
        secondaryVal: petAmp,
        desc: `闪避或放神通触发：回血 ${(healPct * 100).toFixed(1)}% 并使灵兽下次攻击增伤 +${Math.round(petAmp * 100)}%`,
      };
    },
  },
  wood: {
    main: 'wood',
    sub: 'fire',
    pairLabel: '木生火',
    name: '燃木焚天',
    color: '#ff8a5c',
    getParams: (lv) => {
      const s = Math.max(0, lv);
      const burstMult = Number((0.95 + Math.min(1.55, Math.pow(s, 0.58) * 0.095)).toFixed(2));
      const targets = s >= 40 ? 3 : 2;
      return {
        primaryVal: burstMult,
        secondaryVal: targets,
        desc: `灵兽挂「灼魂印」，人物命中引爆造成 ${targets} 体 ${Math.round(burstMult * 100)}% 攻范围火伤`,
      };
    },
  },
  fire: {
    main: 'fire',
    sub: 'earth',
    pairLabel: '火生土',
    name: '熔岩铸甲',
    color: '#f5b85d',
    getParams: (lv) => {
      const s = Math.max(0, lv);
      const shieldPct = Number((0.06 + Math.min(0.11, Math.pow(s, 0.55) * 0.007)).toFixed(3));
      const dmgBonus = Number((0.14 + Math.min(0.3, Math.pow(s, 0.55) * 0.02)).toFixed(2));
      return {
        primaryVal: shieldPct,
        secondaryVal: dmgBonus,
        desc: `会心凝聚 ${(shieldPct * 100).toFixed(1)}% 气血熔岩护盾（0.6s冷），持盾时全伤害 +${Math.round(dmgBonus * 100)}%`,
      };
    },
  },
  earth: {
    main: 'earth',
    sub: 'metal',
    pairLabel: '土生金',
    name: '山岳淬锋',
    color: '#f2d06b',
    getParams: (lv) => {
      const s = Math.max(0, lv);
      const atkMult = Number((1.1 + Math.min(1.7, Math.pow(s, 0.58) * 0.105)).toFixed(2));
      const hpRatio = Number((0.025 + Math.min(0.035, Math.pow(s, 0.52) * 0.0022)).toFixed(3));
      return {
        primaryVal: atkMult,
        secondaryVal: hpRatio,
        desc: `受击或闪避回敬必中破甲80%金锋反斩：${Math.round(atkMult * 100)}% 攻 + ${(hpRatio * 100).toFixed(1)}% 气血`,
      };
    },
  },
};

export const ELEMENT_ROOTS: Record<ElementRootId, ElementRootMeta> = {
  metal: {
    id: 'metal',
    name: '庚金灵根',
    glyph: '金',
    color: '#e5be67',
    summary: (lv) => `基础攻击 +${lv * 5}% · 破甲穿透 +${(lv * 1.4).toFixed(1)}%`,
  },
  wood: {
    id: 'wood',
    name: '青木灵根',
    glyph: '木',
    color: '#5ec28f',
    summary: (lv) => `最大气血 +${lv * 6}% · 灵兽威力 +${lv * 6}%`,
  },
  water: {
    id: 'water',
    name: '玄水灵根',
    glyph: '水',
    color: '#5ca9e6',
    summary: (lv) => `冷却缩减 -${(lv * 1.2).toFixed(1)}% · 悟性修为 +${lv * 5}%`,
  },
  fire: {
    id: 'fire',
    name: '离火灵根',
    glyph: '火',
    color: '#eb7863',
    summary: (lv) => `神通威力 +${lv * 6}% · 会心伤害 +${lv * 5}%`,
  },
  earth: {
    id: 'earth',
    name: '厚土灵根',
    glyph: '土',
    color: '#c49d72',
    summary: (lv) => `护体防御 +${lv * 7}% · 御伤减免 +${(lv * 1.1).toFixed(1)}%`,
  },
};

export function getRootUpgradeCost(currentLevel: number): Decimal {
  return decRound(D(75).mul(softExpScaleBig(currentLevel, 1.45, 14)));
}

export interface PetMeta {
  id: PetId;
  name: string;
  tag: string;
  color: string;
  spriteKey: string;
  flipHorizontal?: boolean;
  unlockTowerStage?: number; // 需通关镇妖塔第 N 重
  unlockHuntStage?: number; // 需通关洪荒猎场第 N 阶
  unlockCost: number;
  upgradeBaseCost: number;
  attackInterval: number;
  aoeTargets: number;
  attackMult: (lv: number) => number;
  passiveText: (lv: number) => string;
  skillLabel: string;
}

export const PET_ORDER: PetId[] = [
  'crane',
  'fox',
  'turtle',
  'dragon',
  'ice_phoenix',
  'white_tiger',
  'qilin',
  'phoenix',
  'chaos_beast',
  'roc',
];

export const PETS: Record<PetId, PetMeta> = {
  crane: {
    id: 'crane',
    name: '青羽灵鹤',
    tag: '御风',
    color: '#67d9b8',
    spriteKey: 'pet_crane',
    unlockCost: 180,
    upgradeBaseCost: 130,
    attackInterval: 3.0,
    aoeTargets: 2,
    attackMult: (lv) => 0.65 + lv * 0.13,
    passiveText: (lv) => `攻速+${lv * 3}% · 修为+${lv * 6}%`,
    skillLabel: '风羽双刃',
  },
  fox: {
    id: 'fox',
    name: '赤炎玄狐',
    tag: '狐火',
    color: '#f08665',
    spriteKey: 'pet_fox',
    unlockCost: 560,
    upgradeBaseCost: 260,
    attackInterval: 2.7,
    aoeTargets: 1,
    attackMult: (lv) => 0.95 + lv * 0.18,
    passiveText: (lv) => `会心+${(lv * 1.4).toFixed(1)}% · 连击+${(lv * 1.5).toFixed(1)}%`,
    skillLabel: '九尾灵火',
  },
  turtle: {
    id: 'turtle',
    name: '玄甲灵龟',
    tag: '回春',
    color: '#6bb8f0',
    spriteKey: 'pet_turtle',
    unlockCost: 1200,
    upgradeBaseCost: 420,
    attackInterval: 3.5,
    aoeTargets: 3,
    attackMult: (lv) => 0.55 + lv * 0.11,
    passiveText: (lv) => `护体+${lv * 7}% · 减伤+${(lv * 1.3).toFixed(1)}%`,
    skillLabel: '玄水震荡',
  },
  dragon: {
    id: 'dragon',
    name: '太虚应龙',
    tag: '龙息',
    color: '#f2c15a',
    spriteKey: 'pet_dragon',
    unlockTowerStage: 2,
    unlockCost: 2800,
    upgradeBaseCost: 750,
    attackInterval: 2.9,
    aoeTargets: 4,
    attackMult: (lv) => 0.9 + lv * 0.18,
    passiveText: (lv) => `破甲+${(lv * 2.0).toFixed(1)}% · 气运+${lv * 5}% · 财运+${lv * 6}%`,
    skillLabel: '星穹龙息',
  },
  white_tiger: {
    id: 'white_tiger',
    name: '庚金白虎',
    tag: '煞爪',
    color: '#9ee8ff',
    spriteKey: 'monster_white_tiger',
    flipHorizontal: true,
    unlockTowerStage: 5,
    unlockCost: 5200,
    upgradeBaseCost: 1200,
    attackInterval: 2.5,
    aoeTargets: 3,
    attackMult: (lv) => 1.15 + lv * 0.22,
    passiveText: (lv) => `攻击+${lv * 5}% · 会心+${(lv * 1.6).toFixed(1)}% · 破甲+${(lv * 2.2).toFixed(1)}%`,
    skillLabel: '庚金煞爪',
  },
  qilin: {
    id: 'qilin',
    name: '碧玉麒麟',
    tag: '祥瑞',
    color: '#6ef2c4',
    spriteKey: 'monster_qilin',
    flipHorizontal: true,
    unlockTowerStage: 7,
    unlockCost: 8600,
    upgradeBaseCost: 1800,
    attackInterval: 2.8,
    aoeTargets: 4,
    attackMult: (lv) => 1.05 + lv * 0.21,
    passiveText: (lv) => `气血+${lv * 6}% · 财运+${lv * 7}% · 气运+${lv * 6}%`,
    skillLabel: '祥瑞神光',
  },
  phoenix: {
    id: 'phoenix',
    name: '九阳赤凰',
    tag: '业火',
    color: '#ff8a5c',
    spriteKey: 'monster_phoenix',
    flipHorizontal: true,
    unlockTowerStage: 9,
    unlockCost: 14000,
    upgradeBaseCost: 2600,
    attackInterval: 2.6,
    aoeTargets: 4,
    attackMult: (lv) => 1.25 + lv * 0.25,
    passiveText: (lv) => `神通+${lv * 7}% · 会伤+${lv * 7}% · 吸血+${(lv * 0.8).toFixed(1)}%`,
    skillLabel: '涅槃业火',
  },
  roc: {
    id: 'roc',
    name: '扶摇金鹏',
    tag: '斩空',
    color: '#ffe072',
    spriteKey: 'monster_golden_roc',
    flipHorizontal: true,
    unlockTowerStage: 11,
    unlockCost: 22000,
    upgradeBaseCost: 3800,
    attackInterval: 2.2,
    aoeTargets: 4,
    attackMult: (lv) => 1.4 + lv * 0.28,
    passiveText: (lv) => `攻速+${lv * 4}% · 连击+${(lv * 2.0).toFixed(1)}% · 破甲+${(lv * 2.5).toFixed(1)}%`,
    skillLabel: '扶摇斩空',
  },
  ice_phoenix: {
    id: 'ice_phoenix',
    name: '玄冥冰凤',
    tag: '极冰',
    color: '#7ceeff',
    spriteKey: 'monster_ice_phoenix',
    flipHorizontal: true,
    unlockHuntStage: 2,
    unlockCost: 4200,
    upgradeBaseCost: 980,
    attackInterval: 2.6,
    aoeTargets: 4,
    attackMult: (lv) => 1.08 + lv * 0.2,
    passiveText: (lv) => `冷却-${(lv * 0.8).toFixed(1)}% · 闪避+${(lv * 1.4).toFixed(1)}% · 神通+${lv * 6}%`,
    skillLabel: '极冰凤鸣',
  },
  chaos_beast: {
    id: 'chaos_beast',
    name: '混沌饕餮',
    tag: '吞天',
    color: '#ff9668',
    spriteKey: 'monster_chaos_beast',
    flipHorizontal: true,
    unlockHuntStage: 5,
    unlockCost: 16500,
    upgradeBaseCost: 2900,
    attackInterval: 2.4,
    aoeTargets: 4,
    attackMult: (lv) => 1.32 + lv * 0.26,
    passiveText: (lv) => `攻击+${lv * 6}% · 吸血+${(lv * 1.0).toFixed(1)}% · 会伤+${lv * 8}%`,
    skillLabel: '吞天噬灵',
  },
};

export function isPetUnlocked(save: SaveData, petId: PetId): boolean {
  const meta = PETS[petId];
  if ((save.pets[petId] ?? 0) > 0) return true;
  if (meta.unlockTowerStage && (save.towerCleared ?? 0) < meta.unlockTowerStage) return false;
  if (meta.unlockHuntStage && (save.huntCleared ?? 0) < meta.unlockHuntStage) return false;
  return true;
}

export function getPetUnlockText(petId: PetId): string {
  const meta = PETS[petId];
  if (meta.unlockTowerStage) return `镇妖${meta.unlockTowerStage}重`;
  if (meta.unlockHuntStage) return `猎场${meta.unlockHuntStage}阶`;
  return '初始可唤';
}

export function getPetUpgradeCost(petId: PetId, level: number): Decimal {
  const meta = PETS[petId];
  if (level <= 0) return D(meta.unlockCost);
  return decRound(D(meta.upgradeBaseCost).mul(softExpScaleBig(level - 1, 1.56, 12)));
}

export interface PillMeta {
  id: PillId;
  name: string;
  tag: string;
  color: string;
  unlockLevel?: number;
  unlockHerbStage?: number; // 需通关灵药秘境第 N 关解锁丹方
  herbBaseCost: Decimal;
  stoneBaseCost: Decimal;
  maxCount: number;
  effectText: (count: number) => string;
}

export const PILL_ORDER: PillId[] = [
  'peiyuan',
  'juqi',
  'xisui',
  'wudao',
  'jiuzhuan',
  'hunyuan',
  'zixiao',
  'niepan',
  'taixu_pill',
  'hongmeng_pill',
  'taichu_dan',
  'dadao_dan',
  'hundun_yan',
  'wanjie_dan',
];

const HERB_TRIAL_FLOORS = [100, 260, 520, 920, 1500, 2300, 3400, 4900, 6900, 9500] as const;

export const PILLS: Record<PillId, PillMeta> = {
  peiyuan: {
    id: 'peiyuan',
    name: '培元固本丹',
    tag: '初始丹方',
    color: '#5ec28f',
    herbBaseCost: D(10),
    stoneBaseCost: D(120),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `气血+${n * 60}(+${n * 2}%) · 护体+${n * 7}`,
  },
  juqi: {
    id: 'juqi',
    name: '聚气剑意丹',
    tag: '初始丹方',
    color: '#e5ae4d',
    herbBaseCost: D(16),
    stoneBaseCost: D(180),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `攻击+${n * 9}(+${n * 2}%) · 破甲+${(n * 1.0).toFixed(1)}%`,
  },
  xisui: {
    id: 'xisui',
    name: '易筋洗髓丹',
    tag: 'Lv.30',
    color: '#b684e8',
    unlockLevel: 30,
    herbBaseCost: D(25),
    stoneBaseCost: D(260),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `会心+${(n * 0.8).toFixed(1)}% · 连击+${(n * 0.9).toFixed(1)}% · 闪避+${(n * 0.7).toFixed(1)}%`,
  },
  wudao: {
    id: 'wudao',
    name: '太清悟道丹',
    tag: 'Lv.60',
    color: '#5ca9e6',
    unlockLevel: 60,
    herbBaseCost: D(40),
    stoneBaseCost: D(380),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `修为+${n * 4}% · 财运+${n * 4}% · 气运+${(n * 2.5).toFixed(1)}%`,
  },
  jiuzhuan: {
    id: 'jiuzhuan',
    name: '九转神通丹',
    tag: '药境1阶',
    color: '#ff8a5c',
    unlockHerbStage: 1,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[0]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[0], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `神通+${n * 5}% · 会伤+${n * 5}% · 破甲+${(n * 0.8).toFixed(1)}%`,
  },
  hunyuan: {
    id: 'hunyuan',
    name: '混元御兽丹',
    tag: '药境2阶',
    color: '#68f0cf',
    unlockHerbStage: 2,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[1]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[1], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `灵兽+${n * 6}% · 攻击+${n * 2}% · 气血+${n * 3}%`,
  },
  zixiao: {
    id: 'zixiao',
    name: '紫霄天雷丹',
    tag: '药境3阶',
    color: '#a892ff',
    unlockHerbStage: 3,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[2]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[2], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `冷却-${(n * 0.5).toFixed(1)}% · 会伤+${n * 6}% · 破甲+${(n * 1.0).toFixed(1)}%`,
  },
  niepan: {
    id: 'niepan',
    name: '不死涅槃丹',
    tag: '药境4阶',
    color: '#ff7092',
    unlockHerbStage: 4,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[3]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[3], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `吸血+${(n * 0.5).toFixed(1)}% · 减伤+${(n * 0.6).toFixed(1)}% · 气血+${n * 4}%`,
  },
  taixu_pill: {
    id: 'taixu_pill',
    name: '太虚凝神丹',
    tag: '药境5阶',
    color: '#ffe072',
    unlockHerbStage: 5,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[4]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[4], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `攻击+${n * 4}% · 连击+${(n * 0.8).toFixed(1)}% · 攻速+${(n * 1.5).toFixed(1)}%`,
  },
  hongmeng_pill: {
    id: 'hongmeng_pill',
    name: '鸿蒙造化丹',
    tag: '药境6阶',
    color: '#8cfff4',
    unlockHerbStage: 6,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[5]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[5], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) => `气运+${n * 3}% · 计入丹道修行池`,
  },
  taichu_dan: {
    id: 'taichu_dan',
    name: '太初混元丹',
    tag: '药境7阶',
    color: '#74fff0',
    unlockHerbStage: 7,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[6]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[6], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) =>
      `丹道修行+${Math.round(Math.pow(n, 0.55) * 40)}% · 破甲+${(n * 1.5).toFixed(1)}% · 会心+${(n * 1.2).toFixed(1)}%`,
  },
  dadao_dan: {
    id: 'dadao_dan',
    name: '大道造化丹',
    tag: '药境8阶',
    color: '#ffe072',
    unlockHerbStage: 8,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[7]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[7], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) =>
      `丹道修行+${Math.round(Math.pow(n, 0.55) * 40)}% · 神通/灵兽+${n * 14}% · 冷却-${(n * 1.2).toFixed(1)}%`,
  },
  hundun_yan: {
    id: 'hundun_yan',
    name: '混沌衍天丹',
    tag: '药境9阶',
    color: '#d1adff',
    unlockHerbStage: 9,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[8]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[8], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) =>
      `丹道修行+${Math.round(Math.pow(n, 0.55) * 40)}% · 终伤+${(n * 3.5).toFixed(1)}% · 斩神+${(Math.min(0.03, n * 0.0012) * 100).toFixed(2)}%`,
  },
  wanjie_dan: {
    id: 'wanjie_dan',
    name: '万劫不灭丹',
    tag: '药境10阶',
    color: '#ff9e7d',
    unlockHerbStage: 10,
    herbBaseCost: decMax(30, decRound(getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[9]).mul(0.15))),
    stoneBaseCost: decMax(200, decRound(getFloorTrialStoneReward(HERB_TRIAL_FLOORS[9], 'herb').mul(0.45))),
    maxCount: INFINITE_UPGRADE_CAP,
    effectText: (n) =>
      `丹道修行+${Math.round(Math.pow(n, 0.55) * 40)}% · 御伤+${(n * 1.5).toFixed(1)}% · 闪避+${(n * 1.2).toFixed(1)}%`,
  },
};

export function isPillUnlocked(save: SaveData, pillId: PillId): boolean {
  const meta = PILLS[pillId];
  if ((save.pills[pillId] ?? 0) > 0) return true;
  if (meta.unlockLevel && save.playerLevel < meta.unlockLevel) return false;
  if (meta.unlockHerbStage && (save.herbCleared ?? 0) < meta.unlockHerbStage) return false;
  return true;
}

export function getPillUnlockText(pillId: PillId): string {
  const meta = PILLS[pillId];
  if (meta.unlockHerbStage) return `药境${meta.unlockHerbStage}阶`;
  if (meta.unlockLevel) return `Lv.${meta.unlockLevel}`;
  return '初始丹方';
}

function getPillScale(eaten: number): Decimal {
  const n = Math.max(0, Math.floor(eaten));
  if (n <= 12) return Decimal.pow(1.3, n);
  const s1 = Math.min(n - 12, 288);
  const s2 = Math.min(Math.max(0, n - 300), 1700);
  const s3 = Math.max(0, n - 2000);
  return Decimal.pow(1.3, 12)
    .mul(Decimal.pow(1.12, s1))
    .mul(Decimal.pow(1.045, s2))
    .mul(Decimal.pow(1.015, s3));
}

export function getPillCost(pillId: PillId, eaten: number): { herbs: Decimal; stones: Decimal } {
  const meta = PILLS[pillId];
  const pillScale = getPillScale(eaten);
  return {
    herbs: decRound(D(meta.herbBaseCost).mul(pillScale)),
    stones: decRound(D(meta.stoneBaseCost).mul(pillScale)),
  };
}

export interface MonsterRarityMeta {
  id: MonsterRarity;
  name: string;
  short: string;
  color: string;
  bgTint: string;
  border: string;
  hpMult: number;
  rewardMult: number;
  starDmg: number;
  starHp: number;
  starRes: number;
}

export const MONSTER_RARITY_ORDER: MonsterRarity[] = [
  'common',
  'elite',
  'boss',
  'ancient',
  'sovereign',
];

export const MONSTER_RARITIES: Record<MonsterRarity, MonsterRarityMeta> = {
  common: {
    id: 'common',
    name: '普通',
    short: '普',
    color: '#9fb0b5',
    bgTint: 'rgba(159, 176, 181, 0.08)',
    border: 'rgba(159, 176, 181, 0.30)',
    hpMult: 1.0,
    rewardMult: 1.0,
    starDmg: 0.015,
    starHp: 0.015,
    starRes: 0.01,
  },
  elite: {
    id: 'elite',
    name: '精英',
    short: '精',
    color: '#5ca9e6',
    bgTint: 'rgba(92, 169, 230, 0.11)',
    border: 'rgba(92, 169, 230, 0.45)',
    hpMult: 1.22,
    rewardMult: 1.35,
    starDmg: 0.025,
    starHp: 0.025,
    starRes: 0.016,
  },
  boss: {
    id: 'boss',
    name: '妖王',
    short: '王',
    color: '#e5ae4d',
    bgTint: 'rgba(229, 174, 77, 0.13)',
    border: 'rgba(229, 174, 77, 0.56)',
    hpMult: 1.0,
    rewardMult: 1.0,
    starDmg: 0.04,
    starHp: 0.04,
    starRes: 0.025,
  },
  ancient: {
    id: 'ancient',
    name: '古神',
    short: '神',
    color: '#c084fc',
    bgTint: 'rgba(192, 132, 252, 0.14)',
    border: 'rgba(192, 132, 252, 0.62)',
    hpMult: 1.15,
    rewardMult: 1.45,
    starDmg: 0.06,
    starHp: 0.06,
    starRes: 0.04,
  },
  sovereign: {
    id: 'sovereign',
    name: '镇妖至尊',
    short: '尊',
    color: '#ff6b9d',
    bgTint: 'rgba(255, 107, 157, 0.16)',
    border: 'rgba(255, 107, 157, 0.72)',
    hpMult: 1.0,
    rewardMult: 1.0,
    starDmg: 0.1,
    starHp: 0.1,
    starRes: 0.06,
  },
};

export type RealmWeather =
  | 'motes'
  | 'snow'
  | 'embers'
  | 'lightning'
  | 'petals'
  | 'blood'
  | 'bubbles'
  | 'void';

export interface RealmMobTemplate {
  id: string;
  name: string;
  shape: MonsterShape;
  spriteId: MonsterSpriteId;
  color: string;
  rarity: MonsterRarity;
  hue?: number;
  sat?: number;
}

export interface RealmBossTemplate extends RealmMobTemplate {
  title: string;
}

export interface SecretRealmTheme {
  realmIndex: number;
  name: string;
  skyTop: string;
  skyBottom: string;
  mist: string;
  mountainFar: string;
  mountainNear: string;
  accent: string;
  bgTint?: string;
  weather: RealmWeather;
  mobs: RealmMobTemplate[];
  bosses: RealmBossTemplate[];
}

export const SECRET_REALMS: SecretRealmTheme[] = [
  {
    realmIndex: 0,
    name: '青云外山',
    skyTop: '#0d181c',
    skyBottom: '#193136',
    mist: 'rgba(104, 178, 162, 0.14)',
    mountainFar: '#162a2e',
    mountainNear: '#102024',
    accent: '#4eb89d',
    weather: 'motes',
    mobs: [
      { id: 'monster_fox', name: '山魈灵狐', shape: 'fox', spriteId: 'monster_fox', color: '#78d1b4', rarity: 'common' },
      { id: 'monster_wisp', name: '青苔灵魅', shape: 'wisp', spriteId: 'monster_wisp', color: '#8ad4b8', rarity: 'common' },
      { id: 'monster_ape', name: '竹林妖猿', shape: 'ape', spriteId: 'monster_ape', color: '#a5b887', rarity: 'common' },
      { id: 'monster_spider', name: '碧丝山蛛', shape: 'spider', spriteId: 'monster_spider', color: '#69b09a', rarity: 'elite' },
    ],
    bosses: [
      { id: 'monster_fox_king', name: '九尾青狐王', title: '外山镇守', shape: 'fox', spriteId: 'monster_fox_king', color: '#58d4a7', rarity: 'boss' },
      { id: 'monster_ape_king', name: '巨臂古猿王', title: '百年古妖', shape: 'ape', spriteId: 'monster_ape_king', color: '#9bc97b', rarity: 'boss' },
    ],
  },
  {
    realmIndex: 1,
    name: '幽篁灵谷',
    skyTop: '#0d1522',
    skyBottom: '#1a2c40',
    mist: 'rgba(92, 169, 230, 0.13)',
    mountainFar: '#172638',
    mountainNear: '#111d2b',
    accent: '#5ca9e6',
    weather: 'motes',
    mobs: [
      { id: 'monster_serpent', name: '寒潭水蛟', shape: 'serpent', spriteId: 'monster_serpent', color: '#61c2f5', rarity: 'common' },
      { id: 'monster_golem', name: '玄甲石傀', shape: 'golem', spriteId: 'monster_golem', color: '#8299b0', rarity: 'common' },
      { id: 'monster_bat', name: '幽谷影蝠', shape: 'bat', spriteId: 'monster_bat', color: '#7ea2d9', rarity: 'common' },
      { id: 'monster_poison_spider', name: '玄潭毒蛛', shape: 'spider', spriteId: 'monster_poison_spider', color: '#5c8ec4', rarity: 'elite' },
    ],
    bosses: [
      { id: 'monster_ice_serpent', name: '玄冰苍蛟', title: '寒潭霸主', shape: 'serpent', spriteId: 'monster_ice_serpent', color: '#69d2ff', rarity: 'boss' },
      { id: 'monster_bat_king', name: '冥翼蝠魔尊', title: '谷底妖王', shape: 'bat', spriteId: 'monster_bat_king', color: '#86a6f5', rarity: 'boss' },
    ],
  },
  {
    realmIndex: 2,
    name: '赤炎丹窟',
    skyTop: '#1c1214',
    skyBottom: '#361d1c',
    mist: 'rgba(217, 114, 76, 0.14)',
    mountainFar: '#2e1a1a',
    mountainNear: '#211314',
    accent: '#e07a52',
    weather: 'embers',
    mobs: [
      { id: 'monster_bird', name: '赤羽火鸦', shape: 'bird', spriteId: 'monster_bird', color: '#f08959', rarity: 'common' },
      { id: 'monster_lava_golem', name: '熔岩赤傀', shape: 'golem', spriteId: 'monster_lava_golem', color: '#d4664a', rarity: 'common' },
      { id: 'monster_scorpion', name: '炎尾妖蝎', shape: 'scorpion', spriteId: 'monster_scorpion', color: '#e6a055', rarity: 'common' },
      { id: 'monster_fire_fox', name: '地火妖狐', shape: 'fox', spriteId: 'monster_fire_fox', color: '#eb6e5b', rarity: 'elite' },
    ],
    bosses: [
      { id: 'monster_phoenix', name: '焚天赤凰', title: '丹窟守护', shape: 'bird', spriteId: 'monster_phoenix', color: '#ff7b52', rarity: 'boss' },
      { id: 'monster_scorpion_king', name: '赤甲毒蝎王', title: '赤焰大妖', shape: 'scorpion', spriteId: 'monster_scorpion_king', color: '#f09c48', rarity: 'boss' },
    ],
  },
  {
    realmIndex: 3,
    name: '九霄剑冢',
    skyTop: '#151221',
    skyBottom: '#29213c',
    mist: 'rgba(182, 132, 232, 0.14)',
    mountainFar: '#231c34',
    mountainNear: '#191426',
    accent: '#b684e8',
    weather: 'lightning',
    mobs: [
      { id: 'monster_swordspirit', name: '古剑残魄', shape: 'swordspirit', spriteId: 'monster_swordspirit', color: '#c49bf0', rarity: 'common' },
      { id: 'monster_demon', name: '煞气魔影', shape: 'demon', spriteId: 'monster_demon', color: '#d47eb8', rarity: 'common' },
      { id: 'monster_thunder_bat', name: '冥雷夜蝠', shape: 'bat', spriteId: 'monster_thunder_bat', color: '#9c8ec4', rarity: 'common' },
      { id: 'monster_sword_golem', name: '剑冢石将', shape: 'golem', spriteId: 'monster_sword_golem', color: '#b09ee0', rarity: 'elite' },
    ],
    bosses: [
      { id: 'monster_sword_lord', name: '太古剑灵尊', title: '剑冢主宰', shape: 'swordspirit', spriteId: 'monster_sword_lord', color: '#d699ff', rarity: 'boss' },
      { id: 'monster_dragon', name: '紫霄雷龙魂', title: '镇冢神龙', shape: 'dragon', spriteId: 'monster_dragon', color: '#a892ff', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 5,
    name: '玄霜雪岭',
    skyTop: '#0b1824',
    skyBottom: '#1a3247',
    mist: 'rgba(130, 212, 245, 0.14)',
    mountainFar: '#162b3d',
    mountainNear: '#102030',
    accent: '#7cd8ff',
    weather: 'snow',
    mobs: [
      { id: 'monster_frost_wolf', name: '冰魄雪狼', shape: 'fox', spriteId: 'monster_frost_wolf', color: '#8ee0ff', rarity: 'common' },
      { id: 'monster_snow_spirit', name: '寒霜雪女', shape: 'wisp', spriteId: 'monster_snow_spirit', color: '#c4f0ff', rarity: 'common' },
      { id: 'monster_ice_bear', name: '极冰巨熊', shape: 'ape', spriteId: 'monster_ice_bear', color: '#78b8e6', rarity: 'elite' },
      { id: 'frost_crystal_spider', name: '冰晶雪蛛', shape: 'spider', spriteId: 'monster_spider', color: '#8de4ff', rarity: 'common', hue: 36, sat: 1.2 },
    ],
    bosses: [
      { id: 'monster_ice_phoenix', name: '玄冥冰凤', title: '极寒神禽', shape: 'bird', spriteId: 'monster_ice_phoenix', color: '#8ae8ff', rarity: 'boss' },
      { id: 'monster_white_tiger', name: '玄霜白虎王', title: '雪岭圣兽', shape: 'fox', spriteId: 'monster_white_tiger', color: '#9ee8ff', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 6,
    name: '黄泉幽冥',
    skyTop: '#120e16',
    skyBottom: '#261724',
    mist: 'rgba(217, 94, 108, 0.14)',
    mountainFar: '#211521',
    mountainNear: '#170f18',
    accent: '#e86f7c',
    weather: 'embers',
    mobs: [
      { id: 'monster_bone_knight', name: '白骨剑卒', shape: 'golem', spriteId: 'monster_bone_knight', color: '#c2d4c8', rarity: 'common' },
      { id: 'monster_soul_lantern', name: '幽冥鬼灯', shape: 'wisp', spriteId: 'monster_soul_lantern', color: '#70e0a8', rarity: 'common' },
      { id: 'nether_ghost_fox', name: '阴魂骨狐', shape: 'fox', spriteId: 'monster_fox', color: '#b494e8', rarity: 'common', hue: 118, sat: 1.15 },
      { id: 'nether_soul_scorpion', name: '噬魂骨蝎', shape: 'scorpion', spriteId: 'monster_scorpion', color: '#88e8b8', rarity: 'elite', hue: 145, sat: 1.15 },
    ],
    bosses: [
      { id: 'monster_nether_king', name: '九幽冥王', title: '黄泉帝君', shape: 'demon', spriteId: 'monster_nether_king', color: '#f06b7e', rarity: 'ancient' },
      { id: 'nether_bone_general', name: '白骨镇狱将', title: '幽冥鬼将', shape: 'golem', spriteId: 'monster_bone_knight', color: '#a8f0c8', rarity: 'boss', hue: 95, sat: 1.2 },
    ],
  },
  {
    realmIndex: 9,
    name: '蓬莱仙岛',
    skyTop: '#0f1d24',
    skyBottom: '#243a3e',
    mist: 'rgba(235, 206, 148, 0.14)',
    mountainFar: '#1b3136',
    mountainNear: '#132428',
    accent: '#f0c76e',
    weather: 'petals',
    mobs: [
      { id: 'monster_bronze_guard', name: '护山铜傀', shape: 'golem', spriteId: 'monster_bronze_guard', color: '#78d4b2', rarity: 'common' },
      { id: 'penglai_jade_fox', name: '蓬莱仙狐', shape: 'fox', spriteId: 'monster_fox_king', color: '#ffd985', rarity: 'common', hue: -125, sat: 1.15 },
      { id: 'penglai_cloud_ape', name: '云崖通臂猿', shape: 'ape', spriteId: 'monster_ape_king', color: '#f2cc7e', rarity: 'elite', hue: -52, sat: 1.15 },
      { id: 'penglai_mist_bird', name: '霞羽仙鹤妖', shape: 'bird', spriteId: 'monster_bird', color: '#88f0d4', rarity: 'common', hue: 165, sat: 1.1 },
    ],
    bosses: [
      { id: 'monster_golden_roc', name: '金翅大鹏', title: '仙岛护法', shape: 'bird', spriteId: 'monster_golden_roc', color: '#ffd266', rarity: 'ancient' },
      { id: 'monster_qilin', name: '碧玉麒麟王', title: '蓬莱瑞兽', shape: 'dragon', spriteId: 'monster_qilin', color: '#6ef2c4', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 7,
    name: '雷霆古域',
    skyTop: '#121024',
    skyBottom: '#241e42',
    mist: 'rgba(138, 168, 255, 0.15)',
    mountainFar: '#1d1936',
    mountainNear: '#141126',
    accent: '#9cb8ff',
    weather: 'lightning',
    mobs: [
      { id: 'monster_thunder_bull', name: '雷纹蛮牛', shape: 'ape', spriteId: 'monster_thunder_bull', color: '#88b4ff', rarity: 'common' },
      { id: 'thunder_arc_bat', name: '紫电夜蝠', shape: 'bat', spriteId: 'monster_thunder_bat', color: '#78d2ff', rarity: 'common', hue: -58, sat: 1.2 },
      { id: 'thunder_golem', name: '雷域铁傀', shape: 'golem', spriteId: 'monster_sword_golem', color: '#7ec8ff', rarity: 'elite', hue: -45, sat: 1.25 },
      { id: 'thunder_serpent', name: '奔雷电蛟', shape: 'serpent', spriteId: 'monster_serpent', color: '#b49cff', rarity: 'common', hue: 68, sat: 1.2 },
    ],
    bosses: [
      { id: 'monster_thunder_lord', name: '九天雷尊', title: '司雷古神', shape: 'demon', spriteId: 'monster_thunder_lord', color: '#9ed2ff', rarity: 'ancient' },
      { id: 'thunder_bull_king', name: '撼天雷牛王', title: '雷域妖尊', shape: 'ape', spriteId: 'monster_thunder_bull', color: '#c49eff', rarity: 'boss', hue: 55, sat: 1.25 },
    ],
  },
  {
    realmIndex: 4,
    name: '太虚星海',
    skyTop: '#0b101d',
    skyBottom: '#1c243b',
    mist: 'rgba(229, 174, 77, 0.13)',
    mountainFar: '#182035',
    mountainNear: '#101626',
    accent: '#e5ae4d',
    weather: 'void',
    mobs: [
      { id: 'monster_star_wisp', name: '星穹灵影', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#f0c76e', rarity: 'common' },
      { id: 'monster_sky_demon', name: '天魔化身', shape: 'demon', spriteId: 'monster_sky_demon', color: '#e87e74', rarity: 'common' },
      { id: 'monster_star_sword', name: '星陨剑灵', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#8ab4e8', rarity: 'elite' },
      { id: 'monster_void_serpent', name: '虚空玄蛟', shape: 'serpent', spriteId: 'monster_void_serpent', color: '#78d9d2', rarity: 'elite' },
    ],
    bosses: [
      { id: 'monster_astral_dragon', name: '太虚应龙', title: '星海古神', shape: 'dragon', spriteId: 'monster_astral_dragon', color: '#f2c15a', rarity: 'ancient' },
      { id: 'monster_chaos_lord', name: '混沌无相尊', title: '域外天魔', shape: 'demon', spriteId: 'monster_chaos_lord', color: '#f27266', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 8,
    name: '鸿蒙混沌',
    skyTop: '#0c0912',
    skyBottom: '#211626',
    mist: 'rgba(242, 193, 90, 0.14)',
    mountainFar: '#1a1120',
    mountainNear: '#110b16',
    accent: '#ffd26b',
    weather: 'void',
    mobs: [
      { id: 'monster_chaos_beast', name: '混沌吞兽', shape: 'ape', spriteId: 'monster_chaos_beast', color: '#f0a858', rarity: 'elite' },
      { id: 'chaos_sword_spirit', name: '鸿蒙残剑', shape: 'swordspirit', spriteId: 'monster_swordspirit', color: '#ffe082', rarity: 'common', hue: 148, sat: 1.25 },
      { id: 'chaos_void_demon', name: '太虚孽魔', shape: 'demon', spriteId: 'monster_demon', color: '#ff8a75', rarity: 'elite', hue: 52, sat: 1.2 },
      { id: 'chaos_star_lantern', name: '混沌玄灯', shape: 'wisp', spriteId: 'monster_soul_lantern', color: '#ffd26b', rarity: 'common', hue: -110, sat: 1.2 },
    ],
    bosses: [
      { id: 'monster_primordial_god', name: '鸿蒙始祖', title: '太初道尊', shape: 'demon', spriteId: 'monster_primordial_god', color: '#ffe082', rarity: 'ancient' },
      { id: 'chaos_beast_lord', name: '吞天饕餮尊', title: '混沌凶兽', shape: 'ape', spriteId: 'monster_chaos_beast', color: '#ff708c', rarity: 'ancient', hue: -42, sat: 1.25 },
    ],
  },
  // ===== 新增 10 大进阶秘境（101~200 层） =====
  {
    realmIndex: 10,
    name: '幽冥血海',
    skyTop: '#1a080c',
    skyBottom: '#381018',
    mist: 'rgba(240, 76, 98, 0.16)',
    mountainFar: '#2c0c14',
    mountainNear: '#1d080d',
    accent: '#ff5e78',
    weather: 'blood',
    mobs: [
      { id: 'blood_bat', name: '嗜血冥蝠', shape: 'bat', spriteId: 'monster_bat', color: '#ff6b82', rarity: 'common', hue: 120, sat: 1.35 },
      { id: 'blood_bone_guard', name: '血海修罗卒', shape: 'golem', spriteId: 'monster_bone_knight', color: '#ff7a7a', rarity: 'common', hue: -135, sat: 1.35 },
      { id: 'blood_serpent', name: '赤煞血蛟', shape: 'serpent', spriteId: 'monster_ice_serpent', color: '#ff5270', rarity: 'elite', hue: 162, sat: 1.3 },
      { id: 'blood_lantern', name: '血煞鬼灯', shape: 'wisp', spriteId: 'monster_soul_lantern', color: '#ff6e7f', rarity: 'common', hue: 195, sat: 1.35 },
    ],
    bosses: [
      { id: 'blood_bat_emperor', name: '血翼修罗王', title: '血海魔君', shape: 'bat', spriteId: 'monster_bat_king', color: '#ff5274', rarity: 'boss', hue: 128, sat: 1.35 },
      { id: 'blood_nether_emperor', name: '冥河血祖', title: '血海古神', shape: 'demon', spriteId: 'monster_nether_king', color: '#ff3d68', rarity: 'ancient', hue: -15, sat: 1.4 },
    ],
  },
  {
    realmIndex: 11,
    name: '百花妖谷',
    skyTop: '#160d20',
    skyBottom: '#2d1a38',
    mist: 'rgba(245, 138, 198, 0.15)',
    mountainFar: '#261430',
    mountainNear: '#190e22',
    accent: '#ff96cc',
    weather: 'petals',
    mobs: [
      { id: 'blossom_fox', name: '桃花魅狐', shape: 'fox', spriteId: 'monster_fire_fox', color: '#ff94c8', rarity: 'common', hue: -42, sat: 1.15 },
      { id: 'blossom_spirit', name: '曼陀花灵', shape: 'wisp', spriteId: 'monster_snow_spirit', color: '#ffb0de', rarity: 'common', hue: 132, sat: 1.2 },
      { id: 'blossom_spider', name: '彩鳞花蛛', shape: 'spider', spriteId: 'monster_poison_spider', color: '#f08ce0', rarity: 'elite', hue: 98, sat: 1.25 },
      { id: 'blossom_bird', name: '绯羽灵鸾', shape: 'bird', spriteId: 'monster_bird', color: '#ff8cc6', rarity: 'common', hue: -48, sat: 1.2 },
    ],
    bosses: [
      { id: 'blossom_fox_queen', name: '百花九尾圣母', title: '妖谷之主', shape: 'fox', spriteId: 'monster_fox_king', color: '#ff85c8', rarity: 'boss', hue: 170, sat: 1.2 },
      { id: 'blossom_treant', name: '千年桃木树妖', title: '妖谷古树', shape: 'golem', spriteId: 'monster_treant', color: '#ff96d0', rarity: 'ancient', hue: 165, sat: 1.2 },
    ],
  },
  {
    realmIndex: 12,
    name: '万毒沼泽',
    skyTop: '#0a1912',
    skyBottom: '#163022',
    mist: 'rgba(116, 224, 96, 0.16)',
    mountainFar: '#12261b',
    mountainNear: '#0b1a12',
    accent: '#82eb6a',
    bgTint: 'rgba(32, 118, 42, 0.24)',
    weather: 'bubbles',
    mobs: [
      { id: 'venom_spider', name: '千眼毒蛛', shape: 'spider', spriteId: 'monster_spider', color: '#8ef068', rarity: 'common', hue: -52, sat: 1.3 },
      { id: 'venom_scorpion', name: '碧磷毒蝎', shape: 'scorpion', spriteId: 'monster_scorpion', color: '#78e66e', rarity: 'common', hue: 96, sat: 1.25 },
      { id: 'monster_treant', name: '腐沼千年树妖', shape: 'golem', spriteId: 'monster_treant', color: '#82f078', rarity: 'elite' },
      { id: 'venom_serpent', name: '腐沼毒蛟', shape: 'serpent', spriteId: 'monster_void_serpent', color: '#7be87a', rarity: 'elite', hue: -56, sat: 1.3 },
    ],
    bosses: [
      { id: 'venom_scorpion_king', name: '万毒天蝎王', title: '毒泽霸主', shape: 'scorpion', spriteId: 'monster_scorpion_king', color: '#8af065', rarity: 'boss', hue: 92, sat: 1.3 },
      { id: 'venom_hydra_serpent', name: '九幽毒龙蛟', title: '太古毒祖', shape: 'serpent', spriteId: 'monster_ice_serpent', color: '#6df088', rarity: 'ancient', hue: -68, sat: 1.3 },
    ],
  },
  {
    realmIndex: 13,
    name: '焚天熔渊',
    skyTop: '#1f0b08',
    skyBottom: '#42170e',
    mist: 'rgba(255, 112, 54, 0.16)',
    mountainFar: '#32110b',
    mountainNear: '#210b07',
    accent: '#ff743d',
    bgTint: 'rgba(150, 38, 12, 0.22)',
    weather: 'embers',
    mobs: [
      { id: 'magma_golem', name: '黑曜熔岩傀', shape: 'golem', spriteId: 'monster_lava_golem', color: '#ff7242', rarity: 'common', hue: -18, sat: 1.3 },
      { id: 'magma_wolf', name: '赤焰火狼', shape: 'fox', spriteId: 'monster_frost_wolf', color: '#ff8a52', rarity: 'common', hue: 175, sat: 1.35 },
      { id: 'magma_bull', name: '烈焰蛮牛', shape: 'ape', spriteId: 'monster_thunder_bull', color: '#ff6e48', rarity: 'elite', hue: 155, sat: 1.35 },
      { id: 'magma_ape', name: '炎魔巨猿', shape: 'ape', spriteId: 'monster_ape', color: '#ff824d', rarity: 'common', hue: -86, sat: 1.35 },
    ],
    bosses: [
      { id: 'magma_dragon', name: '焚天赤龙尊', title: '熔渊龙祖', shape: 'dragon', spriteId: 'monster_dragon', color: '#ff6e42', rarity: 'ancient', hue: 120, sat: 1.35 },
      { id: 'magma_fire_qilin', name: '赤焰火麒麟', title: '极炎瑞兽', shape: 'dragon', spriteId: 'monster_qilin', color: '#ff7c48', rarity: 'ancient', hue: -115, sat: 1.3 },
    ],
  },
  {
    realmIndex: 14,
    name: '碧海龙宫',
    skyTop: '#071824',
    skyBottom: '#10344a',
    mist: 'rgba(66, 212, 232, 0.15)',
    mountainFar: '#0d293b',
    mountainNear: '#081b28',
    accent: '#4ae0f5',
    bgTint: 'rgba(12, 92, 122, 0.26)',
    weather: 'bubbles',
    mobs: [
      { id: 'ocean_golem', name: '珊瑚海傀', shape: 'golem', spriteId: 'monster_golem', color: '#4ee6f5', rarity: 'common', hue: -24, sat: 1.3 },
      { id: 'ocean_serpent', name: '沧溟海蛟', shape: 'serpent', spriteId: 'monster_serpent', color: '#42f0d8', rarity: 'common', hue: -32, sat: 1.2 },
      { id: 'ocean_spirit', name: '鲛人水魅', shape: 'wisp', spriteId: 'monster_snow_spirit', color: '#5ef2e6', rarity: 'elite', hue: -20, sat: 1.25 },
      { id: 'ocean_bronze', name: '龙宫虾兵傀', shape: 'golem', spriteId: 'monster_bronze_guard', color: '#42c8f5', rarity: 'common', hue: 35, sat: 1.2 },
    ],
    bosses: [
      { id: 'ocean_azure_dragon', name: '东海碧渊龙王', title: '四海龙君', shape: 'dragon', spriteId: 'monster_astral_dragon', color: '#48f2e6', rarity: 'ancient', hue: 145, sat: 1.25 },
      { id: 'ocean_roc_lord', name: '扶摇鲲鹏王', title: '沧海巨禽', shape: 'bird', spriteId: 'monster_golden_roc', color: '#58d8ff', rarity: 'ancient', hue: 158, sat: 1.2 },
    ],
  },
  {
    realmIndex: 15,
    name: '荒漠古刹',
    skyTop: '#1c150c',
    skyBottom: '#382a16',
    mist: 'rgba(235, 188, 104, 0.15)',
    mountainFar: '#2b2011',
    mountainNear: '#1d150b',
    accent: '#f0c46c',
    bgTint: 'rgba(138, 92, 24, 0.24)',
    weather: 'embers',
    mobs: [
      { id: 'desert_scorpion', name: '流沙金蝎', shape: 'scorpion', spriteId: 'monster_scorpion', color: '#f5cb66', rarity: 'common', hue: 22, sat: 1.25 },
      { id: 'desert_golem', name: '金砂佛傀', shape: 'golem', spriteId: 'monster_golem', color: '#e8bc6e', rarity: 'common', hue: -165, sat: 1.3 },
      { id: 'desert_wolf', name: '大漠沙狼', shape: 'fox', spriteId: 'monster_frost_wolf', color: '#f0c472', rarity: 'common', hue: -155, sat: 1.25 },
      { id: 'desert_roc', name: '炽沙秃鹫', shape: 'bird', spriteId: 'monster_golden_roc', color: '#e6a856', rarity: 'elite', hue: -22, sat: 1.15 },
    ],
    bosses: [
      { id: 'desert_scorpion_emperor', name: '黄金沙蝎帝', title: '大漠古妖', shape: 'scorpion', spriteId: 'monster_scorpion_king', color: '#ffd86b', rarity: 'boss', hue: 24, sat: 1.25 },
      { id: 'desert_ape_buddha', name: '古刹金刚猿', title: '镇刹妖佛', shape: 'ape', spriteId: 'monster_ape_king', color: '#f5cc66', rarity: 'ancient', hue: -46, sat: 1.3 },
    ],
  },
  {
    realmIndex: 16,
    name: '青铜仙殿',
    skyTop: '#0b1718',
    skyBottom: '#1a3234',
    mist: 'rgba(92, 212, 188, 0.15)',
    mountainFar: '#142728',
    mountainNear: '#0d1b1c',
    accent: '#5ce0c4',
    bgTint: 'rgba(22, 98, 86, 0.24)',
    weather: 'motes',
    mobs: [
      { id: 'bronze_sword', name: '古殿青铜剑', shape: 'swordspirit', spriteId: 'monster_swordspirit', color: '#68e8c8', rarity: 'common', hue: -115, sat: 1.2 },
      { id: 'bronze_knight', name: '玄铜禁卫', shape: 'golem', spriteId: 'monster_sword_golem', color: '#5ed8ba', rarity: 'elite', hue: -102, sat: 1.2 },
      { id: 'bronze_wisp', name: '青灯器灵', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#78f0d4', rarity: 'common', hue: 122, sat: 1.15 },
      { id: 'bronze_bear', name: '镇殿石熊', shape: 'ape', spriteId: 'monster_ice_bear', color: '#68cfa8', rarity: 'common', hue: -54, sat: 1.15 },
    ],
    bosses: [
      { id: 'bronze_sword_sovereign', name: '仙殿古剑帝', title: '守殿剑祖', shape: 'swordspirit', spriteId: 'monster_sword_lord', color: '#68f2d2', rarity: 'ancient', hue: -110, sat: 1.2 },
      { id: 'bronze_thunder_god', name: '青铜雷神像', title: '上古器神', shape: 'demon', spriteId: 'monster_thunder_lord', color: '#5ef2c8', rarity: 'ancient', hue: -68, sat: 1.2 },
    ],
  },
  {
    realmIndex: 17,
    name: '苍穹云海',
    skyTop: '#101828',
    skyBottom: '#263854',
    mist: 'rgba(245, 224, 168, 0.16)',
    mountainFar: '#1e2c44',
    mountainNear: '#141e30',
    accent: '#fae08c',
    bgTint: 'rgba(130, 112, 54, 0.18)',
    weather: 'petals',
    mobs: [
      { id: 'cloud_fox', name: '乘云天狐', shape: 'fox', spriteId: 'monster_fire_fox', color: '#ffe694', rarity: 'common', hue: 46, sat: 1.1 },
      { id: 'cloud_wisp', name: '罡风灵魅', shape: 'wisp', spriteId: 'monster_wisp', color: '#c2f0ff', rarity: 'common', hue: 42, sat: 1.15 },
      { id: 'cloud_sword', name: '天阙飞剑', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#ffe48f', rarity: 'elite', hue: -165, sat: 1.2 },
      { id: 'cloud_demon', name: '云巅天将', shape: 'demon', spriteId: 'monster_sky_demon', color: '#ffd478', rarity: 'elite', hue: 42, sat: 1.15 },
    ],
    bosses: [
      { id: 'cloud_phoenix_emperor', name: '九天金凰尊', title: '苍穹神禽', shape: 'bird', spriteId: 'monster_phoenix', color: '#ffe878', rarity: 'ancient', hue: 36, sat: 1.2 },
      { id: 'cloud_white_tiger', name: '监兵金虎尊', title: '云海神兽', shape: 'fox', spriteId: 'monster_white_tiger', color: '#ffe888', rarity: 'ancient', hue: 175, sat: 1.15 },
    ],
  },
  {
    realmIndex: 18,
    name: '虚空裂隙',
    skyTop: '#0b0818',
    skyBottom: '#1c1238',
    mist: 'rgba(164, 108, 255, 0.17)',
    mountainFar: '#150d2b',
    mountainNear: '#0e081d',
    accent: '#b478ff',
    bgTint: 'rgba(72, 24, 138, 0.25)',
    weather: 'lightning',
    mobs: [
      { id: 'void_bat', name: '裂隙噬影蝠', shape: 'bat', spriteId: 'monster_thunder_bat', color: '#d480ff', rarity: 'common', hue: 32, sat: 1.3 },
      { id: 'void_spider', name: '星界织网蛛', shape: 'spider', spriteId: 'monster_poison_spider', color: '#be7aff', rarity: 'elite', hue: 62, sat: 1.3 },
      { id: 'void_demon', name: '域外裂空魔', shape: 'demon', spriteId: 'monster_demon', color: '#a878ff', rarity: 'elite', hue: -35, sat: 1.3 },
      { id: 'void_serpent_elite', name: '噬星虚空蛟', shape: 'serpent', spriteId: 'monster_void_serpent', color: '#c880ff', rarity: 'elite', hue: 98, sat: 1.3 },
    ],
    bosses: [
      { id: 'void_chaos_emperor', name: '虚空裂界祖', title: '界外魔神', shape: 'demon', spriteId: 'monster_chaos_lord', color: '#c87aff', rarity: 'ancient', hue: -82, sat: 1.3 },
      { id: 'void_dragon_emperor', name: '裂空太虚龙', title: '虚界龙神', shape: 'dragon', spriteId: 'monster_dragon', color: '#e07aff', rarity: 'ancient', hue: 36, sat: 1.35 },
    ],
  },
  {
    realmIndex: 19,
    name: '太初道源',
    skyTop: '#09121a',
    skyBottom: '#1a2c38',
    mist: 'rgba(120, 248, 232, 0.16)',
    mountainFar: '#12222c',
    mountainNear: '#0c161e',
    accent: '#78fff0',
    bgTint: 'rgba(26, 118, 128, 0.22)',
    weather: 'void',
    mobs: [
      { id: 'origin_wisp', name: '太初道灵', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#84fff0', rarity: 'elite', hue: 138, sat: 1.25 },
      { id: 'origin_sword', name: '大道剑意', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#94fff5', rarity: 'elite', hue: -42, sat: 1.25 },
      { id: 'origin_golem', name: '道源玄傀', shape: 'golem', spriteId: 'monster_lava_golem', color: '#78f5e8', rarity: 'elite', hue: 175, sat: 1.25 },
      { id: 'origin_beast', name: '太初原兽', shape: 'ape', spriteId: 'monster_chaos_beast', color: '#82fff0', rarity: 'elite', hue: 145, sat: 1.25 },
    ],
    bosses: [
      { id: 'origin_primordial', name: '太初大道尊', title: '万道之始', shape: 'demon', spriteId: 'monster_primordial_god', color: '#94fff6', rarity: 'ancient', hue: 135, sat: 1.25 },
      { id: 'origin_astral_dragon', name: '大道祖龙', title: '创世神龙', shape: 'dragon', spriteId: 'monster_astral_dragon', color: '#8cfff4', rarity: 'ancient', hue: 135, sat: 1.25 },
    ],
  },
  // ===== 新增 4 大太古绝地秘境（201~280 层，总计 28 秘境 / 168 种野外妖兽） =====
  {
    realmIndex: 20,
    name: '昆仑瑶池',
    skyTop: '#0d1b28',
    skyBottom: '#1d3c4e',
    mist: 'rgba(130, 238, 224, 0.16)',
    mountainFar: '#162d3d',
    mountainNear: '#0f202c',
    accent: '#7ef7e6',
    bgTint: 'rgba(20, 120, 128, 0.20)',
    weather: 'petals',
    mobs: [
      { id: 'kunlun_fox', name: '瑶池雪灵狐', shape: 'fox', spriteId: 'monster_fox', color: '#a8f8ff', rarity: 'common', hue: 46, sat: 1.15 },
      { id: 'kunlun_bird', name: '青鸾仙禽', shape: 'bird', spriteId: 'monster_bird', color: '#70f0d8', rarity: 'elite', hue: 145, sat: 1.2 },
      { id: 'kunlun_treant', name: '蟠桃古树灵', shape: 'golem', spriteId: 'monster_treant', color: '#ffaad4', rarity: 'elite', hue: 195, sat: 1.15 },
      { id: 'kunlun_guard', name: '瑶池玉傀', shape: 'golem', spriteId: 'monster_bronze_guard', color: '#9cf5ff', rarity: 'common', hue: 48, sat: 1.2 },
    ],
    bosses: [
      { id: 'kunlun_qilin', name: '昆仑玉麒麟', title: '瑶池圣兽', shape: 'dragon', spriteId: 'monster_qilin', color: '#8cf8ff', rarity: 'ancient', hue: 36, sat: 1.2 },
      { id: 'kunlun_phoenix', name: '西王青鸾尊', title: '昆仑仙主', shape: 'bird', spriteId: 'monster_ice_phoenix', color: '#78ffe8', rarity: 'ancient', hue: -42, sat: 1.2 },
    ],
  },
  {
    realmIndex: 21,
    name: '归墟神渊',
    skyTop: '#060c18',
    skyBottom: '#0e1d36',
    mist: 'rgba(72, 138, 255, 0.17)',
    mountainFar: '#0b1629',
    mountainNear: '#070f1c',
    accent: '#5c9eff',
    bgTint: 'rgba(12, 42, 118, 0.28)',
    weather: 'bubbles',
    mobs: [
      { id: 'abyss_serpent', name: '归墟溟蛟', shape: 'serpent', spriteId: 'monster_serpent', color: '#6898ff', rarity: 'elite', hue: 38, sat: 1.3 },
      { id: 'abyss_lantern', name: '沉渊幽灯', shape: 'wisp', spriteId: 'monster_soul_lantern', color: '#6cb8ff', rarity: 'common', hue: 72, sat: 1.25 },
      { id: 'abyss_bone', name: '溺海古骨卒', shape: 'golem', spriteId: 'monster_bone_knight', color: '#7ca8e8', rarity: 'elite', hue: 68, sat: 1.2 },
      { id: 'abyss_spider', name: '深渊巨螯蛛', shape: 'spider', spriteId: 'monster_spider', color: '#648cff', rarity: 'common', hue: 82, sat: 1.3 },
    ],
    bosses: [
      { id: 'abyss_nether', name: '归墟海渊神', title: '万水之终', shape: 'demon', spriteId: 'monster_nether_king', color: '#70a2ff', rarity: 'ancient', hue: -125, sat: 1.3 },
      { id: 'abyss_dragon', name: '沧渊古应龙', title: '归墟龙皇', shape: 'dragon', spriteId: 'monster_dragon', color: '#68b2ff', rarity: 'ancient', hue: -68, sat: 1.3 },
    ],
  },
  {
    realmIndex: 22,
    name: '不周残山',
    skyTop: '#1a110d',
    skyBottom: '#332018',
    mist: 'rgba(235, 148, 86, 0.16)',
    mountainFar: '#281912',
    mountainNear: '#1a100c',
    accent: '#f09e5c',
    bgTint: 'rgba(122, 58, 22, 0.24)',
    weather: 'embers',
    mobs: [
      { id: 'buzhou_bull', name: '撼山古蛮牛', shape: 'ape', spriteId: 'monster_thunder_bull', color: '#f2a462', rarity: 'elite', hue: -148, sat: 1.25 },
      { id: 'buzhou_golem', name: '天柱碎石傀', shape: 'golem', spriteId: 'monster_golem', color: '#e6a66c', rarity: 'common', hue: -158, sat: 1.25 },
      { id: 'buzhou_bear', name: '断岳巨力熊', shape: 'ape', spriteId: 'monster_ice_bear', color: '#e89c60', rarity: 'elite', hue: 162, sat: 1.25 },
      { id: 'buzhou_tiger', name: '镇岳赤虎', shape: 'fox', spriteId: 'monster_white_tiger', color: '#ffad72', rarity: 'elite', hue: 168, sat: 1.2 },
    ],
    bosses: [
      { id: 'buzhou_ape', name: '不周通天猿', title: '擎天古神', shape: 'ape', spriteId: 'monster_ape_king', color: '#ffb468', rarity: 'ancient', hue: -65, sat: 1.3 },
      { id: 'buzhou_chaos', name: '共工遗煞兽', title: '残山魔祖', shape: 'ape', spriteId: 'monster_chaos_beast', color: '#ff8a5c', rarity: 'ancient', hue: 22, sat: 1.3 },
    ],
  },
  {
    realmIndex: 23,
    name: '紫霄仙宫',
    skyTop: '#130b24',
    skyBottom: '#2a1848',
    mist: 'rgba(210, 148, 255, 0.16)',
    mountainFar: '#211338',
    mountainNear: '#150c24',
    accent: '#d99cff',
    bgTint: 'rgba(92, 34, 138, 0.22)',
    weather: 'lightning',
    mobs: [
      { id: 'zixiao_sword', name: '紫霄护宫剑', shape: 'swordspirit', spriteId: 'monster_swordspirit', color: '#e0a4ff', rarity: 'elite', hue: 28, sat: 1.25 },
      { id: 'zixiao_wisp', name: '仙宫紫霞灵', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#e6a8ff', rarity: 'elite', hue: -86, sat: 1.25 },
      { id: 'zixiao_demon', name: '紫微执律将', shape: 'demon', spriteId: 'monster_sky_demon', color: '#d89eff', rarity: 'elite', hue: -76, sat: 1.25 },
      { id: 'zixiao_roc', name: '紫电天鹏', shape: 'bird', spriteId: 'monster_golden_roc', color: '#e2a6ff', rarity: 'elite', hue: -110, sat: 1.25 },
    ],
    bosses: [
      { id: 'zixiao_thunder', name: '紫霄玉清帝', title: '仙宫主宰', shape: 'demon', spriteId: 'monster_thunder_lord', color: '#e8a8ff', rarity: 'ancient', hue: 56, sat: 1.3 },
      { id: 'zixiao_sword_lord', name: '诛仙紫霄剑尊', title: '护道剑祖', shape: 'swordspirit', spriteId: 'monster_sword_lord', color: '#f0b2ff', rarity: 'ancient', hue: 24, sat: 1.3 },
    ],
  },
  // ===== 新增 4 大鸿蒙秘境（241~280 层，28 秘境 280 层完整大循环） =====
  {
    realmIndex: 24,
    name: '太虚剑域',
    skyTop: '#0d0a1f',
    skyBottom: '#1e1640',
    mist: 'rgba(148, 108, 240, 0.16)',
    mountainFar: '#181134',
    mountainNear: '#100b24',
    accent: '#a984ff',
    bgTint: 'rgba(130, 86, 220, 0.24)',
    weather: 'void',
    mobs: [
      { id: 'taixu_sword_wraith', name: '太虚剑煞', shape: 'swordspirit', spriteId: 'monster_swordspirit', color: '#b494ff', rarity: 'elite', hue: -26, sat: 1.25 },
      { id: 'taixu_sword_golem', name: '虚域剑傀', shape: 'golem', spriteId: 'monster_sword_golem', color: '#9c86f5', rarity: 'elite', hue: 28, sat: 1.25 },
      { id: 'taixu_sword_bat', name: '裂界剑蝠', shape: 'bat', spriteId: 'monster_thunder_bat', color: '#c498ff', rarity: 'common', hue: 54, sat: 1.25 },
      { id: 'taixu_sword_star', name: '星陨断刃', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#b89eff', rarity: 'elite', hue: 72, sat: 1.25 },
    ],
    bosses: [
      { id: 'taixu_sword_lord', name: '无极剑尊魂', title: '太虚剑卫', shape: 'swordspirit', spriteId: 'monster_sword_lord', color: '#c29eff', rarity: 'boss', hue: -40, sat: 1.25 },
      { id: 'monster_void_emperor', name: '虚空剑帝', title: '剑域主宰', shape: 'swordspirit', spriteId: 'monster_void_emperor', color: '#c89eff', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 25,
    name: '轮回冥海',
    skyTop: '#16070c',
    skyBottom: '#301018',
    mist: 'rgba(210, 56, 78, 0.16)',
    mountainFar: '#260b12',
    mountainNear: '#19070c',
    accent: '#f05670',
    bgTint: 'rgba(190, 42, 64, 0.25)',
    weather: 'blood',
    mobs: [
      { id: 'samsara_bone', name: '轮回冥卒', shape: 'golem', spriteId: 'monster_bone_knight', color: '#f07484', rarity: 'common', hue: -150, sat: 1.3 },
      { id: 'samsara_lantern', name: '忘川魂灯', shape: 'wisp', spriteId: 'monster_soul_lantern', color: '#ff6e88', rarity: 'elite', hue: 170, sat: 1.3 },
      { id: 'samsara_serpent', name: '冥海血蛟', shape: 'serpent', spriteId: 'monster_void_serpent', color: '#f55c78', rarity: 'elite', hue: 165, sat: 1.3 },
      { id: 'samsara_demon', name: '业海修罗影', shape: 'demon', spriteId: 'monster_demon', color: '#ff6682', rarity: 'elite', hue: 105, sat: 1.3 },
    ],
    bosses: [
      { id: 'monster_abyss_leviathan', name: '归墟沧海玄鲲', title: '冥海巨兽', shape: 'dragon', spriteId: 'monster_abyss_leviathan', color: '#6ec8ff', rarity: 'ancient' },
      { id: 'monster_blood_asura', name: '血海修罗王', title: '轮回魔主', shape: 'demon', spriteId: 'monster_blood_asura', color: '#ff4f6e', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 26,
    name: '万佛古刹',
    skyTop: '#19140b',
    skyBottom: '#322916',
    mist: 'rgba(218, 178, 92, 0.16)',
    mountainFar: '#272011',
    mountainNear: '#1a150b',
    accent: '#e8c46a',
    bgTint: 'rgba(186, 146, 62, 0.24)',
    weather: 'motes',
    mobs: [
      { id: 'temple_bronze', name: '古刹金刚傀', shape: 'golem', spriteId: 'monster_bronze_guard', color: '#e8c974', rarity: 'common', hue: -96, sat: 1.2 },
      { id: 'temple_ape', name: '禅林护法猿', shape: 'ape', spriteId: 'monster_ape', color: '#e5be68', rarity: 'elite', hue: -38, sat: 1.2 },
      { id: 'temple_wisp', name: '琉璃禅灯', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#f2d982', rarity: 'common', hue: 18, sat: 1.15 },
      { id: 'temple_treant', name: '菩提古树灵', shape: 'golem', spriteId: 'monster_treant', color: '#9ee09e', rarity: 'elite', hue: -28, sat: 1.15 },
    ],
    bosses: [
      { id: 'temple_golden_roc', name: '迦楼罗金鹏', title: '古刹护法', shape: 'bird', spriteId: 'monster_golden_roc', color: '#ffd96e', rarity: 'boss', hue: -12, sat: 1.2 },
      { id: 'monster_jade_buddha', name: '古刹镇魔佛傀', title: '镇刹古尊', shape: 'golem', spriteId: 'monster_jade_buddha', color: '#7cf2c8', rarity: 'ancient' },
    ],
  },
  {
    realmIndex: 27,
    name: '鸿蒙天界',
    skyTop: '#08181c',
    skyBottom: '#15363a',
    mist: 'rgba(92, 224, 212, 0.16)',
    mountainFar: '#102b2e',
    mountainNear: '#0a1c1f',
    accent: '#68e8dc',
    bgTint: 'rgba(64, 180, 170, 0.22)',
    weather: 'lightning',
    mobs: [
      { id: 'celestial_qilin_cub', name: '天界瑞兽卫', shape: 'dragon', spriteId: 'monster_qilin', color: '#74f5e4', rarity: 'elite', hue: -18, sat: 1.2 },
      { id: 'celestial_tiger', name: '玄霄镇门虎', shape: 'fox', spriteId: 'monster_white_tiger', color: '#98f5ff', rarity: 'elite', hue: -32, sat: 1.2 },
      { id: 'celestial_sword', name: '天宫执法剑', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#ffe68a', rarity: 'elite', hue: 145, sat: 1.2 },
      { id: 'celestial_dragon_guard', name: '鸿蒙天龙卫', shape: 'dragon', spriteId: 'monster_astral_dragon', color: '#70f2e6', rarity: 'elite', hue: 118, sat: 1.2 },
    ],
    bosses: [
      { id: 'monster_celestial_general', name: '天界玄甲神将', title: '天门统帅', shape: 'golem', spriteId: 'monster_celestial_general', color: '#70f2e8', rarity: 'boss' },
      { id: 'monster_chaos_phoenix', name: '混沌幽冥凰', title: '天界古祖', shape: 'bird', spriteId: 'monster_chaos_phoenix', color: '#ff8ad4', rarity: 'ancient' },
    ],
  },
];

export interface EndlessSovereignConfig {
  index: number;
  id: string;
  name: string;
  title: string;
  shape: MonsterShape;
  spriteId: MonsterSpriteId;
  color: string;
  realmIndex: number;
  hue?: number;
  sat?: number;
}

/** 无尽历练 6 尊专属天尊（无尽镇妖塔 / 无尽剑碑 / 无尽猎场共通现身并收录入万妖图鉴） */
export const ENDLESS_SOVEREIGNS: EndlessSovereignConfig[] = [
  {
    index: 1,
    id: 'endless_sov_1',
    name: '无尽虚空剑帝',
    title: '无尽天尊 · 剑域主宰',
    shape: 'swordspirit',
    spriteId: 'monster_void_emperor',
    color: '#c89eff',
    realmIndex: 24,
  },
  {
    index: 2,
    id: 'endless_sov_2',
    name: '无尽血海修罗',
    title: '无尽天尊 · 轮回魔帝',
    shape: 'demon',
    spriteId: 'monster_blood_asura',
    color: '#ff5274',
    realmIndex: 25,
  },
  {
    index: 3,
    id: 'endless_sov_3',
    name: '无尽古刹金佛',
    title: '无尽天尊 · 镇魔古佛',
    shape: 'golem',
    spriteId: 'monster_jade_buddha',
    color: '#f5d26e',
    realmIndex: 26,
  },
  {
    index: 4,
    id: 'endless_sov_4',
    name: '无尽天界神将',
    title: '无尽天尊 · 天门玄甲',
    shape: 'golem',
    spriteId: 'monster_celestial_general',
    color: '#6ef2e6',
    realmIndex: 27,
  },
  {
    index: 5,
    id: 'endless_sov_5',
    name: '无尽沧海玄鲲',
    title: '无尽天尊 · 归墟巨祖',
    shape: 'dragon',
    spriteId: 'monster_abyss_leviathan',
    color: '#6cc8ff',
    realmIndex: 25,
  },
  {
    index: 6,
    id: 'endless_sov_6',
    name: '无尽混沌冥凰',
    title: '无尽天尊 · 幽冥祖凰',
    shape: 'bird',
    spriteId: 'monster_chaos_phoenix',
    color: '#ff8ad4',
    realmIndex: 27,
  },
];

export interface HerbTrialConfig {
  stage: number;
  name: string;
  title: string;
  recommendedFloor: number;
  realmIndex: number;
  waves: number;
  herbReward: Decimal;
  repeatHerbReward: Decimal;
  unlockPillId?: PillId;
  unlockRewardText?: string;
  powerScaleFloor: number;
  spriteId: MonsterSpriteId;
  color: string;
}

/** 灵药秘境 · 丹王试炼（3 波密集 1v4 妖潮连战不回满血，首通解锁 10 味古丹方并赐大量灵草） */
export const HERB_TRIALS: HerbTrialConfig[] = [
  {
    stage: 1,
    name: '青藤药园妖潮',
    title: '灵药秘境 · 一阶',
    recommendedFloor: HERB_TRIAL_FLOORS[0],
    realmIndex: 11,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[0]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[0]),
    unlockPillId: 'jiuzhuan',
    unlockRewardText: '丹方：九转神通丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[0],
    spriteId: 'monster_treant',
    color: '#ff96cc',
  },
  {
    stage: 2,
    name: '万毒瘴泽虫潮',
    title: '灵药秘境 · 二阶',
    recommendedFloor: HERB_TRIAL_FLOORS[1],
    realmIndex: 12,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[1]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[1]),
    unlockPillId: 'hunyuan',
    unlockRewardText: '丹方：混元御兽丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[1],
    spriteId: 'monster_scorpion_king',
    color: '#82eb6a',
  },
  {
    stage: 3,
    name: '雷池仙草劫',
    title: '灵药秘境 · 三阶',
    recommendedFloor: HERB_TRIAL_FLOORS[2],
    realmIndex: 7,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[2]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[2]),
    unlockPillId: 'zixiao',
    unlockRewardText: '丹方：紫霄天雷丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[2],
    spriteId: 'monster_thunder_bull',
    color: '#a892ff',
  },
  {
    stage: 4,
    name: '丹渊赤炎潮',
    title: '灵药秘境 · 四阶',
    recommendedFloor: HERB_TRIAL_FLOORS[3],
    realmIndex: 13,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[3]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[3]),
    unlockPillId: 'niepan',
    unlockRewardText: '丹方：不死涅槃丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[3],
    spriteId: 'monster_lava_golem',
    color: '#ff7092',
  },
  {
    stage: 5,
    name: '昆仑蟠桃劫',
    title: '灵药秘境 · 五阶',
    recommendedFloor: HERB_TRIAL_FLOORS[4],
    realmIndex: 20,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[4]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[4]),
    unlockPillId: 'taixu_pill',
    unlockRewardText: '丹方：太虚凝神丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[4],
    spriteId: 'monster_qilin',
    color: '#ffe072',
  },
  {
    stage: 6,
    name: '太初道果潮',
    title: '灵药秘境 · 六阶',
    recommendedFloor: HERB_TRIAL_FLOORS[5],
    realmIndex: 19,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[5]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[5]),
    unlockPillId: 'hongmeng_pill',
    unlockRewardText: '至尊丹方：鸿蒙造化丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[5],
    spriteId: 'monster_primordial_god',
    color: '#8cfff4',
  },
  {
    stage: 7,
    name: '太初瑶池药潮',
    title: '灵药秘境 · 七阶',
    recommendedFloor: HERB_TRIAL_FLOORS[6],
    realmIndex: 18,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[6]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[6]),
    unlockPillId: 'taichu_dan',
    unlockRewardText: '古丹方：太初混元丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[6],
    spriteId: 'monster_void_serpent',
    color: '#74fff0',
  },
  {
    stage: 8,
    name: '大道祖脉药潮',
    title: '灵药秘境 · 八阶',
    recommendedFloor: HERB_TRIAL_FLOORS[7],
    realmIndex: 20,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[7]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[7]),
    unlockPillId: 'dadao_dan',
    unlockRewardText: '古丹方：大道造化丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[7],
    spriteId: 'monster_astral_dragon',
    color: '#ffe072',
  },
  {
    stage: 9,
    name: '混沌神渊药潮',
    title: '灵药秘境 · 九阶',
    recommendedFloor: HERB_TRIAL_FLOORS[8],
    realmIndex: 22,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[8]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[8]),
    unlockPillId: 'hundun_yan',
    unlockRewardText: '古丹方：混沌衍天丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[8],
    spriteId: 'monster_chaos_beast',
    color: '#d1adff',
  },
  {
    stage: 10,
    name: '万劫药祖妖潮',
    title: '灵药秘境 · 十阶',
    recommendedFloor: HERB_TRIAL_FLOORS[9],
    realmIndex: 23,
    waves: 3,
    herbReward: getHerbTrialFirstReward(HERB_TRIAL_FLOORS[9]),
    repeatHerbReward: getHerbTrialRepeatReward(HERB_TRIAL_FLOORS[9]),
    unlockPillId: 'wanjie_dan',
    unlockRewardText: '古丹方：万劫不灭丹',
    powerScaleFloor: HERB_TRIAL_FLOORS[9],
    spriteId: 'monster_chaos_lord',
    color: '#ff9e7d',
  },
];

/**
 * 四大历练无尽冲层统一「曲线指数 + 每 5 阶小门槛」推荐层数：
 * - 按每阶固定指数倍率（1.24×~1.28×）成长，匹配主线无限层数与玩家星图/飞升指数曲线；
 * - 每满 5 阶叠加一次 ×1.18 阶梯小门槛（曲线 → 阶梯 → 曲线），保持持续冲关挑战感；
 * - 按量级取整到干净的整百 / 整五百 / 整千 / 整万层数，推荐战力与奖励同源缩放。
 */
export function calcEndlessTrialFloor(
  anchorFloor: number,
  extraStage: number,
  perStageGrowth: number
): number {
  const k = Math.max(1, Math.floor(extraStage));
  const stepTiers = Math.floor(k / 5);
  const raw = anchorFloor * Math.pow(perStageGrowth, k) * Math.pow(1.18, stepTiers);
  const capped = Math.min(1e8, raw);
  if (capped < 10000) return Math.round(capped / 100) * 100;
  if (capped < 100000) return Math.round(capped / 500) * 500;
  if (capped < 1000000) return Math.round(capped / 1000) * 1000;
  return Math.round(capped / 10000) * 10000;
}

/** 获取灵药秘境第 stage 阶配置（1~10 为固定 10 阶，11+ 自动进入无尽药境） */
export function getHerbTrialConfig(stage: number): HerbTrialConfig {
  const s = Math.max(1, Math.floor(stage));
  if (s <= HERB_TRIALS.length) {
    return HERB_TRIALS[s - 1];
  }
  const base = HERB_TRIALS[(s - 1) % HERB_TRIALS.length];
  const extra = s - HERB_TRIALS.length;
  const recFloor = calcEndlessTrialFloor(9500, extra, 1.26);
  return {
    ...base,
    stage: s,
    title: `无尽药境 · 第${s}阶`,
    recommendedFloor: recFloor,
    powerScaleFloor: recFloor,
    herbReward: getHerbTrialFirstReward(recFloor),
    repeatHerbReward: getHerbTrialRepeatReward(recFloor),
    unlockPillId: undefined,
    unlockRewardText: undefined,
  };
}

export interface SwordTrialConfig {
  stage: number;
  name: string;
  title: string;
  recommendedFloor: number;
  realmIndex: number;
  timeLimitSec: number;
  unlockSkillId?: ActiveSkillId;
  unlockRewardText?: string;
  powerScaleFloor: number;
  spriteId: MonsterSpriteId;
  color: string;
  hue?: number;
  sat?: number;
}

/** 古剑试炼 · 剑碑争锋（20 秒极速输出竞速，首通解锁 6 门高阶主动神通） */
export const SWORD_TRIALS: SwordTrialConfig[] = [
  {
    stage: 1,
    name: '裂空古剑碑',
    title: '古剑试炼 · 一碑',
    recommendedFloor: 150,
    realmIndex: 3,
    timeLimitSec: 20,
    unlockSkillId: 'void_cleave',
    unlockRewardText: '主动神通：裂空斩仙剑',
    powerScaleFloor: 150,
    spriteId: 'monster_swordspirit',
    color: '#6df2cb',
    hue: -115,
    sat: 1.2,
  },
  {
    stage: 2,
    name: '九幽冥火碑',
    title: '古剑试炼 · 二碑',
    recommendedFloor: 450,
    realmIndex: 10,
    timeLimitSec: 20,
    unlockSkillId: 'nether_flames',
    unlockRewardText: '主动神通：九幽冥火阵',
    powerScaleFloor: 450,
    spriteId: 'monster_sword_golem',
    color: '#ff6e8a',
    hue: 85,
    sat: 1.35,
  },
  {
    stage: 3,
    name: '太清护道碑',
    title: '古剑试炼 · 三碑',
    recommendedFloor: 950,
    realmIndex: 16,
    timeLimitSec: 20,
    unlockSkillId: 'dao_aegis',
    unlockRewardText: '主动神通：太清护道剑阵',
    powerScaleFloor: 950,
    spriteId: 'monster_star_sword',
    color: '#68f0cf',
    hue: -45,
    sat: 1.25,
  },
  {
    stage: 4,
    name: '紫霄天劫碑',
    title: '古剑试炼 · 四碑',
    recommendedFloor: 1800,
    realmIndex: 23,
    timeLimitSec: 20,
    unlockSkillId: 'heaven_tribulation',
    unlockRewardText: '主动神通：天劫紫霄神雷',
    powerScaleFloor: 1800,
    spriteId: 'monster_sword_lord',
    color: '#b684e8',
    hue: 22,
    sat: 1.3,
  },
  {
    stage: 5,
    name: '万兽共鸣碑',
    title: '古剑试炼 · 五碑',
    recommendedFloor: 3200,
    realmIndex: 17,
    timeLimitSec: 20,
    unlockSkillId: 'beast_roar',
    unlockRewardText: '主动神通：万兽共鸣天啸',
    powerScaleFloor: 3200,
    spriteId: 'monster_white_tiger',
    color: '#ffe072',
    hue: 175,
    sat: 1.2,
  },
  {
    stage: 6,
    name: '鸿蒙开天碑',
    title: '古剑试炼 · 六碑',
    recommendedFloor: 5400,
    realmIndex: 19,
    timeLimitSec: 20,
    unlockSkillId: 'primordial_slash',
    unlockRewardText: '至尊神通：鸿蒙开天一剑',
    powerScaleFloor: 5400,
    spriteId: 'monster_sword_lord',
    color: '#94fff6',
    hue: -110,
    sat: 1.3,
  },
];

/** 获取古剑试炼第 stage 碑配置（1~6 为固定 6 碑，7+ 自动进入无尽剑碑并轮换 6 尊无尽天尊） */
export function getSwordTrialConfig(stage: number): SwordTrialConfig {
  const s = Math.max(1, Math.floor(stage));
  if (s <= SWORD_TRIALS.length) {
    return SWORD_TRIALS[s - 1];
  }
  const extra = s - SWORD_TRIALS.length;
  const sov = ENDLESS_SOVEREIGNS[(extra - 1) % ENDLESS_SOVEREIGNS.length];
  const recFloor = calcEndlessTrialFloor(5400, extra, 1.28);
  return {
    stage: s,
    name: sov.name,
    title: `无尽剑碑 · 第${s}碑`,
    recommendedFloor: recFloor,
    realmIndex: sov.realmIndex,
    timeLimitSec: 20,
    powerScaleFloor: recFloor,
    spriteId: sov.spriteId,
    color: sov.color,
    hue: sov.hue,
    sat: sov.sat,
    unlockSkillId: undefined,
    unlockRewardText: undefined,
  };
}

export interface HuntTrialConfig {
  stage: number;
  name: string;
  title: string;
  recommendedFloor: number;
  realmIndex: number;
  minDropRarity: RarityId;
  unlockRewardText?: string;
  unlockPassiveId?: PassiveSkillId;
  unlockPetId?: PetId;
  powerScaleFloor: number;
  bossA: { name: string; spriteId: MonsterSpriteId; shape: MonsterShape; color: string; hue?: number; sat?: number };
  bossB: { name: string; spriteId: MonsterSpriteId; shape: MonsterShape; color: string; hue?: number; sat?: number };
}

/** 洪荒猎场 · 双王绝境（双古神同屏夹击，解锁猎场专属被动、本命灵兽与终极全攻血独立+15%） */
export const HUNT_TRIALS: HuntTrialConfig[] = [
  {
    stage: 1,
    name: '冰火双煞围猎',
    title: '洪荒猎场 · 一阶',
    recommendedFloor: 240,
    realmIndex: 2,
    minDropRarity: 4,
    unlockPassiveId: 'hunt_pass_slayer',
    unlockRewardText: '被动：猎妖战意诀',
    powerScaleFloor: 240,
    bossA: { name: '赤焰天狐王', spriteId: 'monster_fire_fox', shape: 'fox', color: '#ff7b52' },
    bossB: { name: '极冰玄蛟王', spriteId: 'monster_ice_serpent', shape: 'serpent', color: '#69d2ff' },
  },
  {
    stage: 2,
    name: '雪岭双凤争鸣',
    title: '洪荒猎场 · 二阶',
    recommendedFloor: 680,
    realmIndex: 5,
    minDropRarity: 5,
    unlockPetId: 'ice_phoenix',
    unlockRewardText: '灵兽：玄冥冰凤',
    powerScaleFloor: 680,
    bossA: { name: '玄冥冰凤尊', spriteId: 'monster_ice_phoenix', shape: 'bird', color: '#8ae8ff' },
    bossB: { name: '焚天赤凰尊', spriteId: 'monster_phoenix', shape: 'bird', color: '#ff8a5c' },
  },
  {
    stage: 3,
    name: '归墟龙鹏双霸',
    title: '洪荒猎场 · 三阶',
    recommendedFloor: 1400,
    realmIndex: 21,
    minDropRarity: 6,
    unlockRewardText: '保底圣品法宝 · 洪荒威名',
    powerScaleFloor: 1400,
    bossA: { name: '归墟沧渊龙', spriteId: 'monster_dragon', shape: 'dragon', color: '#68b2ff', hue: -68, sat: 1.3 },
    bossB: { name: '扶摇金翅鹏', spriteId: 'monster_golden_roc', shape: 'bird', color: '#ffd266' },
  },
  {
    stage: 4,
    name: '不周虎猿合击',
    title: '洪荒猎场 · 四阶',
    recommendedFloor: 2600,
    realmIndex: 22,
    minDropRarity: 7,
    unlockPassiveId: 'hunt_pass_devour',
    unlockRewardText: '被动：洪荒吞天功',
    powerScaleFloor: 2600,
    bossA: { name: '监兵白虎尊', spriteId: 'monster_white_tiger', shape: 'fox', color: '#ffad72', hue: 168, sat: 1.2 },
    bossB: { name: '不周通天猿', spriteId: 'monster_ape_king', shape: 'ape', color: '#ffb468', hue: -65, sat: 1.3 },
  },
  {
    stage: 5,
    name: '混沌雷煞双魔',
    title: '洪荒猎场 · 五阶',
    recommendedFloor: 4400,
    realmIndex: 18,
    minDropRarity: 9,
    unlockPetId: 'chaos_beast',
    unlockRewardText: '灵兽：混沌饕餮',
    powerScaleFloor: 4400,
    bossA: { name: '混沌饕餮祖', spriteId: 'monster_chaos_beast', shape: 'ape', color: '#ff9668' },
    bossB: { name: '紫霄雷帝尊', spriteId: 'monster_thunder_lord', shape: 'demon', color: '#c49eff', hue: 42, sat: 1.3 },
  },
  {
    stage: 6,
    name: '太初双帝终猎',
    title: '洪荒猎场 · 六阶',
    recommendedFloor: 7200,
    realmIndex: 23,
    minDropRarity: 11,
    unlockRewardText: '永久特权：全攻血独立 +15%',
    powerScaleFloor: 7200,
    bossA: { name: '太初大道尊', spriteId: 'monster_primordial_god', shape: 'demon', color: '#94fff6', hue: 135, sat: 1.25 },
    bossB: { name: '混沌无相祖', spriteId: 'monster_chaos_lord', shape: 'demon', color: '#ff7098', hue: -35, sat: 1.35 },
  },
];

/** 获取洪荒猎场第 stage 阶配置（1~6 为固定 6 阶，7+ 自动进入无尽猎场并轮换无尽天尊双王） */
export function getHuntTrialConfig(stage: number): HuntTrialConfig {
  const s = Math.max(1, Math.floor(stage));
  if (s <= HUNT_TRIALS.length) {
    return HUNT_TRIALS[s - 1];
  }
  const extra = s - HUNT_TRIALS.length;
  const idxA = (extra - 1) % ENDLESS_SOVEREIGNS.length;
  const idxB = (idxA + 3) % ENDLESS_SOVEREIGNS.length;
  const sovA = ENDLESS_SOVEREIGNS[idxA];
  const sovB = ENDLESS_SOVEREIGNS[idxB];
  const recFloor = calcEndlessTrialFloor(7200, extra, 1.26);
  return {
    stage: s,
    name: `${sovA.name} · ${sovB.name}`,
    title: `无尽猎场 · 第${s}阶`,
    recommendedFloor: recFloor,
    realmIndex: sovA.realmIndex,
    minDropRarity: 11 as RarityId,
    powerScaleFloor: recFloor,
    bossA: {
      name: sovA.name,
      spriteId: sovA.spriteId,
      shape: sovA.shape,
      color: sovA.color,
      hue: sovA.hue,
      sat: sovA.sat,
    },
    bossB: {
      name: sovB.name,
      spriteId: sovB.spriteId,
      shape: sovB.shape,
      color: sovB.color,
      hue: sovB.hue,
      sat: sovB.sat,
    },
    unlockPassiveId: undefined,
    unlockPetId: undefined,
    unlockRewardText: undefined,
  };
}

export interface TowerStageConfig {
  stage: number;
  id: string;
  name: string;
  title: string;
  recommendedFloor: number;
  realmIndex: number;
  minDropRarity: RarityId;
  shape: MonsterShape;
  spriteId: MonsterSpriteId;
  color: string;
  hue?: number;
  sat?: number;
  powerScaleFloor: number;
  unlockRewardText?: string;
}

/** 镇妖塔 12 关专属试炼至尊 Boss（每重首通解锁专属被动功法或传说本命灵兽，并赠保底高品法宝与灵石灵草） */
export const TOWER_STAGES: TowerStageConfig[] = [
  {
    stage: 1,
    id: 'tower_1',
    name: '青丘天狐圣祖',
    title: '镇妖塔 · 第一重',
    recommendedFloor: 60,
    realmIndex: 0,
    minDropRarity: 3,
    shape: 'fox',
    spriteId: 'monster_fox_king',
    color: '#6effd8',
    hue: 24,
    sat: 1.25,
    powerScaleFloor: 60,
    unlockRewardText: '被动：青丘幻影诀',
  },
  {
    stage: 2,
    id: 'tower_2',
    name: '玄冥覆海蛟皇',
    title: '镇妖塔 · 第二重',
    recommendedFloor: 180,
    realmIndex: 1,
    minDropRarity: 4,
    shape: 'serpent',
    spriteId: 'monster_ice_serpent',
    color: '#6ec8ff',
    hue: 22,
    sat: 1.3,
    powerScaleFloor: 180,
    unlockRewardText: '灵兽：太虚应龙',
  },
  {
    stage: 3,
    id: 'tower_3',
    name: '九阳焚天凤祖',
    title: '镇妖塔 · 第三重',
    recommendedFloor: 380,
    realmIndex: 2,
    minDropRarity: 4,
    shape: 'bird',
    spriteId: 'monster_phoenix',
    color: '#ff9652',
    hue: 16,
    sat: 1.3,
    powerScaleFloor: 380,
    unlockRewardText: '被动：焚天烈阳功',
  },
  {
    stage: 4,
    id: 'tower_4',
    name: '太阿诛仙剑尊',
    title: '镇妖塔 · 第四重',
    recommendedFloor: 700,
    realmIndex: 3,
    minDropRarity: 5,
    shape: 'swordspirit',
    spriteId: 'monster_sword_lord',
    color: '#e08cff',
    hue: 28,
    sat: 1.3,
    powerScaleFloor: 700,
    unlockRewardText: '被动：诛仙剑心经',
  },
  {
    stage: 5,
    id: 'tower_5',
    name: '庚金白虎圣祖',
    title: '镇妖塔 · 第五重',
    recommendedFloor: 1200,
    realmIndex: 5,
    minDropRarity: 5,
    shape: 'fox',
    spriteId: 'monster_white_tiger',
    color: '#9cf4ff',
    hue: -18,
    sat: 1.25,
    powerScaleFloor: 1200,
    unlockRewardText: '灵兽：庚金白虎',
  },
  {
    stage: 6,
    id: 'tower_6',
    name: '幽冥轮回鬼帝',
    title: '镇妖塔 · 第六重',
    recommendedFloor: 1900,
    realmIndex: 6,
    minDropRarity: 6,
    shape: 'demon',
    spriteId: 'monster_nether_king',
    color: '#ff668e',
    hue: -26,
    sat: 1.35,
    powerScaleFloor: 1900,
    unlockRewardText: '被动：九幽噬魂诀',
  },
  {
    stage: 7,
    id: 'tower_7',
    name: '太初墨玉麒麟',
    title: '镇妖塔 · 第七重',
    recommendedFloor: 2900,
    realmIndex: 9,
    minDropRarity: 7,
    shape: 'dragon',
    spriteId: 'monster_qilin',
    color: '#6effdc',
    hue: 42,
    sat: 1.25,
    powerScaleFloor: 2900,
    unlockRewardText: '灵兽：碧玉麒麟',
  },
  {
    stage: 8,
    id: 'tower_8',
    name: '九霄紫电雷帝',
    title: '镇妖塔 · 第八重',
    recommendedFloor: 4200,
    realmIndex: 7,
    minDropRarity: 7,
    shape: 'demon',
    spriteId: 'monster_thunder_lord',
    color: '#9ec2ff',
    hue: 38,
    sat: 1.35,
    powerScaleFloor: 4200,
    unlockRewardText: '被动：九霄御雷法',
  },
  {
    stage: 9,
    id: 'tower_9',
    name: '阿修罗血海魔皇',
    title: '镇妖塔 · 第九重',
    recommendedFloor: 6000,
    realmIndex: 10,
    minDropRarity: 8,
    shape: 'bat',
    spriteId: 'monster_bat_king',
    color: '#ff4874',
    hue: 145,
    sat: 1.4,
    powerScaleFloor: 6000,
    unlockRewardText: '灵兽：九阳赤凰',
  },
  {
    stage: 10,
    id: 'tower_10',
    name: '太虚星穹祖龙',
    title: '镇妖塔 · 第十重',
    recommendedFloor: 8400,
    realmIndex: 4,
    minDropRarity: 9,
    shape: 'dragon',
    spriteId: 'monster_astral_dragon',
    color: '#ffd86e',
    hue: -28,
    sat: 1.3,
    powerScaleFloor: 8400,
    unlockRewardText: '被动：太虚星河录',
  },
  {
    stage: 11,
    id: 'tower_11',
    name: '混元无极魔祖',
    title: '镇妖塔 · 第十一重',
    recommendedFloor: 11500,
    realmIndex: 8,
    minDropRarity: 10,
    shape: 'demon',
    spriteId: 'monster_chaos_lord',
    color: '#ff7098',
    hue: -35,
    sat: 1.35,
    powerScaleFloor: 11500,
    unlockRewardText: '灵兽：扶摇金鹏',
  },
  {
    stage: 12,
    id: 'tower_12',
    name: '大道鸿蒙天尊',
    title: '镇妖塔 · 第十二重',
    recommendedFloor: 15500,
    realmIndex: 19,
    minDropRarity: 11,
    shape: 'demon',
    spriteId: 'monster_primordial_god',
    color: '#a8fff6',
    hue: 162,
    sat: 1.3,
    powerScaleFloor: 15500,
    unlockRewardText: '至尊被动：鸿蒙大道诀',
  },
];

/** 获取镇妖塔第 stage 关配置（1~12 为固定 12 尊试炼 Boss，13+ 自动进入无尽镇妖轮回并轮换 6 尊无尽天尊） */
export function getTowerStageConfig(stage: number): TowerStageConfig {
  const s = Math.max(1, Math.floor(stage));
  if (s <= TOWER_STAGES.length) {
    return TOWER_STAGES[s - 1];
  }
  const extra = s - TOWER_STAGES.length;
  const sov = ENDLESS_SOVEREIGNS[(extra - 1) % ENDLESS_SOVEREIGNS.length];
  const recFloor = calcEndlessTrialFloor(15500, extra, 1.24);
  return {
    stage: s,
    id: sov.id,
    name: sov.name,
    title: `无尽镇妖 · 第${s}重`,
    recommendedFloor: recFloor,
    realmIndex: sov.realmIndex,
    minDropRarity: 11 as RarityId,
    shape: sov.shape,
    spriteId: sov.spriteId,
    color: sov.color,
    hue: sov.hue,
    sat: sov.sat,
    powerScaleFloor: recFloor,
    unlockRewardText: '',
  };
}

function getTrialPowerScaleFloor(mode: ChallengeMode, stage: number): number {
  if (mode === 'tower') return getTowerStageConfig(stage).powerScaleFloor;
  if (mode === 'herb') return getHerbTrialConfig(stage).powerScaleFloor;
  if (mode === 'sword') return getSwordTrialConfig(stage).powerScaleFloor;
  return getHuntTrialConfig(stage).powerScaleFloor;
}

/** 计算四大历练各阶推荐战力基准（与玩家分数幂律战力评分及战力锚点 100% 同源同标尺） */
export function getTrialRecommendedPower(mode: ChallengeMode, stage: number): Decimal {
  return getFloorPowerAnchor(getTrialPowerScaleFloor(mode, stage), getTrialModePowerFactor(mode));
}

/** 获取四大历练各阶战力锚定的灵石奖励基准 */
export function getTrialStoneReward(mode: ChallengeMode, stage: number): Decimal {
  return getFloorTrialStoneReward(getTrialPowerScaleFloor(mode, stage), mode);
}

/** 获取四大历练各阶战力锚定的修为奖励基准 */
export function getTrialQiReward(mode: ChallengeMode, stage: number): Decimal {
  return getFloorTrialQiReward(getTrialPowerScaleFloor(mode, stage), mode);
}

export function getSecretRealmTheme(floor: number): SecretRealmTheme {
  const index = Math.floor((Math.max(1, floor) - 1) / 10) % SECRET_REALMS.length;
  return SECRET_REALMS[index];
}

export function getSecretRealmByIndex(realmIndex: number): SecretRealmTheme {
  return SECRET_REALMS.find((r) => r.realmIndex === realmIndex) ?? SECRET_REALMS[0];
}

export function getSkillUpgradeCost(skillId: SkillId, currentLevel: number): Decimal {
  const def = SKILLS[skillId];
  return decRound(D(def.baseCost).mul(softExpScaleBig(currentLevel, def.costGrowth, 12)));
}

export function getSlotEnhanceCost(enhanceLevel: number): Decimal {
  return decRound(D(50).mul(softExpScaleBig(enhanceLevel, 1.48, 14)));
}

/** 无界安全的丹炉炼宝费用（与 floorEconScale 同步，全层保持约 20 只野怪灵石） */
export function getForgeCost(floor: number): Decimal {
  return decRound(floorEconScale(floor).mul(78));
}

export type BulkMode = '1' | '10' | '100' | 'max';

export interface BulkPlan {
  count: number; // 展示/将执行的升级次数
  cost: Decimal; // 总灵石消耗
  canAfford: boolean;
}

const BULK_EXACT_TAIL = 24;

/**
 * 计算 [startLv, startLv + count - 1] 区间升级总费用：
 * - count <= 24 逐项精确累加
 * - count > 24 对末 24 项精确累加 + 前段长尾使用局部等比级数闭式估算（高精度且 < 0.05ms）
 */
function sumUpgradeRange(
  startLv: number,
  count: number,
  costFn: (lv: number) => Decimal
): Decimal {
  if (count <= 0) return ZERO;
  if (count <= BULK_EXACT_TAIL) {
    let sum = ZERO;
    for (let i = 0; i < count; i += 1) {
      sum = sum.add(safeDec(costFn(startLv + i), 0));
    }
    return sum;
  }

  const tailStart = startLv + count - BULK_EXACT_TAIL;
  let tailSum = ZERO;
  for (let i = 0; i < BULK_EXACT_TAIL; i += 1) {
    tailSum = tailSum.add(safeDec(costFn(tailStart + i), 0));
  }

  const prefixCount = count - BULK_EXACT_TAIL;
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

/** 精确计算单资源（灵石）在 ×1 / ×10 / ×100 / 最高 模式下的升级次数与总消耗（O(log N) 二分 + 精确末段求和，支持一次买数十万级且永不卡顿） */
export function calcBulkUpgrade(
  currentLevel: number,
  maxLevel: number,
  stones: DecimalSource,
  mode: BulkMode,
  costFn: (lv: number) => Decimal
): BulkPlan {
  const budget = safeDec(stones, 0);
  const startLv = Math.max(0, Math.floor(currentLevel));
  const remaining = Math.max(0, Math.floor(maxLevel) - startLv);
  if (remaining <= 0) {
    return { count: 0, cost: ZERO, canAfford: false };
  }

  if (mode !== 'max') {
    const target = Math.min(remaining, Number(mode));
    const total = sumUpgradeRange(startLv, target, costFn);
    return { count: target, cost: total, canAfford: total.gt(0) && budget.gte(total) };
  }

  const first = safeDec(costFn(startLv), 0);
  if (first.lte(0)) {
    return { count: 0, cost: ZERO, canAfford: false };
  }
  if (first.gt(budget)) {
    return { count: 1, cost: first, canAfford: false };
  }

  // 小批量（<= 200 级）直接精确循环，0 误差且极快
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

  // 超大批量：先用 O(log N) 倍增 + 单项二分锁定单级不超过预算的最大步数 maxSingle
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
  let l = loS;
  let r = hiS;
  while (l < r) {
    const mid = l + Math.ceil((r - l) / 2);
    if (safeDec(costFn(startLv + mid - 1), 0).lte(budget)) {
      l = mid;
    } else {
      r = mid - 1;
    }
  }
  const maxSingle = l;

  let loB = 200;
  let loCost = total;
  let hiB = maxSingle;
  const costAtHi = sumUpgradeRange(startLv, hiB, costFn);
  if (costAtHi.lte(budget)) {
    return { count: hiB, cost: costAtHi, canAfford: true };
  }

  // 利用顶部局部公比将二分窗口一步收窄到 ±32 级内
  const cTop = safeDec(costFn(startLv + maxSingle - 1), 0);
  const cTopPrev = safeDec(costFn(startLv + maxSingle - 2), 0);
  const localR = cTopPrev.gt(0) ? decRatio(cTop, cTopPrev, 100) : 1;
  if (localR > 1.001) {
    const back = Math.ceil(Math.log(localR / (localR - 1)) / Math.log(localR));
    const estLo = Math.max(loB, maxSingle - back - 32);
    const estHi = Math.min(hiB - 1, maxSingle - back + 32);
    if (estLo > loB) {
      const cLo = sumUpgradeRange(startLv, estLo, costFn);
      if (cLo.lte(budget)) {
        loB = estLo;
        loCost = cLo;
      }
    }
    if (estHi > loB && estHi < hiB) {
      const cHi = sumUpgradeRange(startLv, estHi, costFn);
      if (cHi.lte(budget)) {
        loB = estHi;
        loCost = cHi;
      } else {
        hiB = estHi;
      }
    }
  }

  let bestK = loB;
  let bestCost = loCost;
  let left = loB + 1;
  let right = hiB - 1;
  while (left <= right) {
    const mid = left + Math.floor((right - left) / 2);
    const midCost = sumUpgradeRange(startLv, mid, costFn);
    if (midCost.lte(budget)) {
      bestK = mid;
      bestCost = midCost;
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }
  return { count: bestK, cost: bestCost, canAfford: bestK > 0 && budget.gte(bestCost) };
}

export interface BulkPillPlan {
  count: number;
  herbs: Decimal;
  stones: Decimal;
  canAfford: boolean;
}

/** 精确计算炼丹双资源（灵草 + 灵石）在各档位下的炼服颗数与总消耗（O(log N) 大数二分，无步数硬顶） */
export function calcBulkPill(
  pillId: PillId,
  eaten: number,
  herbs: DecimalSource,
  stones: DecimalSource,
  mode: BulkMode
): BulkPillPlan {
  const meta = PILLS[pillId];
  const budgetH = safeDec(herbs, 0);
  const budgetS = safeDec(stones, 0);
  const startEaten = Math.max(0, Math.floor(eaten));
  const remaining = Math.max(0, meta.maxCount - startEaten);
  if (remaining <= 0) {
    return { count: 0, herbs: ZERO, stones: ZERO, canAfford: false };
  }

  const herbBase = D(meta.herbBaseCost);
  const stoneBase = D(meta.stoneBaseCost);
  const herbCostFn = (lv: number): Decimal => decRound(herbBase.mul(getPillScale(lv)));
  const stoneCostFn = (lv: number): Decimal => decRound(stoneBase.mul(getPillScale(lv)));

  if (mode !== 'max') {
    const target = Math.min(remaining, Number(mode));
    const totalH = sumUpgradeRange(startEaten, target, herbCostFn);
    const totalS = sumUpgradeRange(startEaten, target, stoneCostFn);
    return {
      count: target,
      herbs: totalH,
      stones: totalS,
      canAfford: totalH.lte(budgetH) && totalS.lte(budgetS),
    };
  }

  const one = getPillCost(pillId, startEaten);
  if (one.herbs.gt(budgetH) || one.stones.gt(budgetS)) {
    return { count: 1, herbs: one.herbs, stones: one.stones, canAfford: false };
  }

  const planH = calcBulkUpgrade(startEaten, meta.maxCount, budgetH, 'max', herbCostFn);
  const limitByH = planH.canAfford ? planH.count : 0;
  if (limitByH <= 0) {
    return { count: 1, herbs: one.herbs, stones: one.stones, canAfford: false };
  }

  const planS = calcBulkUpgrade(startEaten, startEaten + limitByH, budgetS, 'max', stoneCostFn);
  const finalCount = planS.canAfford ? planS.count : 0;
  if (finalCount <= 0) {
    return { count: 1, herbs: one.herbs, stones: one.stones, canAfford: false };
  }

  const totalH = finalCount === limitByH ? planH.cost : sumUpgradeRange(startEaten, finalCount, herbCostFn);
  const totalS = planS.cost;
  return {
    count: finalCount,
    herbs: totalH,
    stones: totalS,
    canAfford: totalH.lte(budgetH) && totalS.lte(budgetS),
  };
}
