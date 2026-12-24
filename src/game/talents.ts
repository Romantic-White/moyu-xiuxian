import type { SaveData } from './types';

export type TalentSectorId = 'origin' | 'sword' | 'pet' | 'body' | 'fortune' | 'thunder';
export type TalentNodeTier = 'origin' | 'minor' | 'notable' | 'keystone';

export interface TalentEffects {
  dmgMultAdd?: number; // 独立攻击乘区累加（如 +0.08 => +8%）
  hpMultAdd?: number; // 独立气血乘区累加
  resMultAdd?: number; // 修为/灵石独立乘区累加
  skillMultAdd?: number; // 神通独立威力累加
  petMultAdd?: number; // 灵兽独立威力累加
  critChance?: number;
  critMult?: number;
  atkSpeed?: number;
  comboChance?: number;
  penetration?: number;
  cdReduce?: number;
  dmgReduce?: number;
  lifesteal?: number;
  dodgeChance?: number;
  finalDmgPct?: number; // 最终伤害百分比加成
  dropLuck?: number;
  offlineMultAdd?: number; // 离线收益倍率加成
  extraOfflineHours?: number; // 额外离线时长上限（小时）
  extraSlashChance?: number; // 普攻追加剑影概率
  skillCdRefundChance?: number; // 释放神通返还冷却概率
  hpToAtkRatio?: number; // 气血转攻击比例
  maxPetsBonus?: number; // 额外同时出战灵兽位
  maxSkillsBonus?: number; // 额外主动神通出战槽
  petSpeedBoost?: number; // 灵兽攻速缩短比例
  pctHpDmg?: number; // 斩神百分比真伤（附加目标最大气血比例）
  setEffectMult?: number; // 套装独立效果增幅比例
}

export interface TalentNodeDef {
  id: string;
  num: number;
  name: string;
  sector: TalentSectorId;
  tier: TalentNodeTier;
  ringTier: number; // 0原点 / 1内环 / 2中环 / 3外环 / 4天冠大环
  cost: number; // 离原点越远越贵（POE 阶梯星图消耗：1 ~ 12 点）
  x: number;
  y: number;
  desc: string;
  effects: TalentEffects;
}

export interface TalentEdge {
  a: string;
  b: string;
}

export const SECTOR_META: Record<
  TalentSectorId,
  { name: string; color: string; glow: string }
> = {
  origin: { name: '混沌太初', color: '#f2c15a', glow: 'rgba(242, 193, 90, 0.55)' },
  sword: { name: '剑道星域', color: '#58e0ba', glow: 'rgba(88, 224, 186, 0.45)' },
  pet: { name: '御兽星域', color: '#78e08f', glow: 'rgba(120, 224, 143, 0.45)' },
  body: { name: '炼体星域', color: '#f08665', glow: 'rgba(240, 134, 101, 0.45)' },
  fortune: { name: '天机星域', color: '#f2c15a', glow: 'rgba(242, 193, 90, 0.45)' },
  thunder: { name: '雷法星域', color: '#b684e8', glow: 'rgba(182, 132, 232, 0.45)' },
};

interface SectorBlueprint {
  id: Exclude<TalentSectorId, 'origin'>;
  angleDeg: number;
  gateName: string;
  gateDesc: string;
  gateFx: TalentEffects;
  innerMinors: Array<{ name: string; desc: string; fx: TalentEffects }>;
  innerNotable: { name: string; desc: string; fx: TalentEffects };
  midKeystone: { name: string; desc: string; fx: TalentEffects };
  leftCluster: {
    minors: Array<{ name: string; desc: string; fx: TalentEffects }>;
    notable: { name: string; desc: string; fx: TalentEffects };
  };
  rightCluster: {
    minors: Array<{ name: string; desc: string; fx: TalentEffects }>;
    notable: { name: string; desc: string; fx: TalentEffects };
  };
  outerKeystone: { name: string; desc: string; fx: TalentEffects };
}

