import type {
  ActiveSkillId,
  BossTraitId,
  DaoHeartId,
  ElementRootId,
  GearSetId,
  LoadoutPreset,
  PetId,
  SkillSchool,
} from './types';

// ============================================================================
// 1. 本命道心（5 大流派核心机制）
// ============================================================================

export interface DaoHeartDef {
  id: DaoHeartId;
  name: string;
  short: string;
  tag: string;
  color: string;
  summary: string;
  pros: string;
  cons: string;
}

export const DAO_HEART_ORDER: DaoHeartId[] = [
  'none',
  'lone_sword',
  'beast_lord',
  'blood_demon',
  'iron_aegis',
];

export const DAO_HEARTS: Record<DaoHeartId, DaoHeartDef> = {
  none: {
    id: 'none',
    name: '太和无极',
    short: '太和',
    tag: '均衡',
    color: '#8ad4c4',
    summary: '均衡无拘，人物神通与本命灵兽各展所长，无额外代价。',
    pros: '全系统自由构筑，无负面约束',
    cons: '无流派特化倍增机制',
  },
  lone_sword: {
    id: 'lone_sword',
    name: '孤剑无兽',
    short: '孤剑',
    tag: '独行剑修',
    color: '#68f0cf',
    summary:
      '封印灵兽出战；主角攻击 ×1.55、剑意上限翻倍至 20 层、普攻必追加 +35% 飞剑斩击、会心伤害 +45%。',
    pros: '攻击×1.55 · 剑意上限20层 · 普攻必追+35%剑斩 · 会伤+45%',
    cons: '封印全部灵兽出战',
  },
  beast_lord: {
    id: 'beast_lord',
    name: '万兽代战',
    short: '万兽',
    tag: '御兽宗师',
    color: '#ffe072',
    summary:
      '主角普攻降至 45%；每次普攻缩减全出战灵兽 0.25s 冷却、灵兽伤害 ×1.95、灵兽独立攻速 +30%、神兽羁绊效果翻倍。',
    pros: '普攻减全兽0.25s冷 · 灵兽伤×1.95 · 兽速+30% · 羁绊翻倍',
    cons: '主角普攻伤害降至 45%',
  },
  blood_demon: {
    id: 'blood_demon',
    name: '血魔吞天',
    short: '血魔',
    tag: '噬血狂战',
    color: '#ff5e78',
    summary:
      '护盾归零转为血怒反哺；气血吸取 +10%，每次吸血/神通叠「血煞」（最高 15 层，每层终伤 +6%），溢出回血转为血怒爆伤。',
    pros: '吸血+10% · 血煞最高15层(+90%终伤) · 溢出回血转血怒爆伤',
    cons: '护盾上限归零，依赖吸血续航',
  },
  iron_aegis: {
    id: 'iron_aegis',
    name: '玄甲不动',
    short: '玄甲',
    tag: '镇岳反震',
    color: '#b684e8',
    summary:
      '护盾上限提升至最大气血 180%、御伤减免 +12%、持盾全伤 +35%，每次护盾受损震荡全场造成「18% 自身最大气血 + 35% 当前护盾」反震真伤。',
    pros: '盾上限180%气血 · 减伤+12% · 持盾+35%全伤 · 受损震荡反伤',
    cons: '依赖持续供盾与高血量构筑',
  },
};

export function isValidDaoHeart(value: unknown): value is DaoHeartId {
  return typeof value === 'string' && value in DAO_HEARTS;
}

// ============================================================================
// 2. 一键换装构筑方案
// ============================================================================

export interface LoadoutPresetDef {
  id: LoadoutPreset;
  name: string;
  short: string;
  desc: string;
}

export const LOADOUT_PRESET_ORDER: LoadoutPreset[] = [
  'balanced',
  'keep_set',
  'burst',
  'tank',
];

export const LOADOUT_PRESETS: Record<LoadoutPreset, LoadoutPresetDef> = {
  balanced: {
    id: 'balanced',
    name: '综合战力',
    short: '综合',
    desc: '最优攻防综合评分，均衡提升输出与生存',
  },
  keep_set: {
    id: 'keep_set',
    name: '护主套装',
    short: '护套',
    desc: '优先保留并凑齐当前主力套装 4/6 件，防止散件拆散套装',
  },
  burst: {
    id: 'burst',
    name: '极限爆发',
    short: '爆发',
    desc: '侧重攻击、会心、会伤、连击与神通秒伤，适合冲关与古剑试炼',
  },
  tank: {
    id: 'tank',
    name: '玄甲坦度',
    short: '坦度',
    desc: '侧重气血、护体、闪避、御伤减免与吸血续航，适合镇妖与双王',
  },
};

export function isValidLoadoutPreset(value: unknown): value is LoadoutPreset {
  return typeof value === 'string' && value in LOADOUT_PRESETS;
}

// ============================================================================
// 3. 神通派系与 6 大槽位连携（Skill-Chain Combos）
// ============================================================================

export interface SkillSchoolMeta {
  id: SkillSchool;
  name: string;
  short: string;
  color: string;
}

export const SKILL_SCHOOL_META: Record<SkillSchool, SkillSchoolMeta> = {
  sword: { id: 'sword', name: '剑道', short: '剑', color: '#68f0cf' },
  thunder: { id: 'thunder', name: '雷法', short: '雷', color: '#78b8ff' },
  flame: { id: 'flame', name: '烈焰', short: '火', color: '#ff8a5c' },
  frost: { id: 'frost', name: '玄冰', short: '冰', color: '#7ceeff' },
  blood: { id: 'blood', name: '血煞', short: '血', color: '#ff5e78' },
  guard: { id: 'guard', name: '护道', short: '护', color: '#c49eff' },
  star: { id: 'star', name: '星辰', short: '星', color: '#ffe072' },
  beast: { id: 'beast', name: '万兽', short: '兽', color: '#7ef5a8' },
};

