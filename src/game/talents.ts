import { safePow, SAFE_STAT_CAP } from './mathSafe';
import type { SaveData } from './types';

export type TalentSectorId = 'origin' | 'sword' | 'pet' | 'body' | 'fortune' | 'thunder';
export type TalentNodeTier = 'origin' | 'minor' | 'notable' | 'keystone';

export interface TalentEffects {
  // 星图基础线性加法池（文案即实算，绝无暗中压扁）
  dmgMultAdd?: number;
  hpMultAdd?: number;
  resMultAdd?: number;
  skillMultAdd?: number;
  petMultAdd?: number;
  // 大基石专属真·独立乘法乘区（每颗独立相乘，点亮即体感质变）
  dmgMore?: number; // 如 0.18 => 独立总攻 ×1.18
  hpMore?: number; // 如 0.20 => 独立气血 ×1.20
  skillMore?: number; // 如 0.25 => 独立神通 ×1.25
  petMore?: number; // 如 0.25 => 独立灵兽 ×1.25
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
  // 既有核心机制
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
  // 新增 5 大星域深度战斗联动机制（纯正向无负面）
  swordIntentPerStack?: number; // 剑意叠层每层增伤（上限 10 层，满层触发爆发斩击）
  bossDmgBonus?: number; // 妖王/历练首领专属增伤
  bossExecutePct?: number; // 妖王斩杀血线（低于此比例触发额外斩杀真伤）
  petCdHaste?: number; // 灵兽每次攻击缩减全部神通冷却（秒）
  skillPetFollowupChance?: number; // 释放主动神通概率触发灵兽协同追加攻击
  overhealShieldRatio?: number; // 溢出回血/吸血转化为常驻护盾比例
  shieldDmgBonus?: number; // 持有护盾时全伤害增幅
  thornsReflectPct?: number; // 受击按自身最大气血比例反弹金刚反震伤害
  critLightningChance?: number; // 会心时概率引落连锁天雷追击
  skillEchoChance?: number; // 释放主动神通概率触发 65% 威力残影重鸣
  bossDoubleLootChance?: number; // 斩杀妖王概率触发天机双宝额外爆装与双倍灵草
}