const BLUEPRINTS: SectorBlueprint[] = [
  {
    id: 'sword',
    angleDeg: -90,
    gateName: '初悟剑心',
    gateDesc: '攻击独立+8% · 攻速+4%',
    gateFx: { dmgMultAdd: 0.08, atkSpeed: 0.04 },
    innerMinors: [
      { name: '锋芒初露', desc: '攻击独立+6%', fx: { dmgMultAdd: 0.06 } },
      { name: '疾风剑意', desc: '攻速+5% · 连击+2%', fx: { atkSpeed: 0.05, comboChance: 0.02 } },
      { name: '破风剑气', desc: '会心+2.5% · 破甲+2%', fx: { critChance: 0.025, penetration: 0.02 } },
      { name: '青莲剑骨', desc: '会伤+18%', fx: { critMult: 0.18 } },
    ],
    innerNotable: {
      name: '青莲剑尊',
      desc: '攻击独立+22% · 会心+5% · 会伤+35%',
      fx: { dmgMultAdd: 0.22, critChance: 0.05, critMult: 0.35 },
    },
    midKeystone: {
      name: '剑影分光',
      desc: '【基石】普攻有 30% 概率额外挥出一道追击剑影，攻击独立+28%',
      fx: { extraSlashChance: 0.3, dmgMultAdd: 0.28 },
    },
    leftCluster: {
      minors: [
        { name: '飞剑凝霜', desc: '攻击独立+8%', fx: { dmgMultAdd: 0.08 } },
        { name: '连环剑势', desc: '连击+3.5%', fx: { comboChance: 0.035 } },
        { name: '断岳剑锋', desc: '破甲+3.5% · 攻击独立+6%', fx: { penetration: 0.035, dmgMultAdd: 0.06 } },
      ],
      notable: {
        name: '无双剑域',
        desc: '攻速+12% · 连击+8% · 攻击独立+24%',
        fx: { atkSpeed: 0.12, comboChance: 0.08, dmgMultAdd: 0.24 },
      },
    },
    rightCluster: {
      minors: [
        { name: '绝影刺心', desc: '会心+3.5%', fx: { critChance: 0.035 } },
        { name: '剑破苍穹', desc: '会伤+26%', fx: { critMult: 0.26 } },
        { name: '九霄剑鸣', desc: '攻击独立+8% · 会心+2%', fx: { dmgMultAdd: 0.08, critChance: 0.02 } },
      ],
      notable: {
        name: '太初剑魂',
        desc: '会心+7% · 会伤+55% · 攻击独立+22%',
        fx: { critChance: 0.07, critMult: 0.55, dmgMultAdd: 0.22 },
      },
    },
    outerKeystone: {
      name: '诛仙剑意',
      desc: '【终极基石】主动神通出战槽 +1 · 斩神真伤+1.2%目标气血 · 最终伤害+18% · 攻击独立+65% · 普攻追击+15%',
      fx: { maxSkillsBonus: 1, pctHpDmg: 0.012, finalDmgPct: 0.18, dmgMultAdd: 0.65, critMult: 0.85, extraSlashChance: 0.15 },
    },
  },
  {
    id: 'pet',
    angleDeg: -18,
    gateName: '通灵御兽',
    gateDesc: '灵兽独立威力+12% · 攻击独立+6%',
    gateFx: { petMultAdd: 0.12, dmgMultAdd: 0.06 },
    innerMinors: [
      { name: '灵脉相连', desc: '灵兽独立威力+10%', fx: { petMultAdd: 0.1 } },
      { name: '兽魂共振', desc: '攻击独立+6% · 气血独立+6%', fx: { dmgMultAdd: 0.06, hpMultAdd: 0.06 } },
      { name: '疾行灵羽', desc: '灵兽攻速+5% · 攻速+3%', fx: { petSpeedBoost: 0.05, atkSpeed: 0.03 } },
      { name: '瑞兽护主', desc: '气运掉宝+6% · 灵兽威力+8%', fx: { dropLuck: 0.06, petMultAdd: 0.08 } },
    ],
    innerNotable: {
      name: '万兽灵契',
      desc: '灵兽独立威力+32% · 攻击独立+18% · 气血独立+18%',
      fx: { petMultAdd: 0.32, dmgMultAdd: 0.18, hpMultAdd: 0.18 },
    },
    midKeystone: {
      name: '百兽朝宗',
      desc: '【基石】本命灵兽同时出战位 +1，灵兽独立威力+45%',
      fx: { maxPetsBonus: 1, petMultAdd: 0.45 },
    },
    leftCluster: {
      minors: [
        { name: '龙息炽炎', desc: '灵兽独立威力+14%', fx: { petMultAdd: 0.14 } },
        { name: '灵爪破阵', desc: '破甲+3.5% · 灵兽威力+10%', fx: { penetration: 0.035, petMultAdd: 0.1 } },
        { name: '狂兽战意', desc: '连击+3.5% · 攻击独立+7%', fx: { comboChance: 0.035, dmgMultAdd: 0.07 } },
      ],
      notable: {
        name: '真龙御令',
        desc: '灵兽独立威力+40% · 破甲+8% · 攻击独立+20%',
        fx: { petMultAdd: 0.4, penetration: 0.08, dmgMultAdd: 0.2 },
      },
    },
    rightCluster: {
      minors: [
        { name: '仙鹤赐福', desc: '修为灵石独立+8%', fx: { resMultAdd: 0.08 } },
        { name: '玄龟镇灵', desc: '气血独立+10% · 减伤+2.5%', fx: { hpMultAdd: 0.1, dmgReduce: 0.025 } },
        { name: '灵狐幻影', desc: '闪避+3% · 灵兽攻速+5%', fx: { dodgeChance: 0.03, petSpeedBoost: 0.05 } },
      ],
      notable: {
        name: '四圣同辉',
        desc: '全灵兽攻速+12% · 气血独立+24% · 灵兽威力+35%',
        fx: { petSpeedBoost: 0.12, hpMultAdd: 0.24, petMultAdd: 0.35 },
      },
    },
    outerKeystone: {
      name: '鸿蒙兽皇',
      desc: '【终极基石】本命灵兽同时出战位 +1 · 灵兽独立威力+90% · 灵兽攻速+20% · 攻击独立+45%',
      fx: { maxPetsBonus: 1, petMultAdd: 0.9, petSpeedBoost: 0.2, dmgMultAdd: 0.45 },
    },
  },
  {
    id: 'body',
    angleDeg: 54,
    gateName: '锻骨炼体',
    gateDesc: '气血独立+10% · 减伤+2%',
    gateFx: { hpMultAdd: 0.1, dmgReduce: 0.02 },
    innerMinors: [
      { name: '铜皮铁骨', desc: '气血独立+9%', fx: { hpMultAdd: 0.09 } },
      { name: '真元护脉', desc: '减伤+2.5% · 闪避+2%', fx: { dmgReduce: 0.025, dodgeChance: 0.02 } },
      { name: '血气长虹', desc: '气血吸取+2% · 气血独立+6%', fx: { lifesteal: 0.02, hpMultAdd: 0.06 } },
      { name: '金刚伏魔', desc: '攻击独立+7% · 气血独立+7%', fx: { dmgMultAdd: 0.07, hpMultAdd: 0.07 } },
    ],
    innerNotable: {
      name: '太古霸体',
      desc: '气血独立+30% · 减伤+6% · 气血吸取+4%',
      fx: { hpMultAdd: 0.3, dmgReduce: 0.06, lifesteal: 0.04 },
    },
    midKeystone: {
      name: '不灭金身',
      desc: '【基石】将最大气血的 1.2% 额外转化为攻击力 · 减伤+6% · 闪避+5% · 气血独立+40%',
      fx: { hpToAtkRatio: 0.012, dmgReduce: 0.06, dodgeChance: 0.05, hpMultAdd: 0.4 },
    },
    leftCluster: {
      minors: [
        { name: '气海如渊', desc: '气血独立+12%', fx: { hpMultAdd: 0.12 } },
        { name: '玄岳镇身', desc: '减伤+3.5%', fx: { dmgReduce: 0.035 } },
        { name: '化险为夷', desc: '闪避+3.5% · 气血独立+8%', fx: { dodgeChance: 0.035, hpMultAdd: 0.08 } },
      ],
      notable: {
        name: '万劫不坏',
        desc: '气血独立+38% · 减伤+8% · 闪避+6%',
        fx: { hpMultAdd: 0.38, dmgReduce: 0.08, dodgeChance: 0.06 },
      },
    },
    rightCluster: {
      minors: [
        { name: '嗜血战意', desc: '气血吸取+3%', fx: { lifesteal: 0.03 } },
        { name: '以力破巧', desc: '攻击独立+10%', fx: { dmgMultAdd: 0.1 } },
        { name: '血煞护体', desc: '气血独立+10% · 攻击独立+7%', fx: { hpMultAdd: 0.1, dmgMultAdd: 0.07 } },
      ],
      notable: {
        name: '修罗血躯',
        desc: '气血吸取+6% · 气血独立+28% · 攻击独立+24%',
        fx: { lifesteal: 0.06, hpMultAdd: 0.28, dmgMultAdd: 0.24 },
      },
    },
    outerKeystone: {
      name: '混沌道体',
      desc: '【终极基石】气血独立+100% · 额外将 1.5% 最大气血转化为攻击力 · 减伤+16% · 闪避+10%',
      fx: { hpMultAdd: 1.0, hpToAtkRatio: 0.015, dmgReduce: 0.16, dodgeChance: 0.1 },
    },
  },
  {
    id: 'fortune',
    angleDeg: 126,
    gateName: '天机初开',
    gateDesc: '修为与灵石独立+10% · 气运+5%',
    gateFx: { resMultAdd: 0.1, dropLuck: 0.05 },
    innerMinors: [
      { name: '聚气纳灵', desc: '修为与灵石独立+9%', fx: { resMultAdd: 0.09 } },
      { name: '点石成金', desc: '修为与灵石独立+7% · 掉宝+5%', fx: { resMultAdd: 0.07, dropLuck: 0.05 } },
      { name: '闭关悟道', desc: '离线收益倍率+15%', fx: { offlineMultAdd: 0.15 } },
      { name: '福缘深厚', desc: '掉宝气运+9%', fx: { dropLuck: 0.09 } },
    ],
    innerNotable: {
      name: '天眷道子',
      desc: '修为与灵石独立+28% · 掉宝气运+18% · 攻击独立+14%',
      fx: { resMultAdd: 0.28, dropLuck: 0.18, dmgMultAdd: 0.14 },
    },
    midKeystone: {
      name: '天道酬勤',
      desc: '【基石】套装共鸣增幅+15% · 离线收益翻倍(+100%)，离线时长+24小时，修石独立+35%',
      fx: { setEffectMult: 0.15, offlineMultAdd: 1.0, extraOfflineHours: 24, resMultAdd: 0.35 },
    },
    leftCluster: {
      minors: [
        { name: '灵脉涌泉', desc: '修为与灵石独立+12%', fx: { resMultAdd: 0.12 } },
        { name: '长生挂机', desc: '离线收益倍率+20%', fx: { offlineMultAdd: 0.2 } },
        { name: '仙露凝华', desc: '修为与灵石独立+10% · 攻击+6%', fx: { resMultAdd: 0.1, dmgMultAdd: 0.06 } },
      ],
      notable: {
        name: '坐忘长生',
        desc: '修为与灵石独立+36% · 离线收益+40% · 攻击独立+18%',
        fx: { resMultAdd: 0.36, offlineMultAdd: 0.4, dmgMultAdd: 0.18 },
      },
    },
    rightCluster: {
      minors: [
        { name: '寻宝罗盘', desc: '掉宝气运+12%', fx: { dropLuck: 0.12 } },
        { name: '仙器共鸣', desc: '攻击独立+9% · 掉宝+8%', fx: { dmgMultAdd: 0.09, dropLuck: 0.08 } },
        { name: '鸿运当头', desc: '会心+3% · 掉宝+10%', fx: { critChance: 0.03, dropLuck: 0.1 } },
      ],
      notable: {
        name: '宝阁天成',
        desc: '掉宝气运+32% · 修为灵石独立+25% · 攻击独立+20%',
        fx: { dropLuck: 0.32, resMultAdd: 0.25, dmgMultAdd: 0.2 },
      },
    },
    outerKeystone: {
      name: '气运之子',
      desc: '【终极基石】套装共鸣增幅+25% · 修石独立+65% · 掉宝气运+70% · 攻击独立+45%',
      fx: { setEffectMult: 0.25, resMultAdd: 0.65, dropLuck: 0.7, dmgMultAdd: 0.45 },
    },
  },
  {
    id: 'thunder',
    angleDeg: 198,
    gateName: '引雷入体',
    gateDesc: '神通独立威力+12% · 冷却-2%',
    gateFx: { skillMultAdd: 0.12, cdReduce: 0.02 },
    innerMinors: [
      { name: '紫电凝神', desc: '神通独立威力+10%', fx: { skillMultAdd: 0.1 } },
      { name: '瞬息法诀', desc: '冷却缩减+3%', fx: { cdReduce: 0.03 } },
      { name: '雷罡破防', desc: '破甲+3.5% · 神通威力+8%', fx: { penetration: 0.035, skillMultAdd: 0.08 } },
      { name: '天劫洗礼', desc: '攻击独立+7% · 会伤+16%', fx: { dmgMultAdd: 0.07, critMult: 0.16 } },
    ],
    innerNotable: {
      name: '九霄雷圣',
      desc: '神通独立威力+32% · 冷却-6% · 破甲+6%',
      fx: { skillMultAdd: 0.32, cdReduce: 0.06, penetration: 0.06 },
    },
    midKeystone: {
      name: '雷诀连发',
      desc: '【基石】主动神通出战槽 +1 · 释放主动神通有 30% 概率立刻返还 45% 冷却，神通独立威力+45%',
      fx: { maxSkillsBonus: 1, skillCdRefundChance: 0.3, skillMultAdd: 0.45 },
    },
    leftCluster: {
      minors: [
        { name: '神霄雷印', desc: '神通独立威力+14%', fx: { skillMultAdd: 0.14 } },
        { name: '电光石火', desc: '冷却缩减+4%', fx: { cdReduce: 0.04 } },
        { name: '轰雷震狱', desc: '攻击独立+8% · 神通威力+10%', fx: { dmgMultAdd: 0.08, skillMultAdd: 0.1 } },
      ],
      notable: {
        name: '天罚雷域',
        desc: '神通独立威力+42% · 冷却-8% · 攻击独立+20%',
        fx: { skillMultAdd: 0.42, cdReduce: 0.08, dmgMultAdd: 0.2 },
      },
    },
    rightCluster: {
      minors: [
        { name: '碎甲天雷', desc: '破甲+4.5%', fx: { penetration: 0.045 } },
        { name: '星陨增幅', desc: '会伤+24% · 神通威力+10%', fx: { critMult: 0.24, skillMultAdd: 0.1 } },
        { name: '雷霆万钧', desc: '会心+3.5% · 神通威力+10%', fx: { critChance: 0.035, skillMultAdd: 0.1 } },
      ],
      notable: {
        name: '太虚法尊',
        desc: '破甲+10% · 神通独立威力+38% · 会伤+45%',
        fx: { penetration: 0.1, skillMultAdd: 0.38, critMult: 0.45 },
      },
    },
    outerKeystone: {
      name: '太虚神威',
      desc: '【终极基石】斩神真伤+1.2%目标气血 · 神通独立威力+75% · 破甲+18% · 神通返冷+15%',
      fx: { pctHpDmg: 0.012, skillMultAdd: 0.75, penetration: 0.18, skillCdRefundChance: 0.15 },
    },
  },
];

function polar(r: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.round(Math.cos(rad) * r), y: Math.round(Math.sin(rad) * r) };
}

function calcNodeRingAndCost(
  x: number,
  y: number,
  tier: TalentNodeTier
): { ringTier: number; cost: number } {
  if (tier === 'origin') return { ringTier: 0, cost: 0 };
  const dist = Math.hypot(x, y);
  if (dist < 320) {
    return { ringTier: 1, cost: tier === 'notable' ? 2 : 1 };
  }
  if (dist < 560) {
    return { ringTier: 2, cost: tier === 'keystone' ? 3 : tier === 'notable' ? 2 : 1 };
  }
  if (dist < 820) {
    return { ringTier: 3, cost: tier === 'keystone' ? 5 : tier === 'notable' ? 3 : 2 };
  }
  if (dist < 1120) {
    return { ringTier: 4, cost: tier === 'keystone' ? 6 : tier === 'notable' ? 4 : 2 };
  }
  if (dist < 1420) {
    return { ringTier: 5, cost: tier === 'keystone' ? 8 : tier === 'notable' ? 5 : 3 };
  }
  return { ringTier: 6, cost: tier === 'keystone' ? 10 : tier === 'notable' ? 6 : 4 };
}

