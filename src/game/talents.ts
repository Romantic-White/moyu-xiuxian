import { D, Decimal, ONE } from './mathSafe';
import type { SaveData } from './types';

export type TalentSectorId = 'origin' | 'sword' | 'pet' | 'body' | 'fortune' | 'thunder';
export type TalentNodeTier = 'origin' | 'minor' | 'notable' | 'keystone';

/**
 * 星图特殊机制全局硬上限（面向未来持续拓展第 7、8、9 环预留充裕空间，
 * 严控斩杀/重鸣/引雷/返冷/溢疗转盾等机制永不因环数增加而失控崩坏）
 */
export const TALENT_MECHANIC_CAPS = {
  bossExecutePct: 0.15, // 妖王斩杀血线全局上限 15%（前两环为 0%，三环起 3% 逐环递进）
  pctHpDmg: 0.08, // 星图斩神百分比真伤上限 8%
  extraSlashChance: 0.6, // 普攻追击剑影上限 60%
  critLightningChance: 0.55, // 会心引雷上限 55%
  skillEchoChance: 0.4, // 神通重鸣连发上限 40%
  skillCdRefundChance: 0.45, // 神通返还冷却上限 45%
  skillPetFollowupChance: 0.55, // 神通触发灵兽协战上限 55%
  overhealShieldRatio: 0.65, // 溢出回血转盾上限 65%
  thornsReflectPct: 0.1, // 金刚反震上限 10% 最大气血
  bossDoubleLootChance: 0.6, // 妖王天机双宝上限 60%
  swordIntentPerStack: 0.06, // 剑意每层增伤上限 6%（满 10 层 +60%）
  petCdHaste: 1.2, // 灵兽出手减全神通冷却上限 1.2s
  hpToAtkRatio: 0.06, // 气血转攻击上限 6%
  bossDmgBonus: 0.65, // 对妖王专属增伤上限 65%
  shieldDmgBonus: 0.55, // 持盾增伤上限 55%
  setEffectMult: 1.2, // 套装共鸣增幅上限 +120%（最高 2.2×）
  petSpeedBoost: 0.45, // 灵兽攻速上限 +45%
} as const;

export interface TalentEffects {
  // 星图基础线性加法池（小星积少成多、名宿稳步抬升，文案即实算）
  dmgMultAdd?: number;
  hpMultAdd?: number;
  resMultAdd?: number;
  skillMultAdd?: number;
  petMultAdd?: number;
  // 大基石专属真·独立乘法乘区（克制预算，点亮即体感质变）
  dmgMore?: number;
  hpMore?: number;
  skillMore?: number;
  petMore?: number;
  // 战斗属性
  critChance?: number;
  critMult?: number;
  atkSpeed?: number;
  comboChance?: number;
  penetration?: number;
  cdReduce?: number;
  dmgReduce?: number;
  lifesteal?: number;
  dodgeChance?: number;
  finalDmgPct?: number;
  dropLuck?: number;
  // 机制词条（严格按环层递增，受 TALENT_MECHANIC_CAPS 全局上限约束）
  offlineMultAdd?: number;
  extraOfflineHours?: number;
  extraSlashChance?: number;
  skillCdRefundChance?: number;
  hpToAtkRatio?: number;
  maxPetsBonus?: number;
  maxSkillsBonus?: number;
  petSpeedBoost?: number;
  pctHpDmg?: number;
  setEffectMult?: number;
  swordIntentPerStack?: number;
  bossDmgBonus?: number;
  bossExecutePct?: number;
  petCdHaste?: number;
  skillPetFollowupChance?: number;
  overhealShieldRatio?: number;
  shieldDmgBonus?: number;
  thornsReflectPct?: number;
  critLightningChance?: number;
  skillEchoChance?: number;
  bossDoubleLootChance?: number;
}