export const SKILL_SCHOOL_MAP: Record<ActiveSkillId, SkillSchool> = {
  sword_slash: 'sword',
  sky_thunder: 'thunder',
  lotus_guard: 'guard',
  flame_ring: 'flame',
  myriad_swords: 'sword',
  blood_blade: 'blood',
  frost_bind: 'frost',
  star_fall: 'star',
  void_cleave: 'sword',
  nether_flames: 'flame',
  dao_aegis: 'guard',
  heaven_tribulation: 'thunder',
  beast_roar: 'beast',
  primordial_slash: 'sword',
};

export type SkillComboId =
  | 'frost_thunder'
  | 'flame_blood'
  | 'three_swords'
  | 'star_thunder'
  | 'guard_empower'
  | 'beast_echo';

export interface SkillComboDef {
  id: SkillComboId;
  name: string;
  tag: string;
  color: string;
  requirement: string;
  desc: string;
}

export const SKILL_COMBO_ORDER: SkillComboId[] = [
  'frost_thunder',
  'flame_blood',
  'three_swords',
  'star_thunder',
  'guard_empower',
  'beast_echo',
];

export const SKILL_COMBOS: Record<SkillComboId, SkillComboDef> = {
  frost_thunder: {
    id: 'frost_thunder',
    name: '碎冰天雷',
    tag: '冰→雷',
    color: '#7ceeff',
    requirement: '神通槽中「玄冰」紧接「雷法」（含首尾轮转）',
    desc: '雷系破盾效率 2.2×，触发额外 +140% 碎冰雷暴伤害',
  },
  flame_blood: {
    id: 'flame_blood',
    name: '焚血爆燃',
    tag: '火→血',
    color: '#ff7452',
    requirement: '神通槽中「烈焰」紧接「血煞」（含首尾轮转）',
    desc: '血系引爆灼烧额外造成 +125% 伤害，并回复 15% 最大气血',
  },
  three_swords: {
    id: 'three_swords',
    name: '三才剑阵',
    tag: '三剑',
    color: '#68f0cf',
    requirement: '同时装配 ≥3 门「剑道」主动神通',
    desc: '每释放 3 次剑系神通召唤「三才剑阵」，造成 180% 全场斩击并 +2 层剑意',
  },
  star_thunder: {
    id: 'star_thunder',
    name: '星穹雷劫',
    tag: '星×雷',
    color: '#ffe072',
    requirement: '神通槽中「星辰」与「雷法」相邻',
    desc: '额外降落紫霄星雷造成 +110% 必中伤害（无视妖雾闪避）',
  },
  guard_empower: {
    id: 'guard_empower',
    name: '护道反潮',
    tag: '护→攻',
    color: '#c49eff',
    requirement: '神通槽中「护道」紧接任意进攻神通',
    desc: '护道后下一次进攻神通伤害 +80%，并附加 25% 当前护盾真伤',
  },
  beast_echo: {
    id: 'beast_echo',
    name: '万兽合鸣',
    tag: '兽×剑/火',
    color: '#7ef5a8',
    requirement: '「万兽」神通与「剑道」或「烈焰」同场装配',
    desc: '释放万兽共鸣天啸时，额外触发全员出战灵兽齐攻一次',
  },
};

export function getActiveSkillCombos(equippedSkills: ActiveSkillId[]): SkillComboDef[] {
  const schools = equippedSkills.map((id) => SKILL_SCHOOL_MAP[id]).filter(Boolean);
  const n = schools.length;
  if (n === 0) return [];

  const hasOrderedPair = (first: SkillSchool, second: SkillSchool): boolean => {
    if (n < 2) return false;
    for (let i = 0; i < n; i += 1) {
      if (schools[i] === first && schools[(i + 1) % n] === second) return true;
    }
    return false;
  };

  const hasAdjacentPair = (a: SkillSchool, b: SkillSchool): boolean => {
    if (n < 2) return false;
    for (let i = 0; i < n; i += 1) {
      const cur = schools[i];
      const nxt = schools[(i + 1) % n];
      if ((cur === a && nxt === b) || (cur === b && nxt === a)) return true;
    }
    return false;
  };

  const hasGuardFollowedByOffense = (): boolean => {
    if (n < 2) return false;
    for (let i = 0; i < n; i += 1) {
      if (schools[i] === 'guard' && schools[(i + 1) % n] !== 'guard') return true;
    }
    return false;
  };

  const swordCount = schools.filter((s) => s === 'sword').length;
  const active: SkillComboDef[] = [];

  if (hasOrderedPair('frost', 'thunder')) active.push(SKILL_COMBOS.frost_thunder);
  if (hasOrderedPair('flame', 'blood')) active.push(SKILL_COMBOS.flame_blood);
  if (swordCount >= 3) active.push(SKILL_COMBOS.three_swords);
  if (hasAdjacentPair('star', 'thunder')) active.push(SKILL_COMBOS.star_thunder);
  if (hasGuardFollowedByOffense()) active.push(SKILL_COMBOS.guard_empower);
  if (schools.includes('beast') && (schools.includes('sword') || schools.includes('flame'))) {
    active.push(SKILL_COMBOS.beast_echo);
  }

  return active;
}

// ============================================================================
// 4. 初期 8 门神通 Lv.100 / Lv.300 / Lv.600 三重真意觉醒
// ============================================================================

export interface SkillAwakeningFlags {
  sureHit?: boolean;
  cdCut?: number;
  extraIntent?: number;
  shieldBreakMult?: number;
  applyShock?: boolean;
  applyBurn?: boolean;
  extraExecPct?: number;
  freezeExt?: number;
  frostCritBonus?: number;
  doubleMeteor?: boolean;
  myriadReset?: boolean;
  cleanReflect?: boolean;
  shieldSpeedBonus?: number;
}

export interface SkillAwakeningInfo {
  tier: 0 | 1 | 2 | 3;
  label: string;
  nextLv: number | null;
  summary: string;
  flags: SkillAwakeningFlags;
}

