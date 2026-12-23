import { ELEMENT_ROOT_ORDER, GEAR_SET_ORDER, GEAR_SETS, levelScale, SLOT_ORDER, SLOTS } from './data';
import type {
  ActiveSetStatus,
  ComputedStats,
  EquipSlot,
  EquipmentItem,
  GearSetId,
  SaveData,
  StatKey,
  StatModifier,
} from './types';

function createZeroRecord(): Record<StatKey, number> {
  return {
    maxHp: 0,
    atk: 0,
    def: 0,
    critChance: 0,
    critMult: 0,
    atkSpeed: 0,
    lifesteal: 0,
    penetration: 0,
    comboChance: 0,
    dodgeChance: 0,
    dmgReduce: 0,
    qiGainPct: 0,
    stoneGainPct: 0,
    dropLuck: 0,
    skillPowerPct: 0,
    petPowerPct: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function canEquipItem(save: SaveData, item: EquipmentItem): boolean {
  return save.playerLevel >= item.itemLevel;
}

export function computePlayerStats(
  save: SaveData,
  overrideSlot?: { slot: EquipSlot; item: EquipmentItem | null }
): ComputedStats {
  const lv = Math.max(1, save.playerLevel);
  const scale = levelScale(lv);
  const tribMult = 1 + save.tribulationStage * 0.18;

  const base: Record<StatKey, number> = {
    maxHp: Math.round(145 * scale * tribMult),
    atk: Math.round(17 * scale * tribMult),
    def: Math.round(11 * scale * tribMult),
    critChance: 0.06 + Math.min(0.25, save.tribulationStage * 0.012),
    critMult: 1.6,
    atkSpeed: 1.0 + Math.min(0.5, save.tribulationStage * 0.025),
    lifesteal: 0,
    penetration: Math.min(0.25, save.tribulationStage * 0.015),
    comboChance: 0.04,
    dodgeChance: 0.03,
    dmgReduce: 0,
    qiGainPct: 0,
    stoneGainPct: 0,
    dropLuck: 0,
    skillPowerPct: 0,
    petPowerPct: 0,
  };

  const flat = createZeroRecord();
  const pct = createZeroRecord();

  const applyMod = (mod: StatModifier): void => {
    if (mod.kind === 'flat') {
      flat[mod.stat] += mod.value;
    } else {
      pct[mod.stat] += mod.value;
    }
  };

  // 1. 装备、槽位淬炼与套装计数
  const setCounts: Record<GearSetId, number> = {
    qinglian: 0,
    jiuxiao: 0,
    xuanwu: 0,
    taixu: 0,
  };

  for (const slot of SLOT_ORDER) {
    const item =
      overrideSlot && overrideSlot.slot === slot
        ? overrideSlot.item
        : save.equipped[slot];

    const enhLv = save.slotEnhance[slot] ?? 0;
    const enhMult = 1 + enhLv * 0.1;

    if (item) {
      if (item.setId) {
        setCounts[item.setId] += 1;
      }
      applyMod({
        stat: item.baseMod.stat,
        kind: item.baseMod.kind,
        value: item.baseMod.value * enhMult,
      });
      for (const affix of item.affixes) {
        applyMod(affix);
      }
    } else if (enhLv > 0) {
      const meta = SLOTS[slot];
      flat[meta.primaryStat] += Math.round(meta.baseScale * enhLv * 0.4);
    }
  }

  // 2. 流派套装 2/4 件效果
  const activeSets: ActiveSetStatus[] = [];
  for (const setId of GEAR_SET_ORDER) {
    const count = setCounts[setId];
    if (count <= 0) continue;
    const meta = GEAR_SETS[setId];
    const tier2 = count >= 2;
    const tier4 = count >= 4;
    if (tier2) meta.mods2.forEach(applyMod);
    if (tier4) meta.mods4.forEach(applyMod);
    activeSets.push({
      id: setId,
      name: meta.name,
      count,
      tier2Active: tier2,
      tier4Active: tier4,
      bonus2Text: meta.bonus2Text,
      bonus4Text: meta.bonus4Text,
    });
  }

  // 3. 五行灵根 + 共鸣
  const roots = save.roots;
  const totalRootLv = ELEMENT_ROOT_ORDER.reduce((acc, id) => acc + (roots[id] ?? 0), 0);
  const resonancePct = Math.floor(totalRootLv / 10) * 0.06;
  pct.atk += resonancePct + (roots.metal ?? 0) * 0.04;
  flat.penetration += (roots.metal ?? 0) * 0.014;
  flat.comboChance += (roots.metal ?? 0) * 0.01;

  pct.maxHp += resonancePct + (roots.wood ?? 0) * 0.05;
  flat.lifesteal += (roots.wood ?? 0) * 0.006;
  flat.petPowerPct += (roots.wood ?? 0) * 0.05;

  flat.qiGainPct += (roots.water ?? 0) * 0.05;
  flat.dodgeChance += (roots.water ?? 0) * 0.008;
  const cdReduce = clamp((roots.water ?? 0) * 0.012, 0, 0.35);

  flat.skillPowerPct += (roots.fire ?? 0) * 0.05;
  flat.critChance += (roots.fire ?? 0) * 0.01;
  flat.critMult += (roots.fire ?? 0) * 0.04;

  pct.def += resonancePct + (roots.earth ?? 0) * 0.06;
  flat.dmgReduce += (roots.earth ?? 0) * 0.01;
  flat.stoneGainPct += (roots.earth ?? 0) * 0.04;

  // 4. 永久丹药
  const pills = save.pills;
  const nPeiyuan = pills.peiyuan ?? 0;
  flat.maxHp += nPeiyuan * 60;
  pct.maxHp += nPeiyuan * 0.02;
  flat.def += nPeiyuan * 7;

  const nJuqi = pills.juqi ?? 0;
  flat.atk += nJuqi * 9;
  pct.atk += nJuqi * 0.02;
  flat.penetration += nJuqi * 0.01;

  const nXisui = pills.xisui ?? 0;
  flat.critChance += nXisui * 0.008;
  flat.comboChance += nXisui * 0.009;
  flat.dodgeChance += nXisui * 0.007;

  const nWudao = pills.wudao ?? 0;
  flat.qiGainPct += nWudao * 0.04;
  flat.stoneGainPct += nWudao * 0.04;
  flat.dropLuck += nWudao * 0.025;

  // 5. 本命灵兽图鉴常驻光环
  const pets = save.pets;
  const petWeight = (id: keyof SaveData['pets']): number => {
    const plv = pets[id] ?? 0;
    if (plv <= 0) return 0;
    return save.activePet === id ? plv * 1.5 : plv;
  };
  const wCrane = petWeight('crane');
  pct.atkSpeed += wCrane * 0.03;
  flat.qiGainPct += wCrane * 0.06;

  const wFox = petWeight('fox');
  flat.critChance += wFox * 0.014;
  flat.comboChance += wFox * 0.015;

  const wTurtle = petWeight('turtle');
  pct.def += wTurtle * 0.07;
  flat.dmgReduce += wTurtle * 0.013;

  const wDragon = petWeight('dragon');
  flat.penetration += wDragon * 0.02;
  flat.dropLuck += wDragon * 0.05;
  flat.stoneGainPct += wDragon * 0.06;

  // 6. 被动心法
  const focusLv = save.skills.spirit_focus ?? 0;
  if (focusLv > 0) {
    flat.qiGainPct += focusLv * 0.08;
    flat.stoneGainPct += focusLv * 0.07;
    flat.dropLuck += focusLv * 0.05;
  }
  const ironLv = save.skills.iron_body ?? 0;
  if (ironLv > 0) {
    pct.maxHp += ironLv * 0.06;
    pct.def += ironLv * 0.06;
    flat.dmgReduce += ironLv * 0.008;
  }

  const maxHp = Math.max(50, Math.round((base.maxHp + flat.maxHp) * (1 + pct.maxHp)));
  const atk = Math.max(5, Math.round((base.atk + flat.atk) * (1 + pct.atk)));
  const def = Math.max(0, Math.round((base.def + flat.def) * (1 + pct.def)));
  const critChance = clamp(base.critChance + flat.critChance, 0.05, 0.9);
  const critMult = clamp(base.critMult + flat.critMult, 1.5, 5.0);
  const atkSpeed = clamp((base.atkSpeed + flat.atkSpeed) * (1 + pct.atkSpeed), 0.6, 3.4);
  const lifesteal = clamp(base.lifesteal + flat.lifesteal, 0, 0.36);
  const penetration = clamp(base.penetration + flat.penetration, 0, 0.75);
  const comboChance = clamp(base.comboChance + flat.comboChance, 0, 0.7);
  const dodgeChance = clamp(base.dodgeChance + flat.dodgeChance, 0, 0.55);
  const dmgReduce = clamp(base.dmgReduce + flat.dmgReduce, 0, 0.6);
  const qiGainMult = Math.max(1, 1 + base.qiGainPct + flat.qiGainPct);
  const stoneGainMult = Math.max(1, 1 + base.stoneGainPct + flat.stoneGainPct);
  const dropLuck = clamp(base.dropLuck + flat.dropLuck, 0, 2.5);
  const skillPowerMult = Math.max(1, 1 + base.skillPowerPct + flat.skillPowerPct);
  const petPowerMult = Math.max(1, 1 + base.petPowerPct + flat.petPowerPct);

  const avgCritFactor = 1 + critChance * (critMult - 1);
  const comboFactor = 1 + comboChance * 0.75;
  const penFactor = 1 + penetration * 0.55;
  const effectiveDps =
    atk *
    atkSpeed *
    avgCritFactor *
    comboFactor *
    penFactor *
    (1 + (skillPowerMult - 1) * 0.45 + cdReduce * 0.4);

  const defK = 100 * scale;
  const survivability =
    (maxHp * (1 + def / (def + defK)) * (1 + lifesteal * 1.8)) /
    Math.max(0.28, (1 - dmgReduce) * (1 - dodgeChance * 0.85));

  const combatPower = Math.round(effectiveDps * 4.0 + survivability * 0.34);

  return {
    maxHp,
    atk,
    def,
    critChance,
    critMult,
    atkSpeed,
    lifesteal,
    penetration,
    comboChance,
    dodgeChance,
    dmgReduce,
    qiGainMult,
    stoneGainMult,
    dropLuck,
    skillPowerMult,
    petPowerMult,
    cdReduce,
    activeSets,
    combatPower,
  };
}

export function evaluateItemScore(item: Pick<EquipmentItem, 'baseMod' | 'affixes' | 'setId'>): number {
  const weightMod = (m: StatModifier): number => {
    switch (m.stat) {
      case 'atk':
        return m.kind === 'flat' ? m.value * 5.2 : m.value * 480;
      case 'maxHp':
        return m.kind === 'flat' ? m.value * 0.62 : m.value * 260;
      case 'def':
        return m.kind === 'flat' ? m.value * 4.4 : m.value * 240;
      case 'critChance':
        return m.value * 950;
      case 'critMult':
        return m.value * 360;
      case 'atkSpeed':
        return m.value * 620;
      case 'lifesteal':
        return m.value * 760;
      case 'penetration':
        return m.value * 820;
      case 'comboChance':
        return m.value * 860;
      case 'dodgeChance':
        return m.value * 720;
      case 'dmgReduce':
        return m.value * 780;
      case 'skillPowerPct':
        return m.value * 420;
      case 'petPowerPct':
        return m.value * 310;
      case 'qiGainPct':
        return m.value * 220;
      case 'stoneGainPct':
        return m.value * 210;
      case 'dropLuck':
        return m.value * 190;
    }
  };
  let sum = weightMod(item.baseMod) + (item.setId ? 35 : 0);
  for (const a of item.affixes) {
    sum += weightMod(a);
  }
  return Math.max(1, Math.round(sum));
}

export function getEquipPowerDelta(save: SaveData, item: EquipmentItem): number {
  const current = computePlayerStats(save).combatPower;
  const candidate = computePlayerStats(save, { slot: item.slot, item }).combatPower;
  return candidate - current;
}