export interface TalentNodeDef {
  id: string;
  num: number;
  name: string;
  sector: TalentSectorId;
  tier: TalentNodeTier;
  ringTier: number; // 0原点 / 1内环 / 2中环 / 3外环 / 4天冠 / 5星宿 / 6太初 / 7鸿蒙 / 8混沌 / 9永恒
  cost: number; // 距离中心越远越贵：小星 1~50、名宿 3~120、基石 10~280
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

interface NodeSpec {
  name: string;
  desc: string;
  fx: TalentEffects;
}

type MinorFactory = (ring: number, variant: number) => NodeSpec;

const RING_MINOR_SCALE = [1, 1.0, 1.25, 1.55, 1.85, 2.2, 2.6, 3.1, 3.7, 4.4] as const;
const RING_TITLE_PREFIX = ['', '灵', '玄', '地', '天', '星', '太初', '鸿蒙', '混沌', '永恒'] as const;

function fmtPct(v: number): string {
  const n = v * 100;
  return Math.abs(n - Math.round(n)) < 0.05 ? `${Math.round(n)}%` : `${n.toFixed(1)}%`;
}

/** 构造各星域风格鲜明、积少成多的小星节点（点击爽感足、小步累加不可忽视） */
const SECTOR_MINOR_BUILDERS: Record<Exclude<TalentSectorId, 'origin'>, MinorFactory> = {
  sword: (ring, v) => {
    const s = RING_MINOR_SCALE[ring] ?? 1;
    const pre = RING_TITLE_PREFIX[ring] ?? '';
    const idx = ((v % 6) + 6) % 6;
    if (idx === 0) {
      const dmg = Number((0.015 * s).toFixed(3));
      const crit = Number((0.004 * s).toFixed(3));
      return { name: `${pre}剑锋`, desc: `星图攻击+${fmtPct(dmg)} · 会心+${fmtPct(crit)}`, fx: { dmgMultAdd: dmg, critChance: crit } };
    }
    if (idx === 1) {
      const spd = Number((0.014 * s).toFixed(3));
      const combo = Number((0.005 * s).toFixed(3));
      return { name: `${pre}疾剑`, desc: `攻速+${fmtPct(spd)} · 飞剑连击+${fmtPct(combo)}`, fx: { atkSpeed: spd, comboChance: combo } };
    }
    if (idx === 2) {
      const pen = Number((0.008 * s).toFixed(3));
      const dmg = Number((0.014 * s).toFixed(3));
      return { name: `${pre}破锋`, desc: `破甲+${fmtPct(pen)} · 星图攻击+${fmtPct(dmg)}`, fx: { penetration: pen, dmgMultAdd: dmg } };
    }
    if (idx === 3) {
      const cm = Number((0.045 * s).toFixed(3));
      const dmg = Number((0.013 * s).toFixed(3));
      return { name: `${pre}剑骨`, desc: `会伤+${fmtPct(cm)} · 星图攻击+${fmtPct(dmg)}`, fx: { critMult: cm, dmgMultAdd: dmg } };
    }
    if (idx === 4) {
      const bd = Number((0.008 * s).toFixed(3));
      const dmg = Number((0.015 * s).toFixed(3));
      return { name: `${pre}斩妖`, desc: `对妖王增伤+${fmtPct(bd)} · 星图攻击+${fmtPct(dmg)}`, fx: { bossDmgBonus: bd, dmgMultAdd: dmg } };
    }
    const fd = Number((0.008 * s).toFixed(3));
    const combo = Number((0.005 * s).toFixed(3));
    return { name: `${pre}剑脉`, desc: `最终伤害+${fmtPct(fd)} · 连击+${fmtPct(combo)}`, fx: { finalDmgPct: fd, comboChance: combo } };
  },
  pet: (ring, v) => {
    const s = RING_MINOR_SCALE[ring] ?? 1;
    const pre = RING_TITLE_PREFIX[ring] ?? '';
    const idx = ((v % 6) + 6) % 6;
    if (idx === 0) {
      const pm = Number((0.025 * s).toFixed(3));
      const pspd = Number((0.006 * s).toFixed(3));
      return { name: `${pre}灵契`, desc: `星图灵兽+${fmtPct(pm)} · 灵兽攻速+${fmtPct(pspd)}`, fx: { petMultAdd: pm, petSpeedBoost: pspd } };
    }
    if (idx === 1) {
      const dmg = Number((0.012 * s).toFixed(3));
      const hp = Number((0.014 * s).toFixed(3));
      return { name: `${pre}兽魂`, desc: `星图攻击+${fmtPct(dmg)} · 星图气血+${fmtPct(hp)}`, fx: { dmgMultAdd: dmg, hpMultAdd: hp } };
    }
    if (idx === 2) {
      const pm = Number((0.022 * s).toFixed(3));
      const pen = Number((0.006 * s).toFixed(3));
      return { name: `${pre}龙息`, desc: `星图灵兽+${fmtPct(pm)} · 破甲+${fmtPct(pen)}`, fx: { petMultAdd: pm, penetration: pen } };
    }
    if (idx === 3) {
      const pm = Number((0.02 * s).toFixed(3));
      const luck = Number((0.015 * s).toFixed(3));
      return { name: `${pre}瑞羽`, desc: `星图灵兽+${fmtPct(pm)} · 掉宝气运+${fmtPct(luck)}`, fx: { petMultAdd: pm, dropLuck: luck } };
    }
    if (idx === 4) {
      const haste = Number((0.012 * s).toFixed(3));
      const spd = Number((0.01 * s).toFixed(3));
      return { name: `${pre}御风`, desc: `灵兽减冷+${haste.toFixed(2)}s · 攻速+${fmtPct(spd)}`, fx: { petCdHaste: haste, atkSpeed: spd } };
    }
    const ls = Number((0.004 * s).toFixed(3));
    const pm = Number((0.022 * s).toFixed(3));
    return { name: `${pre}血契`, desc: `吸血+${fmtPct(ls)} · 星图灵兽+${fmtPct(pm)}`, fx: { lifesteal: ls, petMultAdd: pm } };
  },
  body: (ring, v) => {
    const s = RING_MINOR_SCALE[ring] ?? 1;
    const pre = RING_TITLE_PREFIX[ring] ?? '';
    const idx = ((v % 6) + 6) % 6;
    if (idx === 0) {
      const hp = Number((0.022 * s).toFixed(3));
      const dr = Number((0.005 * s).toFixed(3));
      return { name: `${pre}铜骨`, desc: `星图气血+${fmtPct(hp)} · 御伤减免+${fmtPct(dr)}`, fx: { hpMultAdd: hp, dmgReduce: dr } };
    }
    if (idx === 1) {
      const hp = Number((0.018 * s).toFixed(3));
      const ohs = Number((0.012 * s).toFixed(3));
      return { name: `${pre}血泉`, desc: `星图气血+${fmtPct(hp)} · 溢疗转盾+${fmtPct(ohs)}`, fx: { hpMultAdd: hp, overhealShieldRatio: ohs } };
    }
    if (idx === 2) {
      const dg = Number((0.006 * s).toFixed(3));
      const hp = Number((0.018 * s).toFixed(3));
      return { name: `${pre}身法`, desc: `闪避+${fmtPct(dg)} · 星图气血+${fmtPct(hp)}`, fx: { dodgeChance: dg, hpMultAdd: hp } };
    }
    if (idx === 3) {
      const ls = Number((0.004 * s).toFixed(3));
      const hp = Number((0.018 * s).toFixed(3));
      return { name: `${pre}长生`, desc: `气血吸取+${fmtPct(ls)} · 星图气血+${fmtPct(hp)}`, fx: { lifesteal: ls, hpMultAdd: hp } };
    }
    if (idx === 4) {
      const th = Number((0.002 * s).toFixed(4));
      const dmg = Number((0.012 * s).toFixed(3));
      return { name: `${pre}金刚`, desc: `金刚反震+${fmtPct(th)}气血 · 星图攻击+${fmtPct(dmg)}`, fx: { thornsReflectPct: th, dmgMultAdd: dmg } };
    }
    const sd = Number((0.008 * s).toFixed(3));
    const hp = Number((0.018 * s).toFixed(3));
    return { name: `${pre}镇岳`, desc: `持盾增伤+${fmtPct(sd)} · 星图气血+${fmtPct(hp)}`, fx: { shieldDmgBonus: sd, hpMultAdd: hp } };
  },
  fortune: (ring, v) => {
    const s = RING_MINOR_SCALE[ring] ?? 1;
    const pre = RING_TITLE_PREFIX[ring] ?? '';
    const idx = ((v % 6) + 6) % 6;
    if (idx === 0) {
      const res = Number((0.024 * s).toFixed(3));
      const dmg = Number((0.01 * s).toFixed(3));
      return { name: `${pre}纳灵`, desc: `星图修为灵石+${fmtPct(res)} · 星图攻击+${fmtPct(dmg)}`, fx: { resMultAdd: res, dmgMultAdd: dmg } };
    }
    if (idx === 1) {
      const luck = Number((0.022 * s).toFixed(3));
      const res = Number((0.018 * s).toFixed(3));
      return { name: `${pre}福缘`, desc: `掉宝气运+${fmtPct(luck)} · 星图修为灵石+${fmtPct(res)}`, fx: { dropLuck: luck, resMultAdd: res } };
    }
    if (idx === 2) {
      const off = Number((0.04 * s).toFixed(3));
      const res = Number((0.016 * s).toFixed(3));
      return { name: `${pre}悟道`, desc: `离线收益+${fmtPct(off)} · 星图修为灵石+${fmtPct(res)}`, fx: { offlineMultAdd: off, resMultAdd: res } };
    }
    if (idx === 3) {
      const dbl = Number((0.008 * s).toFixed(3));
      const luck = Number((0.018 * s).toFixed(3));
      return { name: `${pre}宝光`, desc: `妖王双宝+${fmtPct(dbl)} · 掉宝气运+${fmtPct(luck)}`, fx: { bossDoubleLootChance: dbl, dropLuck: luck } };
    }
    if (idx === 4) {
      const setB = Number((0.012 * s).toFixed(3));
      const dmg = Number((0.011 * s).toFixed(3));
      return { name: `${pre}器韵`, desc: `套装共鸣+${fmtPct(setB)} · 星图攻击+${fmtPct(dmg)}`, fx: { setEffectMult: setB, dmgMultAdd: dmg } };
    }
    const hp = Number((0.014 * s).toFixed(3));
    const dmg = Number((0.011 * s).toFixed(3));
    return { name: `${pre}紫气`, desc: `星图攻击+${fmtPct(dmg)} · 星图气血+${fmtPct(hp)}`, fx: { dmgMultAdd: dmg, hpMultAdd: hp } };
  },
  thunder: (ring, v) => {
    const s = RING_MINOR_SCALE[ring] ?? 1;
    const pre = RING_TITLE_PREFIX[ring] ?? '';
    const idx = ((v % 6) + 6) % 6;
    if (idx === 0) {
      const sk = Number((0.025 * s).toFixed(3));
      const cd = Number((0.006 * s).toFixed(3));
      return { name: `${pre}雷纹`, desc: `星图神通+${fmtPct(sk)} · 冷却-${fmtPct(cd)}`, fx: { skillMultAdd: sk, cdReduce: cd } };
    }
    if (idx === 1) {
      const sk = Number((0.022 * s).toFixed(3));
      const lt = Number((0.008 * s).toFixed(3));
      return { name: `${pre}雷光`, desc: `星图神通+${fmtPct(sk)} · 会心引雷+${fmtPct(lt)}`, fx: { skillMultAdd: sk, critLightningChance: lt } };
    }
    if (idx === 2) {
      const pen = Number((0.008 * s).toFixed(3));
      const sk = Number((0.02 * s).toFixed(3));
      return { name: `${pre}破法`, desc: `破甲+${fmtPct(pen)} · 星图神通+${fmtPct(sk)}`, fx: { penetration: pen, skillMultAdd: sk } };
    }
    if (idx === 3) {
      const cm = Number((0.045 * s).toFixed(3));
      const crit = Number((0.004 * s).toFixed(3));
      return { name: `${pre}紫电`, desc: `会伤+${fmtPct(cm)} · 会心+${fmtPct(crit)}`, fx: { critMult: cm, critChance: crit } };
    }
    if (idx === 4) {
      const echo = Number((0.005 * s).toFixed(3));
      const cd = Number((0.006 * s).toFixed(3));
      return { name: `${pre}雷鸣`, desc: `神通重鸣+${fmtPct(echo)} · 冷却-${fmtPct(cd)}`, fx: { skillEchoChance: echo, cdReduce: cd } };
    }
    const fd = Number((0.008 * s).toFixed(3));
    const sk = Number((0.02 * s).toFixed(3));
    return { name: `${pre}神霄`, desc: `最终伤害+${fmtPct(fd)} · 星图神通+${fmtPct(sk)}`, fx: { finalDmgPct: fd, skillMultAdd: sk } };
  },
};

interface SectorBlueprint {
  id: Exclude<TalentSectorId, 'origin'>;
  angleDeg: number;
  gate: NodeSpec;
  innerNotable: NodeSpec;
  midKeystone: NodeSpec;
  leftNotable: NodeSpec;
  rightNotable: NodeSpec;
  outerNotables: [NodeSpec, NodeSpec];
  outerKeystone: NodeSpec;
  apexNotables: [NodeSpec, NodeSpec];
  apexKeystone: NodeSpec;
  starNotables: [NodeSpec, NodeSpec];
  starKeystone: NodeSpec;
  primNotables: [NodeSpec, NodeSpec];
  primKeystone: NodeSpec;
}

const BLUEPRINTS: SectorBlueprint[] = [
  {
    id: 'sword',
    angleDeg: -90,
    gate: { name: '初悟剑心', desc: '星图攻击+4% · 攻速+3%', fx: { dmgMultAdd: 0.04, atkSpeed: 0.03 } },
    innerNotable: {
      name: '青莲剑尊',
      desc: '【名宿】星图攻击+8% · 会心+3% · 会伤+18% · 对妖王增伤+4%',
      fx: { dmgMultAdd: 0.08, critChance: 0.03, critMult: 0.18, bossDmgBonus: 0.04 },
    },
    midKeystone: {
      name: '剑影分光',
      desc: '【天道基石】独立总攻 ×1.06 · 普攻 12% 概率追加剑影 · 普攻/连击叠「剑意」(每层+1%伤，满10层爆发)',
      fx: { dmgMore: 0.06, extraSlashChance: 0.12, swordIntentPerStack: 0.01 },
    },
    leftNotable: {
      name: '无双剑域',
      desc: '【名宿】攻速+8% · 连击+5% · 普攻剑影+8% · 星图攻击+8%',
      fx: { atkSpeed: 0.08, comboChance: 0.05, extraSlashChance: 0.08, dmgMultAdd: 0.08 },
    },
    rightNotable: {
      name: '太初剑魂',
      desc: '【名宿】会心+4% · 会伤+28% · 对妖王增伤+6% · 剑意每层+0.6%伤',
      fx: { critChance: 0.04, critMult: 0.28, bossDmgBonus: 0.06, swordIntentPerStack: 0.006 },
    },
    outerNotables: [
      { name: '疾风破影', desc: '【名宿】破甲+6% · 连击+6% · 星图攻击+10%', fx: { penetration: 0.06, comboChance: 0.06, dmgMultAdd: 0.1 } },
      { name: '断岳绝刃', desc: '【名宿】会伤+32% · 最终伤害+6% · 对妖王增伤+6%', fx: { critMult: 0.32, finalDmgPct: 0.06, bossDmgBonus: 0.06 } },
    ],
    outerKeystone: {
      name: '诛仙剑意',
      desc: '【终极基石】主动神通槽 +1 · 独立总攻 ×1.07 · 最终伤害+6% · 斩神真伤+0.5% · 妖王血量低于 3% 触发斩杀爆发(全局上限15%)',
      fx: { maxSkillsBonus: 1, dmgMore: 0.07, pctHpDmg: 0.005, bossExecutePct: 0.03, finalDmgPct: 0.06 },
    },
    apexNotables: [
      { name: '剑斩星河', desc: '【王冠名宿】星图攻击+12% · 连击+7% · 剑意每层+0.8%伤', fx: { dmgMultAdd: 0.12, comboChance: 0.07, swordIntentPerStack: 0.008 } },
      { name: '一剑破万法', desc: '【王冠名宿】会心+5% · 会伤+38% · 最终伤害+8%', fx: { critChance: 0.05, critMult: 0.38, finalDmgPct: 0.08 } },
    ],
    apexKeystone: {
      name: '万古剑祖',
      desc: '【至圣基石】独立总攻 ×1.08 · 攻速+10% · 斩神真伤+0.6% · 剑影+10% · 妖王斩杀线+3% · 对妖王增伤+8%',
      fx: { dmgMore: 0.08, pctHpDmg: 0.006, extraSlashChance: 0.1, bossExecutePct: 0.03, bossDmgBonus: 0.08, atkSpeed: 0.1 },
    },
    starNotables: [
      { name: '星穹剑律', desc: '【星宿名宿】星图攻击+14% · 剑影+8% · 破甲+8%', fx: { dmgMultAdd: 0.14, extraSlashChance: 0.08, penetration: 0.08 } },
      { name: '灭仙剑诀', desc: '【星宿名宿】会伤+45% · 最终伤害+10% · 对妖王增伤+8%', fx: { critMult: 0.45, finalDmgPct: 0.1, bossDmgBonus: 0.08 } },
    ],
    starKeystone: {
      name: '星河寂灭剑',
      desc: '【星宿基石】独立总攻 ×1.09 · 最终伤害+10% · 斩神真伤+0.8% · 妖王斩杀线+3% · 剑意每层+1%伤',
      fx: { dmgMore: 0.09, pctHpDmg: 0.008, bossExecutePct: 0.03, swordIntentPerStack: 0.01, finalDmgPct: 0.1 },
    },
    primNotables: [
      { name: '剑道太玄', desc: '【太初名宿】星图攻击+16% · 破甲+10% · 最终伤害+12%', fx: { dmgMultAdd: 0.16, penetration: 0.1, finalDmgPct: 0.12 } },
      { name: '无极剑魄', desc: '【太初名宿】会伤+52% · 攻速+12% · 对妖王增伤+10%', fx: { critMult: 0.52, atkSpeed: 0.12, bossDmgBonus: 0.1 } },
    ],
    primKeystone: {
      name: '太初剑道主宰',
      desc: '【太初神格】独立总攻 ×1.10 · 最终伤害+12% · 斩神真伤+1.0% · 妖王斩杀线+3%(全树共15%/上限15%) · 剑意每层+1.2%伤',
      fx: { dmgMore: 0.1, pctHpDmg: 0.01, swordIntentPerStack: 0.012, bossExecutePct: 0.03, finalDmgPct: 0.12 },
    },
  },
  {
    id: 'pet',
    angleDeg: -18,
    gate: { name: '通灵御兽', desc: '星图灵兽+7% · 星图攻击+3%', fx: { petMultAdd: 0.07, dmgMultAdd: 0.03 } },
    innerNotable: {
      name: '万兽灵契',
      desc: '【名宿】星图灵兽+14% · 灵兽出手减全神通冷却 0.1s · 星图攻血+6%',
      fx: { petMultAdd: 0.14, petCdHaste: 0.1, dmgMultAdd: 0.06, hpMultAdd: 0.06 },
    },
    midKeystone: {
      name: '百兽朝宗',
      desc: '【天道基石】灵兽出战位 +1 · 独立灵兽 ×1.08 · 释放神通 10% 概率触发出战灵兽协同追加攻击',
      fx: { maxPetsBonus: 1, petMore: 0.08, skillPetFollowupChance: 0.1 },
    },
    leftNotable: {
      name: '真龙御令',
      desc: '【名宿】星图灵兽+18% · 破甲+6% · 灵兽出手减冷 0.12s',
      fx: { petMultAdd: 0.18, penetration: 0.06, petCdHaste: 0.12 },
    },
    rightNotable: {
      name: '四圣同辉',
      desc: '【名宿】星图攻血+8% · 星图灵兽+16% · 灵兽攻速+5%',
      fx: { dmgMultAdd: 0.08, hpMultAdd: 0.08, petMultAdd: 0.16, petSpeedBoost: 0.05 },
    },
    outerNotables: [
      { name: '苍龙震啸', desc: '【名宿】星图灵兽+20% · 灵兽协战+5% · 会伤+20%', fx: { petMultAdd: 0.2, skillPetFollowupChance: 0.05, critMult: 0.2 } },
      { name: '仙鹤赐灵', desc: '【名宿】星图修为灵石+16% · 掉宝+16% · 灵兽攻速+5%', fx: { resMultAdd: 0.16, dropLuck: 0.16, petSpeedBoost: 0.05 } },
    ],
    outerKeystone: {
      name: '洪荒祖兽',
      desc: '【终极基石】灵兽出战位 +1 · 独立灵兽 ×1.10 · 灵兽协战+10% · 灵兽攻速+6%',
      fx: { maxPetsBonus: 1, petMore: 0.1, skillPetFollowupChance: 0.1, petSpeedBoost: 0.06 },
    },
    apexNotables: [
      { name: '祖龙血脉', desc: '【王冠名宿】星图灵兽+24% · 星图攻击+10% · 对妖王增伤+6%', fx: { petMultAdd: 0.24, dmgMultAdd: 0.1, bossDmgBonus: 0.06 } },
      { name: '万灵归心', desc: '【王冠名宿】灵兽协战+8% · 灵兽攻速+6% · 掉宝+18%', fx: { skillPetFollowupChance: 0.08, petSpeedBoost: 0.06, dropLuck: 0.18 } },
    ],
    apexKeystone: {
      name: '太古兽帝',
      desc: '【至圣基石】灵兽出战位 +1 · 独立灵兽 ×1.12 · 灵兽出手减全神通冷却+0.18s · 灵兽攻速+6%',
      fx: { maxPetsBonus: 1, petMore: 0.12, petCdHaste: 0.18, petSpeedBoost: 0.06 },
    },
    starNotables: [
      { name: '星穹万兽', desc: '【星宿名宿】星图灵兽+28% · 灵兽协战+6% · 吸血+4%', fx: { petMultAdd: 0.28, skillPetFollowupChance: 0.06, lifesteal: 0.04 } },
      { name: '神兽共鸣', desc: '【星宿名宿】星图攻血+12% · 灵兽减冷+0.15s · 最终伤害+8%', fx: { dmgMultAdd: 0.12, hpMultAdd: 0.12, petCdHaste: 0.15, finalDmgPct: 0.08 } },
    ],
    starKeystone: {
      name: '穹宇御兽神',
      desc: '【星宿基石】独立灵兽 ×1.14 · 灵兽协战+8% · 灵兽减冷+0.2s · 灵兽攻速+6%',
      fx: { petMore: 0.14, skillPetFollowupChance: 0.08, petCdHaste: 0.2, petSpeedBoost: 0.06 },
    },
    primNotables: [
      { name: '洪荒兽祖', desc: '【太初名宿】星图灵兽+32% · 星图攻血+14% · 吸血+5%', fx: { petMultAdd: 0.32, dmgMultAdd: 0.14, hpMultAdd: 0.14, lifesteal: 0.05 } },
      { name: '御灵通天', desc: '【太初名宿】灵兽协战+8% · 灵兽减冷+0.2s · 最终伤害+10%', fx: { skillPetFollowupChance: 0.08, petCdHaste: 0.2, finalDmgPct: 0.1 } },
    ],
    primKeystone: {
      name: '鸿蒙万兽圣皇',
      desc: '【太初神格】灵兽出战位 +1 · 独立灵兽 ×1.16 · 独立总攻 ×1.05 · 灵兽协战+8% · 灵兽攻速+6%',
      fx: { maxPetsBonus: 1, petMore: 0.16, dmgMore: 0.05, skillPetFollowupChance: 0.08, petSpeedBoost: 0.06 },
    },
  },
  {
    id: 'body',
    angleDeg: 54,
    gate: { name: '铜皮铁骨', desc: '星图气血+6% · 御伤减免+2%', fx: { hpMultAdd: 0.06, dmgReduce: 0.02 } },
    innerNotable: {
      name: '太古霸体',
      desc: '【名宿】星图气血+12% · 减伤+4% · 吸血+2.5% · 持盾增伤+6%',
      fx: { hpMultAdd: 0.12, dmgReduce: 0.04, lifesteal: 0.025, shieldDmgBonus: 0.06 },
    },
    midKeystone: {
      name: '不灭金身',
      desc: '【天道基石】独立气血 ×1.08 · 减伤+4% · 溢疗/吸血 15% 化为护盾 · 持盾增伤+8% · 0.6% 气血转攻击',
      fx: { hpMore: 0.08, overhealShieldRatio: 0.15, shieldDmgBonus: 0.08, hpToAtkRatio: 0.006, dmgReduce: 0.04 },
    },
    leftNotable: {
      name: '万劫不坏',
      desc: '【名宿】星图气血+16% · 减伤+5% · 闪避+4% · 金刚反震+1%气血',
      fx: { hpMultAdd: 0.16, dmgReduce: 0.05, dodgeChance: 0.04, thornsReflectPct: 0.01 },
    },
    rightNotable: {
      name: '修罗血躯',
      desc: '【名宿】吸血+3.5% · 星图攻血+10% · 持盾增伤+7%',
      fx: { lifesteal: 0.035, dmgMultAdd: 0.1, hpMultAdd: 0.1, shieldDmgBonus: 0.07 },
    },
    outerNotables: [
      { name: '玄岳镇身', desc: '【名宿】星图气血+18% · 减伤+5% · 溢疗转盾+8%', fx: { hpMultAdd: 0.18, dmgReduce: 0.05, overhealShieldRatio: 0.08 } },
      { name: '以血铸盾', desc: '【名宿】吸血+4% · 持盾增伤+8% · 闪避+4%', fx: { lifesteal: 0.04, shieldDmgBonus: 0.08, dodgeChance: 0.04 } },
    ],
    outerKeystone: {
      name: '混沌道体',
      desc: '【终极基石】独立气血 ×1.10 · 额外 1.0% 气血转攻击 · 金刚反震+1.5%气血 · 减伤+6% · 溢疗转盾+12%',
      fx: { hpMore: 0.1, hpToAtkRatio: 0.01, thornsReflectPct: 0.015, dmgReduce: 0.06, overhealShieldRatio: 0.12 },
    },
    apexNotables: [
      { name: '金刚不灭', desc: '【王冠名宿】减伤+6% · 闪避+5% · 金刚反震+1.5%气血 · 气血+16%', fx: { dmgReduce: 0.06, dodgeChance: 0.05, thornsReflectPct: 0.015, hpMultAdd: 0.16 } },
      { name: '血盾镇岳', desc: '【王冠名宿】持盾增伤+9% · 溢疗转盾+10% · 星图气血+18%', fx: { shieldDmgBonus: 0.09, overhealShieldRatio: 0.1, hpMultAdd: 0.18 } },
    ],
    apexKeystone: {
      name: '鸿蒙圣体',
      desc: '【至圣基石】独立气血 ×1.12 · 额外 1.2% 气血转攻击 · 减伤+8% · 持盾增伤+10%',
      fx: { hpMore: 0.12, hpToAtkRatio: 0.012, dmgReduce: 0.08, shieldDmgBonus: 0.1 },
    },
    starNotables: [
      { name: '星辰炼骨', desc: '【星宿名宿】星图气血+22% · 减伤+6% · 金刚反震+1.5%气血', fx: { hpMultAdd: 0.22, dmgReduce: 0.06, thornsReflectPct: 0.015 } },
      { name: '不死血脉', desc: '【星宿名宿】吸血+5% · 溢疗转盾+10% · 持盾增伤+8%', fx: { lifesteal: 0.05, overhealShieldRatio: 0.1, shieldDmgBonus: 0.08 } },
    ],
    starKeystone: {
      name: '星穹不朽身',
      desc: '【星宿基石】独立气血 ×1.14 · 额外 1.2% 气血转攻击 · 金刚反震+2%气血 · 闪避+6%',
      fx: { hpMore: 0.14, hpToAtkRatio: 0.012, thornsReflectPct: 0.02, dodgeChance: 0.06 },
    },
    primNotables: [
      { name: '太古神骨', desc: '【太初名宿】星图气血+26% · 减伤+7% · 金刚反震+2%气血', fx: { hpMultAdd: 0.26, dmgReduce: 0.07, thornsReflectPct: 0.02 } },
      { name: '血海不枯', desc: '【太初名宿】吸血+6% · 闪避+6% · 星图攻击+14%', fx: { lifesteal: 0.06, dodgeChance: 0.06, dmgMultAdd: 0.14 } },
    ],
    primKeystone: {
      name: '不灭混沌神躯',
      desc: '【太初神格】独立气血 ×1.16 · 独立总攻 ×1.05 · 额外 1.5% 气血转攻击 · 减伤+10% · 闪避+8%',
      fx: { hpMore: 0.16, dmgMore: 0.05, hpToAtkRatio: 0.015, dmgReduce: 0.1, dodgeChance: 0.08 },
    },
  },
  {
    id: 'fortune',
    angleDeg: 126,
    gate: { name: '天机初开', desc: '星图修为灵石+6% · 掉宝气运+4%', fx: { resMultAdd: 0.06, dropLuck: 0.04 } },
    innerNotable: {
      name: '天道酬勤',
      desc: '【名宿】星图修为灵石+15% · 掉宝+12% · 套装共鸣+6% · 离线+15%',
      fx: { resMultAdd: 0.15, dropLuck: 0.12, setEffectMult: 0.06, offlineMultAdd: 0.15 },
    },
    midKeystone: {
      name: '时光道果',
      desc: '【天道基石】星图修为灵石+18% · 套装共鸣+10% · 妖王天机双宝+10% · 离线收益+45% · 离线时长+12小时',
      fx: { setEffectMult: 0.1, bossDoubleLootChance: 0.1, offlineMultAdd: 0.45, extraOfflineHours: 12, resMultAdd: 0.18 },
    },
    leftNotable: {
      name: '万宝朝宗',
      desc: '【名宿】掉宝气运+20% · 套装共鸣+8% · 星图攻击+9%',
      fx: { dropLuck: 0.2, setEffectMult: 0.08, dmgMultAdd: 0.09 },
    },
    rightNotable: {
      name: '道韵长存',
      desc: '【名宿】星图修为灵石+22% · 离线+25% · 离线+8时 · 星图气血+10%',
      fx: { resMultAdd: 0.22, offlineMultAdd: 0.25, extraOfflineHours: 8, hpMultAdd: 0.1 },
    },
    outerNotables: [
      { name: '仙器通灵', desc: '【名宿】套装共鸣+10% · 妖王双宝+6% · 星图攻击+10%', fx: { setEffectMult: 0.1, bossDoubleLootChance: 0.06, dmgMultAdd: 0.1 } },
      { name: '灵脉千秋', desc: '【名宿】星图修为灵石+26% · 离线+30% · 掉宝+22%', fx: { resMultAdd: 0.26, offlineMultAdd: 0.3, dropLuck: 0.22 } },
    ],
    outerKeystone: {
      name: '气运之子',
      desc: '【终极基石】套装共鸣+14% · 妖王天机双宝+12% · 掉宝+30% · 星图修为灵石+30%',
      fx: { setEffectMult: 0.14, bossDoubleLootChance: 0.12, dropLuck: 0.3, resMultAdd: 0.3 },
    },
    apexNotables: [
      { name: '道运加身', desc: '【王冠名宿】星图攻血+12% · 套装共鸣+10% · 最终伤害+8%', fx: { dmgMultAdd: 0.12, hpMultAdd: 0.12, setEffectMult: 0.1, finalDmgPct: 0.08 } },
      { name: '福缘通天', desc: '【王冠名宿】掉宝气运+30% · 星图修为灵石+28% · 离线+35%', fx: { dropLuck: 0.3, resMultAdd: 0.28, offlineMultAdd: 0.35 } },
    ],
    apexKeystone: {
      name: '大道鸿运',
      desc: '【至圣基石】套装共鸣+16% · 妖王天机双宝+12% · 离线+55% · 掉宝+35% · 星图攻血+14%',
      fx: { setEffectMult: 0.16, bossDoubleLootChance: 0.12, offlineMultAdd: 0.55, dropLuck: 0.35, dmgMultAdd: 0.14, hpMultAdd: 0.14 },
    },
    starNotables: [
      { name: '星机百宝', desc: '【星宿名宿】套装共鸣+12% · 妖王双宝+8% · 星图攻血+14%', fx: { setEffectMult: 0.12, bossDoubleLootChance: 0.08, dmgMultAdd: 0.14, hpMultAdd: 0.14 } },
      { name: '岁星长明', desc: '【星宿名宿】离线+45% · 离线+12时 · 星图修为灵石+35%', fx: { offlineMultAdd: 0.45, extraOfflineHours: 12, resMultAdd: 0.35 } },
    ],
    starKeystone: {
      name: '天衍万宝尊',
      desc: '【星宿基石】独立气血 ×1.08 · 星图修为灵石+35% · 套装共鸣+16% · 妖王天机双宝+10% · 掉宝+40%',
      fx: { hpMore: 0.08, setEffectMult: 0.16, bossDoubleLootChance: 0.1, dropLuck: 0.4, resMultAdd: 0.35 },
    },
    primNotables: [
      { name: '万法归源', desc: '【太初名宿】星图攻血+16% · 套装共鸣+14% · 最终伤害+10%', fx: { dmgMultAdd: 0.16, hpMultAdd: 0.16, setEffectMult: 0.14, finalDmgPct: 0.1 } },
      { name: '乾坤宝藏', desc: '【太初名宿】掉宝+45% · 星图修为灵石+45% · 离线+16时', fx: { dropLuck: 0.45, resMultAdd: 0.45, extraOfflineHours: 16 } },
    ],
    primKeystone: {
      name: '太初气运天尊',
      desc: '【太初神格】独立总攻 ×1.05 · 独立气血 ×1.08 · 套装共鸣+20% · 妖王天机双宝+12% · 掉宝+45% · 离线+75% · 离线+16时',
      fx: { dmgMore: 0.05, hpMore: 0.08, setEffectMult: 0.2, bossDoubleLootChance: 0.12, offlineMultAdd: 0.75, extraOfflineHours: 16, dropLuck: 0.45 },
    },
  },
  {
    id: 'thunder',
    angleDeg: 198,
    gate: { name: '引雷入体', desc: '星图神通+7% · 冷却缩减-2%', fx: { skillMultAdd: 0.07, cdReduce: 0.02 } },
    innerNotable: {
      name: '九霄雷尊',
      desc: '【名宿】星图神通+15% · 冷却-3.5% · 会心引雷+6% · 破甲+5%',
      fx: { skillMultAdd: 0.15, cdReduce: 0.035, critLightningChance: 0.06, penetration: 0.05 },
    },
    midKeystone: {
      name: '雷霆余韵',
      desc: '【天道基石】主动神通槽 +1 · 独立神通 ×1.08 · 神通返冷+8% · 会心 10% 引落连锁天雷',
      fx: { maxSkillsBonus: 1, skillMore: 0.08, skillCdRefundChance: 0.08, critLightningChance: 0.1 },
    },
    leftNotable: {
      name: '无尽雷海',
      desc: '【名宿】星图神通+20% · 冷却-4% · 神通重鸣+4%',
      fx: { skillMultAdd: 0.2, cdReduce: 0.04, skillEchoChance: 0.04 },
    },
    rightNotable: {
      name: '太清神雷',
      desc: '【名宿】破甲+7% · 会心+4% · 会伤+28% · 会心引雷+6%',
      fx: { penetration: 0.07, critChance: 0.04, critMult: 0.28, critLightningChance: 0.06 },
    },
    outerNotables: [
      { name: '紫霄雷链', desc: '【名宿】星图神通+22% · 冷却-4.5% · 神通返冷+5%', fx: { skillMultAdd: 0.22, cdReduce: 0.045, skillCdRefundChance: 0.05 } },
      { name: '雷劫贯日', desc: '【名宿】会伤+32% · 会心引雷+7% · 对妖王增伤+6%', fx: { critMult: 0.32, critLightningChance: 0.07, bossDmgBonus: 0.06 } },
    ],
    outerKeystone: {
      name: '天劫降世',
      desc: '【终极基石】独立神通 ×1.10 · 神通重鸣+8% · 斩神真伤+0.5% · 神通返冷+8%',
      fx: { skillMore: 0.1, skillEchoChance: 0.08, pctHpDmg: 0.005, skillCdRefundChance: 0.08 },
    },
    apexNotables: [
      { name: '雷海滔天', desc: '【王冠名宿】星图神通+26% · 会心引雷+8% · 冷却-5%', fx: { skillMultAdd: 0.26, critLightningChance: 0.08, cdReduce: 0.05 } },
      { name: '神霄道法', desc: '【王冠名宿】破甲+8% · 最终伤害+9% · 星图攻击+10%', fx: { penetration: 0.08, finalDmgPct: 0.09, dmgMultAdd: 0.1 } },
    ],
    apexKeystone: {
      name: '混沌天雷',
      desc: '【至圣基石】主动神通槽 +1 · 独立神通 ×1.12 · 斩神真伤+0.7% · 返冷+8% · 神通重鸣+8%',
      fx: { maxSkillsBonus: 1, skillMore: 0.12, pctHpDmg: 0.007, skillCdRefundChance: 0.08, skillEchoChance: 0.08 },
    },
    starNotables: [
      { name: '星雷淬魂', desc: '【星宿名宿】星图神通+30% · 会心引雷+8% · 最终伤害+10%', fx: { skillMultAdd: 0.3, critLightningChance: 0.08, finalDmgPct: 0.1 } },
      { name: '太清重鸣', desc: '【星宿名宿】神通重鸣+6% · 冷却-5% · 返冷+6%', fx: { skillEchoChance: 0.06, cdReduce: 0.05, skillCdRefundChance: 0.06 } },
    ],
    starKeystone: {
      name: '星陨天雷阵',
      desc: '【星宿基石】独立神通 ×1.14 · 斩神真伤+0.8% · 会心引雷+10% · 神通重鸣+6%',
      fx: { skillMore: 0.14, pctHpDmg: 0.008, critLightningChance: 0.1, skillEchoChance: 0.06 },
    },
    primNotables: [
      { name: '太初雷霆', desc: '【太初名宿】星图神通+34% · 会心引雷+8% · 会伤+42%', fx: { skillMultAdd: 0.34, critLightningChance: 0.08, critMult: 0.42 } },
      { name: '九霄神韵', desc: '【太初名宿】冷却-6% · 神通重鸣+6% · 最终伤害+12%', fx: { cdReduce: 0.06, skillEchoChance: 0.06, finalDmgPct: 0.12 } },
    ],
    primKeystone: {
      name: '九霄天劫道主',
      desc: '【太初神格】主动神通槽 +1 · 独立神通 ×1.16 · 独立总攻 ×1.05 · 斩神+1.0% · 返冷+8% · 重鸣+8%',
      fx: { maxSkillsBonus: 1, skillMore: 0.16, dmgMore: 0.05, pctHpDmg: 0.01, skillCdRefundChance: 0.08, skillEchoChance: 0.08 },
    },
  },
];

function polar(radius: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Math.round(Math.cos(rad) * radius),
    y: Math.round(Math.sin(rad) * radius),
  };
}