/** 构造 601 节点（600 可点星 + 原点）对称 POE 风格巨型道果星图（离中心越远、位阶越高，消耗越贵） */
function buildConstellation(): {
  nodes: TalentNodeDef[];
  edges: TalentEdge[];
  byId: Map<string, TalentNodeDef>;
  adj: Map<string, string[]>;
  totalCost: number;
} {
  const nodes: TalentNodeDef[] = [];
  const edges: TalentEdge[] = [];
  let seq = 0;

  const addNode = (
    id: string,
    name: string,
    sector: TalentSectorId,
    tier: TalentNodeTier,
    x: number,
    y: number,
    desc: string,
    effects: TalentEffects
  ): string => {
    const { ringTier, cost } = calcNodeRingAndCost(x, y, tier);
    nodes.push({ id, num: seq++, name, sector, tier, ringTier, cost, x, y, desc, effects });
    return id;
  };

  const link = (a: string, b: string): void => {
    edges.push({ a, b });
  };

  addNode(
    'origin',
    '混沌太初',
    'origin',
    'origin',
    0,
    0,
    '道果星图原点：攻击独立+12% · 气血独立+12% · 修为灵石+10%',
    { dmgMultAdd: 0.12, hpMultAdd: 0.12, resMultAdd: 0.1 }
  );

  const gateIds: string[] = [];
  const midKeyIds: string[] = [];
  const leftNotables: string[] = [];
  const rightNotables: string[] = [];
  const outKeyIds: string[] = [];
  const bridgeOutIds: string[] = [];
  const apexKeyIds: string[] = [];
  const dualKeyIds: string[] = [];

  for (const bp of BLUEPRINTS) {
    const a = bp.angleDeg;
    const pGate = polar(125, a);
    const gateId = addNode(`${bp.id}_gate`, bp.gateName, bp.id, 'minor', pGate.x, pGate.y, bp.gateDesc, bp.gateFx);
    gateIds.push(gateId);
    link('origin', gateId);

    // 内环菱形星簇（4 小星 + 1 金色名宿）
    const pM0 = polar(205, a - 14);
    const pM1 = polar(205, a + 14);
    const pM2 = polar(268, a - 18);
    const pM3 = polar(268, a + 18);
    const pNot = polar(248, a);

    const m0 = addNode(`${bp.id}_i0`, bp.innerMinors[0].name, bp.id, 'minor', pM0.x, pM0.y, bp.innerMinors[0].desc, bp.innerMinors[0].fx);
    const m1 = addNode(`${bp.id}_i1`, bp.innerMinors[1].name, bp.id, 'minor', pM1.x, pM1.y, bp.innerMinors[1].desc, bp.innerMinors[1].fx);
    const m2 = addNode(`${bp.id}_i2`, bp.innerMinors[2].name, bp.id, 'minor', pM2.x, pM2.y, bp.innerMinors[2].desc, bp.innerMinors[2].fx);
    const m3 = addNode(`${bp.id}_i3`, bp.innerMinors[3].name, bp.id, 'minor', pM3.x, pM3.y, bp.innerMinors[3].desc, bp.innerMinors[3].fx);
    const notId = addNode(`${bp.id}_inot`, bp.innerNotable.name, bp.id, 'notable', pNot.x, pNot.y, bp.innerNotable.desc, bp.innerNotable.fx);

    link(gateId, m0);
    link(gateId, m1);
    link(m0, notId);
    link(m1, notId);
    link(m0, m2);
    link(m1, m3);
    link(m2, notId);
    link(m3, notId);

    // 中环紫色六边形天道基石
    const pMidKey = polar(355, a);
    const midKeyId = addNode(`${bp.id}_midkey`, bp.midKeystone.name, bp.id, 'keystone', pMidKey.x, pMidKey.y, bp.midKeystone.desc, bp.midKeystone.fx);
    midKeyIds.push(midKeyId);
    link(m2, midKeyId);
    link(m3, midKeyId);
    link(notId, midKeyId);

    // 外环左星群（3 小星 + 1 金色名宿）
    const pL0 = polar(435, a - 16);
    const pL1 = polar(495, a - 24);
    const pL2 = polar(520, a - 11);
    const pLNot = polar(485, a - 16);
    const l0 = addNode(`${bp.id}_l0`, bp.leftCluster.minors[0].name, bp.id, 'minor', pL0.x, pL0.y, bp.leftCluster.minors[0].desc, bp.leftCluster.minors[0].fx);
    const l1 = addNode(`${bp.id}_l1`, bp.leftCluster.minors[1].name, bp.id, 'minor', pL1.x, pL1.y, bp.leftCluster.minors[1].desc, bp.leftCluster.minors[1].fx);
    const l2 = addNode(`${bp.id}_l2`, bp.leftCluster.minors[2].name, bp.id, 'minor', pL2.x, pL2.y, bp.leftCluster.minors[2].desc, bp.leftCluster.minors[2].fx);
    const lNot = addNode(`${bp.id}_lnot`, bp.leftCluster.notable.name, bp.id, 'notable', pLNot.x, pLNot.y, bp.leftCluster.notable.desc, bp.leftCluster.notable.fx);
    leftNotables.push(l1);
    link(midKeyId, l0);
    link(l0, l1);
    link(l0, lNot);
    link(l1, lNot);
    link(lNot, l2);

    // 外环右星群（3 小星 + 1 金色名宿）
    const pR0 = polar(435, a + 16);
    const pR1 = polar(495, a + 24);
    const pR2 = polar(520, a + 11);
    const pRNot = polar(485, a + 16);
    const r0 = addNode(`${bp.id}_r0`, bp.rightCluster.minors[0].name, bp.id, 'minor', pR0.x, pR0.y, bp.rightCluster.minors[0].desc, bp.rightCluster.minors[0].fx);
    const r1 = addNode(`${bp.id}_r1`, bp.rightCluster.minors[1].name, bp.id, 'minor', pR1.x, pR1.y, bp.rightCluster.minors[1].desc, bp.rightCluster.minors[1].fx);
    const r2 = addNode(`${bp.id}_r2`, bp.rightCluster.minors[2].name, bp.id, 'minor', pR2.x, pR2.y, bp.rightCluster.minors[2].desc, bp.rightCluster.minors[2].fx);
    const rNot = addNode(`${bp.id}_rnot`, bp.rightCluster.notable.name, bp.id, 'notable', pRNot.x, pRNot.y, bp.rightCluster.notable.desc, bp.rightCluster.notable.fx);
    rightNotables.push(r1);
    link(midKeyId, r0);
    link(r0, r1);
    link(r0, rNot);
    link(r1, rNot);
    link(rNot, r2);

    // 最外环终极紫色六边形基石
    const pOutKey = polar(605, a);
    const outKeyId = addNode(`${bp.id}_outkey`, bp.outerKeystone.name, bp.id, 'keystone', pOutKey.x, pOutKey.y, bp.outerKeystone.desc, bp.outerKeystone.fx);
    outKeyIds.push(outKeyId);
    link(l2, outKeyId);
    link(r2, outKeyId);
  }

  // 五大星域环形星桥（内环五边形 + 中环星桥 + 外环星桥，支持跨流派自由连点！）
  for (let i = 0; i < 5; i += 1) {
    const next = (i + 1) % 5;
    link(gateIds[i], gateIds[next]);

    // 中环跨星域星桥节点
    const midAngle = BLUEPRINTS[i].angleDeg + 36;
    const pBridge = polar(345, midAngle);
    const bridgeId = addNode(
      `bridge_mid_${i}`,
      `星桥·${SECTOR_META[BLUEPRINTS[i].id].name.slice(0, 2)}${SECTOR_META[BLUEPRINTS[next].id].name.slice(0, 2)}`,
      BLUEPRINTS[i].id,
      'minor',
      pBridge.x,
      pBridge.y,
      '跨星域通途：攻击独立+7% · 气血独立+7% · 修为灵石+6%',
      { dmgMultAdd: 0.07, hpMultAdd: 0.07, resMultAdd: 0.06 }
    );
    link(midKeyIds[i], bridgeId);
    link(bridgeId, midKeyIds[next]);

    // 外环跨星域星桥节点
    const pOutBridge = polar(515, midAngle);
    const outBridgeId = addNode(
      `bridge_out_${i}`,
      `太虚星枢·${i + 1}`,
      BLUEPRINTS[next].id,
      'notable',
      pOutBridge.x,
      pOutBridge.y,
      '外环星枢：攻击独立+18% · 气血独立+18% · 会伤+30%',
      { dmgMultAdd: 0.18, hpMultAdd: 0.18, critMult: 0.3 }
    );
    bridgeOutIds.push(outBridgeId);
    link(rightNotables[i], outBridgeId);
    link(outBridgeId, leftNotables[next]);
  }

  // ===== 外延巨型星盘（扩容至 316 节点：5 大跨界双修星座轮 + 5 大至圣王冠 + 外周鸿蒙星环）=====
  const dualSpecs: Array<{
    name: string;
    desc: string;
    fx: TalentEffects;
    notA: { name: string; desc: string; fx: TalentEffects };
    notB: { name: string; desc: string; fx: TalentEffects };
  }> = [
    {
      name: '剑兽合鸣',
      desc: '【双修基石】攻击独立+52% · 灵兽独立威力+65% · 普攻追击+12%',
      fx: { dmgMultAdd: 0.52, petMultAdd: 0.65, extraSlashChance: 0.12 },
      notA: { name: '御剑伴灵', desc: '攻击独立+24% · 灵兽攻速+8%', fx: { dmgMultAdd: 0.24, petSpeedBoost: 0.08 } },
      notB: { name: '灵兽剑阵', desc: '灵兽独立威力+36% · 会心+6%', fx: { petMultAdd: 0.36, critChance: 0.06 } },
    },
    {
      name: '兽血同源',
      desc: '【双修基石】气血独立+60% · 灵兽独立威力+58% · 吸血+6%',
      fx: { hpMultAdd: 0.6, petMultAdd: 0.58, lifesteal: 0.06 },
      notA: { name: '洪荒兽体', desc: '气血独立+30% · 减伤+5%', fx: { hpMultAdd: 0.3, dmgReduce: 0.05 } },
      notB: { name: '血契通神', desc: '灵兽独立威力+38% · 吸血+4%', fx: { petMultAdd: 0.38, lifesteal: 0.04 } },
    },
    {
      name: '财体双修',
      desc: '【双修基石】气血独立+65% · 修为灵石独立+60% · 气血转攻+1%',
      fx: { hpMultAdd: 0.65, resMultAdd: 0.6, hpToAtkRatio: 0.01 },
      notA: { name: '金身纳财', desc: '修为灵石独立+30% · 气血独立+28%', fx: { resMultAdd: 0.3, hpMultAdd: 0.28 } },
      notB: { name: '福泽道躯', desc: '掉宝气运+25% · 气血独立+32%', fx: { dropLuck: 0.25, hpMultAdd: 0.32 } },
    },
    {
      name: '天雷招财',
      desc: '【双修基石】神通独立威力+65% · 掉宝气运+60% · 修石独立+50%',
      fx: { skillMultAdd: 0.65, dropLuck: 0.6, resMultAdd: 0.5 },
      notA: { name: '紫电聚宝', desc: '掉宝气运+30% · 神通威力+32%', fx: { dropLuck: 0.3, skillMultAdd: 0.32 } },
      notB: { name: '雷劫悟道', desc: '修为灵石独立+32% · 冷却-6%', fx: { resMultAdd: 0.32, cdReduce: 0.06 } },
    },
    {
      name: '雷剑无双',
      desc: '【双修基石】攻击独立+60% · 神通独立威力+65% · 会心+10%',
      fx: { dmgMultAdd: 0.6, skillMultAdd: 0.65, critChance: 0.1 },
      notA: { name: '剑引九霄', desc: '攻击独立+28% · 破甲+8%', fx: { dmgMultAdd: 0.28, penetration: 0.08 } },
      notB: { name: '雷刃齐鸣', desc: '神通威力+36% · 会伤+45%', fx: { skillMultAdd: 0.36, critMult: 0.45 } },
    },
  ];

  // Layer A: 5 个跨界双修五芒星轮（每个 13 节点 = 65 节点）
  for (let i = 0; i < 5; i += 1) {
    const next = (i + 1) % 5;
    const midAngle = BLUEPRINTS[i].angleDeg + 36;
    const secA = BLUEPRINTS[i].id;
    const secB = BLUEPRINTS[next].id;
    const ds = dualSpecs[i];

    const pEntry = polar(600, midAngle);
    const entryId = addNode(`dual_${i}_e`, `双修星门·${i + 1}`, secA, 'minor', pEntry.x, pEntry.y, '攻击独立+10% · 气血独立+10%', { dmgMultAdd: 0.1, hpMultAdd: 0.1 });
    link(bridgeOutIds[i], entryId);

    const pL1 = polar(650, midAngle - 11);
    const pR1 = polar(650, midAngle + 11);
    const pL2 = polar(715, midAngle - 16);
    const pR2 = polar(715, midAngle + 16);
    const pL3 = polar(785, midAngle - 13);
    const pR3 = polar(785, midAngle + 13);
    const pL4 = polar(845, midAngle - 7);
    const pR4 = polar(845, midAngle + 7);
    const pNotA = polar(710, midAngle - 8);
    const pNotB = polar(710, midAngle + 8);
    const pCenter = polar(775, midAngle);
    const pTop = polar(875, midAngle);

    const dl1 = addNode(`dual_${i}_l1`, `交辉星·甲${i + 1}`, secA, 'minor', pL1.x, pL1.y, '攻击独立+9% · 会心+2.5%', { dmgMultAdd: 0.09, critChance: 0.025 });
    const dr1 = addNode(`dual_${i}_r1`, `交辉星·乙${i + 1}`, secB, 'minor', pR1.x, pR1.y, '气血独立+10% · 破甲+2.5%', { hpMultAdd: 0.1, penetration: 0.025 });
    const dl2 = addNode(`dual_${i}_l2`, `合道星·左${i + 1}`, secA, 'minor', pL2.x, pL2.y, '神通与灵兽威力+12%', { skillMultAdd: 0.12, petMultAdd: 0.12 });
    const dr2 = addNode(`dual_${i}_r2`, `合道星·右${i + 1}`, secB, 'minor', pR2.x, pR2.y, '修为灵石独立+11% · 气运+6%', { resMultAdd: 0.11, dropLuck: 0.06 });
    const dNotA = addNode(`dual_${i}_na`, ds.notA.name, secA, 'notable', pNotA.x, pNotA.y, ds.notA.desc, ds.notA.fx);
    const dNotB = addNode(`dual_${i}_nb`, ds.notB.name, secB, 'notable', pNotB.x, pNotB.y, ds.notB.desc, ds.notB.fx);
    const dKey = addNode(`dual_${i}_key`, ds.name, secA, 'keystone', pCenter.x, pCenter.y, ds.desc, ds.fx);
    const dl3 = addNode(`dual_${i}_l3`, `玄衡星·左${i + 1}`, secA, 'minor', pL3.x, pL3.y, '攻击独立+11% · 会伤+22%', { dmgMultAdd: 0.11, critMult: 0.22 });
    const dr3 = addNode(`dual_${i}_r3`, `玄衡星·右${i + 1}`, secB, 'minor', pR3.x, pR3.y, '气血独立+12% · 减伤+2.5%', { hpMultAdd: 0.12, dmgReduce: 0.025 });
    const dl4 = addNode(`dual_${i}_l4`, `星耀·甲${i + 1}`, secA, 'minor', pL4.x, pL4.y, '攻击独立+12% · 连击+3%', { dmgMultAdd: 0.12, comboChance: 0.03 });
    const dr4 = addNode(`dual_${i}_r4`, `星耀·乙${i + 1}`, secB, 'minor', pR4.x, pR4.y, '修为灵石+12% · 离线+15%', { resMultAdd: 0.12, offlineMultAdd: 0.15 });
    const dTop = addNode(`dual_${i}_top`, `双仪天枢·${i + 1}`, secB, 'notable', pTop.x, pTop.y, '双修天枢：攻血独立+28% · 修石独立+24%', { dmgMultAdd: 0.28, hpMultAdd: 0.28, resMultAdd: 0.24 });

    dualKeyIds.push(dTop);
    link(entryId, dl1); link(entryId, dr1);
    link(dl1, dl2); link(dl1, dNotA); link(dl2, dNotA);
    link(dr1, dr2); link(dr1, dNotB); link(dr2, dNotB);
    link(dNotA, dKey); link(dNotB, dKey);
    link(dl2, dl3); link(dr2, dr3);
    link(dKey, dl3); link(dKey, dr3);
    link(dl3, dl4); link(dr3, dr4);
    link(dl4, dTop); link(dr4, dTop);
    link(outKeyIds[i], dl2);
    link(outKeyIds[next], dr2);
  }

  // Layer B: 5 大主星域外环「至圣王冠」星座群（每个 18 节点 = 90 节点）
  const apexSpecs: Array<{
    name: string;
    desc: string;
    fx: TalentEffects;
    notL: { name: string; desc: string; fx: TalentEffects };
    notC: { name: string; desc: string; fx: TalentEffects };
    notR: { name: string; desc: string; fx: TalentEffects };
  }> = [
    {
      name: '万古剑祖',
      desc: '【至圣基石】斩神真伤+1.8%目标气血 · 最终伤害+25% · 攻击独立+110% · 会伤+120% · 攻速+25%',
      fx: { pctHpDmg: 0.018, finalDmgPct: 0.25, dmgMultAdd: 1.1, critMult: 1.2, atkSpeed: 0.25 },
      notL: { name: '剑斩星河', desc: '攻击独立+38% · 连击+10%', fx: { dmgMultAdd: 0.38, comboChance: 0.1 } },
      notC: { name: '剑道通玄', desc: '攻击独立+42% · 破甲+12%', fx: { dmgMultAdd: 0.42, penetration: 0.12 } },
      notR: { name: '一剑破万法', desc: '会心+10% · 会伤+85%', fx: { critChance: 0.1, critMult: 0.85 } },
    },
    {
      name: '太古兽帝',
      desc: '【至圣基石】本命灵兽同时出战位 +1 · 灵兽独立威力+160% · 灵兽攻速+22%',
      fx: { petMultAdd: 1.6, maxPetsBonus: 1, petSpeedBoost: 0.22 },
      notL: { name: '祖龙血脉', desc: '灵兽独立威力+50% · 攻击独立+28%', fx: { petMultAdd: 0.5, dmgMultAdd: 0.28 } },
      notC: { name: '御兽圣契', desc: '灵兽独立威力+55% · 气血独立+35%', fx: { petMultAdd: 0.55, hpMultAdd: 0.35 } },
      notR: { name: '万灵归心', desc: '灵兽攻速+14% · 掉宝气运+30%', fx: { petSpeedBoost: 0.14, dropLuck: 0.3 } },
    },
    {
      name: '鸿蒙圣体',
      desc: '【至圣基石】气血独立+160% · 额外 1.8% 最大气血转攻击 · 减伤+15%',
      fx: { hpMultAdd: 1.6, hpToAtkRatio: 0.018, dmgReduce: 0.15 },
      notL: { name: '滴血重生', desc: '气血吸取+8% · 气血独立+45%', fx: { lifesteal: 0.08, hpMultAdd: 0.45 } },
      notC: { name: '星辰锻体', desc: '气血独立+52% · 攻击独立+32%', fx: { hpMultAdd: 0.52, dmgMultAdd: 0.32 } },
      notR: { name: '金刚不灭', desc: '减伤+10% · 闪避+8% · 气血+40%', fx: { dmgReduce: 0.1, dodgeChance: 0.08, hpMultAdd: 0.4 } },
    },
    {
      name: '大道鸿运',
      desc: '【至圣基石】套装共鸣增幅+35% · 修石独立+110% · 离线收益+120% · 掉宝+100%',
      fx: { setEffectMult: 0.35, resMultAdd: 1.1, offlineMultAdd: 1.2, dropLuck: 1.0 },
      notL: { name: '紫气东来', desc: '修为灵石独立+45% · 离线收益+45%', fx: { resMultAdd: 0.45, offlineMultAdd: 0.45 } },
      notC: { name: '道运加身', desc: '攻击独立+36% · 修为灵石+42%', fx: { dmgMultAdd: 0.36, resMultAdd: 0.42 } },
      notR: { name: '天材地宝', desc: '掉宝气运+48% · 气血独立+32%', fx: { dropLuck: 0.48, hpMultAdd: 0.32 } },
    },
    {
      name: '混沌天雷',
      desc: '【至圣基石】主动神通出战槽 +1 · 斩神真伤+1.8%目标气血 · 神通独立+125% · 返冷+20% · 破甲+25%',
      fx: { maxSkillsBonus: 1, pctHpDmg: 0.018, skillMultAdd: 1.25, skillCdRefundChance: 0.2, penetration: 0.25 },
      notL: { name: '雷狱降世', desc: '神通独立威力+52% · 冷却-8%', fx: { skillMultAdd: 0.52, cdReduce: 0.08 } },
      notC: { name: '法天象地', desc: '神通独立威力+55% · 攻击独立+32%', fx: { skillMultAdd: 0.55, dmgMultAdd: 0.32 } },
      notR: { name: '灭世天罚', desc: '破甲+12% · 会伤+70%', fx: { penetration: 0.12, critMult: 0.7 } },
    },
  ];

  for (let i = 0; i < 5; i += 1) {
    const bp = BLUEPRINTS[i];
    const a = bp.angleDeg;
    const ap = apexSpecs[i];
    const sec = bp.id;

    const pStem = polar(685, a);
    const stemId = addNode(`apex_${sec}_stem`, `${SECTOR_META[sec].name.slice(0, 2)}登仙径`, sec, 'minor', pStem.x, pStem.y, '攻击独立+14% · 气血独立+14%', { dmgMultAdd: 0.14, hpMultAdd: 0.14 });
    link(outKeyIds[i], stemId);

    const coords: Array<[string, number, number, string, TalentEffects]> = [
      ['m1', 725, a - 12, '攻击独立+12%', { dmgMultAdd: 0.12 }],
      ['m2', 725, a + 12, '气血独立+12%', { hpMultAdd: 0.12 }],
      ['m3', 775, a - 18, '会心+4% · 破甲+4%', { critChance: 0.04, penetration: 0.04 }],
      ['m4', 775, a + 18, '连击+4% · 攻速+5%', { comboChance: 0.04, atkSpeed: 0.05 }],
      ['m5', 825, a - 14, '神通威力+16%', { skillMultAdd: 0.16 }],
      ['m6', 825, a + 14, '灵兽威力+16%', { petMultAdd: 0.16 }],
      ['m7', 860, a - 7, '攻击独立+15% · 会伤+28%', { dmgMultAdd: 0.15, critMult: 0.28 }],
      ['m8', 860, a + 7, '气血独立+15% · 减伤+3%', { hpMultAdd: 0.15, dmgReduce: 0.03 }],
      ['m9', 765, a - 6, '修为灵石独立+14%', { resMultAdd: 0.14 }],
      ['m10', 765, a + 6, '掉宝气运+12%', { dropLuck: 0.12 }],
      ['m11', 895, a - 12, '攻击独立+16%', { dmgMultAdd: 0.16 }],
      ['m12', 895, a + 12, '气血独立+16%', { hpMultAdd: 0.16 }],
      ['m13', 960, a - 6, '全收益独立+16%', { resMultAdd: 0.16 }],
    ];

    const mIds: Record<string, string> = {};
    for (const [k, r, deg, desc, fx] of coords) {
      const pt = polar(r, deg);
      mIds[k] = addNode(`apex_${sec}_${k}`, `太虚星纹·${k.slice(1)}`, sec, 'minor', pt.x, pt.y, desc, fx);
    }

    const pNL = polar(805, a - 20);
    const pNC = polar(800, a);
    const pNR = polar(805, a + 20);
    const nL = addNode(`apex_${sec}_nl`, ap.notL.name, sec, 'notable', pNL.x, pNL.y, ap.notL.desc, ap.notL.fx);
    const nC = addNode(`apex_${sec}_nc`, ap.notC.name, sec, 'notable', pNC.x, pNC.y, ap.notC.desc, ap.notC.fx);
    const nR = addNode(`apex_${sec}_nr`, ap.notR.name, sec, 'notable', pNR.x, pNR.y, ap.notR.desc, ap.notR.fx);

    const pKey = polar(925, a);
    const aKey = addNode(`apex_${sec}_key`, ap.name, sec, 'keystone', pKey.x, pKey.y, ap.desc, ap.fx);
    apexKeyIds.push(aKey);

    link(stemId, mIds.m1); link(stemId, mIds.m2); link(stemId, mIds.m9); link(stemId, mIds.m10);
    link(mIds.m1, mIds.m3); link(mIds.m3, nL); link(nL, mIds.m5);
    link(mIds.m2, mIds.m4); link(mIds.m4, nR); link(nR, mIds.m6);
    link(mIds.m9, nC); link(mIds.m10, nC);
    link(nC, mIds.m7); link(nC, mIds.m8);
    link(mIds.m5, mIds.m7); link(mIds.m6, mIds.m8);
    link(mIds.m5, mIds.m11); link(mIds.m6, mIds.m12);
    link(mIds.m7, aKey); link(mIds.m8, aKey);
    link(mIds.m11, aKey); link(mIds.m12, aKey);
    link(aKey, mIds.m13);
  }

  // Layer C: 最外围「鸿蒙大道周天星环」（r = 1040，共 55 节点，把 5 大至圣王冠与 5 大双修星轮连成完整大周天！）
  const ringNodes: string[] = [];
  const totalRingSlots = 55;
  for (let idx = 0; idx < totalRingSlots; idx += 1) {
    const deg = -90 + (idx * 360) / totalRingSlots;
    const secIdx = Math.floor(((idx + 5) % totalRingSlots) / 11) % 5;
    const sec = BLUEPRINTS[secIdx].id;
    const isMajor = idx % 11 === 0;
    const isSubMajor = idx % 11 === 5;
    const pt = polar(isMajor ? 1055 : 1035, deg);
    const id = addNode(
      `outer_ring_${idx}`,
      isMajor
        ? `鸿蒙大星·${Math.floor(idx / 11) + 1}`
        : isSubMajor
          ? `周天星君·${Math.floor(idx / 11) + 1}`
          : `大道微星·${idx + 1}`,
      sec,
      isMajor || isSubMajor ? 'notable' : 'minor',
      pt.x,
      pt.y,
      isMajor
        ? '鸿蒙大星：攻血独立+35% · 修石独立+30% · 全神通灵兽+25%'
        : isSubMajor
          ? '周天星君：攻血独立+26% · 会伤+45% · 掉宝+22%'
          : '大道微星：攻血独立+10% · 修石独立+8%',
      isMajor
        ? { dmgMultAdd: 0.35, hpMultAdd: 0.35, resMultAdd: 0.3, skillMultAdd: 0.25, petMultAdd: 0.25 }
        : isSubMajor
          ? { dmgMultAdd: 0.26, hpMultAdd: 0.26, critMult: 0.45, dropLuck: 0.22 }
          : { dmgMultAdd: 0.1, hpMultAdd: 0.1, resMultAdd: 0.08 }
    );
    ringNodes.push(id);
  }
  for (let idx = 0; idx < totalRingSlots; idx += 1) {
    link(ringNodes[idx], ringNodes[(idx + 1) % totalRingSlots]);
    if (idx % 11 === 0) {
      link(apexKeyIds[Math.floor(idx / 11)], ringNodes[idx]);
    } else if (idx % 11 === 5) {
      link(dualKeyIds[Math.floor(idx / 11)], ringNodes[idx]);
    }
  }

  // ===== 600星超巨型星图扩展：Layer D / E / F / G（新增 300 节点，总计 601 节点 = 600 星 + 原点） =====

  // 辅助按领域生成小星/名宿效果
  const sectorMinorFx = (
    sec: Exclude<TalentSectorId, 'origin'>,
    idx: number,
    scale: number
  ): { name: string; desc: string; fx: TalentEffects } => {
    const s = scale;
    if (sec === 'sword') {
      const pool: Array<{ name: string; desc: string; fx: TalentEffects }> = [
        { name: '太初剑芒', desc: `攻击独立+${Math.round(14 * s)}%`, fx: { dmgMultAdd: 0.14 * s } },
        { name: '疾剑破空', desc: `攻速+${Math.round(5 * s)}% · 连击+${(3.5 * s).toFixed(1)}%`, fx: { atkSpeed: 0.05 * s, comboChance: 0.035 * s } },
        { name: '诛神会心', desc: `会心+${(3 * s).toFixed(1)}% · 会伤+${Math.round(28 * s)}%`, fx: { critChance: 0.03 * s, critMult: 0.28 * s } },
        { name: '断界破甲', desc: `破甲+${(4 * s).toFixed(1)}% · 攻击独立+${Math.round(10 * s)}%`, fx: { penetration: 0.04 * s, dmgMultAdd: 0.1 * s } },
      ];
      return pool[idx % pool.length];
    }
    if (sec === 'pet') {
      const pool: Array<{ name: string; desc: string; fx: TalentEffects }> = [
        { name: '万兽真灵', desc: `灵兽独立+${Math.round(18 * s)}%`, fx: { petMultAdd: 0.18 * s } },
        { name: '圣兽狂潮', desc: `灵兽攻速+${(3.5 * s).toFixed(1)}% · 攻击独立+${Math.round(11 * s)}%`, fx: { petSpeedBoost: 0.035 * s, dmgMultAdd: 0.11 * s } },
        { name: '瑞兽福佑', desc: `气血独立+${Math.round(14 * s)}% · 掉宝+${Math.round(9 * s)}%`, fx: { hpMultAdd: 0.14 * s, dropLuck: 0.09 * s } },
        { name: '兽魂共振', desc: `攻血独立+${Math.round(10 * s)}% · 灵兽+${Math.round(12 * s)}%`, fx: { dmgMultAdd: 0.1 * s, hpMultAdd: 0.1 * s, petMultAdd: 0.12 * s } },
      ];
      return pool[idx % pool.length];
    }
    if (sec === 'body') {
      const pool: Array<{ name: string; desc: string; fx: TalentEffects }> = [
        { name: '不灭道骨', desc: `气血独立+${Math.round(16 * s)}%`, fx: { hpMultAdd: 0.16 * s } },
        { name: '玄岳镇躯', desc: `减伤+${(3 * s).toFixed(1)}% · 闪避+${(2.5 * s).toFixed(1)}%`, fx: { dmgReduce: 0.03 * s, dodgeChance: 0.025 * s } },
        { name: '血海生生', desc: `吸血+${(2.5 * s).toFixed(1)}% · 气血独立+${Math.round(12 * s)}%`, fx: { lifesteal: 0.025 * s, hpMultAdd: 0.12 * s } },
        { name: '力破万法', desc: `攻击独立+${Math.round(12 * s)}% · 气血独立+${Math.round(12 * s)}%`, fx: { dmgMultAdd: 0.12 * s, hpMultAdd: 0.12 * s } },
      ];
      return pool[idx % pool.length];
    }
    if (sec === 'fortune') {
      const pool: Array<{ name: string; desc: string; fx: TalentEffects }> = [
        { name: '鸿运天成', desc: `修石独立+${Math.round(15 * s)}%`, fx: { resMultAdd: 0.15 * s } },
        { name: '天机寻宝', desc: `气运掉宝+${Math.round(12 * s)}% · 攻击独立+${Math.round(9 * s)}%`, fx: { dropLuck: 0.12 * s, dmgMultAdd: 0.09 * s } },
        { name: '洞天演化', desc: `离线收益+${Math.round(18 * s)}% · 修石+${Math.round(10 * s)}%`, fx: { offlineMultAdd: 0.18 * s, resMultAdd: 0.1 * s } },
        { name: '道果聚灵', desc: `攻血独立+${Math.round(10 * s)}% · 修石+${Math.round(12 * s)}%`, fx: { dmgMultAdd: 0.1 * s, hpMultAdd: 0.1 * s, resMultAdd: 0.12 * s } },
      ];
      return pool[idx % pool.length];
    }
    const pool: Array<{ name: string; desc: string; fx: TalentEffects }> = [
      { name: '紫霄雷纹', desc: `神通独立+${Math.round(18 * s)}%`, fx: { skillMultAdd: 0.18 * s } },
      { name: '天雷急律', desc: `冷却缩减+${(2.5 * s).toFixed(1)}% · 破甲+${(3.5 * s).toFixed(1)}%`, fx: { cdReduce: 0.025 * s, penetration: 0.035 * s } },
      { name: '劫雷破魔', desc: `攻击独立+${Math.round(13 * s)}% · 会伤+${Math.round(24 * s)}%`, fx: { dmgMultAdd: 0.13 * s, critMult: 0.24 * s } },
      { name: '雷法通神', desc: `神通独立+${Math.round(14 * s)}% · 会心+${(3 * s).toFixed(1)}%`, fx: { skillMultAdd: 0.14 * s, critChance: 0.03 * s } },
    ];
    return pool[idx % pool.length];
  };

  // Layer D: 10 组外域 POE 圆形星宿轮盘 + 10 道轮间星桥（r = 1150 ~ 1368，120 + 30 = 150 节点）
  const wheelCrownIds: string[] = [];
  const wheelNotLIds: string[] = [];
  const wheelNotRIds: string[] = [];
  const wheelConfigs: Array<{
    ringIdx: number;
    angleDeg: number;
    sec: Exclude<TalentSectorId, 'origin'>;
    label: string;
    isMain: boolean;
  }> = [
    { ringIdx: 0, angleDeg: -90, sec: 'sword', label: '剑星轮', isMain: true },
    { ringIdx: 5, angleDeg: -54, sec: 'sword', label: '剑兽轮', isMain: false },
    { ringIdx: 11, angleDeg: -18, sec: 'pet', label: '兽星轮', isMain: true },
    { ringIdx: 16, angleDeg: 18, sec: 'pet', label: '兽体轮', isMain: false },
    { ringIdx: 22, angleDeg: 54, sec: 'body', label: '体星轮', isMain: true },
    { ringIdx: 27, angleDeg: 90, sec: 'body', label: '体财轮', isMain: false },
    { ringIdx: 33, angleDeg: 126, sec: 'fortune', label: '机星轮', isMain: true },
    { ringIdx: 38, angleDeg: 162, sec: 'fortune', label: '机雷轮', isMain: false },
    { ringIdx: 44, angleDeg: 198, sec: 'thunder', label: '雷星轮', isMain: true },
    { ringIdx: 49, angleDeg: 234, sec: 'thunder', label: '雷剑轮', isMain: false },
  ];

  for (let wi = 0; wi < wheelConfigs.length; wi += 1) {
    const wc = wheelConfigs[wi];
    const a = wc.angleDeg;
    const pStem = polar(1148, a);
    const stemFx = sectorMinorFx(wc.sec, wi, 1.15);
    const stem = addNode(`wheel_${wi}_stem`, `${wc.label}·引`, wc.sec, 'minor', pStem.x, pStem.y, stemFx.desc, stemFx.fx);
    link(ringNodes[wc.ringIdx], stem);

    // 轮盘中心坐标 (r=1262, a)，周围 6 颗标准 POE 环形星点
    const hub = polar(1262, a);
    const wheelR = 66;
    const rimIds: string[] = [];
    for (let k = 0; k < 6; k += 1) {
      const localDeg = a + 180 + k * 60;
      const rad = (localDeg * Math.PI) / 180;
      const wx = Math.round(hub.x + Math.cos(rad) * wheelR);
      const wy = Math.round(hub.y + Math.sin(rad) * wheelR);
      const fx = sectorMinorFx(wc.sec, wi + k + 1, 1.25);
      const wid = addNode(`wheel_${wi}_r${k}`, `${fx.name}·${k + 1}`, wc.sec, 'minor', wx, wy, fx.desc, fx.fx);
      rimIds.push(wid);
    }
    for (let k = 0; k < 6; k += 1) {
      link(rimIds[k], rimIds[(k + 1) % 6]);
    }
    link(stem, rimIds[0]);

    // 左右护翼名宿 + 前翼连接星 + 轮冠名宿
    const pNotL = polar(1262, a - 10.5);
    const pNotR = polar(1262, a + 10.5);
    const pWingL = polar(1335, a - 7.5);
    const pWingR = polar(1335, a + 7.5);
    const pCrown = polar(1368, a);

    const fNotL = sectorMinorFx(wc.sec, wi + 2, 2.2);
    const fNotR = sectorMinorFx(wc.sec, wi + 3, 2.2);
    const fWingL = sectorMinorFx(wc.sec, wi + 4, 1.35);
    const fWingR = sectorMinorFx(wc.sec, wi + 5, 1.35);

    const notL = addNode(`wheel_${wi}_notL`, `${wc.label}左宿`, wc.sec, 'notable', pNotL.x, pNotL.y, `名宿：${fNotL.desc}`, fNotL.fx);
    const notR = addNode(`wheel_${wi}_notR`, `${wc.label}右宿`, wc.sec, 'notable', pNotR.x, pNotR.y, `名宿：${fNotR.desc}`, fNotR.fx);
    const wingL = addNode(`wheel_${wi}_wingL`, `${wc.label}左翼`, wc.sec, 'minor', pWingL.x, pWingL.y, fWingL.desc, fWingL.fx);
    const wingR = addNode(`wheel_${wi}_wingR`, `${wc.label}右翼`, wc.sec, 'minor', pWingR.x, pWingR.y, fWingR.desc, fWingR.fx);
    const crown = addNode(
      `wheel_${wi}_crown`,
      `${wc.label}天枢`,
      wc.sec,
      'notable',
      pCrown.x,
      pCrown.y,
      `天枢名宿：攻血独立+42% · ${fNotL.desc}`,
      { ...fNotL.fx, dmgMultAdd: (fNotL.fx.dmgMultAdd ?? 0) + 0.42, hpMultAdd: (fNotL.fx.hpMultAdd ?? 0) + 0.42 }
    );
    wheelCrownIds.push(crown);
    wheelNotLIds.push(notL);
    wheelNotRIds.push(notR);

    link(rimIds[1], notL);
    link(rimIds[2], notL);
    link(notL, wingL);
    link(wingL, crown);
    link(rimIds[5], notR);
    link(rimIds[4], notR);
    link(notR, wingR);
    link(wingR, crown);
    link(rimIds[3], crown);
  }

  // Layer D 轮间周天星桥：用 3 节点弧桥（小星 - 名宿 - 小星）自然填平 10 轮之间的周向空隙
  for (let wi = 0; wi < wheelConfigs.length; wi += 1) {
    const nextWi = (wi + 1) % wheelConfigs.length;
    const wc = wheelConfigs[wi];
    const midAngle = wc.angleDeg + 18;
    const pBL = polar(1266, midAngle - 4.5);
    const pBM = polar(1284, midAngle);
    const pBR = polar(1266, midAngle + 4.5);
    const fBL = sectorMinorFx(wc.sec, wi + 1, 1.3);
    const fBM = sectorMinorFx(wc.sec, wi + 2, 2.25);
    const fBR = sectorMinorFx(wheelConfigs[nextWi].sec, nextWi + 1, 1.3);
    const bL = addNode(`wheel_br_${wi}_l`, `星桥左星·${wi + 1}`, wc.sec, 'minor', pBL.x, pBL.y, fBL.desc, fBL.fx);
    const bM = addNode(`wheel_br_${wi}_m`, `星桥镇宿·${wi + 1}`, wc.sec, 'notable', pBM.x, pBM.y, `名宿：${fBM.desc}`, fBM.fx);
    const bR = addNode(`wheel_br_${wi}_r`, `星桥右星·${wi + 1}`, wheelConfigs[nextWi].sec, 'minor', pBR.x, pBR.y, fBR.desc, fBR.fx);
    link(wheelNotRIds[wi], bL);
    link(bL, bM);
    link(bM, bR);
    link(bR, wheelNotLIds[nextWi]);
  }

  // Layer E: 5 大太初神域星冠（主轴 r = 1435 ~ 1640，每冠 16 节点 × 5 = 80 节点）
  const primordialKeySpecs: Array<{
    sec: Exclude<TalentSectorId, 'origin'>;
    name: string;
    desc: string;
    fx: TalentEffects;
  }> = [
    {
      sec: 'sword',
      name: '开天剑道圣祖',
      desc: '【太初神格】斩神真伤+2.8%目标气血 · 最终伤害+40% · 攻击独立+180% · 追击剑影+25%',
      fx: { pctHpDmg: 0.028, finalDmgPct: 0.4, dmgMultAdd: 1.8, critMult: 1.6, extraSlashChance: 0.25 },
    },
    {
      sec: 'pet',
      name: '鸿蒙万兽圣皇',
      desc: '【太初神格】本命灵兽同时出战位 +1 · 灵兽独立威力+280% · 攻击独立+140%',
      fx: { petMultAdd: 2.8, maxPetsBonus: 1, dmgMultAdd: 1.4 },
    },
    {
      sec: 'body',
      name: '不灭混沌神躯',
      desc: '【太初神格】气血独立+300% · 减伤+25% · 闪避+15% · 2.5%气血转化为攻击',
      fx: { hpMultAdd: 3.0, dmgReduce: 0.25, dodgeChance: 0.15, hpToAtkRatio: 0.025 },
    },
    {
      sec: 'fortune',
      name: '太初气运天尊',
      desc: '【太初神格】套装共鸣增幅+50% · 修石独立+180% · 掉宝+100% · 离线收益+160% · 离线+24时',
      fx: { setEffectMult: 0.5, resMultAdd: 1.8, dropLuck: 1.0, offlineMultAdd: 1.6, extraOfflineHours: 24 },
    },
    {
      sec: 'thunder',
      name: '九霄天劫道主',
      desc: '【太初神格】主动神通出战槽 +1 · 斩神真伤+2.5%目标气血 · 神通独立+210% · 返冷+22% · 攻击+110%',
      fx: { maxSkillsBonus: 1, pctHpDmg: 0.025, skillMultAdd: 2.1, skillCdRefundChance: 0.22, dmgMultAdd: 1.1 },
    },
  ];

  const primordialKeyIds: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const bp = BLUEPRINTS[i];
    const spec = primordialKeySpecs[i];
    const a = bp.angleDeg;
    const wheelIdx = i * 2;

    const pStem = polar(1438, a);
    const stemFx = sectorMinorFx(bp.id, i, 1.5);
    const stem = addNode(`prim_${bp.id}_stem`, `太初之门·${i + 1}`, bp.id, 'minor', pStem.x, pStem.y, stemFx.desc, stemFx.fx);
    link(wheelCrownIds[wheelIdx], stem);

    const coords: Array<[string, number, number, 'minor' | 'notable']> = [
      ['p0', 1485, a - 7, 'minor'],
      ['p1', 1485, a + 7, 'minor'],
      ['p2', 1525, a - 12.5, 'minor'],
      ['p3', 1525, a + 12.5, 'minor'],
      ['p4', 1532, a - 4.5, 'minor'],
      ['p5', 1532, a + 4.5, 'minor'],
      ['n0', 1568, a - 10, 'notable'],
      ['n1', 1568, a + 10, 'notable'],
      ['p6', 1585, a - 15, 'minor'],
      ['p7', 1585, a + 15, 'minor'],
      ['n2', 1588, a - 4.2, 'notable'],
      ['n3', 1588, a + 4.2, 'notable'],
      ['p8', 1625, a - 8.5, 'minor'],
      ['p9', 1625, a + 8.5, 'minor'],
    ];
    const map: Record<string, string> = {};
    coords.forEach(([k, r, deg, t], ci) => {
      const pt = polar(r, deg);
      const fx = sectorMinorFx(bp.id, i + ci + 1, t === 'notable' ? 2.6 : 1.55);
      map[k] = addNode(
        `prim_${bp.id}_${k}`,
        t === 'notable' ? `太初神宿·${ci + 1}` : `${fx.name}·太`,
        bp.id,
        t,
        pt.x,
        pt.y,
        t === 'notable' ? `神宿：${fx.desc}` : fx.desc,
        fx.fx
      );
    });

    const pKey = polar(1642, a);
    const keyId = addNode(`prim_${bp.id}_key`, spec.name, bp.id, 'keystone', pKey.x, pKey.y, spec.desc, spec.fx);
    primordialKeyIds.push(keyId);

    link(stem, map.p0); link(stem, map.p1);
    link(map.p0, map.p2); link(map.p1, map.p3);
    link(map.p0, map.p4); link(map.p1, map.p5);
    link(map.p2, map.n0); link(map.p3, map.n1);
    link(map.p4, map.n0); link(map.p5, map.n1);
    link(map.p4, map.n2); link(map.p5, map.n3);
    link(map.n0, map.p6); link(map.n1, map.p7);
    link(map.n0, map.p8); link(map.n1, map.p9);
    link(map.n2, map.p8); link(map.n3, map.p9);
    link(map.p6, map.p8); link(map.p7, map.p9);
    link(map.p8, keyId); link(map.p9, keyId);
    link(map.n2, keyId); link(map.n3, keyId);
  }

  // Layer F: 5 组双脉神域副冠（副轴 r = 1435 ~ 1598，每冠 10 节点 × 5 = 50 节点）
  const mythicDualSpecs: Array<{
    sec: Exclude<TalentSectorId, 'origin'>;
    angleDeg: number;
    name: string;
    desc: string;
    fx: TalentEffects;
  }> = [
    {
      sec: 'sword',
      angleDeg: -54,
      name: '剑兽道合',
      desc: '【双脉神格】攻击独立+140% · 灵兽独立+160% · 攻速+24%',
      fx: { dmgMultAdd: 1.4, petMultAdd: 1.6, atkSpeed: 0.24 },
    },
    {
      sec: 'pet',
      angleDeg: 18,
      name: '兽体双尊',
      desc: '【双脉神格】灵兽独立+160% · 气血独立+180% · 吸血+10%',
      fx: { petMultAdd: 1.6, hpMultAdd: 1.8, lifesteal: 0.1 },
    },
    {
      sec: 'body',
      angleDeg: 90,
      name: '体财通玄',
      desc: '【双脉神格】气血独立+160% · 修石独立+150% · 掉宝+60%',
      fx: { hpMultAdd: 1.6, resMultAdd: 1.5, dropLuck: 0.6 },
    },
    {
      sec: 'fortune',
      angleDeg: 162,
      name: '财雷破界',
      desc: '【双脉神格】修石独立+150% · 神通独立+170% · 冷却缩减+12%',
      fx: { resMultAdd: 1.5, skillMultAdd: 1.7, cdReduce: 0.12 },
    },
    {
      sec: 'thunder',
      angleDeg: 234,
      name: '雷剑无极',
      desc: '【双脉神格】神通独立+170% · 攻击独立+140% · 会心+16% · 破甲+24%',
      fx: { skillMultAdd: 1.7, dmgMultAdd: 1.4, critChance: 0.16, penetration: 0.24 },
    },
  ];

  const mythicKeyIds: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const md = mythicDualSpecs[i];
    const a = md.angleDeg;
    const wheelIdx = i * 2 + 1;

    const pStem = polar(1438, a);
    const stemFx = sectorMinorFx(md.sec, i + 2, 1.5);
    const stem = addNode(`mythic_${i}_stem`, `双脉星引·${i + 1}`, md.sec, 'minor', pStem.x, pStem.y, stemFx.desc, stemFx.fx);
    link(wheelCrownIds[wheelIdx], stem);

    const subCoords: Array<[string, number, number, 'minor' | 'notable']> = [
      ['s0', 1485, a - 6.8, 'minor'],
      ['s1', 1485, a + 6.8, 'minor'],
      ['s6', 1525, a - 12.2, 'minor'],
      ['s7', 1525, a + 12.2, 'minor'],
      ['snL', 1564, a - 9.8, 'notable'],
      ['snR', 1564, a + 9.8, 'notable'],
      ['s2', 1532, a - 4.2, 'minor'],
      ['s3', 1532, a + 4.2, 'minor'],
      ['sn2L', 1584, a - 4.0, 'notable'],
      ['sn2R', 1584, a + 4.0, 'notable'],
      ['s8', 1586, a - 14.2, 'minor'],
      ['s9', 1586, a + 14.2, 'minor'],
      ['s4', 1620, a - 8.2, 'minor'],
      ['s5', 1620, a + 8.2, 'minor'],
    ];
    const smap: Record<string, string> = {};
    subCoords.forEach(([k, r, deg, t], ci) => {
      const pt = polar(r, deg);
      const fx = sectorMinorFx(md.sec, i + ci + 3, t === 'notable' ? 2.5 : 1.55);
      smap[k] = addNode(
        `mythic_${i}_${k}`,
        t === 'notable' ? `双脉神宿·${ci + 1}` : `${fx.name}·合`,
        md.sec,
        t,
        pt.x,
        pt.y,
        t === 'notable' ? `神宿：${fx.desc}` : fx.desc,
        fx.fx
      );
    });

    const pKey = polar(1640, a);
    const keyId = addNode(`mythic_${i}_key`, md.name, md.sec, 'keystone', pKey.x, pKey.y, md.desc, md.fx);
    mythicKeyIds.push(keyId);

    link(stem, smap.s0); link(stem, smap.s1);
    link(smap.s0, smap.s6); link(smap.s1, smap.s7);
    link(smap.s0, smap.s2); link(smap.s1, smap.s3);
    link(smap.s6, smap.snL); link(smap.s7, smap.snR);
    link(smap.s2, smap.snL); link(smap.s3, smap.snR);
    link(smap.s2, smap.sn2L); link(smap.s3, smap.sn2R);
    link(smap.snL, smap.s8); link(smap.snR, smap.s9);
    link(smap.snL, smap.s4); link(smap.snR, smap.s5);
    link(smap.sn2L, smap.s4); link(smap.sn2R, smap.s5);
    link(smap.s8, smap.s4); link(smap.s9, smap.s5);
    link(smap.s4, keyId); link(smap.s5, keyId);
    link(smap.sn2L, keyId); link(smap.sn2R, keyId);
  }

  // Layer G: 混沌穹顶终极大星环（r = 1720，100 颗均匀间距星点，与内环视觉密度完全一致）
  const cosmicRingIds: string[] = [];
  const cosmicMidIds: string[] = [];
  const cosmicSlots = 50;
  for (let idx = 0; idx < cosmicSlots; idx += 1) {
    const deg = -90 + (idx * 360) / cosmicSlots;
    const secIdx = Math.floor(((idx + 5) % cosmicSlots) / 10) % 5;
    const sec = BLUEPRINTS[secIdx].id;
    const isAnchor = idx % 5 === 0;
    const pt = polar(isAnchor ? 1732 : 1716, deg);
    const id = addNode(
      `cosmic_ring_${idx}`,
      isAnchor ? `太初穹顶·${Math.floor(idx / 5) + 1}` : `混沌星尘·${idx + 1}`,
      sec,
      isAnchor ? 'notable' : 'minor',
      pt.x,
      pt.y,
      isAnchor
        ? '太初穹顶：攻血独立+65% · 修石独立+50% · 神通灵兽+50%'
        : '混沌星尘：攻血独立+20% · 修石独立+16%',
      isAnchor
        ? { dmgMultAdd: 0.65, hpMultAdd: 0.65, resMultAdd: 0.5, skillMultAdd: 0.5, petMultAdd: 0.5 }
        : { dmgMultAdd: 0.2, hpMultAdd: 0.2, resMultAdd: 0.16 }
    );
    cosmicRingIds.push(id);

    const midDeg = deg + 180 / cosmicSlots;
    const midPt = polar(1716, midDeg);
    const midId = addNode(
      `cosmic_mid_${idx}`,
      `太初微芒·${idx + 1}`,
      sec,
      'minor',
      midPt.x,
      midPt.y,
      '太初微芒：攻血独立+18% · 修石独立+15%',
      { dmgMultAdd: 0.18, hpMultAdd: 0.18, resMultAdd: 0.15 }
    );
    cosmicMidIds.push(midId);
  }
  for (let idx = 0; idx < cosmicSlots; idx += 1) {
    link(cosmicRingIds[idx], cosmicMidIds[idx]);
    link(cosmicMidIds[idx], cosmicRingIds[(idx + 1) % cosmicSlots]);
    if (idx % 10 === 0) {
      link(primordialKeyIds[Math.floor(idx / 10)], cosmicRingIds[idx]);
    } else if (idx % 10 === 5) {
      link(mythicKeyIds[Math.floor(idx / 10)], cosmicRingIds[idx]);
    }
  }

  const byId = new Map<string, TalentNodeDef>();
  const adj = new Map<string, string[]>();
  let totalCost = 0;
  for (const n of nodes) {
    byId.set(n.id, n);
    adj.set(n.id, []);
    totalCost += n.cost;
  }
  for (const e of edges) {
    adj.get(e.a)?.push(e.b);
    adj.get(e.b)?.push(e.a);
  }
  return { nodes, edges, byId, adj, totalCost };
}