export interface TalentNodeDef {
  id: string;
  num: number;
  name: string;
  sector: TalentSectorId;
  tier: TalentNodeTier;
  ringTier: number; // 0原点 / 1内环 / 2中环 / 3外环 / 4天冠太初
  cost: number; // 阶梯高权重消耗：小星 1~6、名宿 4~14、基石 10~40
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

interface SectorBlueprint {
  id: Exclude<TalentSectorId, 'origin'>;
  angleDeg: number;
  gate: NodeSpec;
  innerMinors: [NodeSpec, NodeSpec, NodeSpec, NodeSpec];
  innerNotable: NodeSpec;
  midKeystone: NodeSpec;
  leftCluster: { minors: [NodeSpec, NodeSpec]; notable: NodeSpec };
  rightCluster: { minors: [NodeSpec, NodeSpec]; notable: NodeSpec };
  outerKeystone: NodeSpec;
  apexMinors: [NodeSpec, NodeSpec];
  apexNotables: [NodeSpec, NodeSpec];
  apexKeystone: NodeSpec;
  primNotables: [NodeSpec, NodeSpec];
  primKeystone: NodeSpec;
}

const BLUEPRINTS: SectorBlueprint[] = [
  {
    id: 'sword',
    angleDeg: -90,
    gate: {
      name: '初悟剑心',
      desc: '星图攻击+8% · 攻速+5%',
      fx: { dmgMultAdd: 0.08, atkSpeed: 0.05 },
    },
    innerMinors: [
      { name: '锋芒初露', desc: '星图攻击+7% · 会心+2%', fx: { dmgMultAdd: 0.07, critChance: 0.02 } },
      { name: '疾风剑意', desc: '攻速+6% · 飞剑连击+3%', fx: { atkSpeed: 0.06, comboChance: 0.03 } },
      { name: '破风剑气', desc: '破甲+3.5% · 对妖王增伤+5%', fx: { penetration: 0.035, bossDmgBonus: 0.05 } },
      { name: '青莲剑骨', desc: '会伤+22% · 星图攻击+6%', fx: { critMult: 0.22, dmgMultAdd: 0.06 } },
    ],
    innerNotable: {
      name: '青莲剑尊',
      desc: '【名宿】星图攻击+16% · 会心+6% · 会伤+35% · 对妖王增伤+10%',
      fx: { dmgMultAdd: 0.16, critChance: 0.06, critMult: 0.35, bossDmgBonus: 0.1 },
    },
    midKeystone: {
      name: '剑影分光',
      desc: '【天道基石】独立总攻 ×1.10 · 普攻 35% 概率追加一道剑影 · 每次普攻/连击叠1层「剑意」(每层+2.5%伤，满10层剑意爆发)',
      fx: { dmgMore: 0.1, extraSlashChance: 0.35, swordIntentPerStack: 0.025 },
    },
    leftCluster: {
      minors: [
        { name: '连环剑势', desc: '飞剑连击+5% · 攻速+6%', fx: { comboChance: 0.05, atkSpeed: 0.06 } },
        { name: '断岳剑锋', desc: '破甲+5% · 星图攻击+9%', fx: { penetration: 0.05, dmgMultAdd: 0.09 } },
      ],
      notable: {
        name: '无双剑域',
        desc: '【名宿】攻速+14% · 连击+10% · 普攻追击剑影+15% · 星图攻击+15%',
        fx: { atkSpeed: 0.14, comboChance: 0.1, extraSlashChance: 0.15, dmgMultAdd: 0.15 },
      },
    },
    rightCluster: {
      minors: [
        { name: '绝影刺心', desc: '会心+4.5% · 对妖王增伤+7%', fx: { critChance: 0.045, bossDmgBonus: 0.07 } },
        { name: '剑破苍穹', desc: '会伤+32% · 星图攻击+9%', fx: { critMult: 0.32, dmgMultAdd: 0.09 } },
      ],
      notable: {
        name: '太初剑魂',
        desc: '【名宿】会心+8% · 会伤+55% · 对妖王增伤+14% · 剑意每层+1.5%伤',
        fx: { critChance: 0.08, critMult: 0.55, bossDmgBonus: 0.14, swordIntentPerStack: 0.015 },
      },
    },
    outerKeystone: {
      name: '诛仙剑意',
      desc: '【终极基石】主动神通槽 +1 · 独立总攻 ×1.12 · 斩神真伤+1.5%目标气血 · 妖王血量低于 14% 触发斩杀爆发',
      fx: { maxSkillsBonus: 1, dmgMore: 0.12, pctHpDmg: 0.015, bossExecutePct: 0.14, finalDmgPct: 0.12 },
    },
    apexMinors: [
      { name: '星河剑脉', desc: '星图攻击+12% · 破甲+6%', fx: { dmgMultAdd: 0.12, penetration: 0.06 } },
      { name: '斩仙剑势', desc: '会伤+38% · 对妖王增伤+9%', fx: { critMult: 0.38, bossDmgBonus: 0.09 } },
    ],
    apexNotables: [
      {
        name: '剑斩星河',
        desc: '【王冠名宿】星图攻击+22% · 连击+12% · 剑意每层+2%伤',
        fx: { dmgMultAdd: 0.22, comboChance: 0.12, swordIntentPerStack: 0.02 },
      },
      {
        name: '一剑破万法',
        desc: '【王冠名宿】会心+10% · 会伤+75% · 最终伤害+15%',
        fx: { critChance: 0.1, critMult: 0.75, finalDmgPct: 0.15 },
      },
    ],
    apexKeystone: {
      name: '万古剑祖',
      desc: '【至圣基石】独立总攻 ×1.14 · 斩神真伤+2.0% · 普攻追击剑影+20% · 妖王斩杀线+6% · 对妖王增伤+20%',
      fx: { dmgMore: 0.14, pctHpDmg: 0.02, extraSlashChance: 0.2, bossExecutePct: 0.06, bossDmgBonus: 0.2, atkSpeed: 0.2 },
    },
    primNotables: [
      {
        name: '剑道太玄',
        desc: '【太初名宿】星图攻击+26% · 破甲+12% · 最终伤害+18%',
        fx: { dmgMultAdd: 0.26, penetration: 0.12, finalDmgPct: 0.18 },
      },
      {
        name: '无极剑魄',
        desc: '【太初名宿】会伤+95% · 攻速+20% · 对妖王增伤+18%',
        fx: { critMult: 0.95, atkSpeed: 0.2, bossDmgBonus: 0.18 },
      },
    ],
    primKeystone: {
      name: '太初剑道主宰',
      desc: '【太初神格】独立总攻 ×1.16 · 斩神真伤+2.5% · 剑意每层+3%伤(满层爆发威力飙升) · 妖王斩杀线+6%',
      fx: { dmgMore: 0.16, pctHpDmg: 0.025, swordIntentPerStack: 0.03, bossExecutePct: 0.06, finalDmgPct: 0.25 },
    },
  },
  {
    id: 'pet',
    angleDeg: -18,
    gate: {
      name: '通灵御兽',
      desc: '星图灵兽+14% · 星图攻击+6%',
      fx: { petMultAdd: 0.14, dmgMultAdd: 0.06 },
    },
    innerMinors: [
      { name: '灵脉相连', desc: '星图灵兽+12% · 灵兽攻速+5%', fx: { petMultAdd: 0.12, petSpeedBoost: 0.05 } },
      { name: '兽魂共振', desc: '星图攻击+6% · 星图气血+8%', fx: { dmgMultAdd: 0.06, hpMultAdd: 0.08 } },
      { name: '疾行灵羽', desc: '灵兽出手减全神通冷却 0.2s · 攻速+4%', fx: { petCdHaste: 0.2, atkSpeed: 0.04 } },
      { name: '瑞兽护主', desc: '气运掉宝+8% · 星图灵兽+10%', fx: { dropLuck: 0.08, petMultAdd: 0.1 } },
    ],
    innerNotable: {
      name: '万兽灵契',
      desc: '【名宿】星图灵兽+28% · 灵兽出手减全神通冷却 0.35s · 星图攻血+12%',
      fx: { petMultAdd: 0.28, petCdHaste: 0.35, dmgMultAdd: 0.12, hpMultAdd: 0.12 },
    },
    midKeystone: {
      name: '百兽朝宗',
      desc: '【天道基石】灵兽出战位 +1 · 独立灵兽 ×1.12 · 释放主动神通有 30% 概率触发出战灵兽协同追加攻击',
      fx: { maxPetsBonus: 1, petMore: 0.12, skillPetFollowupChance: 0.3 },
    },
    leftCluster: {
      minors: [
        { name: '龙息炽炎', desc: '星图灵兽+16% · 破甲+4%', fx: { petMultAdd: 0.16, penetration: 0.04 } },
        { name: '狂兽战意', desc: '连击+4.5% · 灵兽攻速+6%', fx: { comboChance: 0.045, petSpeedBoost: 0.06 } },
      ],
      notable: {
        name: '真龙御令',
        desc: '【名宿】星图灵兽+36% · 破甲+10% · 灵兽出手减全神通冷却 0.45s',
        fx: { petMultAdd: 0.36, penetration: 0.1, petCdHaste: 0.45 },
      },
    },
    rightCluster: {
      minors: [
        { name: '仙鹤赐福', desc: '星图修石+12% · 气运掉宝+8%', fx: { resMultAdd: 0.12, dropLuck: 0.08 } },
        { name: '灵狐幻影', desc: '闪避+4% · 灵兽协战概率+10%', fx: { dodgeChance: 0.04, skillPetFollowupChance: 0.1 } },
      ],
      notable: {
        name: '四圣同辉',
        desc: '【名宿】星图攻血+16% · 星图灵兽+32% · 灵兽攻速+10%',
        fx: { dmgMultAdd: 0.16, hpMultAdd: 0.16, petMultAdd: 0.32, petSpeedBoost: 0.1 },
      },
    },
    outerKeystone: {
      name: '洪荒祖兽',
      desc: '【终极基石】灵兽出战位 +1 · 独立灵兽 ×1.14 · 释放神通触发灵兽协战+20% · 灵兽攻速+10%',
      fx: { maxPetsBonus: 1, petMore: 0.14, skillPetFollowupChance: 0.2, petSpeedBoost: 0.1 },
    },
    apexMinors: [
      { name: '妖圣血契', desc: '星图灵兽+20% · 吸血+3%', fx: { petMultAdd: 0.2, lifesteal: 0.03 } },
      { name: '万灵共振', desc: '灵兽攻速+8% · 灵兽减冷+0.25s', fx: { petSpeedBoost: 0.08, petCdHaste: 0.25 } },
    ],
    apexNotables: [
      {
        name: '祖龙血脉',
        desc: '【王冠名宿】星图灵兽+45% · 星图攻击+20% · 对妖王增伤+15%',
        fx: { petMultAdd: 0.45, dmgMultAdd: 0.2, bossDmgBonus: 0.15 },
      },
      {
        name: '万灵归心',
        desc: '【王冠名宿】灵兽协战概率+20% · 灵兽攻速+12% · 掉宝+28%',
        fx: { skillPetFollowupChance: 0.2, petSpeedBoost: 0.12, dropLuck: 0.28 },
      },
    ],
    apexKeystone: {
      name: '太古兽帝',
      desc: '【至圣基石】灵兽出战位 +1 · 独立灵兽 ×1.16 · 灵兽出手减全神通冷却+0.5s · 灵兽攻速+12%',
      fx: { maxPetsBonus: 1, petMore: 0.16, petCdHaste: 0.5, petSpeedBoost: 0.12 },
    },
    primNotables: [
      {
        name: '洪荒兽祖',
        desc: '【太初名宿】星图灵兽+55% · 星图攻血+24% · 吸血+6%',
        fx: { petMultAdd: 0.55, dmgMultAdd: 0.24, hpMultAdd: 0.24, lifesteal: 0.06 },
      },
      {
        name: '御灵通天',
        desc: '【太初名宿】灵兽协战概率+20% · 灵兽减冷+0.4s · 最终伤害+16%',
        fx: { skillPetFollowupChance: 0.2, petCdHaste: 0.4, finalDmgPct: 0.16 },
      },
    ],
    primKeystone: {
      name: '鸿蒙万兽圣皇',
      desc: '【太初神格】灵兽出战位 +1 · 独立灵兽 ×1.20 · 独立总攻 ×1.08 · 灵兽协战+15% · 灵兽攻速+10%',
      fx: { maxPetsBonus: 1, petMore: 0.2, dmgMore: 0.08, skillPetFollowupChance: 0.15, petSpeedBoost: 0.1 },
    },
  },
  {
    id: 'body',
    angleDeg: 54,
    gate: {
      name: '铜皮铁骨',
      desc: '星图气血+12% · 御伤减免+3%',
      fx: { hpMultAdd: 0.12, dmgReduce: 0.03 },
    },
    innerMinors: [
      { name: '气血如泉', desc: '星图气血+10% · 溢出回血转盾+15%', fx: { hpMultAdd: 0.1, overhealShieldRatio: 0.15 } },
      { name: '不动明王', desc: '御伤减免+3.5% · 闪避+2.5%', fx: { dmgReduce: 0.035, dodgeChance: 0.025 } },
      { name: '血气长虹', desc: '气血吸取+2.5% · 星图气血+8%', fx: { lifesteal: 0.025, hpMultAdd: 0.08 } },
      { name: '金刚伏魔', desc: '金刚反震+1.5%最大气血 · 星图攻击+7%', fx: { thornsReflectPct: 0.015, dmgMultAdd: 0.07 } },
    ],
    innerNotable: {
      name: '太古霸体',
      desc: '【名宿】星图气血+24% · 减伤+6% · 吸血+4% · 持盾时全伤害+12%',
      fx: { hpMultAdd: 0.24, dmgReduce: 0.06, lifesteal: 0.04, shieldDmgBonus: 0.12 },
    },
    midKeystone: {
      name: '不灭金身',
      desc: '【天道基石】独立气血 ×1.12 · 溢出吸血/回血 45% 化为常驻护盾 · 持盾时全伤害+18% · 1.5%最大气血转攻击',
      fx: { hpMore: 0.12, overhealShieldRatio: 0.45, shieldDmgBonus: 0.18, hpToAtkRatio: 0.015, dmgReduce: 0.06 },
    },
    leftCluster: {
      minors: [
        { name: '玄岳镇身', desc: '御伤减免+4.5% · 金刚反震+2%最大气血', fx: { dmgReduce: 0.045, thornsReflectPct: 0.02 } },
        { name: '化险为夷', desc: '闪避+4.5% · 星图气血+12%', fx: { dodgeChance: 0.045, hpMultAdd: 0.12 } },
      ],
      notable: {
        name: '万劫不坏',
        desc: '【名宿】星图气血+32% · 减伤+8% · 闪避+7% · 金刚反震+3%最大气血',
        fx: { hpMultAdd: 0.32, dmgReduce: 0.08, dodgeChance: 0.07, thornsReflectPct: 0.03 },
      },
    },
    rightCluster: {
      minors: [
        { name: '嗜血战意', desc: '气血吸取+3.5% · 溢出转盾+20%', fx: { lifesteal: 0.035, overhealShieldRatio: 0.2 } },
        { name: '以力破巧', desc: '持盾时全伤害+12% · 星图攻击+10%', fx: { shieldDmgBonus: 0.12, dmgMultAdd: 0.1 } },
      ],
      notable: {
        name: '修罗血躯',
        desc: '【名宿】吸血+6% · 星图攻血+22% · 持盾时全伤害+16%',
        fx: { lifesteal: 0.06, dmgMultAdd: 0.22, hpMultAdd: 0.22, shieldDmgBonus: 0.16 },
      },
    },
    outerKeystone: {
      name: '混沌道体',
      desc: '【终极基石】独立气血 ×1.14 · 额外 2% 气血转攻击 · 金刚反震+4%气血 · 减伤+12% · 闪避+8%',
      fx: { hpMore: 0.14, hpToAtkRatio: 0.02, thornsReflectPct: 0.04, dmgReduce: 0.12, dodgeChance: 0.08 },
    },
    apexMinors: [
      { name: '滴血重生', desc: '吸血+5% · 溢出转盾+20%', fx: { lifesteal: 0.05, overhealShieldRatio: 0.2 } },
      { name: '星辰锻体', desc: '星图气血+22% · 减伤+5%', fx: { hpMultAdd: 0.22, dmgReduce: 0.05 } },
    ],
    apexNotables: [
      {
        name: '金刚不灭',
        desc: '【王冠名宿】减伤+10% · 闪避+8% · 金刚反震+4%最大气血',
        fx: { dmgReduce: 0.1, dodgeChance: 0.08, thornsReflectPct: 0.04, hpMultAdd: 0.28 },
      },
      {
        name: '血盾镇岳',
        desc: '【王冠名宿】持盾时全伤害+22% · 溢出转盾+25% · 星图气血+30%',
        fx: { shieldDmgBonus: 0.22, overhealShieldRatio: 0.25, hpMultAdd: 0.3 },
      },
    ],
    apexKeystone: {
      name: '鸿蒙圣体',
      desc: '【至圣基石】独立气血 ×1.16 · 额外 2% 气血转攻击 · 减伤+14% · 持盾时全伤害+20%',
      fx: { hpMore: 0.16, hpToAtkRatio: 0.02, dmgReduce: 0.14, shieldDmgBonus: 0.2 },
    },
    primNotables: [
      {
        name: '太古神骨',
        desc: '【太初名宿】星图气血+42% · 减伤+10% · 金刚反震+5%最大气血',
        fx: { hpMultAdd: 0.42, dmgReduce: 0.1, thornsReflectPct: 0.05 },
      },
      {
        name: '血海不枯',
        desc: '【太初名宿】吸血+8% · 闪避+10% · 星图攻击+24%',
        fx: { lifesteal: 0.08, dodgeChance: 0.1, dmgMultAdd: 0.24 },
      },
    ],
    primKeystone: {
      name: '不灭混沌神躯',
      desc: '【太初神格】独立气血 ×1.20 · 独立总攻 ×1.08 · 额外 2.5% 气血转攻击 · 减伤+18% · 闪避+12%',
      fx: { hpMore: 0.2, dmgMore: 0.08, hpToAtkRatio: 0.025, dmgReduce: 0.18, dodgeChance: 0.12 },
    },
  },
  {
    id: 'fortune',
    angleDeg: 126,
    gate: {
      name: '天机初开',
      desc: '星图修石+12% · 掉宝气运+8%',
      fx: { resMultAdd: 0.12, dropLuck: 0.08 },
    },
    innerMinors: [
      { name: '聚气纳灵', desc: '星图修石+12% · 星图攻击+5%', fx: { resMultAdd: 0.12, dmgMultAdd: 0.05 } },
      { name: '点石成金', desc: '星图修石+10% · 掉宝气运+7%', fx: { resMultAdd: 0.1, dropLuck: 0.07 } },
      { name: '闭关悟道', desc: '离线收益倍率+20% · 离线时长+4小时', fx: { offlineMultAdd: 0.2, extraOfflineHours: 4 } },
      { name: '福缘深厚', desc: '掉宝气运+12% · 妖王双宝概率+8%', fx: { dropLuck: 0.12, bossDoubleLootChance: 0.08 } },
    ],
    innerNotable: {
      name: '天道酬勤',
      desc: '【名宿】星图修石+28% · 掉宝气运+20% · 套装共鸣增幅+12% · 离线+25%',
      fx: { resMultAdd: 0.28, dropLuck: 0.2, setEffectMult: 0.12, offlineMultAdd: 0.25 },
    },
    midKeystone: {
      name: '时光道果',
      desc: '【天道基石】套装共鸣增幅+25% · 斩杀妖王 30% 概率触发「天机双宝」(多爆1件法宝+双倍灵草) · 离线收益+100% · 离线+24时',
      fx: { setEffectMult: 0.25, bossDoubleLootChance: 0.3, offlineMultAdd: 1.0, extraOfflineHours: 24, resMultAdd: 0.35 },
    },
    leftCluster: {
      minors: [
        { name: '宝光冲霄', desc: '掉宝气运+16% · 妖王双宝+10%', fx: { dropLuck: 0.16, bossDoubleLootChance: 0.1 } },
        { name: '仙器共鸣', desc: '套装共鸣增幅+10% · 星图攻击+10%', fx: { setEffectMult: 0.1, dmgMultAdd: 0.1 } },
      ],
      notable: {
        name: '万宝朝宗',
        desc: '【名宿】掉宝气运+36% · 套装共鸣增幅+18% · 星图攻击+18%',
        fx: { dropLuck: 0.36, setEffectMult: 0.18, dmgMultAdd: 0.18 },
      },
    },
    rightCluster: {
      minors: [
        { name: '灵脉涌泉', desc: '星图修石+18% · 离线+25%', fx: { resMultAdd: 0.18, offlineMultAdd: 0.25 } },
        { name: '大梦千年', desc: '离线收益+35% · 离线时长+12小时', fx: { offlineMultAdd: 0.35, extraOfflineHours: 12 } },
      ],
      notable: {
        name: '道韵长存',
        desc: '【名宿】星图修石+42% · 离线收益+55% · 离线+12时 · 星图气血+18%',
        fx: { resMultAdd: 0.42, offlineMultAdd: 0.55, extraOfflineHours: 12, hpMultAdd: 0.18 },
      },
    },
    outerKeystone: {
      name: '气运之子',
      desc: '【终极基石】套装共鸣增幅+35% · 妖王双宝概率+25% · 掉宝+60% · 星图修石+60%',
      fx: { setEffectMult: 0.35, bossDoubleLootChance: 0.25, dropLuck: 0.6, resMultAdd: 0.6 },
    },
    apexMinors: [
      { name: '紫气东来', desc: '星图修石+28% · 离线收益+35%', fx: { resMultAdd: 0.28, offlineMultAdd: 0.35 } },
      { name: '天材地宝', desc: '掉宝气运+32% · 妖王双宝+12%', fx: { dropLuck: 0.32, bossDoubleLootChance: 0.12 } },
    ],
    apexNotables: [
      {
        name: '道运加身',
        desc: '【王冠名宿】星图攻血+24% · 套装共鸣增幅+22% · 最终伤害+14%',
        fx: { dmgMultAdd: 0.24, hpMultAdd: 0.24, setEffectMult: 0.22, finalDmgPct: 0.14 },
      },
      {
        name: '福缘通天',
        desc: '【王冠名宿】掉宝气运+55% · 星图修石+50% · 离线+60%',
        fx: { dropLuck: 0.55, resMultAdd: 0.5, offlineMultAdd: 0.6 },
      },
    ],
    apexKeystone: {
      name: '大道鸿运',
      desc: '【至圣基石】套装共鸣增幅+40% · 妖王双宝+20% · 离线收益+100% · 掉宝+70% · 星图攻血+28%',
      fx: { setEffectMult: 0.4, bossDoubleLootChance: 0.2, offlineMultAdd: 1.0, dropLuck: 0.7, dmgMultAdd: 0.28, hpMultAdd: 0.28 },
    },
    primNotables: [
      {
        name: '万法归源',
        desc: '【太初名宿】星图攻血+30% · 套装共鸣增幅+25% · 最终伤害+18%',
        fx: { dmgMultAdd: 0.3, hpMultAdd: 0.3, setEffectMult: 0.25, finalDmgPct: 0.18 },
      },
      {
        name: '乾坤宝藏',
        desc: '【太初名宿】掉宝+75% · 星图修石+75% · 离线时长+24时',
        fx: { dropLuck: 0.75, resMultAdd: 0.75, extraOfflineHours: 24 },
      },
    ],
    primKeystone: {
      name: '太初气运天尊',
      desc: '【太初神格】独立总攻 ×1.08 · 独立气血 ×1.08 · 套装共鸣增幅+50%(含2/4件全词条) · 妖王双宝+25% · 离线+150%',
      fx: { dmgMore: 0.08, hpMore: 0.08, setEffectMult: 0.5, bossDoubleLootChance: 0.25, offlineMultAdd: 1.5, extraOfflineHours: 24, dropLuck: 0.8 },
    },
  },
  {
    id: 'thunder',
    angleDeg: 198,
    gate: {
      name: '引雷入体',
      desc: '星图神通+14% · 冷却缩减-3%',
      fx: { skillMultAdd: 0.14, cdReduce: 0.03 },
    },
    innerMinors: [
      { name: '雷光乍现', desc: '星图神通+12% · 会心引雷+10%', fx: { skillMultAdd: 0.12, critLightningChance: 0.1 } },
      { name: '御雷破甲', desc: '破甲+4.5% · 星图神通+10%', fx: { penetration: 0.045, skillMultAdd: 0.1 } },
      { name: '迅雷疾电', desc: '冷却缩减-4% · 攻速+4%', fx: { cdReduce: 0.04, atkSpeed: 0.04 } },
      { name: '紫霄雷纹', desc: '会心+3% · 会伤+24%', fx: { critChance: 0.03, critMult: 0.24 } },
    ],
    innerNotable: {
      name: '九霄雷尊',
      desc: '【名宿】星图神通+30% · 冷却-6% · 会心引雷+15% · 破甲+8%',
      fx: { skillMultAdd: 0.3, cdReduce: 0.06, critLightningChance: 0.15, penetration: 0.08 },
    },
    midKeystone: {
      name: '雷霆余韵',
      desc: '【天道基石】主动神通槽 +1 · 独立神通 ×1.12 · 释放神通 25% 返还45%冷却 · 会心 25% 引落连锁天雷轰击2敌',
      fx: { maxSkillsBonus: 1, skillMore: 0.12, skillCdRefundChance: 0.25, critLightningChance: 0.25 },
    },
    leftCluster: {
      minors: [
        { name: '连环雷暴', desc: '冷却缩减-4.5% · 神通重鸣+8%', fx: { cdReduce: 0.045, skillEchoChance: 0.08 } },
        { name: '天雷淬灵', desc: '星图神通+18% · 星图攻击+8%', fx: { skillMultAdd: 0.18, dmgMultAdd: 0.08 } },
      ],
      notable: {
        name: '无尽雷海',
        desc: '【名宿】星图神通+40% · 冷却-8% · 神通重鸣连发+12%',
        fx: { skillMultAdd: 0.4, cdReduce: 0.08, skillEchoChance: 0.12 },
      },
    },
    rightCluster: {
      minors: [
        { name: '神霄灭世', desc: '破甲+6% · 会心引雷+12%', fx: { penetration: 0.06, critLightningChance: 0.12 } },
        { name: '天劫贯日', desc: '会伤+36% · 对妖王增伤+9%', fx: { critMult: 0.36, bossDmgBonus: 0.09 } },
      ],
      notable: {
        name: '太清神雷',
        desc: '【名宿】破甲+12% · 会心+8% · 会伤+58% · 会心引雷+15%',
        fx: { penetration: 0.12, critChance: 0.08, critMult: 0.58, critLightningChance: 0.15 },
      },
    },
    outerKeystone: {
      name: '天劫降世',
      desc: '【终极基石】独立神通 ×1.14 · 释放神通 20% 触发「神通重鸣」(追加65%威力连发) · 斩神+1.5% · 返冷+15%',
      fx: { skillMore: 0.14, skillEchoChance: 0.2, pctHpDmg: 0.015, skillCdRefundChance: 0.15 },
    },
    apexMinors: [
      { name: '紫霄雷域', desc: '星图神通+24% · 破甲+8%', fx: { skillMultAdd: 0.24, penetration: 0.08 } },
      { name: '雷劫无尽', desc: '冷却-6% · 神通重鸣+10%', fx: { cdReduce: 0.06, skillEchoChance: 0.1 } },
    ],
    apexNotables: [
      {
        name: '雷海滔天',
        desc: '【王冠名宿】星图神通+50% · 会心引雷+18% · 冷却-8%',
        fx: { skillMultAdd: 0.5, critLightningChance: 0.18, cdReduce: 0.08 },
      },
      {
        name: '神霄道法',
        desc: '【王冠名宿】破甲+14% · 最终伤害+16% · 星图攻击+20%',
        fx: { penetration: 0.14, finalDmgPct: 0.16, dmgMultAdd: 0.2 },
      },
    ],
    apexKeystone: {
      name: '混沌天雷',
      desc: '【至圣基石】主动神通槽 +1 · 独立神通 ×1.16 · 斩神+2.0% · 返冷+18% · 神通重鸣+12%',
      fx: { maxSkillsBonus: 1, skillMore: 0.16, pctHpDmg: 0.02, skillCdRefundChance: 0.18, skillEchoChance: 0.12 },
    },
    primNotables: [
      {
        name: '太初雷霆',
        desc: '【太初名宿】星图神通+60% · 会心引雷+15% · 会伤+80%',
        fx: { skillMultAdd: 0.6, critLightningChance: 0.15, critMult: 0.8 },
      },
      {
        name: '九霄神韵',
        desc: '【太初名宿】冷却-10% · 神通重鸣+12% · 最终伤害+18%',
        fx: { cdReduce: 0.1, skillEchoChance: 0.12, finalDmgPct: 0.18 },
      },
    ],
    primKeystone: {
      name: '九霄天劫道主',
      desc: '【太初神格】主动神通槽 +1 · 独立神通 ×1.20 · 独立总攻 ×1.08 · 斩神+2.5% · 返冷+18% · 重鸣连发+15%',
      fx: { maxSkillsBonus: 1, skillMore: 0.2, dmgMore: 0.08, pctHpDmg: 0.025, skillCdRefundChance: 0.18, skillEchoChance: 0.15 },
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

/** 4 环清晰阶梯消耗：内环轻快上手、中环/外环/太初大基石极具含金量，点亮即质变 */
function calcNodeRingAndCost(
  x: number,
  y: number,
  tier: TalentNodeTier,
  id: string
): { ringTier: number; cost: number } {
  if (tier === 'origin') return { ringTier: 0, cost: 0 };
  const r = Math.hypot(x, y);
  if (r <= 290) {
    return { ringTier: 1, cost: tier === 'notable' ? 4 : 1 };
  }
  if (r <= 565) {
    return {
      ringTier: 2,
      cost: tier === 'keystone' ? 10 : tier === 'notable' ? 6 : 2,
    };
  }
  if (r <= 835) {
    return {
      ringTier: 3,
      cost: tier === 'keystone' ? 18 : tier === 'notable' ? 10 : 4,
    };
  }
  const isPrim = id.startsWith('prim_');
  return {
    ringTier: 4,
    cost: tier === 'keystone' ? (isPrim ? 40 : 26) : tier === 'notable' ? 14 : 6,
  };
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
    const { ringTier, cost } = calcNodeRingAndCost(x, y, tier, id);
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
    '道果星图原点：星图攻击+12% · 星图气血+12% · 星图修石+10%',
    { dmgMultAdd: 0.12, hpMultAdd: 0.12, resMultAdd: 0.1 }
  );

  const gateIds: string[] = [];
  const midKeyIds: string[] = [];
  const leftOutAnchors: string[] = [];
  const rightOutAnchors: string[] = [];
  const outKeyIds: string[] = [];
  const bridgeOutIds: string[] = [];
  const apexKeyIds: string[] = [];
  const primKeyIds: string[] = [];

  for (const bp of BLUEPRINTS) {
    const a = bp.angleDeg;

    // Ring 1: 门户 + 4 小星 + 1 金色名宿
    const pGate = polar(125, a);
    const gateId = addNode(`${bp.id}_gate`, bp.gate.name, bp.id, 'minor', pGate.x, pGate.y, bp.gate.desc, bp.gate.fx);
    gateIds.push(gateId);
    link('origin', gateId);

    const pM0 = polar(205, a - 14);
    const pM1 = polar(205, a + 14);
    const pM2 = polar(272, a - 17);
    const pM3 = polar(272, a + 17);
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

    // Ring 2: 中环招牌天道基石 + 左右精简双翼（各 2 小星 + 1 金色名宿）
    const pMidKey = polar(365, a);
    const midKeyId = addNode(`${bp.id}_midkey`, bp.midKeystone.name, bp.id, 'keystone', pMidKey.x, pMidKey.y, bp.midKeystone.desc, bp.midKeystone.fx);
    midKeyIds.push(midKeyId);
    link(m2, midKeyId);
    link(m3, midKeyId);
    link(notId, midKeyId);

    const pL0 = polar(452, a - 15);
    const pL1 = polar(520, a - 22);
    const pLNot = polar(515, a - 11);
    const l0 = addNode(`${bp.id}_l0`, bp.leftCluster.minors[0].name, bp.id, 'minor', pL0.x, pL0.y, bp.leftCluster.minors[0].desc, bp.leftCluster.minors[0].fx);
    const l1 = addNode(`${bp.id}_l1`, bp.leftCluster.minors[1].name, bp.id, 'minor', pL1.x, pL1.y, bp.leftCluster.minors[1].desc, bp.leftCluster.minors[1].fx);
    const lNot = addNode(`${bp.id}_lnot`, bp.leftCluster.notable.name, bp.id, 'notable', pLNot.x, pLNot.y, bp.leftCluster.notable.desc, bp.leftCluster.notable.fx);
    leftOutAnchors.push(l1);
    link(midKeyId, l0);
    link(l0, l1);
    link(l0, lNot);
    link(l1, lNot);

    const pR0 = polar(452, a + 15);
    const pR1 = polar(520, a + 22);
    const pRNot = polar(515, a + 11);
    const r0 = addNode(`${bp.id}_r0`, bp.rightCluster.minors[0].name, bp.id, 'minor', pR0.x, pR0.y, bp.rightCluster.minors[0].desc, bp.rightCluster.minors[0].fx);
    const r1 = addNode(`${bp.id}_r1`, bp.rightCluster.minors[1].name, bp.id, 'minor', pR1.x, pR1.y, bp.rightCluster.minors[1].desc, bp.rightCluster.minors[1].fx);
    const rNot = addNode(`${bp.id}_rnot`, bp.rightCluster.notable.name, bp.id, 'notable', pRNot.x, pRNot.y, bp.rightCluster.notable.desc, bp.rightCluster.notable.fx);
    rightOutAnchors.push(r1);
    link(midKeyId, r0);
    link(r0, r1);
    link(r0, rNot);
    link(r1, rNot);

    // Ring 3: 外环终极基石
    const pOutKey = polar(635, a);
    const outKeyId = addNode(`${bp.id}_outkey`, bp.outerKeystone.name, bp.id, 'keystone', pOutKey.x, pOutKey.y, bp.outerKeystone.desc, bp.outerKeystone.fx);
    outKeyIds.push(outKeyId);
    link(lNot, outKeyId);
    link(rNot, outKeyId);

    // Ring 4A: 天冠至圣王冠（2 小星 + 2 王冠名宿 + 1 至圣基石）
    const pAm0 = polar(745, a - 12);
    const pAm1 = polar(745, a + 12);
    const pAn0 = polar(845, a - 15);
    const pAn1 = polar(845, a + 15);
    const pApexKey = polar(885, a);

    const am0 = addNode(`apex_${bp.id}_m0`, bp.apexMinors[0].name, bp.id, 'minor', pAm0.x, pAm0.y, bp.apexMinors[0].desc, bp.apexMinors[0].fx);
    const am1 = addNode(`apex_${bp.id}_m1`, bp.apexMinors[1].name, bp.id, 'minor', pAm1.x, pAm1.y, bp.apexMinors[1].desc, bp.apexMinors[1].fx);
    const an0 = addNode(`apex_${bp.id}_n0`, bp.apexNotables[0].name, bp.id, 'notable', pAn0.x, pAn0.y, bp.apexNotables[0].desc, bp.apexNotables[0].fx);
    const an1 = addNode(`apex_${bp.id}_n1`, bp.apexNotables[1].name, bp.id, 'notable', pAn1.x, pAn1.y, bp.apexNotables[1].desc, bp.apexNotables[1].fx);
    const apexKey = addNode(`apex_${bp.id}_key`, bp.apexKeystone.name, bp.id, 'keystone', pApexKey.x, pApexKey.y, bp.apexKeystone.desc, bp.apexKeystone.fx);
    apexKeyIds.push(apexKey);

    link(outKeyId, am0);
    link(outKeyId, am1);
    link(am0, an0);
    link(am1, an1);
    link(am0, apexKey);
    link(am1, apexKey);
    link(an0, apexKey);
    link(an1, apexKey);

    // Ring 4B: 太初神坛（2 太初名宿 + 1 太初神格基石）
    const pPn0 = polar(995, a - 11);
    const pPn1 = polar(995, a + 11);
    const pPrimKey = polar(1075, a);

    const pn0 = addNode(`prim_${bp.id}_n0`, bp.primNotables[0].name, bp.id, 'notable', pPn0.x, pPn0.y, bp.primNotables[0].desc, bp.primNotables[0].fx);
    const pn1 = addNode(`prim_${bp.id}_n1`, bp.primNotables[1].name, bp.id, 'notable', pPn1.x, pPn1.y, bp.primNotables[1].desc, bp.primNotables[1].fx);
    const primKey = addNode(`prim_${bp.id}_key`, bp.primKeystone.name, bp.id, 'keystone', pPrimKey.x, pPrimKey.y, bp.primKeystone.desc, bp.primKeystone.fx);
    primKeyIds.push(primKey);

    link(apexKey, pn0);
    link(apexKey, pn1);
    link(an0, pn0);
    link(an1, pn1);
    link(pn0, primKey);
    link(pn1, primKey);
  }

  // 五大星域跨界星桥 + 5 组高含金量跨界双修星轮（无灌水小点，每颗双修基石皆具独特协同）
  const dualSpecs: Array<{
    name: string;
    desc: string;
    fx: TalentEffects;
    notA: NodeSpec;
    notB: NodeSpec;
  }> = [
    {
      name: '剑兽合鸣',
      desc: '【双修基石】独立总攻 ×1.08 · 独立灵兽 ×1.12 · 普攻追击剑影+15% · 释放神通触发灵兽协战+15%',
      fx: { dmgMore: 0.08, petMore: 0.12, extraSlashChance: 0.15, skillPetFollowupChance: 0.15 },
      notA: { name: '御剑伴灵', desc: '【名宿】星图攻击+16% · 灵兽攻速+8% · 灵兽减冷+0.25s', fx: { dmgMultAdd: 0.16, petSpeedBoost: 0.08, petCdHaste: 0.25 } },
      notB: { name: '灵兽剑阵', desc: '【名宿】星图灵兽+28% · 会心+6% · 对妖王增伤+10%', fx: { petMultAdd: 0.28, critChance: 0.06, bossDmgBonus: 0.1 } },
    },
    {
      name: '兽血同源',
      desc: '【双修基石】独立气血 ×1.10 · 独立灵兽 ×1.12 · 吸血+8% · 溢出回血转盾+25%',
      fx: { hpMore: 0.1, petMore: 0.12, lifesteal: 0.08, overhealShieldRatio: 0.25 },
      notA: { name: '洪荒兽体', desc: '【名宿】星图气血+22% · 减伤+6% · 金刚反震+2.5%', fx: { hpMultAdd: 0.22, dmgReduce: 0.06, thornsReflectPct: 0.025 } },
      notB: { name: '血契通神', desc: '【名宿】星图灵兽+28% · 吸血+5% · 持盾全伤+12%', fx: { petMultAdd: 0.28, lifesteal: 0.05, shieldDmgBonus: 0.12 } },
    },
    {
      name: '财体双修',
      desc: '【双修基石】独立气血 ×1.10 · 套装共鸣增幅+25% · 持盾全伤+18% · 妖王双宝+15%',
      fx: { hpMore: 0.1, setEffectMult: 0.25, shieldDmgBonus: 0.18, bossDoubleLootChance: 0.15, resMultAdd: 0.35 },
      notA: { name: '金身纳财', desc: '【名宿】星图修石+26% · 星图气血+20% · 减伤+5%', fx: { resMultAdd: 0.26, hpMultAdd: 0.2, dmgReduce: 0.05 } },
      notB: { name: '福泽道躯', desc: '【名宿】掉宝气运+28% · 气血+20% · 离线+30%', fx: { dropLuck: 0.28, hpMultAdd: 0.2, offlineMultAdd: 0.3 } },
    },
    {
      name: '天雷招财',
      desc: '【双修基石】独立神通 ×1.12 · 套装共鸣增幅+22% · 会心引雷+18% · 掉宝气运+45%',
      fx: { skillMore: 0.12, setEffectMult: 0.22, critLightningChance: 0.18, dropLuck: 0.45, resMultAdd: 0.35 },
      notA: { name: '紫电聚宝', desc: '【名宿】掉宝+26% · 星图神通+28% · 妖王双宝+10%', fx: { dropLuck: 0.26, skillMultAdd: 0.28, bossDoubleLootChance: 0.1 } },
      notB: { name: '雷劫悟道', desc: '【名宿】星图修石+28% · 冷却-6% · 神通重鸣+10%', fx: { resMultAdd: 0.28, cdReduce: 0.06, skillEchoChance: 0.1 } },
    },
    {
      name: '雷剑无双',
      desc: '【双修基石】独立总攻 ×1.09 · 独立神通 ×1.12 · 会心引雷+20% · 剑意每层+2%伤',
      fx: { dmgMore: 0.09, skillMore: 0.12, critLightningChance: 0.2, swordIntentPerStack: 0.02, critChance: 0.08 },
      notA: { name: '剑引九霄', desc: '【名宿】星图攻击+18% · 破甲+9% · 冷却-5%', fx: { dmgMultAdd: 0.18, penetration: 0.09, cdReduce: 0.05 } },
      notB: { name: '雷刃齐鸣', desc: '【名宿】星图神通+30% · 会伤+48% · 攻速+10%', fx: { skillMultAdd: 0.3, critMult: 0.48, atkSpeed: 0.1 } },
    },
  ];

  for (let i = 0; i < 5; i += 1) {
    const next = (i + 1) % 5;
    const secA = BLUEPRINTS[i].id;
    const secB = BLUEPRINTS[next].id;
    const midAngle = BLUEPRINTS[i].angleDeg + 36;
    const ds = dualSpecs[i];

    // 内环五边形互通
    link(gateIds[i], gateIds[next]);

    // 中环跨星域星桥
    const pMidBridge = polar(355, midAngle);
    const midBridge = addNode(
      `bridge_mid_${i}`,
      `星桥·${SECTOR_META[secA].name.slice(0, 2)}${SECTOR_META[secB].name.slice(0, 2)}`,
      secA,
      'minor',
      pMidBridge.x,
      pMidBridge.y,
      '跨星域通途：星图攻血+8% · 星图修石+8%',
      { dmgMultAdd: 0.08, hpMultAdd: 0.08, resMultAdd: 0.08 }
    );
    link(midKeyIds[i], midBridge);
    link(midBridge, midKeyIds[next]);

    // 外环星枢桥
    const pOutBridge = polar(545, midAngle);
    const outBridge = addNode(
      `bridge_out_${i}`,
      `太虚星枢·${i + 1}`,
      secB,
      'notable',
      pOutBridge.x,
      pOutBridge.y,
      '【星枢名宿】星图攻血+14% · 会伤+28% · 破甲+5%',
      { dmgMultAdd: 0.14, hpMultAdd: 0.14, critMult: 0.28, penetration: 0.05 }
    );
    bridgeOutIds.push(outBridge);
    link(rightOutAnchors[i], outBridge);
    link(outBridge, leftOutAnchors[next]);

    // 精简双修星轮（2 双修名宿 + 1 双修大基石，直接衔接两侧外环与至圣王冠）
    const pNotA = polar(695, midAngle - 9);
    const pNotB = polar(695, midAngle + 9);
    const pDualKey = polar(795, midAngle);
    const dNotA = addNode(`dual_${i}_na`, ds.notA.name, secA, 'notable', pNotA.x, pNotA.y, ds.notA.desc, ds.notA.fx);
    const dNotB = addNode(`dual_${i}_nb`, ds.notB.name, secB, 'notable', pNotB.x, pNotB.y, ds.notB.desc, ds.notB.fx);
    const dKey = addNode(`dual_${i}_key`, ds.name, secA, 'keystone', pDualKey.x, pDualKey.y, ds.desc, ds.fx);

    link(outBridge, dNotA);
    link(outBridge, dNotB);
    link(outKeyIds[i], dNotA);
    link(outKeyIds[next], dNotB);
    link(dNotA, dKey);
    link(dNotB, dKey);

    // 外环天冠星枢：将双修大基石与相邻两座至圣王冠及太初神坛相连，形成流放之路式立体星网
    const pCrownBridge = polar(975, midAngle);
    const crownBridge = addNode(
      `crown_bridge_${i}`,
      `天穹合道·${i + 1}`,
      secB,
      'notable',
      pCrownBridge.x,
      pCrownBridge.y,
      '【天穹名宿】星图攻血+24% · 最终伤害+14% · 掉宝+25%',
      { dmgMultAdd: 0.24, hpMultAdd: 0.24, finalDmgPct: 0.14, dropLuck: 0.25 }
    );
    link(dKey, crownBridge);
    link(apexKeyIds[i], crownBridge);
    link(apexKeyIds[next], crownBridge);
    link(crownBridge, primKeyIds[i]);
    link(crownBridge, primKeyIds[next]);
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

/** 无尽星图巅峰【混沌道果】：消化 F2500+ 溢出道果，每级提供温和独立攻血倍率，洗点全额返还 */
export function getChaosInfusionCost(currentLevel: number): number {
  const n = Math.max(0, Math.floor(currentLevel));
  return Math.round(15 + n * 4 + Math.pow(n, 1.15) * 1.2);
}

export function getChaosInfusionTotalSpent(level: number): number {
  const n = Math.max(0, Math.floor(level));
  let sum = 0;
  for (let i = 0; i < n; i += 1) {
    sum += getChaosInfusionCost(i);
  }
  return sum;
}

export function calcChaosInfusionMult(level: number): number {
  const n = Math.max(0, Math.floor(level));
  if (n <= 0) return 1;
  return Math.min(1e30, (1 + n * 0.1) * safePow(1.01, n, 1e30));
}

export function planChaosInfusion(
  availPoints: number,
  currentLevel: number,
  maxSteps = 10000
): { levels: number; cost: number; nextCost: number } {
  let lv = Math.max(0, Math.floor(currentLevel));
  let avail = Math.max(0, Math.floor(availPoints));
  let levels = 0;
  let cost = 0;
  while (levels < maxSteps) {
    const c = getChaosInfusionCost(lv);
    if (c > avail) break;
    avail -= c;
    cost += c;
    lv += 1;
    levels += 1;
  }
  return { levels, cost, nextCost: getChaosInfusionCost(lv) };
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

export interface AggregatedTalentBonus {
  dmgMult: number;
  hpMult: number;
  resMult: number;
  skillMult: number;
  petMult: number;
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
  // 新增 5 大星域深度战斗联动机制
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
  chaosInfusionMult: number;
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

  // 基础星图节点 1:1 实算加法池 × 大基石真独立乘法乘区 × 无尽混沌道果乘区
  const chaosMult = calcChaosInfusionMult(chaosLv);
  const dmgMult = Math.min(SAFE_STAT_CAP, (1 + dmgAdd) * dmgMoreMult * chaosMult);
  const hpMult = Math.min(SAFE_STAT_CAP, (1 + hpAdd) * hpMoreMult * chaosMult);
  const resMult = 1 + resAdd;
  const skillMult = Math.min(SAFE_STAT_CAP, (1 + skillAdd) * skillMoreMult);
  const petMult = Math.min(SAFE_STAT_CAP, (1 + petAdd) * petMoreMult);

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
    extraSlashChance: Math.min(0.85, extraSlashChance),
    skillCdRefundChance: Math.min(0.65, skillCdRefundChance),
    hpToAtkRatio,
    maxPetsBonus,
    maxSkillsBonus,
    petSpeedBoost: Math.min(0.55, petSpeedBoost),
    pctHpDmg: Math.min(0.14, pctHpDmg),
    setEffectMult: Math.min(2.2, setEffectMult),
    swordIntentPerStack: Math.min(0.12, swordIntentPerStack),
    bossDmgBonus: Math.min(1.2, bossDmgBonus),
    bossExecutePct: Math.min(0.28, bossExecutePct),
    petCdHaste: Math.min(2.2, petCdHaste),
    skillPetFollowupChance: Math.min(0.85, skillPetFollowupChance),
    overhealShieldRatio: Math.min(1.0, overhealShieldRatio),
    shieldDmgBonus: Math.min(1.0, shieldDmgBonus),
    thornsReflectPct: Math.min(0.2, thornsReflectPct),
    critLightningChance: Math.min(0.85, critLightningChance),
    skillEchoChance: Math.min(0.65, skillEchoChance),
    bossDoubleLootChance: Math.min(0.85, bossDoubleLootChance),
    chaosInfusionLevel: chaosLv,
    chaosInfusionMult: chaosMult,
  };

  if (list) {
    talentBonusesCache.set(list, { len: list.length, chaosLv, value: bonuses });
  }
  return bonuses;
}

/** 飞升轮回（兵解飞升）结算：严格按历史最高层数单调计算道果总点与飞升倍率，杜绝刷次数漏洞 */
export const ASCENSION_MIN_FLOOR = 50;

export function calcAscensionMult(save: SaveData): number {
  const best = Math.max(0, save.ascensionBestFloor ?? 0);
  const cnt = Math.max(0, save.ascensionCount ?? 0);
  return Math.min(1e120, safePow(1.2, best / 100, 1e120) * (1 + Math.min(0.4, cnt * 0.04)));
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
    safePow(1.2, nextBest / 100, 1e120) * (1 + Math.min(0.4, ((save.ascensionCount ?? 0) + 1) * 0.04))
  );
  return {
    canAscend,
    minFloorRequired,
    pointsGain,
    currentAscensionMult: calcAscensionMult(save),
    nextAscensionMult,
  };
}