/** 9 环清晰阶梯消耗（越远离中心单点越贵，小星 1~50 点，名宿 3~120 点，大基石 10~280 点，总容量约 24,000+ 点） */
function calcNodeRingAndCost(
  x: number,
  y: number,
  tier: TalentNodeTier
): { ringTier: number; cost: number } {
  if (tier === 'origin') return { ringTier: 0, cost: 0 };
  const r = Math.hypot(x, y);
  if (r <= 320) {
    return { ringTier: 1, cost: tier === 'notable' ? 3 : 1 };
  }
  if (r <= 620) {
    return { ringTier: 2, cost: tier === 'keystone' ? 10 : tier === 'notable' ? 5 : 2 };
  }
  if (r <= 940) {
    return { ringTier: 3, cost: tier === 'keystone' ? 18 : tier === 'notable' ? 8 : 3 };
  }
  if (r <= 1280) {
    return { ringTier: 4, cost: tier === 'keystone' ? 26 : tier === 'notable' ? 12 : 5 };
  }
  if (r <= 1620) {
    return { ringTier: 5, cost: tier === 'keystone' ? 36 : tier === 'notable' ? 16 : 7 };
  }
  if (r <= 1960) {
    return { ringTier: 6, cost: tier === 'keystone' ? 50 : tier === 'notable' ? 22 : 10 };
  }
  if (r <= 2360) {
    return { ringTier: 7, cost: tier === 'keystone' ? 85 : tier === 'notable' ? 36 : 16 };
  }
  if (r <= 2780) {
    return { ringTier: 8, cost: tier === 'keystone' ? 150 : tier === 'notable' ? 65 : 28 };
  }
  return { ringTier: 9, cost: tier === 'keystone' ? 280 : tier === 'notable' ? 120 : 50 };
}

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

  const addMinor = (
    id: string,
    sector: Exclude<TalentSectorId, 'origin'>,
    r: number,
    deg: number,
    ringHint: number,
    variant: number
  ): string => {
    const p = polar(r, deg);
    const spec = SECTOR_MINOR_BUILDERS[sector](ringHint, variant);
    return addNode(id, spec.name, sector, 'minor', p.x, p.y, spec.desc, spec.fx);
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
    '道果星图原点：星图攻击+10% · 星图气血+10% · 星图修为灵石+10%',
    { dmgMultAdd: 0.1, hpMultAdd: 0.1, resMultAdd: 0.1 }
  );

  const gateIds: string[] = [];
  const midKeyIds: string[] = [];
  const midLeftAnchors: string[] = [];
  const midRightAnchors: string[] = [];
  const outLeftAnchors: string[] = [];
  const outRightAnchors: string[] = [];
  const outKeyIds: string[] = [];
  const apexLeftAnchors: string[] = [];
  const apexRightAnchors: string[] = [];
  const apexKeyIds: string[] = [];
  const starLeftAnchors: string[] = [];
  const starRightAnchors: string[] = [];
  const starKeyIds: string[] = [];
  const primLeftAnchors: string[] = [];
  const primRightAnchors: string[] = [];
  const primKeyIds: string[] = [];
  const haloBridgeIds: string[] = [];

  for (const bp of BLUEPRINTS) {
    const a = bp.angleDeg;
    const sec = bp.id;
    let mv = 0;

    // ===== Ring 1: 内环入门星域 (1 gate + 10 小星 + 1 名宿 = 12 节点) =====
    const pGate = polar(115, a);
    const gateId = addNode(`${sec}_gate`, bp.gate.name, sec, 'minor', pGate.x, pGate.y, bp.gate.desc, bp.gate.fx);
    gateIds.push(gateId);
    link('origin', gateId);

    const iL0 = addMinor(`${sec}_i0`, sec, 178, a - 11, 1, mv++);
    const iR0 = addMinor(`${sec}_i1`, sec, 178, a + 11, 1, mv++);
    const iC0 = addMinor(`${sec}_ic0`, sec, 195, a, 1, mv++);
    const iL1 = addMinor(`${sec}_i2`, sec, 245, a - 17, 1, mv++);
    const iR1 = addMinor(`${sec}_i3`, sec, 245, a + 17, 1, mv++);
    const iL2 = addMinor(`${sec}_i4`, sec, 250, a - 7, 1, mv++);
    const iR2 = addMinor(`${sec}_i5`, sec, 250, a + 7, 1, mv++);
    const iL3 = addMinor(`${sec}_i6`, sec, 305, a - 14, 1, mv++);
    const iR3 = addMinor(`${sec}_i7`, sec, 305, a + 14, 1, mv++);
    const iOut = addMinor(`${sec}_i8`, sec, 315, a, 1, mv++);
    const pInNot = polar(268, a);
    const inNot = addNode(`${sec}_inot`, bp.innerNotable.name, sec, 'notable', pInNot.x, pInNot.y, bp.innerNotable.desc, bp.innerNotable.fx);

    link(gateId, iL0);
    link(gateId, iR0);
    link(gateId, iC0);
    link(iL0, iL1);
    link(iL0, iL2);
    link(iR0, iR1);
    link(iR0, iR2);
    link(iC0, inNot);
    link(iL2, inNot);
    link(iR2, inNot);
    link(iL1, iL3);
    link(iL2, iL3);
    link(iR1, iR3);
    link(iR2, iR3);
    link(inNot, iOut);
    link(iL3, iOut);
    link(iR3, iOut);

    // ===== Ring 2: 中环星轮 (2 入口小星 + 1 中环基石 + 左右各 5 小星+1 名宿 + 2 主干小星 = 17 节点) =====
    const mEntryL = addMinor(`${sec}_me0`, sec, 368, a - 9, 2, mv++);
    const mEntryR = addMinor(`${sec}_me1`, sec, 368, a + 9, 2, mv++);
    const pMidKey = polar(425, a);
    const midKey = addNode(`${sec}_midkey`, bp.midKeystone.name, sec, 'keystone', pMidKey.x, pMidKey.y, bp.midKeystone.desc, bp.midKeystone.fx);
    midKeyIds.push(midKey);
    link(iL3, mEntryL);
    link(iR3, mEntryR);
    link(iOut, mEntryL);
    link(iOut, mEntryR);
    link(iOut, midKey);
    link(mEntryL, midKey);
    link(mEntryR, midKey);

    // 左翼星轮（5 小星 + 1 名宿）
    const l0 = addMinor(`${sec}_l0`, sec, 468, a - 13, 2, mv++);
    const l1 = addMinor(`${sec}_l1`, sec, 505, a - 22, 2, mv++);
    const l2 = addMinor(`${sec}_l2`, sec, 520, a - 10, 2, mv++);
    const l3 = addMinor(`${sec}_l3`, sec, 578, a - 24, 2, mv++);
    const l4 = addMinor(`${sec}_l4`, sec, 585, a - 14, 2, mv++);
    const pLNot = polar(548, a - 17);
    const lNot = addNode(`${sec}_lnot`, bp.leftNotable.name, sec, 'notable', pLNot.x, pLNot.y, bp.leftNotable.desc, bp.leftNotable.fx);
    midLeftAnchors.push(l3);
    link(midKey, l0);
    link(l0, l1);
    link(l0, l2);
    link(l1, lNot);
    link(l2, lNot);
    link(l1, l3);
    link(l3, lNot);
    link(l3, l4);
    link(lNot, l4);
    link(l2, l4);

    // 右翼星轮（5 小星 + 1 名宿）
    const r0 = addMinor(`${sec}_r0`, sec, 468, a + 13, 2, mv++);
    const r1 = addMinor(`${sec}_r1`, sec, 505, a + 22, 2, mv++);
    const r2 = addMinor(`${sec}_r2`, sec, 520, a + 10, 2, mv++);
    const r3 = addMinor(`${sec}_r3`, sec, 578, a + 24, 2, mv++);
    const r4 = addMinor(`${sec}_r4`, sec, 585, a + 14, 2, mv++);
    const pRNot = polar(548, a + 17);
    const rNot = addNode(`${sec}_rnot`, bp.rightNotable.name, sec, 'notable', pRNot.x, pRNot.y, bp.rightNotable.desc, bp.rightNotable.fx);
    midRightAnchors.push(r3);
    link(midKey, r0);
    link(r0, r1);
    link(r0, r2);
    link(r1, rNot);
    link(r2, rNot);
    link(r1, r3);
    link(r3, rNot);
    link(r3, r4);
    link(rNot, r4);
    link(r2, r4);

    // 中环中央脊柱小星
    const mSp0 = addMinor(`${sec}_msp0`, sec, 515, a, 2, mv++);
    const mSp1 = addMinor(`${sec}_msp1`, sec, 595, a, 2, mv++);
    link(midKey, mSp0);
    link(mSp0, mSp1);
    link(l2, mSp0);
    link(r2, mSp0);

    // ===== Ring 3: 外环天域 (12 小星 + 2 侧翼名宿 + 1 外环基石 = 15 节点) =====
    const oL0 = addMinor(`${sec}_ol0`, sec, 670, a - 18, 3, mv++);
    const oL1 = addMinor(`${sec}_ol1`, sec, 680, a - 8, 3, mv++);
    const oL2 = addMinor(`${sec}_ol2`, sec, 755, a - 23, 3, mv++);
    const oL3 = addMinor(`${sec}_ol3`, sec, 765, a - 11, 3, mv++);
    const oL4 = addMinor(`${sec}_ol4`, sec, 845, a - 17, 3, mv++);
    const oL5 = addMinor(`${sec}_ol5`, sec, 835, a - 7, 3, mv++);
    const pOLNot = polar(760, a - 17);
    const oLNot = addNode(`${sec}_olnot`, bp.outerNotables[0].name, sec, 'notable', pOLNot.x, pOLNot.y, bp.outerNotables[0].desc, bp.outerNotables[0].fx);
    outLeftAnchors.push(oL2);

    const oR0 = addMinor(`${sec}_or0`, sec, 670, a + 18, 3, mv++);
    const oR1 = addMinor(`${sec}_or1`, sec, 680, a + 8, 3, mv++);
    const oR2 = addMinor(`${sec}_or2`, sec, 755, a + 23, 3, mv++);
    const oR3 = addMinor(`${sec}_or3`, sec, 765, a + 11, 3, mv++);
    const oR4 = addMinor(`${sec}_or4`, sec, 845, a + 17, 3, mv++);
    const oR5 = addMinor(`${sec}_or5`, sec, 835, a + 7, 3, mv++);
    const pORNot = polar(760, a + 17);
    const oRNot = addNode(`${sec}_ornot`, bp.outerNotables[1].name, sec, 'notable', pORNot.x, pORNot.y, bp.outerNotables[1].desc, bp.outerNotables[1].fx);
    outRightAnchors.push(oR2);

    const pOutKey = polar(875, a);
    const outKey = addNode(`${sec}_outkey`, bp.outerKeystone.name, sec, 'keystone', pOutKey.x, pOutKey.y, bp.outerKeystone.desc, bp.outerKeystone.fx);
    outKeyIds.push(outKey);

    link(l4, oL0);
    link(l4, oL1);
    link(mSp1, oL1);
    link(mSp1, oR1);
    link(r4, oR0);
    link(r4, oR1);
    link(oL0, oL2);
    link(oL0, oLNot);
    link(oL1, oL3);
    link(oL1, oLNot);
    link(oL2, oLNot);
    link(oL3, oLNot);
    link(oL2, oL4);
    link(oLNot, oL4);
    link(oL3, oL5);
    link(oL4, outKey);
    link(oL5, outKey);

    link(oR0, oR2);
    link(oR0, oRNot);
    link(oR1, oR3);
    link(oR1, oRNot);
    link(oR2, oRNot);
    link(oR3, oRNot);
    link(oR2, oR4);
    link(oRNot, oR4);
    link(oR3, oR5);
    link(oR4, outKey);
    link(oR5, outKey);

    // ===== Ring 4: 天冠星域 (10 小星 + 2 王冠名宿 + 1 至圣基石 = 13 节点) =====
    const aL0 = addMinor(`apex_${sec}_m0`, sec, 975, a - 14, 4, mv++);
    const aL1 = addMinor(`apex_${sec}_m1`, sec, 985, a - 5, 4, mv++);
    const aL2 = addMinor(`apex_${sec}_m2`, sec, 1085, a - 22, 4, mv++);
    const aL3 = addMinor(`apex_${sec}_m3`, sec, 1095, a - 9, 4, mv++);
    const aL4 = addMinor(`apex_${sec}_m4`, sec, 1185, a - 14, 4, mv++);
    const pAn0 = polar(1110, a - 15);
    const an0 = addNode(`apex_${sec}_n0`, bp.apexNotables[0].name, sec, 'notable', pAn0.x, pAn0.y, bp.apexNotables[0].desc, bp.apexNotables[0].fx);
    apexLeftAnchors.push(aL2);

    const aR0 = addMinor(`apex_${sec}_m5`, sec, 975, a + 14, 4, mv++);
    const aR1 = addMinor(`apex_${sec}_m6`, sec, 985, a + 5, 4, mv++);
    const aR2 = addMinor(`apex_${sec}_m7`, sec, 1085, a + 22, 4, mv++);
    const aR3 = addMinor(`apex_${sec}_m8`, sec, 1095, a + 9, 4, mv++);
    const aR4 = addMinor(`apex_${sec}_m9`, sec, 1185, a + 14, 4, mv++);
    const pAn1 = polar(1110, a + 15);
    const an1 = addNode(`apex_${sec}_n1`, bp.apexNotables[1].name, sec, 'notable', pAn1.x, pAn1.y, bp.apexNotables[1].desc, bp.apexNotables[1].fx);
    apexRightAnchors.push(aR2);

    const pApexKey = polar(1215, a);
    const apexKey = addNode(`apex_${sec}_key`, bp.apexKeystone.name, sec, 'keystone', pApexKey.x, pApexKey.y, bp.apexKeystone.desc, bp.apexKeystone.fx);
    apexKeyIds.push(apexKey);

    link(outKey, aL0);
    link(outKey, aL1);
    link(outKey, aR0);
    link(outKey, aR1);
    link(oL4, aL0);
    link(oR4, aR0);
    link(aL0, aL2);
    link(aL0, an0);
    link(aL1, aL3);
    link(aL2, an0);
    link(aL3, an0);
    link(an0, aL4);
    link(aL3, apexKey);
    link(aL4, apexKey);

    link(aR0, aR2);
    link(aR0, an1);
    link(aR1, aR3);
    link(aR2, an1);
    link(aR3, an1);
    link(an1, aR4);
    link(aR3, apexKey);
    link(aR4, apexKey);

    // ===== Ring 5: 星宿穹域 (12 小星 + 2 星宿名宿 + 1 星宿基石 = 15 节点) =====
    const sL0 = addMinor(`star_${sec}_m0`, sec, 1320, a - 16, 5, mv++);
    const sL1 = addMinor(`star_${sec}_m1`, sec, 1330, a - 6, 5, mv++);
    const sL2 = addMinor(`star_${sec}_m2`, sec, 1425, a - 22, 5, mv++);
    const sL3 = addMinor(`star_${sec}_m3`, sec, 1435, a - 10, 5, mv++);
    const sL4 = addMinor(`star_${sec}_m4`, sec, 1520, a - 16, 5, mv++);
    const sL5 = addMinor(`star_${sec}_m5`, sec, 1525, a - 6, 5, mv++);
    const pSn0 = polar(1445, a - 16);
    const sn0 = addNode(`star_${sec}_n0`, bp.starNotables[0].name, sec, 'notable', pSn0.x, pSn0.y, bp.starNotables[0].desc, bp.starNotables[0].fx);
    starLeftAnchors.push(sL2);

    const sR0 = addMinor(`star_${sec}_m6`, sec, 1320, a + 16, 5, mv++);
    const sR1 = addMinor(`star_${sec}_m7`, sec, 1330, a + 6, 5, mv++);
    const sR2 = addMinor(`star_${sec}_m8`, sec, 1425, a + 22, 5, mv++);
    const sR3 = addMinor(`star_${sec}_m9`, sec, 1435, a + 10, 5, mv++);
    const sR4 = addMinor(`star_${sec}_m10`, sec, 1520, a + 16, 5, mv++);
    const sR5 = addMinor(`star_${sec}_m11`, sec, 1525, a + 6, 5, mv++);
    const pSn1 = polar(1445, a + 16);
    const sn1 = addNode(`star_${sec}_n1`, bp.starNotables[1].name, sec, 'notable', pSn1.x, pSn1.y, bp.starNotables[1].desc, bp.starNotables[1].fx);
    starRightAnchors.push(sR2);

    const pStarKey = polar(1555, a);
    const starKey = addNode(`star_${sec}_key`, bp.starKeystone.name, sec, 'keystone', pStarKey.x, pStarKey.y, bp.starKeystone.desc, bp.starKeystone.fx);
    starKeyIds.push(starKey);

    link(apexKey, sL0);
    link(apexKey, sL1);
    link(apexKey, sR0);
    link(apexKey, sR1);
    link(aL4, sL0);
    link(aR4, sR0);
    link(sL0, sL2);
    link(sL0, sn0);
    link(sL1, sL3);
    link(sL2, sn0);
    link(sL3, sn0);
    link(sn0, sL4);
    link(sL3, sL5);
    link(sL4, starKey);
    link(sL5, starKey);

    link(sR0, sR2);
    link(sR0, sn1);
    link(sR1, sR3);
    link(sR2, sn1);
    link(sR3, sn1);
    link(sn1, sR4);
    link(sR3, sR5);
    link(sR4, starKey);
    link(sR5, starKey);

    // ===== Ring 6: 太初神穹 (10 小星 + 2 太初名宿 + 1 太初神格基石 = 13 节点) =====
    const pL0 = addMinor(`prim_${sec}_m0`, sec, 1665, a - 14, 6, mv++);
    const pL1 = addMinor(`prim_${sec}_m1`, sec, 1675, a - 5, 6, mv++);
    const pL2 = addMinor(`prim_${sec}_m2`, sec, 1775, a - 20, 6, mv++);
    const pL3 = addMinor(`prim_${sec}_m3`, sec, 1780, a - 8, 6, mv++);
    const pL4 = addMinor(`prim_${sec}_m4`, sec, 1870, a - 12, 6, mv++);
    primLeftAnchors.push(pL4);
    const pPn0 = polar(1795, a - 14);
    const pn0 = addNode(`prim_${sec}_n0`, bp.primNotables[0].name, sec, 'notable', pPn0.x, pPn0.y, bp.primNotables[0].desc, bp.primNotables[0].fx);

    const pR0 = addMinor(`prim_${sec}_m5`, sec, 1665, a + 14, 6, mv++);
    const pR1 = addMinor(`prim_${sec}_m6`, sec, 1675, a + 5, 6, mv++);
    const pR2 = addMinor(`prim_${sec}_m7`, sec, 1775, a + 20, 6, mv++);
    const pR3 = addMinor(`prim_${sec}_m8`, sec, 1780, a + 8, 6, mv++);
    const pR4 = addMinor(`prim_${sec}_m9`, sec, 1870, a + 12, 6, mv++);
    primRightAnchors.push(pR4);
    const pPn1 = polar(1795, a + 14);
    const pn1 = addNode(`prim_${sec}_n1`, bp.primNotables[1].name, sec, 'notable', pPn1.x, pPn1.y, bp.primNotables[1].desc, bp.primNotables[1].fx);

    const pPrimKey = polar(1910, a);
    const primKey = addNode(`prim_${sec}_key`, bp.primKeystone.name, sec, 'keystone', pPrimKey.x, pPrimKey.y, bp.primKeystone.desc, bp.primKeystone.fx);
    primKeyIds.push(primKey);

    link(starKey, pL0);
    link(starKey, pL1);
    link(starKey, pR0);
    link(starKey, pR1);
    link(sL4, pL0);
    link(sR4, pR0);
    link(pL0, pL2);
    link(pL0, pn0);
    link(pL1, pL3);
    link(pL2, pn0);
    link(pL3, pn0);
    link(pn0, pL4);
    link(pL3, primKey);
    link(pL4, primKey);

    link(pR0, pR2);
    link(pR0, pn1);
    link(pR1, pR3);
    link(pR2, pn1);
    link(pR3, pn1);
    link(pn1, pR4);
    link(pR3, primKey);
    link(pR4, primKey);
  }

  // ===== 五大星域跨界星桥与双修星轮（6 环全连通，丰满饱满无割裂） =====
  const dualSpecs: Array<{
    name: string;
    desc: string;
    fx: TalentEffects;
    notA: NodeSpec;
    notB: NodeSpec;
  }> = [
    {
      name: '剑兽合鸣',
      desc: '【双修基石】独立总攻 ×1.06 · 独立灵兽 ×1.08 · 普攻剑影+8% · 灵兽协战+8%',
      fx: { dmgMore: 0.06, petMore: 0.08, extraSlashChance: 0.08, skillPetFollowupChance: 0.08 },
      notA: { name: '御剑伴灵', desc: '【名宿】星图攻击+9% · 灵兽攻速+5% · 灵兽减冷+0.12s', fx: { dmgMultAdd: 0.09, petSpeedBoost: 0.05, petCdHaste: 0.12 } },
      notB: { name: '灵兽剑阵', desc: '【名宿】星图灵兽+16% · 会心+3.5% · 对妖王增伤+6%', fx: { petMultAdd: 0.16, critChance: 0.035, bossDmgBonus: 0.06 } },
    },
    {
      name: '兽血同源',
      desc: '【双修基石】独立气血 ×1.08 · 独立灵兽 ×1.08 · 吸血+4% · 溢疗转盾+10%',
      fx: { hpMore: 0.08, petMore: 0.08, lifesteal: 0.04, overhealShieldRatio: 0.1 },
      notA: { name: '洪荒兽体', desc: '【名宿】星图气血+14% · 减伤+4% · 金刚反震+1%气血', fx: { hpMultAdd: 0.14, dmgReduce: 0.04, thornsReflectPct: 0.01 } },
      notB: { name: '血契通神', desc: '【名宿】星图灵兽+16% · 吸血+3% · 持盾增伤+7%', fx: { petMultAdd: 0.16, lifesteal: 0.03, shieldDmgBonus: 0.07 } },
    },
    {
      name: '财体双修',
      desc: '【双修基石】独立气血 ×1.08 · 星图修为灵石+20% · 套装共鸣+12% · 持盾增伤+8% · 妖王双宝+8%',
      fx: { hpMore: 0.08, setEffectMult: 0.12, shieldDmgBonus: 0.08, bossDoubleLootChance: 0.08, resMultAdd: 0.2 },
      notA: { name: '金身纳财', desc: '【名宿】星图修为灵石+16% · 星图气血+12% · 减伤+3.5%', fx: { resMultAdd: 0.16, hpMultAdd: 0.12, dmgReduce: 0.035 } },
      notB: { name: '福泽道躯', desc: '【名宿】掉宝气运+16% · 气血+12% · 离线+20%', fx: { dropLuck: 0.16, hpMultAdd: 0.12, offlineMultAdd: 0.2 } },
    },
    {
      name: '天雷招财',
      desc: '【双修基石】独立神通 ×1.08 · 星图修为灵石+20% · 套装共鸣+10% · 会心引雷+8% · 掉宝+24%',
      fx: { skillMore: 0.08, setEffectMult: 0.1, critLightningChance: 0.08, dropLuck: 0.24, resMultAdd: 0.2 },
      notA: { name: '紫电聚宝', desc: '【名宿】掉宝+16% · 星图神通+16% · 妖王双宝+6%', fx: { dropLuck: 0.16, skillMultAdd: 0.16, bossDoubleLootChance: 0.06 } },
      notB: { name: '雷劫悟道', desc: '【名宿】星图修为灵石+16% · 冷却-3.5% · 神通重鸣+5%', fx: { resMultAdd: 0.16, cdReduce: 0.035, skillEchoChance: 0.05 } },
    },
    {
      name: '雷剑无双',
      desc: '【双修基石】独立总攻 ×1.07 · 独立神通 ×1.08 · 会心+4% · 会心引雷+8% · 剑意每层+0.8%伤',
      fx: { dmgMore: 0.07, skillMore: 0.08, critLightningChance: 0.08, swordIntentPerStack: 0.008, critChance: 0.04 },
      notA: { name: '剑引九霄', desc: '【名宿】星图攻击+10% · 破甲+5% · 冷却-3%', fx: { dmgMultAdd: 0.1, penetration: 0.05, cdReduce: 0.03 } },
      notB: { name: '雷刃齐鸣', desc: '【名宿】星图神通+18% · 会伤+26% · 攻速+6%', fx: { skillMultAdd: 0.18, critMult: 0.26, atkSpeed: 0.06 } },
    },
  ];

  for (let i = 0; i < 5; i += 1) {
    const next = (i + 1) % 5;
    const secA = BLUEPRINTS[i].id;
    const secB = BLUEPRINTS[next].id;
    const midAngle = BLUEPRINTS[i].angleDeg + 36;
    const ds = dualSpecs[i];

    // Ring 1 跨界星桥 (2 小星)
    const r1a = addMinor(`br1_${i}_a`, secA, 152, midAngle - 10, 1, i + 1);
    const r1b = addMinor(`br1_${i}_b`, secB, 152, midAngle + 10, 1, i + 2);
    link(gateIds[i], r1a);
    link(r1a, r1b);
    link(r1b, gateIds[next]);

    // Ring 2 中环星桥 (3 小星 + 1 名宿)
    const r2a = addMinor(`br2_${i}_a`, secA, 460, midAngle - 12, 2, i + 2);
    const r2b = addMinor(`br2_${i}_b`, secB, 460, midAngle + 12, 2, i + 3);
    const r2c = addMinor(`br2_${i}_c`, secA, 555, midAngle, 2, i + 4);
    const pMidBr = polar(480, midAngle);
    const midBridge = addNode(
      `bridge_mid_${i}`,
      `星桥·${SECTOR_META[secA].name.slice(0, 2)}${SECTOR_META[secB].name.slice(0, 2)}`,
      secA,
      'notable',
      pMidBr.x,
      pMidBr.y,
      '【星桥名宿】星图攻血+7% · 星图修为灵石+8% · 攻速+4%',
      { dmgMultAdd: 0.07, hpMultAdd: 0.07, resMultAdd: 0.08, atkSpeed: 0.04 }
    );
    link(midRightAnchors[i], r2a);
    link(r2a, midBridge);
    link(midBridge, r2b);
    link(r2b, midLeftAnchors[next]);
    link(midBridge, r2c);

    // Ring 3 外环星枢桥 (4 小星 + 1 星枢名宿)
    const r3a = addMinor(`br3_${i}_a`, secA, 740, midAngle - 11, 3, i + 1);
    const r3b = addMinor(`br3_${i}_b`, secB, 740, midAngle + 11, 3, i + 2);
    const r3c = addMinor(`br3_${i}_c`, secA, 835, midAngle - 7, 3, i + 3);
    const r3d = addMinor(`br3_${i}_d`, secB, 835, midAngle + 7, 3, i + 4);
    const pOutBr = polar(780, midAngle);
    const outBridge = addNode(
      `bridge_out_${i}`,
      `太虚星枢·${i + 1}`,
      secB,
      'notable',
      pOutBr.x,
      pOutBr.y,
      '【星枢名宿】星图攻血+9% · 会伤+18% · 破甲+4%',
      { dmgMultAdd: 0.09, hpMultAdd: 0.09, critMult: 0.18, penetration: 0.04 }
    );
    link(r2c, outBridge);
    link(outRightAnchors[i], r3a);
    link(r3a, outBridge);
    link(outBridge, r3b);
    link(r3b, outLeftAnchors[next]);
    link(outBridge, r3c);
    link(outBridge, r3d);

    // Ring 4 双修星轮 (6 小星 + 2 双修名宿 + 1 双修大基石)
    const dM0 = addMinor(`dual_${i}_m0`, secA, 1020, midAngle - 12, 4, i + 1);
    const dM1 = addMinor(`dual_${i}_m1`, secB, 1020, midAngle + 12, 4, i + 2);
    const dM2 = addMinor(`dual_${i}_m2`, secA, 1110, midAngle - 15, 4, i + 3);
    const dM3 = addMinor(`dual_${i}_m3`, secB, 1110, midAngle + 15, 4, i + 4);
    const dM4 = addMinor(`dual_${i}_m4`, secA, 1195, midAngle - 9, 4, i + 5);
    const dM5 = addMinor(`dual_${i}_m5`, secB, 1195, midAngle + 9, 4, i + 0);

    const pNotA = polar(1070, midAngle - 8);
    const pNotB = polar(1070, midAngle + 8);
    const pDualKey = polar(1155, midAngle);
    const dNotA = addNode(`dual_${i}_na`, ds.notA.name, secA, 'notable', pNotA.x, pNotA.y, ds.notA.desc, ds.notA.fx);
    const dNotB = addNode(`dual_${i}_nb`, ds.notB.name, secB, 'notable', pNotB.x, pNotB.y, ds.notB.desc, ds.notB.fx);
    const dKey = addNode(`dual_${i}_key`, ds.name, secA, 'keystone', pDualKey.x, pDualKey.y, ds.desc, ds.fx);

    link(r3c, dM0);
    link(r3d, dM1);
    link(dM0, dNotA);
    link(dM1, dNotB);
    link(apexRightAnchors[i], dM2);
    link(dM2, dNotA);
    link(apexLeftAnchors[next], dM3);
    link(dM3, dNotB);
    link(dNotA, dKey);
    link(dNotB, dKey);
    link(dM2, dM4);
    link(dM4, dKey);
    link(dM3, dM5);
    link(dM5, dKey);

    // Ring 5 星宿合道桥 (4 小星 + 1 天穹名宿)
    const r5a = addMinor(`br5_${i}_a`, secA, 1410, midAngle - 10, 5, i + 2);
    const r5b = addMinor(`br5_${i}_b`, secB, 1410, midAngle + 10, 5, i + 3);
    const r5c = addMinor(`br5_${i}_c`, secA, 1510, midAngle - 8, 5, i + 4);
    const r5d = addMinor(`br5_${i}_d`, secB, 1510, midAngle + 8, 5, i + 5);
    const pCrown = polar(1465, midAngle);
    const crownBridge = addNode(
      `crown_bridge_${i}`,
      `天穹合道·${i + 1}`,
      secB,
      'notable',
      pCrown.x,
      pCrown.y,
      '【天穹名宿】星图攻血+14% · 最终伤害+8% · 掉宝+16%',
      { dmgMultAdd: 0.14, hpMultAdd: 0.14, finalDmgPct: 0.08, dropLuck: 0.16 }
    );
    link(dM4, r5a);
    link(dM5, r5b);
    link(dKey, crownBridge);
    link(starRightAnchors[i], r5a);
    link(r5a, crownBridge);
    link(starLeftAnchors[next], r5b);
    link(r5b, crownBridge);
    link(crownBridge, r5c);
    link(crownBridge, r5d);
    link(r5c, starKeyIds[i]);
    link(r5d, starKeyIds[next]);

    // Ring 6 太初外环星环 (4 小星 + 1 太初星环名宿)
    const r6a = addMinor(`br6_${i}_a`, secA, 1775, midAngle - 10, 6, i + 1);
    const r6b = addMinor(`br6_${i}_b`, secB, 1775, midAngle + 10, 6, i + 2);
    const r6c = addMinor(`br6_${i}_c`, secA, 1875, midAngle - 8, 6, i + 3);
    const r6d = addMinor(`br6_${i}_d`, secB, 1875, midAngle + 8, 6, i + 4);
    const pHalo = polar(1830, midAngle);
    const haloBridge = addNode(
      `halo_bridge_${i}`,
      `太初星环·${i + 1}`,
      secA,
      'notable',
      pHalo.x,
      pHalo.y,
      '【太初名宿】星图攻血+16% · 会伤+35% · 最终伤害+10%',
      { dmgMultAdd: 0.16, hpMultAdd: 0.16, critMult: 0.35, finalDmgPct: 0.1 }
    );
    haloBridgeIds.push(haloBridge);
    link(r5c, r6a);
    link(r5d, r6b);
    link(r6a, haloBridge);
    link(r6b, haloBridge);
    link(haloBridge, r6c);
    link(haloBridge, r6d);
    link(r6c, primKeyIds[i]);
    link(r6d, primKeyIds[next]);
  }

  // ===== 外三环宏大拓展（7 环鸿蒙星海 / 8 环混沌星宙 / 9 环永恒大道穹）=====
  // 严格追加在 1~6 环 576 颗星之后，保证所有旧存档位图 num 编号 100% 不偏移！
  interface OuterRingSectorSpec {
    notables: [NodeSpec, NodeSpec];
    keystone: NodeSpec;
  }
  const outerSectorSpecs: Record<
    Exclude<TalentSectorId, 'origin'>,
    [OuterRingSectorSpec, OuterRingSectorSpec, OuterRingSectorSpec]
  > = {
    sword: [
      {
        notables: [
          { name: '鸿蒙剑律', desc: '【鸿蒙名宿】星图攻击+20% · 破甲+10% · 剑影+8% · 最终伤害+12%', fx: { dmgMultAdd: 0.2, penetration: 0.1, extraSlashChance: 0.08, finalDmgPct: 0.12 } },
          { name: '斩道剑魂', desc: '【鸿蒙名宿】会伤+62% · 会心+6% · 对妖王增伤+12%', fx: { critMult: 0.62, critChance: 0.06, bossDmgBonus: 0.12 } },
        ],
        keystone: {
          name: '鸿蒙万剑归墟',
          desc: '【鸿蒙基石】独立总攻 ×1.12 · 斩神真伤+1.0% · 剑意每层+1.2%伤 · 最终伤害+14%',
          fx: { dmgMore: 0.12, pctHpDmg: 0.01, swordIntentPerStack: 0.012, finalDmgPct: 0.14 },
        },
      },
      {
        notables: [
          { name: '混沌剑罡', desc: '【混沌名宿】星图攻击+26% · 攻速+14% · 连击+10% · 破甲+12%', fx: { dmgMultAdd: 0.26, atkSpeed: 0.14, comboChance: 0.1, penetration: 0.12 } },
          { name: '灭宙剑意', desc: '【混沌名宿】会伤+76% · 最终伤害+16% · 对妖王增伤+14%', fx: { critMult: 0.76, finalDmgPct: 0.16, bossDmgBonus: 0.14 } },
        ],
        keystone: {
          name: '混沌开天剑祖',
          desc: '【混沌基石】独立总攻 ×1.14 · 最终伤害+16% · 斩神真伤+1.2% · 妖王斩杀线+3%(达15%全局上限) · 剑影+10%',
          fx: { dmgMore: 0.14, pctHpDmg: 0.012, bossExecutePct: 0.03, extraSlashChance: 0.1, finalDmgPct: 0.16 },
        },
      },
      {
        notables: [
          { name: '永恒剑域', desc: '【永恒名宿】星图攻击+34% · 会心+8% · 会伤+95% · 攻速+16%', fx: { dmgMultAdd: 0.34, critChance: 0.08, critMult: 0.95, atkSpeed: 0.16 } },
          { name: '纪元断界刃', desc: '【永恒名宿】破甲+15% · 最终伤害+22% · 对妖王增伤+18%', fx: { penetration: 0.15, finalDmgPct: 0.22, bossDmgBonus: 0.18 } },
        ],
        keystone: {
          name: '永恒剑道天尊',
          desc: '【永恒神格】独立总攻 ×1.16 · 斩神真伤+1.5% · 最终伤害+25% · 会伤+120%',
          fx: { dmgMore: 0.16, pctHpDmg: 0.015, finalDmgPct: 0.25, critMult: 1.2 },
        },
      },
    ],
    pet: [
      {
        notables: [
          { name: '鸿蒙兽血', desc: '【鸿蒙名宿】星图灵兽+38% · 星图攻血+16% · 灵兽攻速+6%', fx: { petMultAdd: 0.38, dmgMultAdd: 0.16, hpMultAdd: 0.16, petSpeedBoost: 0.06 } },
          { name: '仙灵御世', desc: '【鸿蒙名宿】灵兽协战+8% · 灵兽减冷+0.2s · 最终伤害+12%', fx: { skillPetFollowupChance: 0.08, petCdHaste: 0.2, finalDmgPct: 0.12 } },
        ],
        keystone: {
          name: '鸿蒙祖兽真灵',
          desc: '【鸿蒙基石】独立灵兽 ×1.18 · 独立总攻 ×1.06 · 灵兽协战+10% · 灵兽攻速+8%',
          fx: { petMore: 0.18, dmgMore: 0.06, skillPetFollowupChance: 0.1, petSpeedBoost: 0.08 },
        },
      },
      {
        notables: [
          { name: '混沌兽皇', desc: '【混沌名宿】星图灵兽+48% · 星图攻血+22% · 吸血+6%', fx: { petMultAdd: 0.48, dmgMultAdd: 0.22, hpMultAdd: 0.22, lifesteal: 0.06 } },
          { name: '太古万灵令', desc: '【混沌名宿】灵兽减冷+0.25s · 掉宝气运+32% · 最终伤害+16%', fx: { petCdHaste: 0.25, dropLuck: 0.32, finalDmgPct: 0.16 } },
        ],
        keystone: {
          name: '混沌万灵天帝',
          desc: '【混沌基石】独立灵兽 ×1.20 · 独立总攻 ×1.07 · 独立气血 ×1.08 · 灵兽协战+10%',
          fx: { petMore: 0.2, dmgMore: 0.07, hpMore: 0.08, skillPetFollowupChance: 0.1 },
        },
      },
      {
        notables: [
          { name: '永恒兽穹', desc: '【永恒名宿】星图灵兽+62% · 星图攻血+28% · 破甲+12%', fx: { petMultAdd: 0.62, dmgMultAdd: 0.28, hpMultAdd: 0.28, penetration: 0.12 } },
          { name: '纪元神兽谱', desc: '【永恒名宿】灵兽攻速+10% · 最终伤害+22% · 会伤+75%', fx: { petSpeedBoost: 0.1, finalDmgPct: 0.22, critMult: 0.75 } },
        ],
        keystone: {
          name: '永恒万兽始祖',
          desc: '【永恒神格】独立灵兽 ×1.22 · 独立总攻 ×1.08 · 独立气血 ×1.10 · 最终伤害+22%',
          fx: { petMore: 0.22, dmgMore: 0.08, hpMore: 0.1, finalDmgPct: 0.22 },
        },
      },
    ],
    body: [
      {
        notables: [
          { name: '鸿蒙神躯', desc: '【鸿蒙名宿】星图气血+34% · 御伤减免+8% · 溢疗转盾+12%', fx: { hpMultAdd: 0.34, dmgReduce: 0.08, overhealShieldRatio: 0.12 } },
          { name: '玄元战血', desc: '【鸿蒙名宿】星图攻击+18% · 持盾增伤+10% · 吸血+6%', fx: { dmgMultAdd: 0.18, shieldDmgBonus: 0.1, lifesteal: 0.06 } },
        ],
        keystone: {
          name: '鸿蒙不朽圣躯',
          desc: '【鸿蒙基石】独立气血 ×1.18 · 独立总攻 ×1.06 · 减伤+8% · 额外 1.2% 气血转攻击 · 金刚反震+2%气血',
          fx: { hpMore: 0.18, dmgMore: 0.06, hpToAtkRatio: 0.012, thornsReflectPct: 0.02, dmgReduce: 0.08 },
        },
      },
      {
        notables: [
          { name: '混沌道骨', desc: '【混沌名宿】星图气血+44% · 御伤减免+9% · 闪避+8%', fx: { hpMultAdd: 0.44, dmgReduce: 0.09, dodgeChance: 0.08 } },
          { name: '镇宙金身', desc: '【混沌名宿】星图攻击+24% · 持盾增伤+12% · 最终伤害+15%', fx: { dmgMultAdd: 0.24, shieldDmgBonus: 0.12, finalDmgPct: 0.15 } },
        ],
        keystone: {
          name: '混沌永恒金身',
          desc: '【混沌基石】独立气血 ×1.20 · 独立总攻 ×1.07 · 额外 1.5% 气血转攻击 · 减伤+10% · 闪避+8%',
          fx: { hpMore: 0.2, dmgMore: 0.07, hpToAtkRatio: 0.015, dmgReduce: 0.1, dodgeChance: 0.08 },
        },
      },
      {
        notables: [
          { name: '永恒血海', desc: '【永恒名宿】星图气血+58% · 吸血+8% · 溢疗转盾+15%', fx: { hpMultAdd: 0.58, lifesteal: 0.08, overhealShieldRatio: 0.15 } },
          { name: '纪元不灭体', desc: '【永恒名宿】星图攻击+30% · 御伤减免+10% · 最终伤害+20%', fx: { dmgMultAdd: 0.3, dmgReduce: 0.1, finalDmgPct: 0.2 } },
        ],
        keystone: {
          name: '永恒大道法身',
          desc: '【永恒神格】独立气血 ×1.22 · 独立总攻 ×1.08 · 额外 1.5% 气血转攻击 · 最终伤害+22%',
          fx: { hpMore: 0.22, dmgMore: 0.08, hpToAtkRatio: 0.015, finalDmgPct: 0.22 },
        },
      },
    ],
    fortune: [
      {
        notables: [
          { name: '鸿蒙宝库', desc: '【鸿蒙名宿】星图修为灵石+55% · 掉宝+50% · 套装共鸣+16%', fx: { resMultAdd: 0.55, dropLuck: 0.5, setEffectMult: 0.16 } },
          { name: '天道气运', desc: '【鸿蒙名宿】星图攻血+20% · 离线+60% · 最终伤害+12%', fx: { dmgMultAdd: 0.2, hpMultAdd: 0.2, offlineMultAdd: 0.6, finalDmgPct: 0.12 } },
        ],
        keystone: {
          name: '鸿蒙天机圣尊',
          desc: '【鸿蒙基石】独立总攻 ×1.06 · 独立气血 ×1.10 · 星图修为灵石+65% · 套装共鸣+22% · 离线+80% · 离线+24时',
          fx: { dmgMore: 0.06, hpMore: 0.1, setEffectMult: 0.22, offlineMultAdd: 0.8, extraOfflineHours: 24, resMultAdd: 0.65 },
        },
      },
      {
        notables: [
          { name: '混沌财源', desc: '【混沌名宿】星图修为灵石+72% · 掉宝+65% · 妖王双宝+10%', fx: { resMultAdd: 0.72, dropLuck: 0.65, bossDoubleLootChance: 0.1 } },
          { name: '万界宝韵', desc: '【混沌名宿】星图攻血+26% · 套装共鸣+20% · 最终伤害+16%', fx: { dmgMultAdd: 0.26, hpMultAdd: 0.26, setEffectMult: 0.2, finalDmgPct: 0.16 } },
        ],
        keystone: {
          name: '混沌气运帝尊',
          desc: '【混沌基石】独立总攻 ×1.07 · 独立气血 ×1.12 · 星图修为灵石+85% · 套装共鸣+24% · 离线+100% · 掉宝+75%',
          fx: { dmgMore: 0.07, hpMore: 0.12, setEffectMult: 0.24, offlineMultAdd: 1.0, dropLuck: 0.75, resMultAdd: 0.85 },
        },
      },
      {
        notables: [
          { name: '永恒福泽', desc: '【永恒名宿】星图修为灵石+95% · 掉宝+85% · 离线+36时', fx: { resMultAdd: 0.95, dropLuck: 0.85, extraOfflineHours: 36 } },
          { name: '纪元道韵', desc: '【永恒名宿】星图攻血+34% · 最终伤害+22% · 会伤+75%', fx: { dmgMultAdd: 0.34, hpMultAdd: 0.34, finalDmgPct: 0.22, critMult: 0.75 } },
        ],
        keystone: {
          name: '永恒天机道主',
          desc: '【永恒神格】独立总攻 ×1.08 · 独立气血 ×1.14 · 星图修为灵石+120% · 离线+120% · 最终伤害+24%',
          fx: { dmgMore: 0.08, hpMore: 0.14, resMultAdd: 1.2, finalDmgPct: 0.24, offlineMultAdd: 1.2 },
        },
      },
    ],
    thunder: [
      {
        notables: [
          { name: '鸿蒙神雷', desc: '【鸿蒙名宿】星图神通+42% · 冷却-6% · 会心引雷+10% · 会伤+55%', fx: { skillMultAdd: 0.42, cdReduce: 0.06, critLightningChance: 0.1, critMult: 0.55 } },
          { name: '太虚重鸣', desc: '【鸿蒙名宿】神通重鸣+8% · 返冷+8% · 最终伤害+14%', fx: { skillEchoChance: 0.08, skillCdRefundChance: 0.08, finalDmgPct: 0.14 } },
        ],
        keystone: {
          name: '鸿蒙紫霄雷帝',
          desc: '【鸿蒙基石】独立神通 ×1.18 · 独立总攻 ×1.06 · 斩神真伤+1.0% · 冷却-8%',
          fx: { skillMore: 0.18, dmgMore: 0.06, pctHpDmg: 0.01, cdReduce: 0.08 },
        },
      },
      {
        notables: [
          { name: '混沌天罚', desc: '【混沌名宿】星图神通+54% · 破甲+12% · 会心引雷+10% · 会伤+72%', fx: { skillMultAdd: 0.54, penetration: 0.12, critLightningChance: 0.1, critMult: 0.72 } },
          { name: '劫雷镇界', desc: '【混沌名宿】神通重鸣+8% · 最终伤害+18% · 星图攻击+22%', fx: { skillEchoChance: 0.08, finalDmgPct: 0.18, dmgMultAdd: 0.22 } },
        ],
        keystone: {
          name: '混沌寂灭雷祖',
          desc: '【混沌基石】独立神通 ×1.20 · 独立总攻 ×1.07 · 斩神真伤+1.2% · 最终伤害+18%',
          fx: { skillMore: 0.2, dmgMore: 0.07, pctHpDmg: 0.012, finalDmgPct: 0.18 },
        },
      },
      {
        notables: [
          { name: '永恒雷海', desc: '【永恒名宿】星图神通+70% · 冷却-8% · 会伤+90% · 会心+8%', fx: { skillMultAdd: 0.7, cdReduce: 0.08, critMult: 0.9, critChance: 0.08 } },
          { name: '纪元神霄律', desc: '【永恒名宿】破甲+15% · 最终伤害+22% · 星图攻击+30%', fx: { penetration: 0.15, finalDmgPct: 0.22, dmgMultAdd: 0.3 } },
        ],
        keystone: {
          name: '永恒神霄天尊',
          desc: '【永恒神格】独立神通 ×1.22 · 独立总攻 ×1.08 · 斩神真伤+1.5% · 最终伤害+25%',
          fx: { skillMore: 0.22, dmgMore: 0.08, pctHpDmg: 0.015, finalDmgPct: 0.25 },
        },
      },
    ],
  };

  const outerDualSpecs: Array<[
    { name: string; desc: string; fx: TalentEffects; notA: NodeSpec; notB: NodeSpec },
    { name: string; desc: string; fx: TalentEffects; notA: NodeSpec; notB: NodeSpec },
    { name: string; desc: string; fx: TalentEffects; notA: NodeSpec; notB: NodeSpec }
  ]> = [
    [
      {
        name: '鸿蒙剑兽',
        desc: '【鸿蒙双修】独立总攻 ×1.08 · 独立灵兽 ×1.12 · 最终伤害+12%',
        fx: { dmgMore: 0.08, petMore: 0.12, finalDmgPct: 0.12 },
        notA: { name: '鸿蒙剑契', desc: '【鸿蒙名宿】星图攻击+20% · 灵兽攻速+6% · 会伤+48%', fx: { dmgMultAdd: 0.2, petSpeedBoost: 0.06, critMult: 0.48 } },
        notB: { name: '鸿蒙兽锋', desc: '【鸿蒙名宿】星图灵兽+34% · 破甲+8% · 对妖王增伤+10%', fx: { petMultAdd: 0.34, penetration: 0.08, bossDmgBonus: 0.1 } },
      },
      {
        name: '混沌剑兽',
        desc: '【混沌双修】独立总攻 ×1.10 · 独立灵兽 ×1.14 · 最终伤害+16%',
        fx: { dmgMore: 0.1, petMore: 0.14, finalDmgPct: 0.16 },
        notA: { name: '混沌御剑', desc: '【混沌名宿】星图攻击+26% · 攻速+12% · 破甲+10%', fx: { dmgMultAdd: 0.26, atkSpeed: 0.12, penetration: 0.1 } },
        notB: { name: '混沌兽阵', desc: '【混沌名宿】星图灵兽+44% · 会伤+62% · 对妖王增伤+12%', fx: { petMultAdd: 0.44, critMult: 0.62, bossDmgBonus: 0.12 } },
      },
      {
        name: '永恒剑兽道',
        desc: '【永恒双修】独立总攻 ×1.12 · 独立灵兽 ×1.16 · 最终伤害+22%',
        fx: { dmgMore: 0.12, petMore: 0.16, finalDmgPct: 0.22 },
        notA: { name: '永恒灵剑', desc: '【永恒名宿】星图攻击+34% · 最终伤害+18% · 攻速+14%', fx: { dmgMultAdd: 0.34, finalDmgPct: 0.18, atkSpeed: 0.14 } },
        notB: { name: '永恒万兽', desc: '【永恒名宿】星图灵兽+58% · 会伤+80% · 破甲+12%', fx: { petMultAdd: 0.58, critMult: 0.8, penetration: 0.12 } },
      },
    ],
    [
      {
        name: '鸿蒙兽体',
        desc: '【鸿蒙双修】独立气血 ×1.12 · 独立灵兽 ×1.12 · 减伤+8%',
        fx: { hpMore: 0.12, petMore: 0.12, dmgReduce: 0.08 },
        notA: { name: '鸿蒙血躯', desc: '【鸿蒙名宿】星图气血+30% · 吸血+6% · 持盾增伤+10%', fx: { hpMultAdd: 0.3, lifesteal: 0.06, shieldDmgBonus: 0.1 } },
        notB: { name: '鸿蒙兽骨', desc: '【鸿蒙名宿】星图灵兽+34% · 减伤+6% · 星图攻击+16%', fx: { petMultAdd: 0.34, dmgReduce: 0.06, dmgMultAdd: 0.16 } },
      },
      {
        name: '混沌兽体',
        desc: '【混沌双修】独立气血 ×1.14 · 独立灵兽 ×1.14 · 最终伤害+15%',
        fx: { hpMore: 0.14, petMore: 0.14, finalDmgPct: 0.15 },
        notA: { name: '混沌镇血', desc: '【混沌名宿】星图气血+40% · 减伤+8% · 闪避+6%', fx: { hpMultAdd: 0.4, dmgReduce: 0.08, dodgeChance: 0.06 } },
        notB: { name: '混沌灵躯', desc: '【混沌名宿】星图灵兽+44% · 吸血+7% · 星图攻击+22%', fx: { petMultAdd: 0.44, lifesteal: 0.07, dmgMultAdd: 0.22 } },
      },
      {
        name: '永恒兽体道',
        desc: '【永恒双修】独立气血 ×1.16 · 独立灵兽 ×1.16 · 独立总攻 ×1.08',
        fx: { hpMore: 0.16, petMore: 0.16, dmgMore: 0.08 },
        notA: { name: '永恒金刚', desc: '【永恒名宿】星图气血+54% · 减伤+10% · 最终伤害+18%', fx: { hpMultAdd: 0.54, dmgReduce: 0.1, finalDmgPct: 0.18 } },
        notB: { name: '永恒祖血', desc: '【永恒名宿】星图灵兽+58% · 吸血+8% · 星图攻击+28%', fx: { petMultAdd: 0.58, lifesteal: 0.08, dmgMultAdd: 0.28 } },
      },
    ],
    [
      {
        name: '鸿蒙财体',
        desc: '【鸿蒙双修】独立气血 ×1.12 · 套装共鸣+18% · 星图修为灵石+50%',
        fx: { hpMore: 0.12, setEffectMult: 0.18, resMultAdd: 0.5 },
        notA: { name: '鸿蒙聚气', desc: '【鸿蒙名宿】星图气血+30% · 星图修为灵石+45% · 掉宝+38%', fx: { hpMultAdd: 0.3, resMultAdd: 0.45, dropLuck: 0.38 } },
        notB: { name: '鸿蒙金福', desc: '【鸿蒙名宿】星图攻血+18% · 减伤+6% · 离线+50%', fx: { dmgMultAdd: 0.18, hpMultAdd: 0.18, dmgReduce: 0.06, offlineMultAdd: 0.5 } },
      },
      {
        name: '混沌财体',
        desc: '【混沌双修】独立气血 ×1.14 · 独立总攻 ×1.06 · 套装共鸣+20% · 星图修为灵石+68%',
        fx: { hpMore: 0.14, dmgMore: 0.06, setEffectMult: 0.2, resMultAdd: 0.68 },
        notA: { name: '混沌道福', desc: '【混沌名宿】星图气血+40% · 星图修为灵石+62% · 掉宝+52%', fx: { hpMultAdd: 0.4, resMultAdd: 0.62, dropLuck: 0.52 } },
        notB: { name: '混沌宝体', desc: '【混沌名宿】星图攻血+24% · 最终伤害+15% · 离线+65%', fx: { dmgMultAdd: 0.24, hpMultAdd: 0.24, finalDmgPct: 0.15, offlineMultAdd: 0.65 } },
      },
      {
        name: '永恒财体道',
        desc: '【永恒双修】独立气血 ×1.16 · 独立总攻 ×1.08 · 星图修为灵石+95% · 最终伤害+20%',
        fx: { hpMore: 0.16, dmgMore: 0.08, resMultAdd: 0.95, finalDmgPct: 0.2 },
        notA: { name: '永恒道财', desc: '【永恒名宿】星图修为灵石+85% · 掉宝+72% · 星图气血+52%', fx: { resMultAdd: 0.85, dropLuck: 0.72, hpMultAdd: 0.52 } },
        notB: { name: '永恒福身', desc: '【永恒名宿】星图攻血+32% · 减伤+9% · 最终伤害+20%', fx: { dmgMultAdd: 0.32, hpMultAdd: 0.32, dmgReduce: 0.09, finalDmgPct: 0.2 } },
      },
    ],
    [
      {
        name: '鸿蒙雷机',
        desc: '【鸿蒙双修】独立神通 ×1.12 · 套装共鸣+16% · 掉宝+45% · 星图修为灵石+50%',
        fx: { skillMore: 0.12, setEffectMult: 0.16, dropLuck: 0.45, resMultAdd: 0.5 },
        notA: { name: '鸿蒙雷财', desc: '【鸿蒙名宿】星图神通+36% · 掉宝+42% · 冷却-5%', fx: { skillMultAdd: 0.36, dropLuck: 0.42, cdReduce: 0.05 } },
        notB: { name: '鸿蒙天演', desc: '【鸿蒙名宿】星图修为灵石+48% · 最终伤害+12% · 会伤+48%', fx: { resMultAdd: 0.48, finalDmgPct: 0.12, critMult: 0.48 } },
      },
      {
        name: '混沌雷机',
        desc: '【混沌双修】独立神通 ×1.14 · 独立总攻 ×1.06 · 套装共鸣+20% · 掉宝+60%',
        fx: { skillMore: 0.14, dmgMore: 0.06, setEffectMult: 0.2, dropLuck: 0.6 },
        notA: { name: '混沌紫宝', desc: '【混沌名宿】星图神通+48% · 掉宝+55% · 破甲+10%', fx: { skillMultAdd: 0.48, dropLuck: 0.55, penetration: 0.1 } },
        notB: { name: '混沌法机', desc: '【混沌名宿】星图修为灵石+64% · 最终伤害+16% · 冷却-6%', fx: { resMultAdd: 0.64, finalDmgPct: 0.16, cdReduce: 0.06 } },
      },
      {
        name: '永恒雷机道',
        desc: '【永恒双修】独立神通 ×1.16 · 独立总攻 ×1.08 · 星图修为灵石+95% · 最终伤害+22%',
        fx: { skillMore: 0.16, dmgMore: 0.08, resMultAdd: 0.95, finalDmgPct: 0.22 },
        notA: { name: '永恒雷韵', desc: '【永恒名宿】星图神通+64% · 会伤+80% · 破甲+12%', fx: { skillMultAdd: 0.64, critMult: 0.8, penetration: 0.12 } },
        notB: { name: '永恒天宝', desc: '【永恒名宿】星图修为灵石+85% · 掉宝+75% · 最终伤害+20%', fx: { resMultAdd: 0.85, dropLuck: 0.75, finalDmgPct: 0.2 } },
      },
    ],
    [
      {
        name: '鸿蒙雷剑',
        desc: '【鸿蒙双修】独立总攻 ×1.08 · 独立神通 ×1.12 · 最终伤害+14%',
        fx: { dmgMore: 0.08, skillMore: 0.12, finalDmgPct: 0.14 },
        notA: { name: '鸿蒙剑雷', desc: '【鸿蒙名宿】星图攻击+20% · 会心+5% · 破甲+9%', fx: { dmgMultAdd: 0.2, critChance: 0.05, penetration: 0.09 } },
        notB: { name: '鸿蒙霄刃', desc: '【鸿蒙名宿】星图神通+36% · 会伤+55% · 攻速+10%', fx: { skillMultAdd: 0.36, critMult: 0.55, atkSpeed: 0.1 } },
      },
      {
        name: '混沌雷剑',
        desc: '【混沌双修】独立总攻 ×1.10 · 独立神通 ×1.14 · 最终伤害+18%',
        fx: { dmgMore: 0.1, skillMore: 0.14, finalDmgPct: 0.18 },
        notA: { name: '混沌斩雷', desc: '【混沌名宿】星图攻击+26% · 破甲+12% · 冷却-6%', fx: { dmgMultAdd: 0.26, penetration: 0.12, cdReduce: 0.06 } },
        notB: { name: '混沌神锋', desc: '【混沌名宿】星图神通+48% · 会伤+70% · 最终伤害+16%', fx: { skillMultAdd: 0.48, critMult: 0.7, finalDmgPct: 0.16 } },
      },
      {
        name: '永恒雷剑道',
        desc: '【永恒双修】独立总攻 ×1.12 · 独立神通 ×1.16 · 最终伤害+24% · 会伤+100%',
        fx: { dmgMore: 0.12, skillMore: 0.16, finalDmgPct: 0.24, critMult: 1.0 },
        notA: { name: '永恒剑霄', desc: '【永恒名宿】星图攻击+34% · 会心+8% · 攻速+14%', fx: { dmgMultAdd: 0.34, critChance: 0.08, atkSpeed: 0.14 } },
        notB: { name: '永恒雷锋', desc: '【永恒名宿】星图神通+64% · 破甲+15% · 最终伤害+22%', fx: { skillMultAdd: 0.64, penetration: 0.15, finalDmgPct: 0.22 } },
      },
    ],
  ];

  // 外三环结构化生成：7 环 130 星 + 8 环 140 星 + 9 环 160 星 = 430 星（全星图共 1,006 星）
  const outerRingConfigs = [
    {
      ring: 7,
      tag: 'hm',
      rIn: 2030,
      rMid: 2130,
      rNot: 2150,
      rOut: 2230,
      rKey: 2300,
      rBrIn: 2070,
      rBrNot: 2160,
      rBrMid: 2220,
      rBrKey: 2285,
      extraWingPair: false,
      extraBridgePair: false,
    },
    {
      ring: 8,
      tag: 'ch',
      rIn: 2430,
      rMid: 2540,
      rNot: 2560,
      rOut: 2645,
      rKey: 2720,
      rBrIn: 2475,
      rBrNot: 2570,
      rBrMid: 2635,
      rBrKey: 2705,
      extraWingPair: true,
      extraBridgePair: false,
    },
    {
      ring: 9,
      tag: 'et',
      rIn: 2850,
      rMid: 2965,
      rNot: 2985,
      rOut: 3085,
      rKey: 3180,
      rBrIn: 2895,
      rBrNot: 2995,
      rBrMid: 3075,
      rBrKey: 3155,
      extraWingPair: true,
      extraBridgePair: true,
    },
  ] as const;

  let prevSecKeys = primKeyIds;
  let prevSecLefts = primLeftAnchors;
  let prevSecRights = primRightAnchors;
  let prevBridgeAnchors = haloBridgeIds;

  for (let rIdx = 0; rIdx < outerRingConfigs.length; rIdx += 1) {
    const cfg = outerRingConfigs[rIdx];
    const curSecKeys: string[] = [];
    const curSecLefts: string[] = [];
    const curSecRights: string[] = [];
    const curWingLefts: string[] = [];
    const curWingRights: string[] = [];
    const curBridgeKeys: string[] = [];

    for (let i = 0; i < 5; i += 1) {
      const bp = BLUEPRINTS[i];
      const sec = bp.id;
      const a = bp.angleDeg;
      const spec = outerSectorSpecs[sec][rIdx];
      let mv = rIdx * 7 + i * 3;

      const l0 = addMinor(`${cfg.tag}_${sec}_m0`, sec, cfg.rIn, a - 15, cfg.ring, mv++);
      const l1 = addMinor(`${cfg.tag}_${sec}_m1`, sec, cfg.rIn + 10, a - 6, cfg.ring, mv++);
      const l2 = addMinor(`${cfg.tag}_${sec}_m2`, sec, cfg.rMid, a - 21, cfg.ring, mv++);
      const l3 = addMinor(`${cfg.tag}_${sec}_m3`, sec, cfg.rMid + 10, a - 9, cfg.ring, mv++);
      const l4 = addMinor(`${cfg.tag}_${sec}_m4`, sec, cfg.rOut, a - 17, cfg.ring, mv++);
      const l5 = addMinor(`${cfg.tag}_${sec}_m5`, sec, cfg.rOut + 10, a - 7, cfg.ring, mv++);
      const l6 = addMinor(`${cfg.tag}_${sec}_m6`, sec, cfg.rIn + 55, a - 19, cfg.ring, mv++);
      const pN0 = polar(cfg.rNot, a - 15);
      const n0 = addNode(`${cfg.tag}_${sec}_n0`, spec.notables[0].name, sec, 'notable', pN0.x, pN0.y, spec.notables[0].desc, spec.notables[0].fx);

      const r0 = addMinor(`${cfg.tag}_${sec}_m7`, sec, cfg.rIn, a + 15, cfg.ring, mv++);
      const r1 = addMinor(`${cfg.tag}_${sec}_m8`, sec, cfg.rIn + 10, a + 6, cfg.ring, mv++);
      const r2 = addMinor(`${cfg.tag}_${sec}_m9`, sec, cfg.rMid, a + 21, cfg.ring, mv++);
      const r3 = addMinor(`${cfg.tag}_${sec}_m10`, sec, cfg.rMid + 10, a + 9, cfg.ring, mv++);
      const r4 = addMinor(`${cfg.tag}_${sec}_m11`, sec, cfg.rOut, a + 17, cfg.ring, mv++);
      const r5 = addMinor(`${cfg.tag}_${sec}_m12`, sec, cfg.rOut + 10, a + 7, cfg.ring, mv++);
      const r6 = addMinor(`${cfg.tag}_${sec}_m13`, sec, cfg.rIn + 55, a + 19, cfg.ring, mv++);
      const pN1 = polar(cfg.rNot, a + 15);
      const n1 = addNode(`${cfg.tag}_${sec}_n1`, spec.notables[1].name, sec, 'notable', pN1.x, pN1.y, spec.notables[1].desc, spec.notables[1].fx);

      let extraL: string | null = null;
      let extraR: string | null = null;
      if (cfg.extraWingPair) {
        extraL = addMinor(`${cfg.tag}_${sec}_m14`, sec, cfg.rOut + 30, a - 22, cfg.ring, mv++);
        extraR = addMinor(`${cfg.tag}_${sec}_m15`, sec, cfg.rOut + 30, a + 22, cfg.ring, mv++);
      }
      let crownL: string | null = null;
      let crownR: string | null = null;
      if (cfg.ring === 9) {
        crownL = addMinor(`${cfg.tag}_${sec}_m16`, sec, cfg.rKey - 25, a - 12, cfg.ring, mv++);
        crownR = addMinor(`${cfg.tag}_${sec}_m17`, sec, cfg.rKey - 25, a + 12, cfg.ring, mv++);
      }

      const pKey = polar(cfg.rKey, a);
      const keyId = addNode(`${cfg.tag}_${sec}_key`, spec.keystone.name, sec, 'keystone', pKey.x, pKey.y, spec.keystone.desc, spec.keystone.fx);

      curSecKeys.push(keyId);
      curSecLefts.push(l4);
      curSecRights.push(r4);
      curWingLefts.push(extraL ?? l2);
      curWingRights.push(extraR ?? r2);

      // 与上一环稳固多路连通
      link(prevSecKeys[i], l0);
      link(prevSecKeys[i], l1);
      link(prevSecKeys[i], r0);
      link(prevSecKeys[i], r1);
      link(prevSecLefts[i], l0);
      link(prevSecRights[i], r0);

      // 左翼编织
      link(l0, l6);
      link(l6, l2);
      link(l0, n0);
      link(l1, l3);
      link(l2, n0);
      link(l3, n0);
      link(n0, l4);
      link(l3, l5);
      link(l4, l5);
      link(l5, keyId);
      if (extraL) {
        link(l2, extraL);
        link(l4, extraL);
      }
      if (crownL) {
        link(l4, crownL);
        link(crownL, keyId);
      } else {
        link(l4, keyId);
      }

      // 右翼编织
      link(r0, r6);
      link(r6, r2);
      link(r0, n1);
      link(r1, r3);
      link(r2, n1);
      link(r3, n1);
      link(n1, r4);
      link(r3, r5);
      link(r4, r5);
      link(r5, keyId);
      if (extraR) {
        link(r2, extraR);
        link(r4, extraR);
      }
      if (crownR) {
        link(r4, crownR);
        link(crownR, keyId);
      } else {
        link(r4, keyId);
      }
    }

    // 外环五大跨界双修星轮（形成饱满闭环星带）
    for (let i = 0; i < 5; i += 1) {
      const next = (i + 1) % 5;
      const secA = BLUEPRINTS[i].id;
      const secB = BLUEPRINTS[next].id;
      const midAngle = BLUEPRINTS[i].angleDeg + 36;
      const ds = outerDualSpecs[i][rIdx];
      let mv = rIdx * 11 + i * 5;

      const bm0 = addMinor(`${cfg.tag}_dual_${i}_m0`, secA, cfg.rBrIn, midAngle - 9, cfg.ring, mv++);
      const bm1 = addMinor(`${cfg.tag}_dual_${i}_m1`, secB, cfg.rBrIn, midAngle + 9, cfg.ring, mv++);
      const bm2 = addMinor(`${cfg.tag}_dual_${i}_m2`, secA, cfg.rBrMid, midAngle - 11, cfg.ring, mv++);
      const bm3 = addMinor(`${cfg.tag}_dual_${i}_m3`, secB, cfg.rBrMid, midAngle + 11, cfg.ring, mv++);
      const bm4 = addMinor(`${cfg.tag}_dual_${i}_m4`, secA, cfg.rBrKey - 20, midAngle - 7, cfg.ring, mv++);
      const bm5 = addMinor(`${cfg.tag}_dual_${i}_m5`, secB, cfg.rBrKey - 20, midAngle + 7, cfg.ring, mv++);

      let bm6: string | null = null;
      let bm7: string | null = null;
      if (cfg.extraBridgePair) {
        bm6 = addMinor(`${cfg.tag}_dual_${i}_m6`, secA, cfg.rKey - 10, midAngle - 11, cfg.ring, mv++);
        bm7 = addMinor(`${cfg.tag}_dual_${i}_m7`, secB, cfg.rKey - 10, midAngle + 11, cfg.ring, mv++);
      }

      const pNA = polar(cfg.rBrNot, midAngle - 6);
      const pNB = polar(cfg.rBrNot, midAngle + 6);
      const pDKey = polar(cfg.rBrKey, midAngle);
      const dNA = addNode(`${cfg.tag}_dual_${i}_na`, ds.notA.name, secA, 'notable', pNA.x, pNA.y, ds.notA.desc, ds.notA.fx);
      const dNB = addNode(`${cfg.tag}_dual_${i}_nb`, ds.notB.name, secB, 'notable', pNB.x, pNB.y, ds.notB.desc, ds.notB.fx);
      const dKey = addNode(`${cfg.tag}_dual_${i}_key`, ds.name, secA, 'keystone', pDKey.x, pDKey.y, ds.desc, ds.fx);
      curBridgeKeys.push(dKey);

      link(prevBridgeAnchors[i], bm0);
      link(prevBridgeAnchors[i], bm1);
      link(bm0, dNA);
      link(bm1, dNB);
      link(dNA, dNB);
      link(curWingRights[i], bm2);
      link(bm2, dNA);
      link(curWingLefts[next], bm3);
      link(bm3, dNB);
      link(dNA, dKey);
      link(dNB, dKey);
      link(bm2, bm4);
      link(bm4, dKey);
      link(bm3, bm5);
      link(bm5, dKey);
      if (bm6 && bm7) {
        link(bm4, bm6);
        link(bm6, curSecKeys[i]);
        link(bm5, bm7);
        link(bm7, curSecKeys[next]);
      }
    }

    prevSecKeys = curSecKeys;
    prevSecLefts = curSecLefts;
    prevSecRights = curSecRights;
    prevBridgeAnchors = curBridgeKeys;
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

/** 无尽星图巅峰【混沌道果】：消化满图后溢出道果，每级提供温和独立攻血倍率，洗点全额返还 */
export function getChaosInfusionCost(currentLevel: number): number {
  const n = Math.max(0, Math.floor(currentLevel));
  return Math.round(15 + n * 4 + Math.pow(n, 1.15) * 1.2);
}

const CHAOS_EXACT_PREFIX_LIMIT = 20000;
const chaosSpentPrefix: number[] = [0];

export function getChaosInfusionTotalSpent(level: number): number {
  const n = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  if (n <= CHAOS_EXACT_PREFIX_LIMIT) {
    while (chaosSpentPrefix.length <= n) {
      const idx = chaosSpentPrefix.length - 1;
      chaosSpentPrefix.push(chaosSpentPrefix[idx] + getChaosInfusionCost(idx));
    }
    return chaosSpentPrefix[n];
  }
  return Math.round(
    15 * n + 2 * n * (n - 1) + 1.2 * (Math.pow(n, 2.15) / 2.15 - 0.5 * Math.pow(n, 1.15))
  );
}

export function calcChaosInfusionMult(level: number): Decimal {
  const n = Number.isFinite(level) ? Math.max(0, Math.floor(level)) : 0;
  if (n <= 0) return ONE;
  return D(1 + n * 0.1).mul(Decimal.pow(1.012, n));
}

export function planChaosInfusion(
  availPoints: number,
  currentLevel: number,
  maxSteps = 1000000
): { levels: number; cost: number; nextCost: number } {
  const lv = Number.isFinite(currentLevel) ? Math.max(0, Math.floor(currentLevel)) : 0;
  const avail = Number.isFinite(availPoints) ? Math.max(0, Math.floor(availPoints)) : 0;
  const limit = Number.isFinite(maxSteps) ? Math.max(0, Math.floor(maxSteps)) : 1000000;
  const firstCost = getChaosInfusionCost(lv);
  if (limit <= 0 || avail < firstCost) {
    return { levels: 0, cost: 0, nextCost: firstCost };
  }

  const runExactSteps = (cap: number) => {
    let levels = 0;
    let cost = 0;
    while (levels < cap) {
      const c = getChaosInfusionCost(lv + levels);
      if (cost + c > avail) break;
      cost += c;
      levels += 1;
    }
    return { levels, cost, nextCost: getChaosInfusionCost(lv + levels) };
  };

  if (limit <= 500) {
    return runExactSteps(limit);
  }

  const baseSpent = getChaosInfusionTotalSpent(lv);
  let lo = 0;
  let hi = 1;
  while (hi < limit && getChaosInfusionTotalSpent(lv + hi) - baseSpent <= avail) {
    lo = hi;
    hi = Math.min(limit, hi * 2);
  }
  if (getChaosInfusionTotalSpent(lv + hi) - baseSpent <= avail) {
    lo = hi;
  } else {
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (getChaosInfusionTotalSpent(lv + mid) - baseSpent <= avail) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
  }

  if (lo <= 500) {
    return runExactSteps(limit);
  }

  const cost = Math.max(0, getChaosInfusionTotalSpent(lv + lo) - baseSpent);
  return { levels: lo, cost, nextCost: getChaosInfusionCost(lv + lo) };
}

/** 计算总可分配道果点数（仅通过「兵解飞升」获取，另含旧档槽位迁移补差） */
export function getTotalTalentPoints(save: SaveData): number {
  const ascPts = Math.max(0, Math.floor(save.ascensionPoints ?? 0));
  const migPts = Math.max(0, Math.floor(save.migrationTalentBonus ?? 0));
  return ascPts + migPts;
}

const spentPointsCache = new WeakMap<string[], { len: number; value: number }>();
const talentBonusesCache = new WeakMap<string[], { len: number; chaosLv: number; value: AggregatedTalentBonus }>();

/** 汇总已激活星点与混沌道果注入的总道果点数消耗 */
export function getSpentTalentPoints(save: SaveData): number {
  const list = save.talentNodes;
  let nodeSpent = 0;
  if (list) {
    const cached = spentPointsCache.get(list);
    if (cached && cached.len === list.length) {
      nodeSpent = cached.value;
    } else {
      const seen = new Set<string>();
      for (const id of list) {
        if (id === 'origin' || seen.has(id)) continue;
        const node = TALENT_TREE.byId.get(id);
        if (node) {
          seen.add(id);
          nodeSpent += node.cost;
        }
      }
      spentPointsCache.set(list, { len: list.length, value: nodeSpent });
    }
  }
  return nodeSpent + getChaosInfusionTotalSpent(save.chaosInfusion ?? 0);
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

/** 清洗不与 origin 连通的孤立星点（星图改版旧档迁移时自动归还孤立点道果） */
export function pruneDisconnectedTalents(nodes: string[]): string[] {
  const valid = new Set<string>(['origin']);
  for (const id of nodes) {
    if (TALENT_TREE.byId.has(id)) valid.add(id);
  }
  const connected = new Set<string>(['origin']);
  const queue: string[] = ['origin'];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const nb of TALENT_TREE.adj.get(cur) ?? []) {
      if (valid.has(nb) && !connected.has(nb)) {
        connected.add(nb);
        queue.push(nb);
      }
    }
  }
  return Array.from(connected);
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

/** 计算退掉 targetId 及其所有失去与原点连通性的下游分支节点（含 targetId 本身，不含 origin） */
export function getBranchRefundNodes(allocatedIds: string[], targetId: string): string[] {
  if (targetId === 'origin' || !allocatedIds.includes(targetId)) return [];
  const remaining = new Set<string>(allocatedIds);
  remaining.delete(targetId);

  const reachable = new Set<string>(['origin']);
  const queue: string[] = ['origin'];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    for (const nb of TALENT_TREE.adj.get(cur) ?? []) {
      if (remaining.has(nb) && !reachable.has(nb)) {
        reachable.add(nb);
        queue.push(nb);
      }
    }
  }

  const seen = new Set<string>();
  const refunded: string[] = [];
  for (const id of allocatedIds) {
    if (id === 'origin' || seen.has(id)) continue;
    if (!reachable.has(id)) {
      seen.add(id);
      refunded.push(id);
    }
  }
  return refunded;
}