export const TALENT_TREE = buildConstellation();

/** 星图中扩展主动神通出战槽（4→8槽）的 4 颗基石（按离原点由近到远排列） */
export const SKILL_SLOT_KEYSTONE_IDS = [
  'thunder_midkey',
  'sword_outkey',
  'apex_thunder_key',
  'prim_thunder_key',
] as const;

/** 星图中扩展本命灵兽同时出战位（1→5兽）的 4 颗基石（按离原点由近到远排列） */
export const PET_SLOT_KEYSTONE_IDS = [
  'pet_midkey',
  'pet_outkey',
  'apex_pet_key',
  'prim_pet_key',
] as const;

/** 镇妖塔 1~12 重递增道果点奖励（无尽 13+ 重每重 +4 点） */
export const TOWER_TALENT_REWARDS = [2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8, 10] as const;

export function getTowerStageTalentReward(stage: number): number {
  const s = Math.max(1, Math.floor(stage));
  if (s <= TOWER_TALENT_REWARDS.length) {
    return TOWER_TALENT_REWARDS[s - 1];
  }
  return 4;
}

export function getTowerTotalTalentPoints(towerCleared: number): number {
  const tc = Math.max(0, Math.floor(towerCleared));
  let sum = 0;
  const fixed = Math.min(tc, TOWER_TALENT_REWARDS.length);
  for (let i = 0; i < fixed; i += 1) {
    sum += TOWER_TALENT_REWARDS[i];
  }
  if (tc > TOWER_TALENT_REWARDS.length) {
    sum += (tc - TOWER_TALENT_REWARDS.length) * 4;
  }
  return sum;
}

