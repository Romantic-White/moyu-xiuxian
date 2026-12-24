import type {
  ActiveSkillId,
  ElementRootId,
  EquipSlot,
  GearSetId,
  MonsterShape,
  MonsterSpriteId,
  PetId,
  PillId,
  RarityId,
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

export const REALM_STAGES = ['前期', '中期', '后期'] as const;

/** 经典九大境界总等级跨度：9 境界 × 300 级 = 2700（0~2699） */
export const CLASSIC_REALM_LEVEL_CAP = MAJOR_REALMS.length * REALM_STAGES.length * 100; // 2700

/**
 * 万层通用安全多项式成长曲线：
 * - Lv.1 → 1.015，Lv.10 → 32，Lv.100 → 1,986，Lv.1,000 → 35.8万，Lv.10,000 → 9,530万
 * - 即使打到 10 万层以上也绝不发生浮点 Infinity 溢出
 */
export function levelScale(lv: number): number {
  const n = Math.max(1, lv);
  return Math.pow(n, 1.45) * (1 + n * 0.015);
}

/** 根据无限道行等级返回纯境界名：0~2699 每 100 级一小阶、每 300 级一大境，2700+ 统一为鸿蒙 */
export function getRealmNameByLevel(playerLevel: number): string {
  const lv = Math.max(0, Math.floor(playerLevel));
  if (lv >= CLASSIC_REALM_LEVEL_CAP) {
    return '鸿蒙';
  }
  const major = MAJOR_REALMS[Math.floor(lv / 300)];
  const stage = REALM_STAGES[Math.floor((lv % 300) / 100)];
  return `${major}${stage}`;
}

/** 顶部与日志统一境界展示：如「炼气前期 Lv.68」「筑基前期 Lv.300」「鸿蒙 Lv.99999」 */
export function getRealmDisplay(playerLevel: number): string {
  const lv = Math.max(1, Math.floor(playerLevel));
  return `${getRealmNameByLevel(lv)} Lv.${lv}`;
}

export function getRealmMajorIndexByLevel(playerLevel: number): number {
  return Math.floor(Math.max(0, playerLevel) / 100);
}

/** 是否停在每 100 级的阶段渡劫瓶颈（Lv.99, 199, 299 ... 2699）；进入 2700 鸿蒙后无限自动升级 */
export function isAtTribulationCap(playerLevel: number, tribulationStage: number): boolean {
  if (playerLevel >= CLASSIC_REALM_LEVEL_CAP) return false;
  const capLevel = (tribulationStage + 1) * 100 - 1;
  return playerLevel >= capLevel;
}

/** 金丹前期（Lv.600）解锁自动渡劫 */
export const AUTO_BREAKTHROUGH_UNLOCK_LEVEL = 600;

export interface BreakthroughConfig {
  isMajor: boolean;
  successRate: number; // 固定成功率
  failLossRatio: number; // 失败损耗突破所需修为比例
}

/** 获取当前渡劫节点的固定概率与失败损耗 */
export function getBreakthroughConfig(playerLevel: number): BreakthroughConfig {
  const isMajor = playerLevel % 300 === 299;
  if (isMajor) {
    return { isMajor: true, successRate: 0.5, failLossRatio: 0.4 };
  }
  return { isMajor: false, successRate: 0.7, failLossRatio: 0.3 };
}

/** 升级到下一道行等级（或冲破当前百级阶段瓶颈）所需的修为 */
export function getQiRequired(playerLevel: number, tribulationStage: number): number {
  const lv = Math.max(1, playerLevel);
  const atCap = isAtTribulationCap(lv, tribulationStage);
  const isMajorJump = atCap && lv % 300 === 299;
  const base = 55 * Math.pow(lv, 1.52) * (1 + lv * 0.012);
  return Math.round(isMajorJump ? base * 3.0 : atCap ? base * 2.0 : base);
}

export const BASE_BAG_CAPACITY = 24;
export const BAG_EXPAND_STEP = 8;
export const MAX_BAG_CAPACITY = 120;

export function getBagExpandCost(currentCapacity: number): number {
  const stepIndex = Math.max(0, Math.floor((currentCapacity - BASE_BAG_CAPACITY) / BAG_EXPAND_STEP));
  return Math.round(120 * Math.pow(1.75, stepIndex));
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

export const RARITY_ORDER: RarityId[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

/**
 * 9 阶稀有度（全层皆有概率掉落，高稀有度全凭气运与低概率权重）：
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
    mult: 1.4,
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
    mult: 2.0,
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
    mult: 2.9,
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
    mult: 4.2,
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
    mult: 6.2,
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
    mult: 9.2,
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
    mult: 14.0,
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
    mult: 22.0,
    affixCount: 6,
    salvageMult: 280,
    weight: 0.015,
  },
};

export interface GearSetMeta {
  id: GearSetId;
  name: string;
  tag: string;
  color: string;
  bonus2Text: string;
  bonus4Text: string;
  mods2: StatModifier[];
  mods4: StatModifier[];
}

export const GEAR_SET_ORDER: GearSetId[] = ['qinglian', 'jiuxiao', 'xuanwu', 'taixu'];

export const GEAR_SETS: Record<GearSetId, GearSetMeta> = {
  qinglian: {
    id: 'qinglian',
    name: '青莲剑宗',
    tag: '青莲',
    color: '#5ed6ac',
    bonus2Text: '连击+10% 攻速+12%',
    bonus4Text: '攻击+22% 会伤+40%',
    mods2: [
      { stat: 'comboChance', kind: 'flat', value: 0.1 },
      { stat: 'atkSpeed', kind: 'pct', value: 0.12 },
    ],
    mods4: [
      { stat: 'atk', kind: 'pct', value: 0.22 },
      { stat: 'critMult', kind: 'flat', value: 0.4 },
    ],
  },
  jiuxiao: {
    id: 'jiuxiao',
    name: '九霄雷殿',
    tag: '九霄',
    color: '#6bb8f0',
    bonus2Text: '破甲+14% 神通+18%',
    bonus4Text: '神通+35% 会心+10%',
    mods2: [
      { stat: 'penetration', kind: 'flat', value: 0.14 },
      { stat: 'skillPowerPct', kind: 'flat', value: 0.18 },
    ],
    mods4: [
      { stat: 'skillPowerPct', kind: 'flat', value: 0.35 },
      { stat: 'critChance', kind: 'flat', value: 0.1 },
    ],
  },
  xuanwu: {
    id: 'xuanwu',
    name: '玄武镇岳',
    tag: '玄武',
    color: '#b684e8',
    bonus2Text: '减伤+10% 气血+18%',
    bonus4Text: '闪避+10% 吸血+8%',
    mods2: [
      { stat: 'dmgReduce', kind: 'flat', value: 0.1 },
      { stat: 'maxHp', kind: 'pct', value: 0.18 },
    ],
    mods4: [
      { stat: 'dodgeChance', kind: 'flat', value: 0.1 },
      { stat: 'lifesteal', kind: 'flat', value: 0.08 },
    ],
  },
  taixu: {
    id: 'taixu',
    name: '太虚丹阁',
    tag: '太虚',
    color: '#e5ae4d',
    bonus2Text: '修为+24% 财运+20%',
    bonus4Text: '气运+25% 灵兽+40%',
    mods2: [
      { stat: 'qiGainPct', kind: 'flat', value: 0.24 },
      { stat: 'stoneGainPct', kind: 'flat', value: 0.2 },
    ],
    mods4: [
      { stat: 'dropLuck', kind: 'flat', value: 0.25 },
      { stat: 'petPowerPct', kind: 'flat', value: 0.4 },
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
    prefixes: ['青冥', '霜华', '太阿', '紫霄', '赤虹', '玄霜', '流光', '诛仙', '青莲', '惊鸿'],
    nouns: ['长剑', '飞剑', '灵刃', '古剑', '剑匣', '寒锋'],
  },
  armor: {
    slot: 'armor',
    name: '法袍',
    short: '袍',
    primaryStat: 'maxHp',
    enhanceStatLabel: '气血',
    baseScale: 48,
    prefixes: ['云纹', '玄墨', '青丝', '天蚕', '星纱', '沧溟', '太虚', '九华', '素雪', '金缕'],
    nouns: ['道袍', '法衣', '鹤氅', '仙裳', '灵甲', '云衣'],
  },
  seal: {
    slot: 'seal',
    name: '法印',
    short: '印',
    primaryStat: 'def',
    enhanceStatLabel: '护体',
    baseScale: 6.5,
    prefixes: ['镇岳', '八卦', '灵龟', '玄武', '护心', '乾坤', '青铜', '赤铜', '不动', '金刚'],
    nouns: ['法印', '护心镜', '宝镜', '灵盾', '番天印', '道徽'],
  },
  jade: {
    slot: 'jade',
    name: '灵玉',
    short: '玉',
    primaryStat: 'atk',
    enhanceStatLabel: '攻击',
    baseScale: 5.2,
    prefixes: ['温润', '冰心', '墨翠', '凝神', '碧落', '瑶池', '太清', '灵犀', '九窍', '苍穹'],
    nouns: ['玉佩', '灵珏', '玉符', '道坠', '魂玉', '玉环'],
  },
  boots: {
    slot: 'boots',
    name: '灵履',
    short: '履',
    primaryStat: 'def',
    enhanceStatLabel: '护体',
    baseScale: 4.8,
    prefixes: ['御风', '踏云', '缩地', '惊雷', '青冥', '逐月', '流云', '凌波', '轻鸿', '逍遥'],
    nouns: ['云履', '仙靴', '道履', '风靴', '灵履', '星靴'],
  },
  artifact: {
    slot: 'artifact',
    name: '法宝',
    short: '宝',
    primaryStat: 'maxHp',
    enhanceStatLabel: '气血',
    baseScale: 38,
    prefixes: ['聚灵', '太极', '紫金', '混元', '山河', '东皇', '青灯', '玄黄', '玲珑', '九幽'],
    nouns: ['葫芦', '丹鼎', '宝塔', '浮尘', '玉笛', '星盘'],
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
};

export const MAX_EQUIPPED_SKILLS = 4;

export const ACTIVE_SKILL_ORDER: ActiveSkillId[] = [
  'sword_slash',
  'sky_thunder',
  'lotus_guard',
  'flame_ring',
  'myriad_swords',
  'blood_blade',
  'frost_bind',
  'star_fall',
];

export const SKILL_ORDER: SkillId[] = [
  ...ACTIVE_SKILL_ORDER,
  'spirit_focus',
  'iron_body',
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
    maxLevel: 50,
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
    maxLevel: 50,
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
    maxLevel: 40,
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
    maxLevel: 50,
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
    maxLevel: 50,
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
    maxLevel: 50,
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
    maxLevel: 50,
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
    maxLevel: 50,
    description: (lv) => `无视50%防御，全场星陨 ${Math.round(320 + lv * 38)}% 伤`,
  },
  spirit_focus: {
    id: 'spirit_focus',
    name: '聚灵心法',
    tag: '被动',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 1,
    baseCost: 85,
    costGrowth: 1.68,
    maxLevel: 50,
    description: (lv) => `修为+${lv * 8}% 财运+${lv * 7}% 气运+${lv * 5}%`,
  },
  iron_body: {
    id: 'iron_body',
    name: '金刚锻体',
    tag: '被动',
    kind: 'passive',
    cooldown: 0,
    unlockLevel: 15,
    baseCost: 240,
    costGrowth: 1.68,
    maxLevel: 50,
    description: (lv) => `气血+${lv * 6}% 护体+${lv * 6}% 减伤+${(lv * 0.8).toFixed(1)}%`,
  },
};

export interface ElementRootMeta {
  id: ElementRootId;
  name: string;
  glyph: string;
  color: string;
  summary: (lv: number) => string;
}

export const ELEMENT_ROOT_ORDER: ElementRootId[] = ['metal', 'wood', 'water', 'fire', 'earth'];

export const ELEMENT_ROOTS: Record<ElementRootId, ElementRootMeta> = {
  metal: {
    id: 'metal',
    name: '庚金灵根',
    glyph: '金',
    color: '#e5be67',
    summary: (lv) => `攻击+${lv * 4}% · 破甲+${(lv * 1.4).toFixed(1)}% · 连击+${(lv * 1.0).toFixed(1)}%`,
  },
  wood: {
    id: 'wood',
    name: '青木灵根',
    glyph: '木',
    color: '#5ec28f',
    summary: (lv) => `气血+${lv * 5}% · 吸血+${(lv * 0.6).toFixed(1)}% · 灵兽+${lv * 5}%`,
  },
  water: {
    id: 'water',
    name: '玄水灵根',
    glyph: '水',
    color: '#5ca9e6',
    summary: (lv) => `修为+${lv * 5}% · 冷却-${Math.min(35, lv * 1.2).toFixed(1)}% · 闪避+${(lv * 0.8).toFixed(1)}%`,
  },
  fire: {
    id: 'fire',
    name: '离火灵根',
    glyph: '火',
    color: '#eb7863',
    summary: (lv) => `神通+${lv * 5}% · 会心+${(lv * 1.0).toFixed(1)}% · 会伤+${lv * 4}%`,
  },
  earth: {
    id: 'earth',
    name: '厚土灵根',
    glyph: '土',
    color: '#c49d72',
    summary: (lv) => `护体+${lv * 6}% · 减伤+${(lv * 1.0).toFixed(1)}% · 财运+${lv * 4}%`,
  },
};

export function getRootUpgradeCost(currentLevel: number): number {
  return Math.round(75 * Math.pow(1.45, currentLevel));
}

export interface PetMeta {
  id: PetId;
  name: string;
  tag: string;
  color: string;
  unlockCost: number;
  upgradeBaseCost: number;
  attackInterval: number;
  aoeTargets: number;
  attackMult: (lv: number) => number;
  passiveText: (lv: number) => string;
  skillLabel: string;
}

export const PET_ORDER: PetId[] = ['crane', 'fox', 'turtle', 'dragon'];

export const PETS: Record<PetId, PetMeta> = {
  crane: {
    id: 'crane',
    name: '青羽灵鹤',
    tag: '御风',
    color: '#67d9b8',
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
    unlockCost: 2800,
    upgradeBaseCost: 750,
    attackInterval: 2.9,
    aoeTargets: 4,
    attackMult: (lv) => 0.9 + lv * 0.18,
    passiveText: (lv) => `破甲+${(lv * 2.0).toFixed(1)}% · 气运+${lv * 5}% · 财运+${lv * 6}%`,
    skillLabel: '星穹龙息',
  },
};

export function getPetUpgradeCost(petId: PetId, level: number): number {
  const meta = PETS[petId];
  if (level <= 0) return meta.unlockCost;
  return Math.round(meta.upgradeBaseCost * Math.pow(1.56, level - 1));
}

export interface PillMeta {
  id: PillId;
  name: string;
  color: string;
  herbBaseCost: number;
  stoneBaseCost: number;
  maxCount: number;
  effectText: (count: number) => string;
}

export const PILL_ORDER: PillId[] = ['peiyuan', 'juqi', 'xisui', 'wudao'];

export const PILLS: Record<PillId, PillMeta> = {
  peiyuan: {
    id: 'peiyuan',
    name: '培元固本丹',
    color: '#5ec28f',
    herbBaseCost: 18,
    stoneBaseCost: 220,
    maxCount: 50,
    effectText: (n) => `气血+${n * 60}(+${n * 2}%) · 护体+${n * 7}`,
  },
  juqi: {
    id: 'juqi',
    name: '聚气剑意丹',
    color: '#e5ae4d',
    herbBaseCost: 22,
    stoneBaseCost: 280,
    maxCount: 50,
    effectText: (n) => `攻击+${n * 9}(+${n * 2}%) · 破甲+${(n * 1.0).toFixed(1)}%`,
  },
  xisui: {
    id: 'xisui',
    name: '易筋洗髓丹',
    color: '#b684e8',
    herbBaseCost: 26,
    stoneBaseCost: 340,
    maxCount: 50,
    effectText: (n) => `会心+${(n * 0.8).toFixed(1)}% · 连击+${(n * 0.9).toFixed(1)}% · 闪避+${(n * 0.7).toFixed(1)}%`,
  },
  wudao: {
    id: 'wudao',
    name: '太清悟道丹',
    color: '#5ca9e6',
    herbBaseCost: 28,
    stoneBaseCost: 360,
    maxCount: 50,
    effectText: (n) => `修为+${n * 4}% · 财运+${n * 4}% · 气运+${(n * 2.5).toFixed(1)}%`,
  },
};

export function getPillCost(pillId: PillId, eaten: number): { herbs: number; stones: number } {
  const meta = PILLS[pillId];
  return {
    herbs: Math.round(meta.herbBaseCost * Math.pow(1.58, eaten)),
    stones: Math.round(meta.stoneBaseCost * Math.pow(1.72, eaten)),
  };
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
  mobs: Array<{ name: string; shape: MonsterShape; spriteId: MonsterSpriteId; color: string }>;
  bosses: Array<{
    name: string;
    title: string;
    shape: MonsterShape;
    spriteId: MonsterSpriteId;
    color: string;
  }>;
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
    mobs: [
      { name: '山魈灵狐', shape: 'fox', spriteId: 'monster_fox', color: '#78d1b4' },
      { name: '青苔灵魅', shape: 'wisp', spriteId: 'monster_wisp', color: '#8ad4b8' },
      { name: '竹林妖猿', shape: 'ape', spriteId: 'monster_ape', color: '#a5b887' },
      { name: '碧丝山蛛', shape: 'spider', spriteId: 'monster_spider', color: '#69b09a' },
    ],
    bosses: [
      { name: '九尾青狐王', title: '外山镇守', shape: 'fox', spriteId: 'monster_fox_king', color: '#58d4a7' },
      { name: '巨臂古猿王', title: '百年古妖', shape: 'ape', spriteId: 'monster_ape_king', color: '#9bc97b' },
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
    mobs: [
      { name: '寒潭水蛟', shape: 'serpent', spriteId: 'monster_serpent', color: '#61c2f5' },
      { name: '玄甲石傀', shape: 'golem', spriteId: 'monster_golem', color: '#8299b0' },
      { name: '幽谷影蝠', shape: 'bat', spriteId: 'monster_bat', color: '#7ea2d9' },
      { name: '玄潭毒蛛', shape: 'spider', spriteId: 'monster_poison_spider', color: '#5c8ec4' },
    ],
    bosses: [
      { name: '玄冰苍蛟', title: '寒潭霸主', shape: 'serpent', spriteId: 'monster_ice_serpent', color: '#69d2ff' },
      { name: '冥翼蝠魔尊', title: '谷底妖王', shape: 'bat', spriteId: 'monster_bat_king', color: '#86a6f5' },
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
    mobs: [
      { name: '赤羽火鸦', shape: 'bird', spriteId: 'monster_bird', color: '#f08959' },
      { name: '熔岩赤傀', shape: 'golem', spriteId: 'monster_lava_golem', color: '#d4664a' },
      { name: '炎尾妖蝎', shape: 'scorpion', spriteId: 'monster_scorpion', color: '#e6a055' },
      { name: '地火妖狐', shape: 'fox', spriteId: 'monster_fire_fox', color: '#eb6e5b' },
    ],
    bosses: [
      { name: '焚天赤凰', title: '丹窟守护', shape: 'bird', spriteId: 'monster_phoenix', color: '#ff7b52' },
      { name: '赤甲毒蝎王', title: '赤焰大妖', shape: 'scorpion', spriteId: 'monster_scorpion_king', color: '#f09c48' },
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
    mobs: [
      { name: '古剑残魄', shape: 'swordspirit', spriteId: 'monster_swordspirit', color: '#c49bf0' },
      { name: '煞气魔影', shape: 'demon', spriteId: 'monster_demon', color: '#d47eb8' },
      { name: '冥雷夜蝠', shape: 'bat', spriteId: 'monster_thunder_bat', color: '#9c8ec4' },
      { name: '剑冢石将', shape: 'golem', spriteId: 'monster_sword_golem', color: '#b09ee0' },
    ],
    bosses: [
      { name: '太古剑灵尊', title: '剑冢主宰', shape: 'swordspirit', spriteId: 'monster_sword_lord', color: '#d699ff' },
      { name: '紫霄雷龙魂', title: '镇冢神龙', shape: 'dragon', spriteId: 'monster_dragon', color: '#a892ff' },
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
    mobs: [
      { name: '冰魄雪狼', shape: 'fox', spriteId: 'monster_frost_wolf', color: '#8ee0ff' },
      { name: '寒霜雪女', shape: 'wisp', spriteId: 'monster_snow_spirit', color: '#c4f0ff' },
      { name: '极冰巨熊', shape: 'ape', spriteId: 'monster_ice_bear', color: '#78b8e6' },
      { name: '寒潭冰蛟', shape: 'serpent', spriteId: 'monster_serpent', color: '#61c2f5' },
    ],
    bosses: [
      { name: '玄冥冰凤', title: '极寒神禽', shape: 'bird', spriteId: 'monster_ice_phoenix', color: '#8ae8ff' },
      { name: '玄冰苍蛟', title: '冰岭霸主', shape: 'serpent', spriteId: 'monster_ice_serpent', color: '#69d2ff' },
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
    mobs: [
      { name: '白骨剑卒', shape: 'golem', spriteId: 'monster_bone_knight', color: '#c2d4c8' },
      { name: '幽冥鬼灯', shape: 'wisp', spriteId: 'monster_soul_lantern', color: '#70e0a8' },
      { name: '冥渊毒蛛', shape: 'spider', spriteId: 'monster_poison_spider', color: '#9c78e0' },
      { name: '幽冥影蝠', shape: 'bat', spriteId: 'monster_bat', color: '#9288c4' },
    ],
    bosses: [
      { name: '九幽冥王', title: '黄泉帝君', shape: 'demon', spriteId: 'monster_nether_king', color: '#f06b7e' },
      { name: '冥翼蝠魔尊', title: '幽冥魔主', shape: 'bat', spriteId: 'monster_bat_king', color: '#c47cf0' },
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
    mobs: [
      { name: '护山铜傀', shape: 'golem', spriteId: 'monster_bronze_guard', color: '#78d4b2' },
      { name: '蓬莱灵狐', shape: 'fox', spriteId: 'monster_fox_king', color: '#6ce0b8' },
      { name: '云崖灵猿', shape: 'ape', spriteId: 'monster_ape_king', color: '#c8c488' },
      { name: '霞羽火鸦', shape: 'bird', spriteId: 'monster_bird', color: '#f09459' },
    ],
    bosses: [
      { name: '金翅大鹏', title: '仙岛护法', shape: 'bird', spriteId: 'monster_golden_roc', color: '#ffd266' },
      { name: '太虚应龙', title: '东海神龙', shape: 'dragon', spriteId: 'monster_astral_dragon', color: '#f2c15a' },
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
    mobs: [
      { name: '雷纹蛮牛', shape: 'ape', spriteId: 'monster_thunder_bull', color: '#88b4ff' },
      { name: '冥雷夜蝠', shape: 'bat', spriteId: 'monster_thunder_bat', color: '#a892ff' },
      { name: '雷域石将', shape: 'golem', spriteId: 'monster_sword_golem', color: '#b4a8e8' },
      { name: '雷陨剑灵', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#7ec8ff' },
    ],
    bosses: [
      { name: '九天雷尊', title: '司雷古神', shape: 'demon', spriteId: 'monster_thunder_lord', color: '#9ed2ff' },
      { name: '紫霄雷龙魂', title: '天劫神龙', shape: 'dragon', spriteId: 'monster_dragon', color: '#b49cff' },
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
    mobs: [
      { name: '星穹灵影', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#f0c76e' },
      { name: '天魔化身', shape: 'demon', spriteId: 'monster_sky_demon', color: '#e87e74' },
      { name: '星陨剑灵', shape: 'swordspirit', spriteId: 'monster_star_sword', color: '#8ab4e8' },
      { name: '虚空玄蛟', shape: 'serpent', spriteId: 'monster_void_serpent', color: '#78d9d2' },
    ],
    bosses: [
      { name: '太虚应龙', title: '星海古神', shape: 'dragon', spriteId: 'monster_astral_dragon', color: '#f2c15a' },
      { name: '混沌无相尊', title: '域外天魔', shape: 'demon', spriteId: 'monster_chaos_lord', color: '#f27266' },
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
    mobs: [
      { name: '混沌吞兽', shape: 'ape', spriteId: 'monster_chaos_beast', color: '#f0a858' },
      { name: '天魔化身', shape: 'demon', spriteId: 'monster_sky_demon', color: '#eb786e' },
      { name: '星穹灵影', shape: 'wisp', spriteId: 'monster_star_wisp', color: '#f2d278' },
      { name: '虚空玄蛟', shape: 'serpent', spriteId: 'monster_void_serpent', color: '#7ae8d8' },
    ],
    bosses: [
      { name: '鸿蒙始祖', title: '太初道尊', shape: 'demon', spriteId: 'monster_primordial_god', color: '#ffe082' },
      { name: '混沌无相尊', title: '鸿蒙魔祖', shape: 'demon', spriteId: 'monster_chaos_lord', color: '#ff7d6e' },
    ],
  },
];

export function getSecretRealmTheme(floor: number): SecretRealmTheme {
  const index = Math.floor((Math.max(1, floor) - 1) / 10) % SECRET_REALMS.length;
  return SECRET_REALMS[index];
}

export function getSkillUpgradeCost(skillId: SkillId, currentLevel: number): number {
  const def = SKILLS[skillId];
  return Math.round(def.baseCost * Math.pow(def.costGrowth, currentLevel));
}

export function getSlotEnhanceCost(enhanceLevel: number): number {
  return Math.round(50 * Math.pow(1.48, enhanceLevel));
}

/** 万层安全的丹炉炼宝费用（多项式增长，不会溢出） */
export function getForgeCost(floor: number): number {
  return Math.round(95 * levelScale(Math.max(1, floor)) * 0.75);
}

export type BulkMode = '1' | '10' | '100' | 'max';

export interface BulkPlan {
  count: number; // 展示/将执行的升级次数
  cost: number; // 总灵石消耗
  canAfford: boolean;
}

/** 精确计算单资源（灵石）在 ×1 / ×10 / ×100 / 最高 模式下的升级次数与总消耗 */
export function calcBulkUpgrade(
  currentLevel: number,
  maxLevel: number,
  stones: number,
  mode: BulkMode,
  costFn: (lv: number) => number
): BulkPlan {
  const remaining = Math.max(0, maxLevel - currentLevel);
  if (remaining <= 0) {
    return { count: 0, cost: 0, canAfford: false };
  }

  if (mode === 'max') {
    let count = 0;
    let total = 0;
    const cap = Math.min(remaining, 500);
    for (let i = 0; i < cap; i += 1) {
      const c = costFn(currentLevel + i);
      if (total + c > stones) break;
      total += c;
      count += 1;
    }
    if (count > 0) {
      return { count, cost: total, canAfford: true };
    }
    return { count: 1, cost: costFn(currentLevel), canAfford: false };
  }

  const target = Math.min(remaining, Number(mode));
  let total = 0;
  for (let i = 0; i < target; i += 1) {
    total += costFn(currentLevel + i);
  }
  return { count: target, cost: total, canAfford: stones >= total };
}

export interface BulkPillPlan {
  count: number;
  herbs: number;
  stones: number;
  canAfford: boolean;
}

/** 精确计算炼丹双资源（灵草 + 灵石）在各档位下的炼服颗数与总消耗 */
export function calcBulkPill(
  pillId: PillId,
  eaten: number,
  herbs: number,
  stones: number,
  mode: BulkMode
): BulkPillPlan {
  const remaining = Math.max(0, PILLS[pillId].maxCount - eaten);
  if (remaining <= 0) {
    return { count: 0, herbs: 0, stones: 0, canAfford: false };
  }

  if (mode === 'max') {
    let count = 0;
    let totalH = 0;
    let totalS = 0;
    for (let i = 0; i < remaining; i += 1) {
      const c = getPillCost(pillId, eaten + i);
      if (totalH + c.herbs > herbs || totalS + c.stones > stones) break;
      totalH += c.herbs;
      totalS += c.stones;
      count += 1;
    }
    if (count > 0) {
      return { count, herbs: totalH, stones: totalS, canAfford: true };
    }
    const one = getPillCost(pillId, eaten);
    return { count: 1, herbs: one.herbs, stones: one.stones, canAfford: false };
  }

  const target = Math.min(remaining, Number(mode));
  let totalH = 0;
  let totalS = 0;
  for (let i = 0; i < target; i += 1) {
    const c = getPillCost(pillId, eaten + i);
    totalH += c.herbs;
    totalS += c.stones;
  }
  return {
    count: target,
    herbs: totalH,
    stones: totalS,
    canAfford: herbs >= totalH && stones >= totalS,
  };
}
