import { computeBestiarySummary } from './bestiary';
import {
  ELEMENT_ROOT_ORDER,
  GEAR_SET_ORDER,
  GEAR_SETS,
  getMaxActivePets,
  getMaxEquippedSkills,
  levelScale,
  SLOT_ORDER,
  SLOTS,
} from './data';
import { computeTalentBonuses } from './talents';
import type {
  ActiveSetStatus,
  ComputedStats,
  EquipSlot,
  EquipmentItem,
  GearSetId,
  PetId,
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
    finalDmgPct: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** 百分比加法池软递减（300% 以内 100% 实算，超过后平滑收敛，避免多养成叠加导致战力崩坏） */
function softCapPct(v: number): number {
  if (v <= 3) return Math.max(0, v);
  return 3 + Math.pow(v - 3, 0.72) * 1.1;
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
  const stage = Math.max(0, save.tribulationStage);
  const majorRealmCount = Math.floor(stage / 3);

  // 独立乘区 1：大境界与渡劫质变乘区（每小阶 ×1.16，每大境额外 ×1.30；鸿蒙境每 500 级额外 ×1.35 鸿蒙跃迁）
  const hongmengTier = Math.max(0, Math.floor((lv - 2700) / 500));
  const realmBreakMult =
    Math.pow(1.16, stage) * Math.pow(1.3, majorRealmCount) * Math.pow(1.35, hongmengTier);

  const base: Record<StatKey, number> = {
    maxHp: Math.round(145 * scale),
    atk: Math.round(17 * scale),
    def: Math.round(11 * scale),
    critChance: 0.06 + stage * 0.012,
    critMult: 1.6,
    atkSpeed: 1.0 + Math.min(0.6, stage * 0.025),
    lifesteal: 0,
    penetration: stage * 0.015,
    comboChance: 0.04,
    dodgeChance: 0.03,
    dmgReduce: 0,
    qiGainPct: 0,
    stoneGainPct: 0,
    dropLuck: 0,
    skillPowerPct: 0,
    petPowerPct: 0,
    finalDmgPct: 0,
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
    const enhMult = 1 + enhLv * 0.12;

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
      flat[meta.primaryStat] += Math.round(meta.baseScale * enhLv * 0.45);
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

  // 3. 五行灵根 + 收敛灵根共鸣乘区（每 50 重里程碑额外 ×1.12，匹配无限成长）
  const roots = save.roots;
  const totalRootLv = ELEMENT_ROOT_ORDER.reduce((acc, id) => acc + (roots[id] ?? 0), 0);
  const rootMult =
    (1 + Math.pow(totalRootLv, 0.78) * 0.08 + Math.floor(totalRootLv / 10) * 0.06) *
    Math.pow(1.12, Math.floor(totalRootLv / 50));
  pct.atk += (roots.metal ?? 0) * 0.04;
  flat.penetration += (roots.metal ?? 0) * 0.014;
  flat.comboChance += (roots.metal ?? 0) * 0.01;

  pct.maxHp += (roots.wood ?? 0) * 0.05;
  flat.lifesteal += (roots.wood ?? 0) * 0.006;
  flat.petPowerPct += (roots.wood ?? 0) * 0.05;

  flat.qiGainPct += (roots.water ?? 0) * 0.05;
  flat.dodgeChance += (roots.water ?? 0) * 0.008;
  let rawCdReduce = (roots.water ?? 0) * 0.012;

  flat.skillPowerPct += (roots.fire ?? 0) * 0.05;
  flat.critChance += (roots.fire ?? 0) * 0.01;
  flat.critMult += (roots.fire ?? 0) * 0.04;

  pct.def += (roots.earth ?? 0) * 0.06;
  flat.dmgReduce += (roots.earth ?? 0) * 0.01;
  flat.stoneGainPct += (roots.earth ?? 0) * 0.04;

  // 4. 永久丹药（10 味丹方） + 丹道独立乘区
  const pills = save.pills;
  const nPeiyuan = pills.peiyuan ?? 0;
  const nJuqi = pills.juqi ?? 0;
  const nXisui = pills.xisui ?? 0;
  const nWudao = pills.wudao ?? 0;
  const nJiuzhuan = pills.jiuzhuan ?? 0;
  const nHunyuan = pills.hunyuan ?? 0;
  const nZixiao = pills.zixiao ?? 0;
  const nNiepan = pills.niepan ?? 0;
  const nTaixuPill = pills.taixu_pill ?? 0;
  const nHongmengPill = pills.hongmeng_pill ?? 0;
  const totalPills =
    nPeiyuan +
    nJuqi +
    nXisui +
    nWudao +
    nJiuzhuan +
    nHunyuan +
    nZixiao +
    nNiepan +
    nTaixuPill +
    nHongmengPill;
  const pillMult =
    (1 + Math.pow(totalPills, 0.76) * 0.09 + nHongmengPill * 0.03) *
    Math.pow(1.1, Math.floor(totalPills / 40));

  flat.maxHp += nPeiyuan * 60;
  pct.maxHp += nPeiyuan * 0.02;
  flat.def += nPeiyuan * 7;

  flat.atk += nJuqi * 9;
  pct.atk += nJuqi * 0.02;
  flat.penetration += nJuqi * 0.01;

  flat.critChance += nXisui * 0.008;
  flat.comboChance += nXisui * 0.009;
  flat.dodgeChance += nXisui * 0.007;

  flat.qiGainPct += nWudao * 0.04;
  flat.stoneGainPct += nWudao * 0.04;
  flat.dropLuck += nWudao * 0.025;

  flat.skillPowerPct += nJiuzhuan * 0.05;
  flat.critMult += nJiuzhuan * 0.05;
  flat.penetration += nJiuzhuan * 0.008;

  flat.petPowerPct += nHunyuan * 0.06;
  pct.atk += nHunyuan * 0.02;
  pct.maxHp += nHunyuan * 0.03;

  rawCdReduce += nZixiao * 0.005;
  flat.critMult += nZixiao * 0.06;
  flat.penetration += nZixiao * 0.01;

  flat.lifesteal += nNiepan * 0.005;
  flat.dmgReduce += nNiepan * 0.006;
  pct.maxHp += nNiepan * 0.04;

  pct.atk += nTaixuPill * 0.04;
  flat.comboChance += nTaixuPill * 0.008;
  pct.atkSpeed += nTaixuPill * 0.015;

  flat.dropLuck += nHongmengPill * 0.03;

  // 5. 本命灵兽常驻光环 + 灵兽共鸣独立乘区（支持 10 只灵兽与多灵兽同屏出战）
  const pets = save.pets;
  const activePetSet = new Set<PetId>(
    save.activePets && save.activePets.length > 0
      ? save.activePets
      : save.activePet
        ? [save.activePet]
        : []
  );
  const totalPetLv =
    (pets.crane ?? 0) +
    (pets.fox ?? 0) +
    (pets.turtle ?? 0) +
    (pets.dragon ?? 0) +
    (pets.white_tiger ?? 0) +
    (pets.qilin ?? 0) +
    (pets.phoenix ?? 0) +
    (pets.roc ?? 0) +
    (pets.ice_phoenix ?? 0) +
    (pets.chaos_beast ?? 0);
  const petAuraMult =
    (1 + Math.pow(totalPetLv, 0.75) * 0.07) * Math.pow(1.1, Math.floor(totalPetLv / 50));

  const petWeight = (id: PetId): number => {
    const plv = pets[id] ?? 0;
    if (plv <= 0) return 0;
    return activePetSet.has(id) ? plv * 1.5 : plv;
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

  const wTiger = petWeight('white_tiger');
  pct.atk += wTiger * 0.05;
  flat.critChance += wTiger * 0.016;
  flat.penetration += wTiger * 0.022;

  const wQilin = petWeight('qilin');
  pct.maxHp += wQilin * 0.06;
  flat.stoneGainPct += wQilin * 0.07;
  flat.dropLuck += wQilin * 0.06;

  const wPhoenix = petWeight('phoenix');
  flat.skillPowerPct += wPhoenix * 0.07;
  flat.critMult += wPhoenix * 0.07;
  flat.lifesteal += wPhoenix * 0.008;

  const wRoc = petWeight('roc');
  pct.atkSpeed += wRoc * 0.04;
  flat.comboChance += wRoc * 0.02;
  flat.penetration += wRoc * 0.025;

  const wIcePhx = petWeight('ice_phoenix');
  rawCdReduce += wIcePhx * 0.008;
  flat.dodgeChance += wIcePhx * 0.014;
  flat.skillPowerPct += wIcePhx * 0.06;

  const wChaosBeast = petWeight('chaos_beast');
  pct.atk += wChaosBeast * 0.06;
  flat.lifesteal += wChaosBeast * 0.01;
  flat.critMult += wChaosBeast * 0.08;

  // 6. 被动心法（含基础 2 门 + 镇妖塔 7 门 + 洪荒猎场 2 门 = 11 门）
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
  const passFoxLv = save.skills.tower_pass_fox ?? 0;
  if (passFoxLv > 0) {
    flat.dodgeChance += passFoxLv * 0.012;
    pct.atkSpeed += passFoxLv * 0.025;
    flat.dropLuck += passFoxLv * 0.03;
  }
  const passFlameLv = save.skills.tower_pass_flame ?? 0;
  if (passFlameLv > 0) {
    pct.atk += passFlameLv * 0.05;
    flat.skillPowerPct += passFlameLv * 0.04;
    flat.critMult += passFlameLv * 0.05;
  }
  const passSwordLv = save.skills.tower_pass_sword ?? 0;
  if (passSwordLv > 0) {
    flat.comboChance += passSwordLv * 0.012;
    flat.penetration += passSwordLv * 0.016;
    flat.critChance += passSwordLv * 0.008;
  }
  const passSoulLv = save.skills.tower_pass_soul ?? 0;
  if (passSoulLv > 0) {
    flat.lifesteal += passSoulLv * 0.007;
    pct.maxHp += passSoulLv * 0.06;
    flat.dmgReduce += passSoulLv * 0.008;
  }
  const passThunderLv = save.skills.tower_pass_thunder ?? 0;
  if (passThunderLv > 0) {
    rawCdReduce += passThunderLv * 0.009;
    flat.skillPowerPct += passThunderLv * 0.05;
    flat.penetration += passThunderLv * 0.014;
  }
  const passStarLv = save.skills.tower_pass_star ?? 0;
  if (passStarLv > 0) {
    flat.petPowerPct += passStarLv * 0.07;
    flat.qiGainPct += passStarLv * 0.06;
    flat.stoneGainPct += passStarLv * 0.06;
  }
  const passSlayerLv = save.skills.hunt_pass_slayer ?? 0;
  if (passSlayerLv > 0) {
    pct.atk += passSlayerLv * 0.06;
    flat.critMult += passSlayerLv * 0.06;
    flat.penetration += passSlayerLv * 0.015;
  }
  const passDevourLv = save.skills.hunt_pass_devour ?? 0;
  if (passDevourLv > 0) {
    flat.lifesteal += passDevourLv * 0.008;
    flat.dropLuck += passDevourLv * 0.04;
  }
  const passDaoLv = save.skills.tower_pass_dao ?? 0;
  const daoPassiveMult = 1 + Math.pow(passDaoLv * 0.035 + passDevourLv * 0.025, 0.85);

  // 7. 妖兽图鉴独立乘区 & 道果星图独立乘区 & 指数轮回飞升乘区（1.45^N）
  const bestiary = computeBestiarySummary(save);
  const talent = computeTalentBonuses(save);
  const ascensionMult = Math.pow(1.45, Math.max(0, save.ascensionCount ?? 0));

  // 7.5 四件套独立乘区与百分比/机制联动（受星图套装共鸣增幅放大，后期永不过时）
  const setBonusScale = 1 + talent.setEffectMult;
  let setDmgMult = 1;
  let setHpMult = 1;
  let setSkillMult = 1;
  let setPetMult = 1;
  let setResMult = 1;
  let setPctHpDmg = 0;
  let setCdRefundBonus = 0;
  let setReflectPct = 0;
  let setShieldOnHitPct = 0;
  if (setCounts.qinglian >= 4) {
    setDmgMult *= 1 + 0.55 * setBonusScale;
    setPctHpDmg += 0.018 * setBonusScale;
  }
  if (setCounts.jiuxiao >= 4) {
    setSkillMult *= 1 + 0.65 * setBonusScale;
    setCdRefundBonus += 0.15;
    setPctHpDmg += 0.022 * setBonusScale;
  }
  if (setCounts.xuanwu >= 4) {
    setHpMult *= 1 + 0.6 * setBonusScale;
    setReflectPct += 0.04 * setBonusScale;
    setShieldOnHitPct += 0.25;
  }
  if (setCounts.taixu >= 4) {
    setPetMult *= 1 + 0.7 * setBonusScale;
    setResMult *= 1 + 0.45 * setBonusScale;
    setPctHpDmg += 0.016 * setBonusScale;
  }
  const pctHpDmg = Math.min(0.18, talent.pctHpDmg + setPctHpDmg);
  const skillCdRefundChance = Math.min(0.75, talent.skillCdRefundChance + setCdRefundBonus);

  flat.critChance += talent.critChance;
  flat.critMult += talent.critMult;
  pct.atkSpeed += talent.atkSpeed;
  flat.comboChance += talent.comboChance;
  flat.penetration += talent.penetration;
  rawCdReduce += talent.cdReduce;
  flat.dmgReduce += talent.dmgReduce;
  flat.lifesteal += talent.lifesteal;
  flat.dodgeChance += talent.dodgeChance;
  flat.finalDmgPct += talent.finalDmgPct;
  flat.dropLuck += talent.dropLuck + bestiary.dropLuckBonus;

  // 8. 属性溢出软收敛转化（撞上限仍有持续收益，避免无限线性放大撑爆战力）
  const rawCritChance = base.critChance + flat.critChance;
  const critChance = clamp(rawCritChance, 0.05, 0.9);
  const overflowCritBonus = Math.min(3.5, Math.sqrt(Math.max(0, rawCritChance - 0.9)) * 1.4);

  const cdReduce = clamp(rawCdReduce, 0, 0.4);
  const overflowSkillMult = 1 + Math.log1p(Math.max(0, rawCdReduce - 0.4) * 4) * 0.35;

  const rawPen = base.penetration + flat.penetration;
  const penetration = clamp(rawPen, 0, 0.78);
  const overflowPenDmg = Math.max(0, rawPen - 0.78) * 1.4;

  const rawCombo = base.comboChance + flat.comboChance;
  const comboChance = clamp(rawCombo, 0, 0.72);
  const overflowComboDmg = Math.max(0, rawCombo - 0.72) * 1.2;

  const rawDodge = base.dodgeChance + flat.dodgeChance;
  const dodgeChance = clamp(rawDodge, 0, 0.72);
  const overflowDodgeDmg = Math.max(0, rawDodge - 0.72) * 1.1;

  const overflowDmgMult = 1 + Math.log1p((overflowPenDmg + overflowComboDmg + overflowDodgeDmg) * 2.5) * 0.35;

  const rawDmgReduce = base.dmgReduce + flat.dmgReduce;
  const dmgReduce = clamp(rawDmgReduce, 0, 0.78);
  const overflowDrHp = Math.max(0, rawDmgReduce - 0.78) * 1.6;

  const rawLifesteal = base.lifesteal + flat.lifesteal;
  const lifesteal = clamp(rawLifesteal, 0, 0.38);
  const overflowLsHp = Math.max(0, rawLifesteal - 0.38) * 1.5;

  const overflowHpMult = 1 + Math.log1p((overflowDrHp + overflowLsHp) * 2.5) * 0.35;

  // 9. 汇总五大收敛独立乘区（境界 / 日常修为养成融合池 / 收集探索 / 星图轮回 / 溢出微增）
  const huntApexMult = (save.huntCleared ?? 0) >= 6 ? 1.25 : 1;
  const cultivationMult =
    (1 + (rootMult - 1) + (pillMult - 1) + (petAuraMult - 1)) * daoPassiveMult;

  const totalHpMult =
    realmBreakMult *
    cultivationMult *
    bestiary.hpMult *
    talent.hpMult *
    ascensionMult *
    setHpMult *
    huntApexMult *
    overflowHpMult;

  const totalDmgMult =
    realmBreakMult *
    cultivationMult *
    bestiary.dmgMult *
    talent.dmgMult *
    ascensionMult *
    setDmgMult *
    huntApexMult *
    overflowDmgMult;

  const maxHp = Math.max(
    50,
    Math.round((base.maxHp + flat.maxHp) * (1 + softCapPct(pct.maxHp)) * totalHpMult)
  );
  const finalDmgMult = 1 + softCapPct(base.finalDmgPct + flat.finalDmgPct);
  const rawAtk = Math.max(
    5,
    Math.round((base.atk + flat.atk) * (1 + softCapPct(pct.atk)) * totalDmgMult)
  );
  const hpBonusAtk = talent.hpToAtkRatio > 0 ? Math.round(maxHp * talent.hpToAtkRatio) : 0;
  const atk = Math.max(5, Math.round((rawAtk + hpBonusAtk) * finalDmgMult));
  const def = Math.max(
    0,
    Math.round((base.def + flat.def) * (1 + softCapPct(pct.def)) * realmBreakMult * cultivationMult * setHpMult)
  );

  const critMult = clamp(base.critMult + flat.critMult + overflowCritBonus, 1.5, 8.0);
  const atkSpeed = clamp((base.atkSpeed + flat.atkSpeed) * (1 + Math.min(2.2, pct.atkSpeed)), 0.6, 4.2);

  const resMult =
    Math.pow(bestiary.resMult * talent.resMult * ascensionMult * daoPassiveMult, 0.72) * setResMult;
  const qiGainMult = Math.max(1, (1 + softCapPct(base.qiGainPct + flat.qiGainPct)) * resMult);
  const stoneGainMult = Math.max(1, (1 + softCapPct(base.stoneGainPct + flat.stoneGainPct)) * resMult);
  const dropLuck = clamp(base.dropLuck + flat.dropLuck, 0, 5.0);
  const skillPowerMult = Math.max(
    1,
    (1 + softCapPct(base.skillPowerPct + flat.skillPowerPct)) *
      talent.skillMult *
      setSkillMult *
      overflowSkillMult
  );
  const petPowerMult = Math.max(
    1,
    (1 + softCapPct(base.petPowerPct + flat.petPowerPct)) * talent.petMult * setPetMult
  );

  const maxEquippedSkills = getMaxEquippedSkills(talent.maxSkillsBonus);
  const maxActivePets = getMaxActivePets(talent.maxPetsBonus);

  const avgCritFactor = 1 + critChance * (critMult - 1);
  const comboFactor = 1 + comboChance * 0.75 + talent.extraSlashChance * 0.65;
  const penFactor = 1 + penetration * 0.55;
  const pctHpFactor = 1 + pctHpDmg * 4.5;
  const effectiveDps =
    atk *
    atkSpeed *
    avgCritFactor *
    comboFactor *
    penFactor *
    pctHpFactor *
    (1 + (skillPowerMult - 1) * 0.45 + cdReduce * 0.4 + skillCdRefundChance * 0.25);

  const defK = 100 * scale;
  const survivability =
    (maxHp * (1 + def / (def + defK)) * (1 + lifesteal * 1.8)) /
    Math.max(0.09, (1 - dmgReduce) * (1 - dodgeChance * 0.85));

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
    finalDmgMult,
    cdReduce,
    activeSets,
    combatPower,
    realmBreakMult,
    rootMult,
    pillMult,
    petAuraMult,
    bestiaryDmgMult: bestiary.dmgMult,
    talentDmgMult: talent.dmgMult,
    ascensionMult,
    overflowDmgMult,
    overflowHpMult,
    overflowCritBonus,
    maxEquippedSkills,
    maxActivePets,
    extraSlashChance: talent.extraSlashChance,
    skillCdRefundChance,
    petSpeedBoost: talent.petSpeedBoost,
    pctHpDmg,
    setDmgMult,
    setHpMult,
    setSkillMult,
    setPetMult,
    setResMult,
    setBonusScale,
    setReflectPct,
    setShieldOnHitPct,
    offlineMult: talent.offlineMult,
    extraOfflineHours: talent.extraOfflineHours,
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
      case 'finalDmgPct':
        return m.value * 920;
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