interface AwakeningTierEntry {
  summary: string;
  flags: SkillAwakeningFlags;
}

const EARLY_AWAKENING_TABLE: Partial<
  Record<ActiveSkillId, [AwakeningTierEntry, AwakeningTierEntry, AwakeningTierEntry]>
> = {
  sword_slash: [
    {
      summary: '一重真意：释放额外 +1 层剑意，冷却 -0.6s',
      flags: { extraIntent: 1, cdCut: 0.6 },
    },
    {
      summary: '二重真意：剑气必中无视妖雾，+2 层剑意，冷却 -1.0s',
      flags: { extraIntent: 2, cdCut: 1.0, sureHit: true },
    },
    {
      summary: '三重真意：必中斩妖、+3 层剑意、冷缩 -1.4s、妖王斩杀线 +8%',
      flags: { extraIntent: 3, cdCut: 1.4, sureHit: true, extraExecPct: 0.08 },
    },
  ],
  sky_thunder: [
    {
      summary: '一重真意：破盾效率 ×1.6，附加 5s 感电易伤',
      flags: { shieldBreakMult: 1.6, applyShock: true },
    },
    {
      summary: '二重真意：破盾效率 ×2.0，感电强化，冷却 -1.2s',
      flags: { shieldBreakMult: 2.0, applyShock: true, cdCut: 1.2 },
    },
    {
      summary: '三重真意：紫霄必中无视妖雾，破盾 ×2.5，感电，冷却 -1.8s',
      flags: { shieldBreakMult: 2.5, applyShock: true, cdCut: 1.8, sureHit: true },
    },
  ],
  lotus_guard: [
    {
      summary: '一重真意：吐纳持盾期间攻速 +15%',
      flags: { shieldSpeedBonus: 0.15 },
    },
    {
      summary: '二重真意：净煞免反（免疫荆棘反伤），持盾攻速 +25%',
      flags: { shieldSpeedBonus: 0.25, cleanReflect: true },
    },
    {
      summary: '三重真意：净煞免反，持盾攻速 +35%，冷却 -2.0s',
      flags: { shieldSpeedBonus: 0.35, cleanReflect: true, cdCut: 2.0 },
    },
  ],
  flame_ring: [
    {
      summary: '一重真意：附加 5s 红莲业火持续灼烧',
      flags: { applyBurn: true },
    },
    {
      summary: '二重真意：红莲灼烧，烈焰破盾 ×1.4，冷却 -1.0s',
      flags: { applyBurn: true, shieldBreakMult: 1.4, cdCut: 1.0 },
    },
    {
      summary: '三重真意：焚天灼烧，破盾 ×1.75，冷缩 -1.5s，斩杀线 +6%',
      flags: { applyBurn: true, shieldBreakMult: 1.75, cdCut: 1.5, extraExecPct: 0.06 },
    },
  ],
  myriad_swords: [
    {
      summary: '一重真意：万剑齐鸣额外 +2 层剑意，冷却 -1.5s',
      flags: { extraIntent: 2, cdCut: 1.5 },
    },
    {
      summary: '二重真意：满剑意/暴击触发万剑回响（返冷 50%），+3 层剑意，冷缩 -2.2s',
      flags: { extraIntent: 3, cdCut: 2.2, myriadReset: true },
    },
    {
      summary: '三重真意：万剑必中无视妖雾，回响返冷，+4 层剑意，冷缩 -3.0s',
      flags: { extraIntent: 4, cdCut: 3.0, myriadReset: true, sureHit: true },
    },
  ],
  blood_blade: [
    {
      summary: '一重真意：魔剑斩杀阈值 +10%',
      flags: { extraExecPct: 0.1 },
    },
    {
      summary: '二重真意：血刃无视反伤，斩杀阈值 +15%，冷却 -1.4s',
      flags: { extraExecPct: 0.15, cdCut: 1.4, cleanReflect: true },
    },
    {
      summary: '三重真意：血魔必中且免反，斩杀阈值 +22%，冷却 -2.0s',
      flags: { extraExecPct: 0.22, cdCut: 2.0, cleanReflect: true, sureHit: true },
    },
  ],
  frost_bind: [
    {
      summary: '一重真意：冰封延长 +0.8s，对冰封目标会心 +12%',
      flags: { freezeExt: 0.8, frostCritBonus: 0.12 },
    },
    {
      summary: '二重真意：冰封 +1.4s，冰冻会心 +22%，冷却 -1.5s',
      flags: { freezeExt: 1.4, frostCritBonus: 0.22, cdCut: 1.5 },
    },
    {
      summary: '三重真意：极寒碎盾 ×1.5，冰封 +2.0s，冰冻会心 +35%，冷缩 -2.2s',
      flags: { freezeExt: 2.0, frostCritBonus: 0.35, cdCut: 2.2, shieldBreakMult: 1.5 },
    },
  ],
  star_fall: [
    {
      summary: '一重真意：星陨必中无视妖雾，破盾效率 ×1.5',
      flags: { sureHit: true, shieldBreakMult: 1.5 },
    },
    {
      summary: '二重真意：双星坠落（追加一次 55% 星陨），必中破盾 ×1.8',
      flags: { sureHit: true, shieldBreakMult: 1.8, doubleMeteor: true },
    },
    {
      summary: '三重真意：双星破穹，必中破盾 ×2.2，冷却 -2.5s',
      flags: { sureHit: true, shieldBreakMult: 2.2, doubleMeteor: true, cdCut: 2.5 },
    },
  ],
};

const AWAKENING_TIER_LABELS = ['未觉醒', '初悟真意', '化境真意', '通玄真意'] as const;