/** 计算总可分配道果点数（仅通过「兵解飞升」获取，另含旧档槽位迁移补差） */
export function getTotalTalentPoints(save: SaveData): number {
  const ascPts = Math.max(0, Math.floor(save.ascensionPoints ?? 0));
  const migPts = Math.max(0, Math.floor(save.migrationTalentBonus ?? 0));
  return ascPts + migPts;
}

const spentPointsCache = new WeakMap<string[], { len: number; value: number }>();
const talentBonusesCache = new WeakMap<string[], { len: number; value: AggregatedTalentBonus }>();

/** 汇总已激活星点的总道果点数消耗（距离中心越远单点消耗越高） */
export function getSpentTalentPoints(save: SaveData): number {
  const list = save.talentNodes;
  if (list) {
    const cached = spentPointsCache.get(list);
    if (cached && cached.len === list.length) {
      return cached.value;
    }
  }
  const nodes = list ?? ['origin'];
  let spent = 0;
  const seen = new Set<string>();
  for (const id of nodes) {
    if (id === 'origin' || seen.has(id)) continue;
    const node = TALENT_TREE.byId.get(id);
    if (node) {
      seen.add(id);
      spent += node.cost;
    }
  }
  if (list) {
    spentPointsCache.set(list, { len: list.length, value: spent });
  }
  return spent;
}