export interface AggregatedTalentBonus {
  dmgMult: Decimal;
  hpMult: Decimal;
  resMult: number;
  skillMult: Decimal;
  petMult: Decimal;
  dmgMoreMult: number;
  hpMoreMult: number;
  skillMoreMult: number;
  petMoreMult: number;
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
  swordIntentPerStack: number;
  bossDmgBonus: number;
  bossExecutePct: number;
  petCdHaste: number;
  skillPetFollowupChance: number;
  overhealShieldRatio: number;
  shieldDmgBonus: number;
  thornsReflectPct: number;
  critLightningChance: number;
  skillEchoChance: number;
  bossDoubleLootChance: number;
  chaosInfusionLevel: number;
  chaosInfusionMult: Decimal;
}

export function computeTalentBonuses(save: SaveData): AggregatedTalentBonus {
  const list = save.talentNodes;
  const chaosLv = Math.max(0, Math.floor(save.chaosInfusion ?? 0));
  if (list) {
    const cached = talentBonusesCache.get(list);
    if (cached && cached.len === list.length && cached.chaosLv === chaosLv) {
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
  let dmgMoreMult = 1;
  let hpMoreMult = 1;
  let skillMoreMult = 1;
  let petMoreMult = 1;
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
  let swordIntentPerStack = 0;
  let bossDmgBonus = 0;
  let bossExecutePct = 0;
  let petCdHaste = 0;
  let skillPetFollowupChance = 0;
  let overhealShieldRatio = 0;
  let shieldDmgBonus = 0;
  let thornsReflectPct = 0;
  let critLightningChance = 0;
  let skillEchoChance = 0;
  let bossDoubleLootChance = 0;

  for (const id of allocated) {
    const node = TALENT_TREE.byId.get(id);
    if (!node) continue;
    const fx = node.effects;
    dmgAdd += fx.dmgMultAdd ?? 0;
    hpAdd += fx.hpMultAdd ?? 0;
    resAdd += fx.resMultAdd ?? 0;
    skillAdd += fx.skillMultAdd ?? 0;
    petAdd += fx.petMultAdd ?? 0;
    if (fx.dmgMore) dmgMoreMult *= 1 + fx.dmgMore;
    if (fx.hpMore) hpMoreMult *= 1 + fx.hpMore;
    if (fx.skillMore) skillMoreMult *= 1 + fx.skillMore;
    if (fx.petMore) petMoreMult *= 1 + fx.petMore;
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
    swordIntentPerStack += fx.swordIntentPerStack ?? 0;
    bossDmgBonus += fx.bossDmgBonus ?? 0;
    bossExecutePct += fx.bossExecutePct ?? 0;
    petCdHaste += fx.petCdHaste ?? 0;
    skillPetFollowupChance += fx.skillPetFollowupChance ?? 0;
    overhealShieldRatio += fx.overhealShieldRatio ?? 0;
    shieldDmgBonus += fx.shieldDmgBonus ?? 0;
    thornsReflectPct += fx.thornsReflectPct ?? 0;
    critLightningChance += fx.critLightningChance ?? 0;
    skillEchoChance += fx.skillEchoChance ?? 0;
    bossDoubleLootChance += fx.bossDoubleLootChance ?? 0;
  }

  // 基础小星与名宿 1:1 实算加法池 × 基石真独立乘区 × 混沌道果乘区
  const chaosMult = calcChaosInfusionMult(chaosLv);
  const dmgMult = D(1 + dmgAdd).mul(dmgMoreMult).mul(chaosMult);
  const hpMult = D(1 + hpAdd).mul(hpMoreMult).mul(chaosMult);
  const resMult = 1 + resAdd;
  const skillMult = D(1 + skillAdd).mul(skillMoreMult);
  const petMult = D(1 + petAdd).mul(petMoreMult);

  const C = TALENT_MECHANIC_CAPS;
  const bonuses: AggregatedTalentBonus = {
    dmgMult,
    hpMult,
    resMult,
    skillMult,
    petMult,
    dmgMoreMult,
    hpMoreMult,
    skillMoreMult,
    petMoreMult,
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
    extraSlashChance: Math.min(C.extraSlashChance, extraSlashChance),
    skillCdRefundChance: Math.min(C.skillCdRefundChance, skillCdRefundChance),
    hpToAtkRatio: Math.min(C.hpToAtkRatio, hpToAtkRatio),
    maxPetsBonus,
    maxSkillsBonus,
    petSpeedBoost: Math.min(C.petSpeedBoost, petSpeedBoost),
    pctHpDmg: Math.min(C.pctHpDmg, pctHpDmg),
    setEffectMult: Math.min(C.setEffectMult, setEffectMult),
    swordIntentPerStack: Math.min(C.swordIntentPerStack, swordIntentPerStack),
    bossDmgBonus: Math.min(C.bossDmgBonus, bossDmgBonus),
    bossExecutePct: Math.min(C.bossExecutePct, bossExecutePct),
    petCdHaste: Math.min(C.petCdHaste, petCdHaste),
    skillPetFollowupChance: Math.min(C.skillPetFollowupChance, skillPetFollowupChance),
    overhealShieldRatio: Math.min(C.overhealShieldRatio, overhealShieldRatio),
    shieldDmgBonus: Math.min(C.shieldDmgBonus, shieldDmgBonus),
    thornsReflectPct: Math.min(C.thornsReflectPct, thornsReflectPct),
    critLightningChance: Math.min(C.critLightningChance, critLightningChance),
    skillEchoChance: Math.min(C.skillEchoChance, skillEchoChance),
    bossDoubleLootChance: Math.min(C.bossDoubleLootChance, bossDoubleLootChance),
    chaosInfusionLevel: chaosLv,
    chaosInfusionMult: chaosMult,
  };

  if (list) {
    talentBonusesCache.set(list, { len: list.length, chaosLv, value: bonuses });
  }
  return bonuses;
}

/** 飞升轮回（兵解飞升）结算：门槛为历史最高层 50%（最低 50 层），采用「圆满轮回层段配额制」（方案 A）：
 * 每个历史层段提供 3 次满额轮回道果，不设反复衰减惩罚；配额用尽后需推进至新层段刷新额度，彻底消除低效刷点内耗 */
export const ASCENSION_MIN_FLOOR = 50;
export const ASCENSION_FLOOR_RATIO = 0.5;
export const ASCENSION_BRACKET_QUOTA = 3;

export function getAscensionBracketResetTarget(anchorFloor: number): number {
  const anchor = Math.max(0, Math.floor(anchorFloor));
  if (anchor <= 0) return ASCENSION_MIN_FLOOR;
  return anchor + Math.max(20, Math.round(anchor * 0.05));
}

function calcAscensionCountMult(ascensionCount: number): number {
  const cnt = Math.max(0, ascensionCount);
  return 1 + Math.min(0.4, cnt * 0.04) + (cnt > 10 ? Math.min(0.6, Math.log1p(cnt - 10) * 0.14) : 0);
}

function calcAscensionMultFor(bestFloor: number, ascensionCount: number): Decimal {
  const best = Math.max(0, bestFloor);
  const b1 = Math.min(best, 15000);
  const b2 = Math.max(0, best - 15000);
  return Decimal.pow(1.2, b1 / 100)
    .mul(Decimal.pow(1.07, b2 / 100))
    .mul(calcAscensionCountMult(ascensionCount));
}

export function calcAscensionMult(save: SaveData): Decimal {
  const best = Math.max(0, save.ascensionBestFloor ?? 0);
  const cnt = Math.max(0, save.ascensionCount ?? 0);
  return calcAscensionMultFor(best, cnt);
}

/** 单次飞升在 100% 深度下的基础轮回道果（圆满轮回有配额时享全额爆发） */
export function calcRunAscensionPoints(runFloor: number): number {
  if (runFloor < ASCENSION_MIN_FLOOR) return 0;
  return Math.max(8, Math.floor(Math.pow(runFloor / 10, 0.86) * 4.2));
}

/** 历史最高层累计破纪录首通道果基准（推高纪录为核心星图驱动，F10000 约占 24,735 点全树的 46.7%） */
export function calcTotalAscensionPointsForFloor(bestFloor: number): number {
  if (bestFloor < ASCENSION_MIN_FLOOR) return 0;
  return Math.floor(Math.pow(bestFloor / 10, 0.94) * 17.5);
}

export function calcAscensionPreview(save: SaveData): {
  canAscend: boolean;
  minFloorRequired: number;
  pointsGain: number;
  repeatPointsGain: number;
  recordPointsGain: number;
  depthPct: number;
  nextAscensionMult: Decimal;
  currentAscensionMult: Decimal;
  bracketUsed: number;
  bracketQuota: number;
  bracketRemaining: number;
  bracketResetTarget: number;
  willRefreshBracket: boolean;
  isQuotaExhausted: boolean;
} {
  const best = Math.max(0, Math.floor(save.ascensionBestFloor ?? 0));
  const minFloorRequired =
    best > 0
      ? Math.max(ASCENSION_MIN_FLOOR, Math.ceil(best * ASCENSION_FLOOR_RATIO))
      : ASCENSION_MIN_FLOOR;
  const runFloor = Math.max(1, Math.floor(save.maxFloor));
  const canAscend = runFloor >= minFloorRequired;
  const nextBest = Math.max(best, runFloor);

  const anchorFloor = Math.max(0, Math.floor(save.ascensionBracketFloor ?? best));
  const bracketResetTarget = getAscensionBracketResetTarget(anchorFloor);
  const bracketUsed = Math.max(0, Math.min(ASCENSION_BRACKET_QUOTA, Math.floor(save.ascensionBracketUsed ?? 0)));
  const willRefreshBracket = best <= 0 || runFloor >= bracketResetTarget;
  const bracketRemaining = Math.max(0, ASCENSION_BRACKET_QUOTA - bracketUsed);
  const isQuotaExhausted = !willRefreshBracket && bracketRemaining <= 0 && runFloor <= best;

  // 深潜凸曲线倍率：贴近 50% 门槛速刷仅得 ~20% 效率，推满 100% 历史最高层享 100% 满额，突破新高最高 170% 加成
  const rawDepthRatio = best > 0 ? runFloor / best : 1;
  const depthFactor =
    best <= 0
      ? 1
      : rawDepthRatio <= 1
        ? Math.pow(Math.max(0, rawDepthRatio), 2.3)
        : 1 + Math.min(0.5, rawDepthRatio - 1) * 1.4;
  const depthPct = Math.round(depthFactor * 100);

  let repeatPointsGain = 0;
  let recordPointsGain = 0;
  if (canAscend) {
    if (willRefreshBracket || bracketRemaining > 0 || runFloor > best) {
      repeatPointsGain = Math.max(4, Math.round(calcRunAscensionPoints(runFloor) * 0.45 * depthFactor));
    } else {
      repeatPointsGain = 0;
    }

    if (runFloor > best) {
      recordPointsGain = Math.max(
        0,
        calcTotalAscensionPointsForFloor(runFloor) - calcTotalAscensionPointsForFloor(best)
      );
    }
  }
  const pointsGain = canAscend ? repeatPointsGain + recordPointsGain : 0;

  const nextCnt = Math.max(0, save.ascensionCount ?? 0) + 1;
  const nextAscensionMult = calcAscensionMultFor(nextBest, nextCnt);
  return {
    canAscend,
    minFloorRequired,
    pointsGain,
    repeatPointsGain,
    recordPointsGain,
    depthPct,
    currentAscensionMult: calcAscensionMult(save),
    nextAscensionMult,
    bracketUsed,
    bracketQuota: ASCENSION_BRACKET_QUOTA,
    bracketRemaining,
    bracketResetTarget,
    willRefreshBracket,
    isQuotaExhausted,
  };
}