export function getSkillAwakening(id: ActiveSkillId, level: number): SkillAwakeningInfo {
  const table = EARLY_AWAKENING_TABLE[id];
  if (!table) {
    return {
      tier: 0,
      label: '古剑绝学',
      nextLv: null,
      summary: '古剑试炼高阶绝学（天生圆满真意）',
      flags: {},
    };
  }
  const lv = Math.max(0, Math.floor(level));
  if (lv >= 600) {
    return {
      tier: 3,
      label: AWAKENING_TIER_LABELS[3],
      nextLv: null,
      summary: table[2].summary,
      flags: { ...table[2].flags },
    };
  }
  if (lv >= 300) {
    return {
      tier: 2,
      label: AWAKENING_TIER_LABELS[2],
      nextLv: 600,
      summary: table[1].summary,
      flags: { ...table[1].flags },
    };
  }
  if (lv >= 100) {
    return {
      tier: 1,
      label: AWAKENING_TIER_LABELS[1],
      nextLv: 300,
      summary: table[0].summary,
      flags: { ...table[0].flags },
    };
  }
  return {
    tier: 0,
    label: AWAKENING_TIER_LABELS[0],
    nextLv: 100,
    summary: `Lv.100 觉醒：${table[0].summary}`,
    flags: {},
  };
}

// ============================================================================
// 5. 十大灵兽战术定位与神兽羁绊
// ============================================================================

export interface PetRoleMeta {
  role: string;
  shortDesc: string;
  color: string;
}

export const PET_ROLE_META: Record<PetId, PetRoleMeta> = {
  crane: {
    role: '疾风减冷',
    shortDesc: '每次攻击为主角缩减全主动神通冷却 0.35s',
    color: '#67d9b8',
  },
  fox: {
    role: '妖火易伤',
    shortDesc: '狐火挂 4s +18% 易伤并引燃暴击追伤',
    color: '#f08665',
  },
  turtle: {
    role: '玄水凝盾',
    shortDesc: '出手为主角凝聚 8% 最大气血玄甲护盾',
    color: '#6bb8f0',
  },
  dragon: {
    role: '星穹破盾',
    shortDesc: '龙息对妖王护盾造成 2.0× 破盾并附感电',
    color: '#f2c15a',
  },
  white_tiger: {
    role: '庚金斩杀',
    shortDesc: '煞爪无视 45% 护甲，对半血以下目标增伤 +45%',
    color: '#9ee8ff',
  },
  qilin: {
    role: '祥瑞赐福',
    shortDesc: '触发 5s 祥瑞祝福（全伤 +18% · 掉宝 +20%）',
    color: '#6ef2c4',
  },
  phoenix: {
    role: '涅槃灼烧',
    shortDesc: '全场挂 5s 业火灼烧并按 20% 伤害回血护主',
    color: '#ff8a5c',
  },
  roc: {
    role: '扶摇必中',
    shortDesc: '极速斩空必中无视妖雾闪避，克制高敏妖王',
    color: '#ffe072',
  },
  ice_phoenix: {
    role: '极冰控场',
    shortDesc: '凤鸣延迟敌攻 0.8s，与雷法联动触发碎冰',
    color: '#7ceeff',
  },
  chaos_beast: {
    role: '吞天真伤',
    shortDesc: '附加 1.2% 目标最大气血混沌真伤并吸血',
    color: '#ff9668',
  },
};

export type PetBondId =
  | 'four_beasts_2'
  | 'four_beasts_4'
  | 'ice_fire_phoenix'
  | 'auspicious_trio'
  | 'sky_sovereigns'
  | 'primordial_swarm';

export interface PetBondBonus {
  dmgMultAdd?: number;
  speedBonus?: number;
  resBonus?: number;
  critBonus?: number;
  pctHpDmg?: number;
  fourBeasts?: boolean;
}

export interface PetBondDef {
  id: PetBondId;
  name: string;
  tag: string;
  color: string;
  members: PetId[];
  minCount: number;
  requirement: string;
  desc: string;
  bonus: PetBondBonus;
}

export const PET_BOND_ORDER: PetBondId[] = [
  'four_beasts_2',
  'four_beasts_4',
  'ice_fire_phoenix',
  'auspicious_trio',
  'sky_sovereigns',
  'primordial_swarm',
];

export const PET_BONDS: Record<PetBondId, PetBondDef> = {
  four_beasts_2: {
    id: 'four_beasts_2',
    name: '四象初鸣',
    tag: '四象(2)',
    color: '#6bb8f0',
    members: ['dragon', 'white_tiger', 'phoenix', 'turtle'],
    minCount: 2,
    requirement: '出战 ≥2 只四象神兽（应龙/白虎/赤凰/玄龟）',
    desc: '灵兽伤害 +25% · 灵兽攻速 +12%',
    bonus: { dmgMultAdd: 0.25, speedBonus: 0.12 },
  },
  four_beasts_4: {
    id: 'four_beasts_4',
    name: '四象天阵',
    tag: '四象(4)',
    color: '#ffe072',
    members: ['dragon', 'white_tiger', 'phoenix', 'turtle'],
    minCount: 4,
    requirement: '青龙/白虎/朱雀/玄武四象齐出',
    desc: '灵兽伤害 +65% · 兽速 +25% · 会心 +10% · 每 8s 降临四象天阵轰击全场',
    bonus: { dmgMultAdd: 0.65, speedBonus: 0.25, critBonus: 0.1, fourBeasts: true },
  },
  ice_fire_phoenix: {
    id: 'ice_fire_phoenix',
    name: '冰火双凰',
    tag: '双凰',
    color: '#ff8a5c',
    members: ['phoenix', 'ice_phoenix'],
    minCount: 2,
    requirement: '九阳赤凰 + 玄冥冰凤同战',
    desc: '灵兽伤害 +35% · 会心率 +12%',
    bonus: { dmgMultAdd: 0.35, critBonus: 0.12 },
  },
  auspicious_trio: {
    id: 'auspicious_trio',
    name: '祥瑞三仙',
    tag: '三仙',
    color: '#6ef2c4',
    members: ['crane', 'fox', 'qilin'],
    minCount: 3,
    requirement: '青羽灵鹤 + 赤炎玄狐 + 碧玉麒麟同战',
    desc: '修为灵石收益 +28% · 灵兽攻速 +15% · 灵兽伤害 +20%',
    bonus: { resBonus: 0.28, speedBonus: 0.15, dmgMultAdd: 0.2 },
  },
  sky_sovereigns: {
    id: 'sky_sovereigns',
    name: '凌霄霸主',
    tag: '龙鹏',
    color: '#f2c15a',
    members: ['roc', 'dragon'],
    minCount: 2,
    requirement: '扶摇金鹏 + 太虚应龙同战',
    desc: '灵兽伤害 +30% · 灵兽攻速 +20% · 斩神真伤 +1.0%',
    bonus: { dmgMultAdd: 0.3, speedBonus: 0.2, pctHpDmg: 0.01 },
  },
  primordial_swarm: {
    id: 'primordial_swarm',
    name: '洪荒兽潮',
    tag: '兽潮',
    color: '#ff9668',
    members: ['chaos_beast', 'dragon', 'white_tiger', 'qilin', 'phoenix', 'roc', 'ice_phoenix'],
    minCount: 4,
    requirement: '混沌饕餮领衔且同时出战 ≥4 只灵兽',
    desc: '灵兽伤害 +45% · 灵兽攻速 +18% · 斩神真伤 +1.8%',
    bonus: { dmgMultAdd: 0.45, speedBonus: 0.18, pctHpDmg: 0.018 },
  },
};