export function getAllocatedNodeCount(save: SaveData): number {
  const list = save.talentNodes ?? ['origin'];
  const seen = new Set<string>();
  for (const id of list) {
    if (id !== 'origin' && TALENT_TREE.byId.has(id)) seen.add(id);
  }
  return seen.size;
}

export function getPathTalentCost(path: string[]): number {
  let sum = 0;
  for (const id of path) {
    sum += TALENT_TREE.byId.get(id)?.cost ?? 0;
  }
  return sum;
}

export function getAvailableTalentPoints(save: SaveData): number {
  return Math.max(0, getTotalTalentPoints(save) - getSpentTalentPoints(save));
}

/** 从当前已激活星网出发，按最小道果消耗（Dijkstra）寻找抵达目标节点的最省点路径 */
export function findShortestPathToNode(allocated: Set<string>, targetId: string): string[] | null {
  if (!TALENT_TREE.byId.has(targetId) || allocated.has(targetId)) return null;

  const distCost = new Map<string, number>();
  const parent = new Map<string, string>();
  const finalized = new Set<string>(allocated);
  const frontier: string[] = [];

  for (const startId of allocated) {
    for (const nb of TALENT_TREE.adj.get(startId) ?? []) {
      if (finalized.has(nb)) continue;
      const nbCost = TALENT_TREE.byId.get(nb)?.cost ?? 1;
      const prev = distCost.get(nb);
      if (prev === undefined || nbCost < prev) {
        distCost.set(nb, nbCost);
        parent.set(nb, startId);
        if (prev === undefined) frontier.push(nb);
      }
    }
  }

  while (frontier.length > 0) {
    let bestIdx = 0;
    let bestVal = distCost.get(frontier[0]) ?? Infinity;
    for (let i = 1; i < frontier.length; i += 1) {
      const v = distCost.get(frontier[i]) ?? Infinity;
      if (v < bestVal) {
        bestVal = v;
        bestIdx = i;
      }
    }
    const cur = frontier.splice(bestIdx, 1)[0];
    if (finalized.has(cur)) continue;
    finalized.add(cur);

    if (cur === targetId) {
      const path: string[] = [];
      let p: string | undefined = cur;
      while (p && !allocated.has(p)) {
        path.push(p);
        p = parent.get(p);
      }
      path.reverse();
      return path;
    }

    for (const nb of TALENT_TREE.adj.get(cur) ?? []) {
      if (finalized.has(nb)) continue;
      const nbCost = TALENT_TREE.byId.get(nb)?.cost ?? 1;
      const cand = bestVal + nbCost;
      const prev = distCost.get(nb);
      if (prev === undefined || cand < prev) {
        distCost.set(nb, cand);
        parent.set(nb, cur);
        if (prev === undefined) frontier.push(nb);
      }
    }
  }
  return null;
}