export function getActivePetBonds(activePets: PetId[]): PetBondDef[] {
  const unique = new Set<PetId>(activePets);
  if (unique.size < 2) return [];

  const active: PetBondDef[] = [];

  let fourBeastsCount = 0;
  for (const pid of PET_BONDS.four_beasts_4.members) {
    if (unique.has(pid)) fourBeastsCount += 1;
  }
  if (fourBeastsCount >= 4) {
    active.push(PET_BONDS.four_beasts_4);
  } else if (fourBeastsCount >= 2) {
    active.push(PET_BONDS.four_beasts_2);
  }

  if (unique.has('phoenix') && unique.has('ice_phoenix')) {
    active.push(PET_BONDS.ice_fire_phoenix);
  }

  if (unique.has('crane') && unique.has('fox') && unique.has('qilin')) {
    active.push(PET_BONDS.auspicious_trio);
  }

  if (unique.has('roc') && unique.has('dragon')) {
    active.push(PET_BONDS.sky_sovereigns);
  }

  if (unique.has('chaos_beast') && unique.size >= 4) {
    active.push(PET_BONDS.primordial_swarm);
  }

  return active;
}

export interface PetBondSummary {
  bonds: PetBondDef[];
  activePetBondIds: PetBondId[];
  petBondDmgMult: number;
  petBondSpeedBonus: number;
  petBondResBonus: number;
  petBondCritBonus: number;
  petBondPctHpDmg: number;
  petBondFourBeasts: boolean;
}

export function summarizePetBonds(activePets: PetId[], doubleBonds = false): PetBondSummary {
  const bonds = getActivePetBonds(activePets);
  const scale = doubleBonds ? 2 : 1;
  let dmgAdd = 0;
  let speedBonus = 0;
  let resBonus = 0;
  let critBonus = 0;
  let pctHpDmg = 0;
  let fourBeasts = false;

  for (const b of bonds) {
    if (b.bonus.dmgMultAdd) dmgAdd += b.bonus.dmgMultAdd * scale;
    if (b.bonus.speedBonus) speedBonus += b.bonus.speedBonus * scale;
    if (b.bonus.resBonus) resBonus += b.bonus.resBonus * scale;
    if (b.bonus.critBonus) critBonus += b.bonus.critBonus * scale;
    if (b.bonus.pctHpDmg) pctHpDmg += b.bonus.pctHpDmg * scale;
    if (b.bonus.fourBeasts) fourBeasts = true;
  }

  return {
    bonds,
    activePetBondIds: bonds.map((b) => b.id),
    petBondDmgMult: 1 + dmgAdd,
    petBondSpeedBonus: speedBonus,
    petBondResBonus: resBonus,
    petBondCritBonus: critBonus,
    petBondPctHpDmg: pctHpDmg,
    petBondFourBeasts: fourBeasts,
  };
}

// ============================================================================
// 6. 妖王 6 大词缀机制与五行相克
// ============================================================================

export interface BossTraitMeta {
  id: BossTraitId;
  name: string;
  short: string;
  color: string;
  desc: string;
  counterTip: string;
}

export const BOSS_TRAIT_ORDER: BossTraitId[] = [
  'aegis_shield',
  'frenzy',
  'thorns',
  'mist_evade',
  'elem_ward',
  'heart_demon',
];