/** 检查退点后剩余已点节点是否仍全部连通至 origin */
export function canRefundTalentNode(allocated: Set<string>, nodeId: string): boolean {
  if (nodeId === 'origin' || !allocated.has(nodeId)) return false;
  const remaining = new Set<string>(allocated);
  remaining.delete(nodeId);
  if (remaining.size <= 1) return true;

  const seen = new Set<string>(['origin']);
  const queue: string[] = ['origin'];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nb of TALENT_TREE.adj.get(cur) ?? []) {
      if (remaining.has(nb) && !seen.has(nb)) {
        seen.add(nb);
        queue.push(nb);
      }
    }
  }
  return seen.size === remaining.size;
}

export interface AggregatedTalentBonus {
  dmgMult: number;
  hpMult: number;
  resMult: number;
  skillMult: number;
  petMult: number;
  critChance: number;
  critMult: number;
  atkSpeed: number;
  comboChance: number;
  penetration: number;
  cdReduce: number;
  dmgReduce: number;
  lifesteal: number;
  dodgeChance: number;
  finalDmgPct: number;
  dropLuck: number;
  offlineMult: number;
  extraOfflineHours: number;
  extraSlashChance: number;
  skillCdRefundChance: number;
  hpToAtkRatio: number;
  maxPetsBonus: number;
  maxSkillsBonus: number;
  petSpeedBoost: number;
  pctHpDmg: number;
  setEffectMult: number;
}