export const BOSS_TRAIT_META: Record<BossTraitId, BossTraitMeta> = {
  aegis_shield: {
    id: 'aegis_shield',
    name: '玄罡护盾',
    short: '罡盾',
    color: '#6bb8f0',
    desc: '开场自带 35% 最大气血护盾（存盾期间减伤 40%）；破盾后陷入 4s 易伤 +35%，每 14s 重聚',
    counterTip: '克制：九霄引雷 / 碎冰天雷 / 太虚应龙高速破盾',
  },
  frenzy: {
    id: 'frenzy',
    name: '血怒狂暴',
    short: '狂暴',
    color: '#ff5e78',
    desc: '气血低于 40% 进入血怒狂暴，攻速 +45%、攻击 +35%',
    counterTip: '克制：玄冰镇狱控场 / 嗜血魔剑斩杀 / 玄甲护盾硬抗',
  },
  thorns: {
    id: 'thorns',
    name: '荆棘反震',
    short: '反伤',
    color: '#c084fc',
    desc: '受击时反弹 14% 自身攻击的荆棘伤害（护盾可优先抵消）',
    counterTip: '克制：太虚吐纳 / 玄甲不动 / 高吸血或万兽代战',
  },
  mist_evade: {
    id: 'mist_evade',
    name: '妖雾遁形',
    short: '妖雾',
    color: '#7ef2d4',
    desc: '每 10s 唤起 3s 妖雾，期间闪避 55% 常规攻击与神通',
    counterTip: '克制：太虚星陨 / 星穹雷劫 / 扶摇金鹏 / 觉醒必中神通',
  },
  elem_ward: {
    id: 'elem_ward',
    name: '五行灵障',
    short: '灵障',
    color: '#f2c15a',
    desc: '受本秘境五行灵气加持：非克制灵根伤害 -22%，克制灵根伤害 +28%',
    counterTip: '克制：切换五行灵根主脉克制当前秘境属性',
  },
  heart_demon: {
    id: 'heart_demon',
    name: '心魔幻象',
    short: '心魔',
    color: '#ff70a6',
    desc: '每 9s 映照修士心魔释放一次强力道法重击，考验减伤与续航',
    counterTip: '克制：玄冰镇狱打断节奏 / 护道神通开盾硬吃',
  },
};

const REGULAR_BOSS_TRAITS: BossTraitId[] = [
  'aegis_shield',
  'frenzy',
  'thorns',
  'mist_evade',
  'elem_ward',
];

/**
 * 按层数与秘境确定性生成妖王词缀（同层稳定可学、便于换构筑破局）：
 * - 野外 F1~F19：0 词缀（新手平滑期）
 * - F20~F499：1 词缀
 * - F500+ / 无尽：2 词缀
 * - 大劫/整百层（99/199/... 或整百层，或 isMajorTribulation=true）：必含「心魔幻象」
 */