export function computeTalentBonuses(save: SaveData): AggregatedTalentBonus {
  const list = save.talentNodes;
  if (list) {
    const cached = talentBonusesCache.get(list);
    if (cached && cached.len === list.length) {
      return cached.value;
    }
  }

  const allocated = new Set<string>(list ?? ['origin']);
  allocated.add('origin');

  let dmgAdd = 0;
  let hpAdd = 0;
  let resAdd = 0;
  let skillAdd = 0;
  let petAdd = 0;
  let critChance = 0;
  let critMult = 0;
  let atkSpeed = 0;
  let comboChance = 0;
  let penetration = 0;
  let cdReduce = 0;
  let dmgReduce = 0;
  let lifesteal = 0;
  let dodgeChance = 0;
  let finalDmgPct = 0;
  let dropLuck = 0;
  let offlineAdd = 0;
  let extraOfflineHours = 0;
  let extraSlashChance = 0;
  let skillCdRefundChance = 0;
  let hpToAtkRatio = 0;
  let maxPetsBonus = 0;
  let maxSkillsBonus = 0;
  let petSpeedBoost = 0;
  let pctHpDmg = 0;
  let setEffectMult = 0;

  for (const id of allocated) {
    const node = TALENT_TREE.byId.get(id);
    if (!node) continue;
    const fx = node.effects;
    dmgAdd += fx.dmgMultAdd ?? 0;
    hpAdd += fx.hpMultAdd ?? 0;
    resAdd += fx.resMultAdd ?? 0;
    skillAdd += fx.skillMultAdd ?? 0;
    petAdd += fx.petMultAdd ?? 0;
    critChance += fx.critChance ?? 0;
    critMult += fx.critMult ?? 0;
    atkSpeed += fx.atkSpeed ?? 0;
    comboChance += fx.comboChance ?? 0;
    penetration += fx.penetration ?? 0;
    cdReduce += fx.cdReduce ?? 0;
    dmgReduce += fx.dmgReduce ?? 0;
    lifesteal += fx.lifesteal ?? 0;
    dodgeChance += fx.dodgeChance ?? 0;
    finalDmgPct += fx.finalDmgPct ?? 0;
    dropLuck += fx.dropLuck ?? 0;
    offlineAdd += fx.offlineMultAdd ?? 0;
    extraOfflineHours += fx.extraOfflineHours ?? 0;
    extraSlashChance += fx.extraSlashChance ?? 0;
    skillCdRefundChance += fx.skillCdRefundChance ?? 0;
    hpToAtkRatio += fx.hpToAtkRatio ?? 0;
    maxPetsBonus += fx.maxPetsBonus ?? 0;
    maxSkillsBonus += fx.maxSkillsBonus ?? 0;
    petSpeedBoost += fx.petSpeedBoost ?? 0;
    pctHpDmg += fx.pctHpDmg ?? 0;
    setEffectMult += fx.setEffectMult ?? 0;
  }

  const bonuses: AggregatedTalentBonus = {
    dmgMult: dmgAdd <= 0 ? 1 : 1 + Math.pow(dmgAdd, 0.56) * 0.42,
    hpMult: hpAdd <= 0 ? 1 : 1 + Math.pow(hpAdd, 0.56) * 0.42,
    resMult: resAdd <= 0 ? 1 : 1 + Math.pow(resAdd, 0.52) * 0.35,
    skillMult: skillAdd <= 0 ? 1 : 1 + Math.pow(skillAdd, 0.5) * 0.35,
    petMult: petAdd <= 0 ? 1 : 1 + Math.pow(petAdd, 0.5) * 0.35,
    critChance,
    critMult,
    atkSpeed,
    comboChance,
    penetration,
    cdReduce,
    dmgReduce,
    lifesteal,
    dodgeChance,
    finalDmgPct,
    dropLuck,
    offlineMult: 1 + offlineAdd,
    extraOfflineHours,
    extraSlashChance: Math.min(0.85, extraSlashChance),
    skillCdRefundChance: Math.min(0.65, skillCdRefundChance),
    hpToAtkRatio,
    maxPetsBonus,
    maxSkillsBonus,
    petSpeedBoost: Math.min(0.45, petSpeedBoost),
    pctHpDmg: Math.min(0.12, pctHpDmg),
    setEffectMult: Math.min(2.0, setEffectMult),
  };

  if (list) {
    talentBonusesCache.set(list, { len: list.length, value: bonuses });
  }
  return bonuses;
}

/** 飞升轮回（兵解飞升）结算：严格按历史最高层数单调计算道果总点与飞升倍率，杜绝刷次数漏洞 */
export const ASCENSION_MIN_FLOOR = 50;

export function calcAscensionMult(save: SaveData): number {
  const best = Math.max(0, save.ascensionBestFloor ?? 0);
  const cnt = Math.max(0, save.ascensionCount ?? 0);
  return Math.min(1e120, Math.pow(1.22, best / 100) * (1 + Math.min(0.4, cnt * 0.04)));
}

export function calcTotalAscensionPointsForFloor(bestFloor: number): number {
  if (bestFloor < 50) return 0;
  return Math.floor(Math.pow(bestFloor / 10, 1.08) * 3.2);
}

export function calcAscensionPreview(save: SaveData): {
  canAscend: boolean;
  minFloorRequired: number;
  pointsGain: number;
  nextAscensionMult: number;
  currentAscensionMult: number;
} {
  const best = Math.max(0, save.ascensionBestFloor ?? 0);
  const minFloorRequired = Math.max(ASCENSION_MIN_FLOOR, best + 20);
  const canAscend = save.maxFloor >= minFloorRequired;
  const nextBest = Math.max(best, save.maxFloor);
  const targetTotalPts = calcTotalAscensionPointsForFloor(nextBest);
  const pointsGain = canAscend ? Math.max(2, targetTotalPts - (save.ascensionPoints ?? 0)) : 0;
  const nextAscensionMult = Math.min(
    1e120,
    Math.pow(1.22, nextBest / 100) * (1 + Math.min(0.4, ((save.ascensionCount ?? 0) + 1) * 0.04))
  );
  return {
    canAscend,
    minFloorRequired,
    pointsGain,
    currentAscensionMult: calcAscensionMult(save),
    nextAscensionMult,
  };
}