export function rollBossTraits(
  floor: number,
  realmIndex: number,
  isMajorTribulation: boolean,
  isTrialBoss: boolean
): BossTraitId[] {
  const f = Math.max(1, Math.floor(floor));
  if (!isTrialBoss && f < 20) return [];

  const r = Math.max(0, Math.floor(realmIndex));
  // 确定性整数混合哈希
  let h = (Math.imul(f, 2654435761) ^ Math.imul(r + 17, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;

  const isMajor =
    isMajorTribulation || (f >= 99 && (f % 100 === 99 || f % 100 === 0));
  const targetCount = f >= 500 ? 2 : 1;

  if (isMajor) {
    const out: BossTraitId[] = ['heart_demon'];
    if (targetCount >= 2) {
      out.push(REGULAR_BOSS_TRAITS[h % REGULAR_BOSS_TRAITS.length]);
    }
    return out;
  }

  const firstIdx = h % REGULAR_BOSS_TRAITS.length;
  const out: BossTraitId[] = [REGULAR_BOSS_TRAITS[firstIdx]];
  if (targetCount >= 2) {
    const offset = 1 + ((h >>> 4) % (REGULAR_BOSS_TRAITS.length - 1));
    out.push(REGULAR_BOSS_TRAITS[(firstIdx + offset) % REGULAR_BOSS_TRAITS.length]);
  }
  return out;
}

/** 五行相克表：金克木、木克土、土克水、水克火、火克金 */
export const ELEMENT_COUNTER_MAP: Record<ElementRootId, ElementRootId> = {
  metal: 'wood',
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
};

export const ELEMENT_COUNTERED_BY_MAP: Record<ElementRootId, ElementRootId> = {
  wood: 'metal',
  earth: 'wood',
  water: 'earth',
  fire: 'water',
  metal: 'fire',
};

export function doesElementCounter(
  attackerRoot: ElementRootId,
  targetElem: ElementRootId
): boolean {
  return ELEMENT_COUNTER_MAP[attackerRoot] === targetElem;
}

export function getCounterRootFor(targetElem: ElementRootId): ElementRootId {
  return ELEMENT_COUNTERED_BY_MAP[targetElem];
}

// ============================================================================
// 7. 二十八秘境五行生态与定向套装掉落权重
// ============================================================================

export interface RealmEcology {
  realmSlot: number;
  realmName: string;
  element: ElementRootId;
  featuredSets: GearSetId[];
  bonusLabel: string;
  qiBonusPct: number;
  stoneBonusPct: number;
  herbBonusPct: number;
  favoredSchool?: SkillSchool;
}

/** 与 data.ts 中 SECRET_REALMS 的 28 个秘境顺序一一对应 */
export const REALM_ECOLOGIES: RealmEcology[] = [
  {
    realmSlot: 0,
    realmName: '青云外山',
    element: 'wood',
    featuredSets: ['qinglian', 'taixu'],
    bonusLabel: '青木灵韵 · 修为 +12% · 灵草 +10% · 剑道 +10%',
    qiBonusPct: 0.12,
    stoneBonusPct: 0,
    herbBonusPct: 0.1,
    favoredSchool: 'sword',
  },
  {
    realmSlot: 1,
    realmName: '幽篁灵谷',
    element: 'water',
    featuredSets: ['xuanbing', 'xuanwu'],
    bonusLabel: '寒潭玄水 · 修为 +15% · 玄冰 +12%',
    qiBonusPct: 0.15,
    stoneBonusPct: 0,
    herbBonusPct: 0,
    favoredSchool: 'frost',
  },
  {
    realmSlot: 2,
    realmName: '赤炎丹窟',
    element: 'fire',
    featuredSets: ['chiyan', 'taixu'],
    bonusLabel: '火灵浓郁 · 灵草 +15% · 烈焰 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0,
    herbBonusPct: 0.15,
    favoredSchool: 'flame',
  },
  {
    realmSlot: 3,
    realmName: '九霄剑冢',
    element: 'metal',
    featuredSets: ['qinglian', 'jiuxiao'],
    bonusLabel: '庚金剑气 · 灵石 +12% · 剑道 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.12,
    herbBonusPct: 0,
    favoredSchool: 'sword',
  },
  {
    realmSlot: 4,
    realmName: '玄霜雪岭',
    element: 'water',
    featuredSets: ['xuanbing'],
    bonusLabel: '极寒灵霜 · 修为 +12% · 灵石 +8% · 玄冰 +12%',
    qiBonusPct: 0.12,
    stoneBonusPct: 0.08,
    herbBonusPct: 0,
    favoredSchool: 'frost',
  },
  {
    realmSlot: 5,
    realmName: '黄泉幽冥',
    element: 'earth',
    featuredSets: ['youming', 'xuanwu'],
    bonusLabel: '幽土阴煞 · 灵石 +15% · 血煞 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.15,
    herbBonusPct: 0,
    favoredSchool: 'blood',
  },
  {
    realmSlot: 6,
    realmName: '蓬莱仙岛',
    element: 'wood',
    featuredSets: ['taixu', 'hongmeng'],
    bonusLabel: '仙岛灵脉 · 修为 +12% · 灵草 +12% · 护道 +12%',
    qiBonusPct: 0.12,
    stoneBonusPct: 0,
    herbBonusPct: 0.12,
    favoredSchool: 'guard',
  },
  {
    realmSlot: 7,
    realmName: '雷霆古域',
    element: 'metal',
    featuredSets: ['jiuxiao'],
    bonusLabel: '庚金雷池 · 灵石 +15% · 雷法 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.15,
    herbBonusPct: 0,
    favoredSchool: 'thunder',
  },
  {
    realmSlot: 8,
    realmName: '太虚星海',
    element: 'water',
    featuredSets: ['taixu', 'jiuxiao'],
    bonusLabel: '星海潮汐 · 修为 +16% · 星辰 +12%',
    qiBonusPct: 0.16,
    stoneBonusPct: 0,
    herbBonusPct: 0,
    favoredSchool: 'star',
  },
  {
    realmSlot: 9,
    realmName: '鸿蒙混沌',
    element: 'earth',
    featuredSets: ['hongmeng'],
    bonusLabel: '鸿蒙初辟 · 修为/灵石/灵草 +10% · 万兽 +12%',
    qiBonusPct: 0.1,
    stoneBonusPct: 0.1,
    herbBonusPct: 0.1,
    favoredSchool: 'beast',
  },
  {
    realmSlot: 10,
    realmName: '幽冥血海',
    element: 'fire',
    featuredSets: ['youming', 'chiyan'],
    bonusLabel: '血煞炽潮 · 灵石 +14% · 血煞 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.14,
    herbBonusPct: 0,
    favoredSchool: 'blood',
  },
  {
    realmSlot: 11,
    realmName: '百花妖谷',
    element: 'wood',
    featuredSets: ['taixu', 'qinglian'],
    bonusLabel: '百草灵香 · 灵草 +18% · 万兽 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0,
    herbBonusPct: 0.18,
    favoredSchool: 'beast',
  },
  {
    realmSlot: 12,
    realmName: '万毒沼泽',
    element: 'wood',
    featuredSets: ['youming', 'taixu'],
    bonusLabel: '毒沼药蕴 · 灵草 +16% · 血煞 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0,
    herbBonusPct: 0.16,
    favoredSchool: 'blood',
  },
  {
    realmSlot: 13,
    realmName: '焚天熔渊',
    element: 'fire',
    featuredSets: ['chiyan'],
    bonusLabel: '地心熔火 · 灵石 +14% · 灵草 +8% · 烈焰 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.14,
    herbBonusPct: 0.08,
    favoredSchool: 'flame',
  },
  {
    realmSlot: 14,
    realmName: '碧海龙宫',
    element: 'water',
    featuredSets: ['xuanbing', 'xuanwu'],
    bonusLabel: '沧海宝藏 · 灵石 +16% · 玄冰 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.16,
    herbBonusPct: 0,
    favoredSchool: 'frost',
  },
  {
    realmSlot: 15,
    realmName: '荒漠古刹',
    element: 'earth',
    featuredSets: ['xuanwu'],
    bonusLabel: '厚土禅岩 · 灵石 +15% · 护道 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.15,
    herbBonusPct: 0,
    favoredSchool: 'guard',
  },
  {
    realmSlot: 16,
    realmName: '青铜仙殿',
    element: 'metal',
    featuredSets: ['qinglian', 'xuanwu'],
    bonusLabel: '古铜器灵 · 灵石 +14% · 剑道 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.14,
    herbBonusPct: 0,
    favoredSchool: 'sword',
  },
  {
    realmSlot: 17,
    realmName: '苍穹云海',
    element: 'metal',
    featuredSets: ['jiuxiao', 'qinglian'],
    bonusLabel: '罡风金霄 · 修为 +15% · 万兽 +12%',
    qiBonusPct: 0.15,
    stoneBonusPct: 0,
    herbBonusPct: 0,
    favoredSchool: 'beast',
  },
  {
    realmSlot: 18,
    realmName: '虚空裂隙',
    element: 'water',
    featuredSets: ['jiuxiao', 'hongmeng'],
    bonusLabel: '虚空涌流 · 修为 +14% · 灵石 +10% · 星辰 +12%',
    qiBonusPct: 0.14,
    stoneBonusPct: 0.1,
    herbBonusPct: 0,
    favoredSchool: 'star',
  },
  {
    realmSlot: 19,
    realmName: '太初道源',
    element: 'earth',
    featuredSets: ['hongmeng', 'taixu'],
    bonusLabel: '太初本源 · 修为/灵石/灵草 +12% · 星辰 +12%',
    qiBonusPct: 0.12,
    stoneBonusPct: 0.12,
    herbBonusPct: 0.12,
    favoredSchool: 'star',
  },
  {
    realmSlot: 20,
    realmName: '昆仑瑶池',
    element: 'water',
    featuredSets: ['xuanbing', 'taixu'],
    bonusLabel: '瑶池仙露 · 修为 +14% · 灵草 +14% · 护道 +12%',
    qiBonusPct: 0.14,
    stoneBonusPct: 0,
    herbBonusPct: 0.14,
    favoredSchool: 'guard',
  },
  {
    realmSlot: 21,
    realmName: '归墟神渊',
    element: 'water',
    featuredSets: ['xuanwu', 'xuanbing'],
    bonusLabel: '万水归墟 · 灵石 +16% · 玄冰 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.16,
    herbBonusPct: 0,
    favoredSchool: 'frost',
  },
  {
    realmSlot: 22,
    realmName: '不周残山',
    element: 'earth',
    featuredSets: ['xuanwu', 'chiyan'],
    bonusLabel: '擎天厚土 · 灵石 +15% · 灵草 +8% · 护道 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.15,
    herbBonusPct: 0.08,
    favoredSchool: 'guard',
  },
  {
    realmSlot: 23,
    realmName: '紫霄仙宫',
    element: 'metal',
    featuredSets: ['jiuxiao', 'hongmeng'],
    bonusLabel: '紫霄神雷 · 修为 +16% · 雷法 +12%',
    qiBonusPct: 0.16,
    stoneBonusPct: 0,
    herbBonusPct: 0,
    favoredSchool: 'thunder',
  },
  {
    realmSlot: 24,
    realmName: '太虚剑域',
    element: 'metal',
    featuredSets: ['qinglian', 'hongmeng'],
    bonusLabel: '剑意盈天 · 灵石 +15% · 剑道 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.15,
    herbBonusPct: 0,
    favoredSchool: 'sword',
  },
  {
    realmSlot: 25,
    realmName: '轮回冥海',
    element: 'fire',
    featuredSets: ['youming', 'chiyan'],
    bonusLabel: '业海冥炎 · 灵石 +15% · 灵草 +8% · 血煞 +12%',
    qiBonusPct: 0,
    stoneBonusPct: 0.15,
    herbBonusPct: 0.08,
    favoredSchool: 'blood',
  },
  {
    realmSlot: 26,
    realmName: '万佛古刹',
    element: 'earth',
    featuredSets: ['xuanwu', 'taixu'],
    bonusLabel: '金刚佛韵 · 修为 +15% · 护道 +12%',
    qiBonusPct: 0.15,
    stoneBonusPct: 0,
    herbBonusPct: 0,
    favoredSchool: 'guard',
  },
  {
    realmSlot: 27,
    realmName: '鸿蒙天界',
    element: 'wood',
    featuredSets: ['hongmeng', 'jiuxiao'],
    bonusLabel: '天界灵潮 · 修为/灵石/灵草 +12% · 万兽 +12%',
    qiBonusPct: 0.12,
    stoneBonusPct: 0.12,
    herbBonusPct: 0.12,
    favoredSchool: 'beast',
  },
];

export function getRealmEcology(floor: number): RealmEcology {
  const slot = Math.floor((Math.max(1, floor) - 1) / 10) % REALM_ECOLOGIES.length;
  return REALM_ECOLOGIES[slot];
}

export function getRealmEcologyBySlot(slotIndex: number): RealmEcology {
  const idx = ((Math.floor(slotIndex) % REALM_ECOLOGIES.length) + REALM_ECOLOGIES.length) % REALM_ECOLOGIES.length;
  return REALM_ECOLOGIES[idx];
}

// ============================================================================
// 8. 套装 V0.7 流派机制解说（供装备/炼宝/套装提示统一展示）
// ============================================================================

export interface GearSetMechanicText {
  theme: string;
  tier4Mech: string;
  tier6Mech: string;
}

export const GEAR_SET_MECHANIC_TEXT: Record<GearSetId, GearSetMechanicText> = {
  qinglian: {
    theme: '青莲连击剑影流',
    tier4Mech: '每 4 次普攻召唤青莲剑影追加斩击并叠剑意',
    tier6Mech: '剑影必中无视妖雾，额外飞剑齐发与高额斩神真伤',
  },
  jiuxiao: {
    theme: '九霄雷法破盾流',
    tier4Mech: '神通高频返冷，雷法破盾与感电增伤大幅强化',
    tier6Mech: '会心引动九霄落雷追击，神通独立乘区再跃升',
  },
  xuanwu: {
    theme: '玄武不动反震流',
    tier4Mech: '受击 25% 伤害转玄盾，并反震 4% 自身最大气血真伤',
    tier6Mech: '反震升至 10% 气血真伤，完美契合「玄甲不动」道心',
  },
  taixu: {
    theme: '太虚御兽丹道流',
    tier4Mech: '灵兽独立威力与修为/灵石/掉宝全面跃升',
    tier6Mech: '灵兽协同倍率再涨，高气运挂机刷图首选',
  },
  chiyan: {
    theme: '赤炎暴击焚天流',
    tier4Mech: '高会心会伤与灼烧引爆联动，压榨极限单体秒伤',
    tier6Mech: '终伤与斩神真伤双高，专克高血量古剑碑与妖王',
  },
  youming: {
    theme: '幽冥血煞续航流',
    tier4Mech: '高额吸血与减伤兼备，与「血魔吞天」叠血煞绝配',
    tier6Mech: '溢出回血持续转化爆伤，越战越勇站撸高压 Boss',
  },
  xuanbing: {
    theme: '玄冰极速控场流',
    tier4Mech: '极速高闪加神通返冷，高频冰封压制狂暴妖王',
    tier6Mech: '神通与攻速双飞跃，无缝衔接「碎冰天雷」连携',
  },
  hongmeng: {
    theme: '鸿蒙全能大道流',
    tier4Mech: '攻血、灵兽、神通与全资源收益四维同步增幅',
    tier6Mech: '全维度独立乘区圆满，百搭任意本命道心与神通阵',
  },
};
