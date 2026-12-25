import { getSkinCollectionBonus } from './achievements';
import { computeBestiarySummary } from './bestiary';
import type { BestiarySummary } from './bestiary';
import {
  calcArmorMitigation,
  calcCombatPowerFromLogStrength,
  CLASSIC_REALM_LEVEL_CAP,
  ELEMENT_ROOT_ORDER,
  ELEMENT_SYNERGY_MAP,
  enemyPowerMult,
  GEAR_SET_ORDER,
  GEAR_SETS,
  getCultivationStaircaseInfo,
  getEarlyDefRamp,
  getMaxActivePets,
  getMaxEquippedSkills,
  getPlayerDefReferenceK,
  getSlotEnhanceInfo,
  levelScale,
  PETS,
  SLOT_ORDER,
  SLOTS,
  softActionScale,
} from './data';
import {
  SAFE_STAT_CAP,
  safeLog10GeoMean,
  safeMul,
  safeNum,
  safePow,
} from './mathSafe';
import { calcAscensionMult, computeTalentBonuses } from './talents';
import type { AggregatedTalentBonus } from './talents';
import type {
  ActiveSetStatus,
  ComputedStats,
  ElementRootId,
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

/** 双曲边际递减曲线：消除死墙硬顶，任意高投入始终保有渐近提升 */
function hyperbolicCap(raw: number, cap: number, halfPoint: number): number {
  const x = Math.max(0, raw);
  return (cap * x) / (x + halfPoint);
}

/** 百分比加法池软递减（150% 以内 100% 实算，超过后平滑收敛） */
function softCapPct(v: number): number {
  if (v <= 1.5) return Math.max(0, v);
  return 1.5 + Math.pow(v - 1.5, 0.55) * 0.8;
}

export function canEquipItem(save: SaveData, item: EquipmentItem): boolean {
  return save.playerLevel >= item.itemLevel;
}

interface NonEquipSnapshot {
  scale: number;
  base: Record<StatKey, number>;
  flat: Record<StatKey, number>;
  pct: Record<StatKey, number>;
  rawCdReduce: number;
  realmBreakMult: number;
  rootMult: number;
  mainRoot: ElementRootId;
  subRoot: ElementRootId;
  rootSynergyLv: number;
  rootHarmonyMult: number;
  pillMult: number;
  petAuraMult: number;
  cultivationMult: number;
  pillPctHpDmg: number;
  bestiary: BestiarySummary;
  talent: AggregatedTalentBonus;
  skinCollectionMult: number;
  ascensionMult: number;
  trialDominationMult: number;
  prestigeMult: number;
  huntApexMult: number;
  setBonusScale: number;
  maxEquippedSkills: number;
  maxActivePets: number;
}

function buildNonEquipSnapshot(save: SaveData): NonEquipSnapshot {
  const lv = Math.max(1, save.playerLevel);
  const scale = levelScale(lv);
  const stage = Math.max(0, save.tribulationStage);
  const majorRealmCount = Math.floor(stage / 9);
  const earlyStage = Math.min(stage, 27);
  const lateStage = Math.max(0, stage - 27);
  const earlyMajor = Math.min(majorRealmCount, 3);
  const lateMajor = Math.max(0, majorRealmCount - 3);

  // 桶 2A：境界与渡劫质变乘区（九重一大境：前 27 重每重 ×1.13、每大境 ×1.22；28~81 重每重 ×1.055、每大境 ×1.09；8100 鸿蒙起每 300 级 ×1.21，与 1.065×/100级平滑无缝衔接）
  const hongmengTier = Math.max(0, Math.floor((lv - CLASSIC_REALM_LEVEL_CAP) / 300));
  const realmBreakMult = safeMul(
    safeMul(
      safePow(1.13, earlyStage, SAFE_STAT_CAP),
      safePow(1.22, earlyMajor, SAFE_STAT_CAP),
      SAFE_STAT_CAP
    ),
    safeMul(
      safeMul(
        safePow(1.055, lateStage, SAFE_STAT_CAP),
        safePow(1.09, lateMajor, SAFE_STAT_CAP),
        SAFE_STAT_CAP
      ),
      safePow(1.21, hongmengTier, SAFE_STAT_CAP),
      SAFE_STAT_CAP
    ),
    SAFE_STAT_CAP
  );

  const effectiveStage = stage <= 27 ? stage : 27 + Math.log1p(stage - 27) * 4;
  const base: Record<StatKey, number> = {
    maxHp: Math.round(145 * scale),
    atk: Math.round(17 * scale),
    def: Math.round(11 * scale),
    critChance: 0.06 + effectiveStage * 0.012,
    critMult: 1.6,
    atkSpeed: 1.05 + effectiveStage * 0.025,
    lifesteal: 0,
    penetration: effectiveStage * 0.015,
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

  // 1. 五行灵根（每条专精 2 项属性 + 主辅定脉相生 + 五行圆满均衡加成）
  const roots = save.roots;
  const mainRoot: ElementRootId = save.mainRoot ?? 'metal';
  const subRoot: ElementRootId = ELEMENT_SYNERGY_MAP[mainRoot].sub;
  const rootSynergyLv = Math.min(roots[mainRoot] ?? 0, roots[subRoot] ?? 0);
  const minRootLv = Math.min(
    roots.metal ?? 0,
    roots.wood ?? 0,
    roots.water ?? 0,
    roots.fire ?? 0,
    roots.earth ?? 0
  );
  const rootHarmonyMult = 1 + Math.min(0.6, Math.floor(minRootLv / 10) * 0.04);
  const totalRootLv = ELEMENT_ROOT_ORDER.reduce((acc, id) => acc + (roots[id] ?? 0), 0);
  const rootTier = getCultivationStaircaseInfo(totalRootLv);
  const rootBonus =
    (Math.pow(totalRootLv, 0.65) * 0.08 + Math.floor(totalRootLv / 10) * 0.03) *
    rootTier.mult *
    rootHarmonyMult;
  const rootMult = 1 + rootBonus;

  pct.atk += (roots.metal ?? 0) * 0.05;
  flat.penetration += (roots.metal ?? 0) * 0.014;

  pct.maxHp += (roots.wood ?? 0) * 0.06;
  flat.petPowerPct += (roots.wood ?? 0) * 0.06;

  let rawCdReduce = (roots.water ?? 0) * 0.012;
  flat.qiGainPct += (roots.water ?? 0) * 0.05;

  flat.skillPowerPct += (roots.fire ?? 0) * 0.06;
  flat.critMult += (roots.fire ?? 0) * 0.05;

  pct.def += (roots.earth ?? 0) * 0.07;
  flat.dmgReduce += (roots.earth ?? 0) * 0.011;

  // 2. 永久丹药（14 味丹方，归入桶 2B 修行养成累加池）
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
  const nTC = pills.taichu_dan ?? 0;
  const nDD = pills.dadao_dan ?? 0;
  const nHY = pills.hundun_yan ?? 0;
  const nWJ = pills.wanjie_dan ?? 0;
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
    nHongmengPill +
    nTC +
    nDD +
    nHY +
    nWJ;
  const unlockedPillTypesEaten =
    (nPeiyuan > 0 ? 1 : 0) +
    (nJuqi > 0 ? 1 : 0) +
    (nXisui > 0 ? 1 : 0) +
    (nWudao > 0 ? 1 : 0) +
    (nJiuzhuan > 0 ? 1 : 0) +
    (nHunyuan > 0 ? 1 : 0) +
    (nZixiao > 0 ? 1 : 0) +
    (nNiepan > 0 ? 1 : 0) +
    (nTaixuPill > 0 ? 1 : 0) +
    (nHongmengPill > 0 ? 1 : 0) +
    (nTC > 0 ? 1 : 0) +
    (nDD > 0 ? 1 : 0) +
    (nHY > 0 ? 1 : 0) +
    (nWJ > 0 ? 1 : 0);
  const pillTier = getCultivationStaircaseInfo(totalPills);
  const pillBonus =
    (Math.pow(totalPills, 0.65) * 0.09 +
      unlockedPillTypesEaten * 0.3 +
      (Math.pow(nTC, 0.55) + Math.pow(nDD, 0.55) + Math.pow(nHY, 0.55) + Math.pow(nWJ, 0.55)) * 0.4) *
    pillTier.mult;
  const pillMult = 1 + pillBonus;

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

  flat.penetration += nTC * 0.015;
  flat.critChance += nTC * 0.012;

  flat.skillPowerPct += nDD * 0.14;
  flat.petPowerPct += nDD * 0.14;
  rawCdReduce += nDD * 0.012;

  flat.finalDmgPct += nHY * 0.035;
  const pillPctHpDmg = Math.min(0.03, nHY * 0.0012);

  flat.dmgReduce += nWJ * 0.015;
  flat.dodgeChance += nWJ * 0.012;

  // 3. 本命灵兽常驻光环（归入桶 2B 修行养成累加池）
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
  const petTier = getCultivationStaircaseInfo(totalPetLv);
  const petBonus = Math.pow(totalPetLv, 0.65) * 0.08 * petTier.mult;
  const petAuraMult = 1 + petBonus;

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

  // 4. 被动心法（20 门专精 1~2 词条心法，归入桶 2B 修行养成累加池 + 阶梯质变）
  const sk = save.skills;
  const focusLv = sk.spirit_focus ?? 0;
  if (focusLv > 0) flat.qiGainPct += focusLv * 0.08;

  const fortuneVeinLv = sk.pass_fortune_vein ?? 0;
  if (fortuneVeinLv > 0) flat.stoneGainPct += fortuneVeinLv * 0.08;

  const ironLv = sk.iron_body ?? 0;
  if (ironLv > 0) pct.maxHp += ironLv * 0.07;

  const aegisWallLv = sk.pass_aegis_wall ?? 0;
  if (aegisWallLv > 0) {
    pct.def += aegisWallLv * 0.08;
    flat.dmgReduce += aegisWallLv * 0.007;
  }

  const bladeEdgeLv = sk.pass_blade_edge ?? 0;
  if (bladeEdgeLv > 0) pct.atk += bladeEdgeLv * 0.06;

  const swiftWindLv = sk.pass_swift_wind ?? 0;
  if (swiftWindLv > 0) pct.atkSpeed += swiftWindLv * 0.028;

  const keenEyeLv = sk.pass_keen_eye ?? 0;
  if (keenEyeLv > 0) flat.critChance += keenEyeLv * 0.011;

  const armorPierceLv = sk.pass_armor_pierce ?? 0;
  if (armorPierceLv > 0) flat.penetration += armorPierceLv * 0.016;

  const zenCdLv = sk.pass_zen_cd ?? 0;
  if (zenCdLv > 0) rawCdReduce += zenCdLv * 0.009;

  const luckyStarLv = sk.pass_lucky_star ?? 0;
  if (luckyStarLv > 0) flat.dropLuck += luckyStarLv * 0.05;

  const finalDaoLv = sk.pass_final_dao ?? 0;
  if (finalDaoLv > 0) flat.finalDmgPct += finalDaoLv * 0.015;

  const passFoxLv = sk.tower_pass_fox ?? 0;
  if (passFoxLv > 0) flat.dodgeChance += passFoxLv * 0.014;

  const passFlameLv = sk.tower_pass_flame ?? 0;
  if (passFlameLv > 0) flat.critMult += passFlameLv * 0.07;

  const passSwordLv = sk.tower_pass_sword ?? 0;
  if (passSwordLv > 0) flat.comboChance += passSwordLv * 0.015;

  const passSoulLv = sk.tower_pass_soul ?? 0;
  if (passSoulLv > 0) flat.lifesteal += passSoulLv * 0.009;

  const passThunderLv = sk.tower_pass_thunder ?? 0;
  if (passThunderLv > 0) flat.skillPowerPct += passThunderLv * 0.07;

  const passStarLv = sk.tower_pass_star ?? 0;
  if (passStarLv > 0) flat.petPowerPct += passStarLv * 0.08;

  const passDaoLv = sk.tower_pass_dao ?? 0;
  if (passDaoLv > 0) {
    flat.finalDmgPct += passDaoLv * 0.018;
    flat.qiGainPct += passDaoLv * 0.04;
  }

  const passSlayerLv = sk.hunt_pass_slayer ?? 0;
  if (passSlayerLv > 0) {
    pct.atk += passSlayerLv * 0.07;
    flat.critMult += passSlayerLv * 0.05;
  }

  const passDevourLv = sk.hunt_pass_devour ?? 0;
  if (passDevourLv > 0) {
    flat.lifesteal += passDevourLv * 0.008;
    flat.dropLuck += passDevourLv * 0.04;
  }

  const totalPassiveLv =
    focusLv +
    fortuneVeinLv +
    ironLv +
    aegisWallLv +
    bladeEdgeLv +
    swiftWindLv +
    keenEyeLv +
    armorPierceLv +
    zenCdLv +
    luckyStarLv +
    finalDaoLv +
    passFoxLv +
    passFlameLv +
    passSwordLv +
    passSoulLv +
    passThunderLv +
    passStarLv +
    passDaoLv +
    passSlayerLv +
    passDevourLv;
  const passiveTier = getCultivationStaircaseInfo(totalPassiveLv);
  const passiveBonus = Math.pow(totalPassiveLv, 0.62) * 0.055 * passiveTier.mult;

  // 桶 2B：单一修行养成累加池（灵根 + 丹道 + 灵兽 + 心法）
  const cultivationMult = 1 + rootBonus + pillBonus + petBonus + passiveBonus;

  // 桶 3（构筑收藏）与桶 4（飞升轮回与历练制霸）
  const bestiary = computeBestiarySummary(save);
  const talent = computeTalentBonuses(save);
  const skinCollectionMult = getSkinCollectionBonus(save).dmgHpMult;
  const ascensionMult = calcAscensionMult(save);
  const totalTrialClears =
    (save.towerCleared ?? 0) +
    (save.herbCleared ?? 0) +
    (save.swordCleared ?? 0) +
    (save.huntCleared ?? 0);
  const trialDominationMult = safePow(1.045, totalTrialClears, 1e60);
  const prestigeMult = safeMul(ascensionMult, trialDominationMult, SAFE_STAT_CAP);
  const huntApexMult = (save.huntCleared ?? 0) >= 6 ? 1.15 : 1;
  const setBonusScale = 1 + talent.setEffectMult;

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

  return {
    scale,
    base,
    flat,
    pct,
    rawCdReduce,
    realmBreakMult,
    rootMult,
    mainRoot,
    subRoot,
    rootSynergyLv,
    rootHarmonyMult,
    pillMult,
    petAuraMult,
    cultivationMult,
    pillPctHpDmg,
    bestiary,
    talent,
    skinCollectionMult,
    ascensionMult,
    trialDominationMult,
    prestigeMult,
    huntApexMult,
    setBonusScale,
    maxEquippedSkills: getMaxEquippedSkills(talent.maxSkillsBonus),
    maxActivePets: getMaxActivePets(talent.maxPetsBonus),
  };
}

function computeStatsFromSnapshot(
  save: SaveData,
  snap: NonEquipSnapshot,
  overrideSlot?: { slot: EquipSlot; item: EquipmentItem | null },
  overrideEquipped?: Partial<Record<EquipSlot, EquipmentItem | null>>
): { stats: ComputedStats; logStrength: number } {
  const {
    base,
    rawCdReduce,
    realmBreakMult,
    rootMult,
    mainRoot,
    subRoot,
    rootSynergyLv,
    rootHarmonyMult,
    pillMult,
    petAuraMult,
    cultivationMult,
    pillPctHpDmg,
    bestiary,
    talent,
    skinCollectionMult,
    ascensionMult,
    trialDominationMult,
    prestigeMult,
    huntApexMult,
    setBonusScale,
    maxEquippedSkills,
    maxActivePets,
  } = snap;

  const flat: Record<StatKey, number> = { ...snap.flat };
  const pct: Record<StatKey, number> = { ...snap.pct };

  const applyMod = (mod: StatModifier, mult = 1): void => {
    const val = mod.value * mult;
    if (mod.kind === 'flat') {
      flat[mod.stat] += val;
    } else {
      pct[mod.stat] += val;
    }
  };

  // 桶 1：装备、槽位淬炼十阶曲线与 8 大流派套装计数
  const setCounts: Record<GearSetId, number> = {
    qinglian: 0,
    jiuxiao: 0,
    xuanwu: 0,
    taixu: 0,
    chiyan: 0,
    youming: 0,
    xuanbing: 0,
    hongmeng: 0,
  };

  for (const slot of SLOT_ORDER) {
    const item =
      overrideEquipped && slot in overrideEquipped
        ? (overrideEquipped[slot] ?? null)
        : overrideSlot && overrideSlot.slot === slot
          ? overrideSlot.item
          : save.equipped[slot];

    const enhLv = save.slotEnhance[slot] ?? 0;
    const enhInfo = getSlotEnhanceInfo(enhLv);
    const enhMult = enhInfo.mult;

    if (item) {
      if (item.setId) {
        setCounts[item.setId] += 1;
      }
      applyMod({
        stat: item.baseMod.stat,
        kind: item.baseMod.kind,
        value: safeMul(item.baseMod.value, enhMult, SAFE_STAT_CAP),
      });
      for (const affix of item.affixes) {
        applyMod(affix);
      }
    } else if (enhLv > 0) {
      const meta = SLOTS[slot];
      flat[meta.primaryStat] += Math.round(safeMul(meta.baseScale * 8, enhInfo.pctBonus, SAFE_STAT_CAP));
    }
  }

  // 流派套装 2/4/6 件效果（星图 setEffectMult 同步放大全部词条及独立乘区）
  const activeSets: ActiveSetStatus[] = [];
  for (const setId of GEAR_SET_ORDER) {
    const count = setCounts[setId];
    if (count <= 0) continue;
    const meta = GEAR_SETS[setId];
    const tier2 = count >= 2;
    const tier4 = count >= 4;
    const tier6 = count >= 6;
    if (tier2) meta.mods2.forEach((m) => applyMod(m, setBonusScale));
    if (tier4) meta.mods4.forEach((m) => applyMod(m, setBonusScale));
    if (tier6) meta.mods6.forEach((m) => applyMod(m, setBonusScale));
    activeSets.push({
      id: setId,
      name: meta.name,
      count,
      tier2Active: tier2,
      tier4Active: tier4,
      tier6Active: tier6,
      bonus2Text: meta.bonus2Text,
      bonus4Text: meta.bonus4Text,
      bonus6Text: meta.bonus6Text,
    });
  }

  let setDmgMult = 1;
  let setHpMult = 1;
  let setSkillMult = 1;
  let setPetMult = 1;
  let setResMult = 1;
  let setPctHpDmg = 0;
  let setCdRefundBonus = 0;
  let setReflectPct = 0;
  let setShieldOnHitPct = 0;
  let setExtraSlash = 0;
  if (setCounts.qinglian >= 4) {
    setDmgMult *= 1 + 0.4 * setBonusScale;
    setPctHpDmg += 0.018 * setBonusScale;
  }
  if (setCounts.qinglian >= 6) {
    setDmgMult *= 1 + 0.65 * setBonusScale;
    setPctHpDmg += 0.024 * setBonusScale;
    setExtraSlash += 0.15;
  }
  if (setCounts.jiuxiao >= 4) {
    setSkillMult *= 1 + 0.45 * setBonusScale;
    setCdRefundBonus += 0.15;
    setPctHpDmg += 0.022 * setBonusScale;
  }
  if (setCounts.jiuxiao >= 6) {
    setSkillMult *= 1 + 0.75 * setBonusScale;
    setCdRefundBonus += 0.12;
    setPctHpDmg += 0.028 * setBonusScale;
  }
  if (setCounts.xuanwu >= 4) {
    setHpMult *= 1 + 0.45 * setBonusScale;
    setReflectPct += 0.04 * setBonusScale;
    setShieldOnHitPct += 0.25;
  }
  if (setCounts.xuanwu >= 6) {
    setHpMult *= 1 + 0.75 * setBonusScale;
    setDmgMult *= 1 + 0.35 * setBonusScale;
    setReflectPct += 0.06 * setBonusScale;
  }
  if (setCounts.taixu >= 4) {
    setPetMult *= 1 + 0.5 * setBonusScale;
    setResMult *= 1 + 0.4 * setBonusScale;
    setPctHpDmg += 0.016 * setBonusScale;
  }
  if (setCounts.taixu >= 6) {
    setPetMult *= 1 + 0.85 * setBonusScale;
    setDmgMult *= 1 + 0.3 * setBonusScale;
    setHpMult *= 1 + 0.3 * setBonusScale;
    setResMult *= 1 + 0.6 * setBonusScale;
    setPctHpDmg += 0.02 * setBonusScale;
  }
  if (setCounts.chiyan >= 4) {
    setDmgMult *= 1 + 0.38 * setBonusScale;
    setPctHpDmg += 0.02 * setBonusScale;
  }
  if (setCounts.chiyan >= 6) {
    setDmgMult *= 1 + 0.68 * setBonusScale;
    setPctHpDmg += 0.026 * setBonusScale;
  }
  if (setCounts.youming >= 4) {
    setDmgMult *= 1 + 0.28 * setBonusScale;
    setHpMult *= 1 + 0.28 * setBonusScale;
    setPctHpDmg += 0.018 * setBonusScale;
  }
  if (setCounts.youming >= 6) {
    setDmgMult *= 1 + 0.55 * setBonusScale;
    setHpMult *= 1 + 0.55 * setBonusScale;
    setPctHpDmg += 0.025 * setBonusScale;
  }
  if (setCounts.xuanbing >= 4) {
    setSkillMult *= 1 + 0.4 * setBonusScale;
    setDmgMult *= 1 + 0.18 * setBonusScale;
    setCdRefundBonus += 0.18;
  }
  if (setCounts.xuanbing >= 6) {
    setSkillMult *= 1 + 0.65 * setBonusScale;
    setDmgMult *= 1 + 0.35 * setBonusScale;
    setCdRefundBonus += 0.14;
  }
  if (setCounts.hongmeng >= 4) {
    setDmgMult *= 1 + 0.26 * setBonusScale;
    setHpMult *= 1 + 0.26 * setBonusScale;
    setSkillMult *= 1 + 0.24 * setBonusScale;
    setPetMult *= 1 + 0.24 * setBonusScale;
    setResMult *= 1 + 0.3 * setBonusScale;
  }
  if (setCounts.hongmeng >= 6) {
    setDmgMult *= 1 + 0.48 * setBonusScale;
    setHpMult *= 1 + 0.48 * setBonusScale;
    setSkillMult *= 1 + 0.45 * setBonusScale;
    setPetMult *= 1 + 0.45 * setBonusScale;
    setResMult *= 1 + 0.45 * setBonusScale;
    setPctHpDmg += 0.02 * setBonusScale;
  }
  const pctHpDmg = Math.min(0.14, talent.pctHpDmg + setPctHpDmg + pillPctHpDmg);
  const skillCdRefundChance = Math.min(0.65, talent.skillCdRefundChance + setCdRefundBonus);
  const extraSlashChance = Math.min(0.85, talent.extraSlashChance + setExtraSlash);

  // 双曲平滑边际递减曲线 + 温和精通转化
  const rawCrit = base.critChance + flat.critChance;
  const critChance = hyperbolicCap(rawCrit, 0.92, 0.45);
  const overflowCritBonus = Math.log1p(Math.max(0, rawCrit - 1.0)) * 0.35;

  const cdReduce = hyperbolicCap(rawCdReduce, 0.55, 0.45);
  const overflowSkillMult = 1 + Math.log1p(Math.max(0, rawCdReduce - 0.8)) * 0.16;

  const rawPen = base.penetration + flat.penetration;
  const penetration = hyperbolicCap(rawPen, 0.82, 0.7);

  const rawCombo = base.comboChance + flat.comboChance;
  const comboChance = hyperbolicCap(rawCombo, 0.78, 0.65);

  const rawDodge = base.dodgeChance + flat.dodgeChance;
  const dodgeChance = hyperbolicCap(rawDodge, 0.76, 0.75);

  const overflowDmgMult = 1 + Math.log1p(Math.max(0, rawPen + rawCombo + rawDodge - 1.5)) * 0.18;

  const rawDr = base.dmgReduce + flat.dmgReduce;
  const dmgReduce = hyperbolicCap(rawDr, 0.8, 0.65);

  const rawLs = base.lifesteal + flat.lifesteal;
  const lifesteal = hyperbolicCap(rawLs, 0.42, 0.45);

  const overflowHpMult = 1 + Math.log1p(Math.max(0, rawDr + rawLs - 1.0)) * 0.18;

  // 四桶汇总：桶 2（境界×修行池）× 桶 3（构筑收藏：图鉴 × 星图 × 套装 × 猎场巅峰 × 法相收藏）× 桶 4（飞升×历练制霸）× 精通微增
  const buildDmgMult = safeMul(
    safeMul(bestiary.dmgMult, talent.dmgMult, SAFE_STAT_CAP),
    setDmgMult * huntApexMult * skinCollectionMult,
    SAFE_STAT_CAP
  );
  const buildHpMult = safeMul(
    safeMul(bestiary.hpMult, talent.hpMult, SAFE_STAT_CAP),
    setHpMult * huntApexMult * skinCollectionMult,
    SAFE_STAT_CAP
  );

  const totalDmgMult = safeMul(
    safeMul(realmBreakMult, cultivationMult, SAFE_STAT_CAP),
    safeMul(buildDmgMult, safeMul(prestigeMult, overflowDmgMult, SAFE_STAT_CAP), SAFE_STAT_CAP),
    SAFE_STAT_CAP
  );
  const totalHpMult = safeMul(
    safeMul(realmBreakMult, cultivationMult, SAFE_STAT_CAP),
    safeMul(buildHpMult, safeMul(prestigeMult, overflowHpMult, SAFE_STAT_CAP), SAFE_STAT_CAP),
    SAFE_STAT_CAP
  );

  const maxHp = Math.max(
    50,
    Math.round(
      safeMul(
        safeMul(base.maxHp + flat.maxHp, 1 + softCapPct(pct.maxHp), SAFE_STAT_CAP),
        totalHpMult,
        SAFE_STAT_CAP
      )
    )
  );
  const finalDmgMult = 1 + softCapPct(base.finalDmgPct + flat.finalDmgPct);
  const rawAtk = Math.max(
    5,
    Math.round(
      safeMul(
        safeMul(base.atk + flat.atk, 1 + softCapPct(pct.atk), SAFE_STAT_CAP),
        totalDmgMult,
        SAFE_STAT_CAP
      )
    )
  );
  const cappedHpToAtk = Math.min(0.06, talent.hpToAtkRatio);
  const hpBonusAtk = cappedHpToAtk > 0 ? Math.round(safeMul(maxHp, cappedHpToAtk, SAFE_STAT_CAP)) : 0;
  const atk = Math.max(5, Math.round(safeMul(rawAtk + hpBonusAtk, finalDmgMult, SAFE_STAT_CAP)));
  // 防御与总气血解耦（遵守防平方悬崖红线），补足修行池 0.55 次幂并与同量纲参考锚点匹配
  const def = Math.max(
    0,
    Math.round(
      safeMul(
        safeMul(base.def + flat.def, 1 + Math.min(3.0, softCapPct(pct.def) * 0.65), SAFE_STAT_CAP),
        safeMul(
          safeMul(realmBreakMult, safePow(cultivationMult, 0.55, SAFE_STAT_CAP), SAFE_STAT_CAP),
          safeMul(prestigeMult, setHpMult, SAFE_STAT_CAP),
          SAFE_STAT_CAP
        ),
        SAFE_STAT_CAP
      )
    )
  );

  const rawCritMult = Math.max(1.5, base.critMult + flat.critMult + overflowCritBonus);
  const critMult =
    rawCritMult <= 2.5 ? rawCritMult : 2.5 + Math.pow(rawCritMult - 2.5, 0.45) * 0.95;
  const atkSpeed = clamp(
    (base.atkSpeed + flat.atkSpeed) * (1 + hyperbolicCap(pct.atkSpeed, 2.8, 1.8)),
    0.6,
    4.8
  );

  // 修为与灵石收益双曲平滑封顶：保底随投入持续增长，杜绝高层几百倍修石膨胀（单层狂升几十级）
  const rawRes = safeMul(safeMul(bestiary.resMult, talent.resMult, SAFE_STAT_CAP), ascensionMult, SAFE_STAT_CAP);
  const qiRaw =
    Math.max(0, flat.qiGainPct) +
    Math.log1p(Math.max(0, rawRes - 1)) * 0.65 +
    Math.max(0, setResMult - 1) * 1.2;
  const qiGainMult = 1 + hyperbolicCap(qiRaw, 4.5, 4.0);
  const stoneRaw =
    Math.max(0, flat.stoneGainPct) +
    Math.log1p(Math.max(0, rawRes - 1)) * 0.9 +
    Math.max(0, setResMult - 1) * 1.5;
  const stoneGainMult = 1 + hyperbolicCap(stoneRaw, 9.0, 5.5);
  const rawDropLuck = base.dropLuck + flat.dropLuck;
  const dropLuck = hyperbolicCap(rawDropLuck, 6.0, 4.5);
  // 神通/灵兽基础词条走 0.22 软缩，星图基石真独立乘区（skillMoreMult / petMoreMult）原汁原味独立相乘
  const rawSkillBase = 1 + Math.max(0, base.skillPowerPct + flat.skillPowerPct);
  const skillAddBoost = 1 + Math.max(0, talent.skillMult / Math.max(1, talent.skillMoreMult) - 1) * 0.25;
  const skillPowerMult = Math.max(
    1,
    Math.min(
      1e40,
      Math.pow(rawSkillBase, 0.22) * skillAddBoost * talent.skillMoreMult * setSkillMult * overflowSkillMult
    )
  );
  const rawPetBase = 1 + Math.max(0, base.petPowerPct + flat.petPowerPct);
  const petAddBoost = 1 + Math.max(0, talent.petMult / Math.max(1, talent.petMoreMult) - 1) * 0.25;
  const petPowerMult = Math.max(
    1,
    Math.min(1e40, Math.pow(rawPetBase, 0.22) * petAddBoost * talent.petMoreMult * setPetMult)
  );

  // 计算灵兽等效输出占比（让灵兽威力/套装/攻速在战力与一键换装中真实计权）
  const activePetList: PetId[] =
    save.activePets && save.activePets.length > 0
      ? save.activePets.filter((id) => (save.pets[id] ?? 0) > 0)
      : save.activePet && (save.pets[save.activePet] ?? 0) > 0
        ? [save.activePet]
        : [];
  let petDpsShare = (petPowerMult - 1) * 0.14;
  if (activePetList.length > 0) {
    const leadInterval = Math.max(1.1, PETS[activePetList[0]].attackInterval * (1 - talent.petSpeedBoost));
    let cycleMult = 0;
    for (const pid of activePetList) {
      const pMeta = PETS[pid];
      const pLv = save.pets[pid] ?? 0;
      const aoeFactor = 1 + Math.max(0, pMeta.aoeTargets - 1) * 0.25;
      cycleMult += pMeta.attackMult(softActionScale(pLv)) * aoeFactor;
    }
    const petRelToAuto = (cycleMult * petPowerMult) / Math.max(0.5, leadInterval * atkSpeed);
    petDpsShare = Math.min(8.0, petRelToAuto * 0.65);
  }

  // 计算五行主副相生对攻防的真实等效权重
  const synParams = ELEMENT_SYNERGY_MAP[mainRoot].getParams(rootSynergyLv);
  let synergyDpsFactor = 1;
  let synergySurvFactor = 1;
  if (mainRoot === 'metal') {
    synergyDpsFactor = 1 + (comboChance + extraSlashChance) * synParams.secondaryVal * 0.45 + synParams.primaryVal * 0.12;
  } else if (mainRoot === 'water') {
    synergyDpsFactor = 1 + (activePetList.length > 0 ? synParams.secondaryVal * 0.22 : 0.04);
    synergySurvFactor = 1 + synParams.primaryVal * 1.4;
  } else if (mainRoot === 'wood') {
    synergyDpsFactor = 1 + synParams.primaryVal * (activePetList.length > 0 ? 0.28 : 0.12);
  } else if (mainRoot === 'fire') {
    synergyDpsFactor = 1 + synParams.secondaryVal * 0.72;
    synergySurvFactor = 1 + synParams.primaryVal * 1.6;
  } else if (mainRoot === 'earth') {
    synergyDpsFactor = 1 + synParams.primaryVal * 0.18;
    synergySurvFactor = 1 + synParams.secondaryVal * 1.8;
  }

  const totalReflectPct = Math.min(0.14, setReflectPct + talent.thornsReflectPct);
  const avgCritFactor = 1 + critChance * (critMult - 1);
  const comboFactor = 1 + comboChance * 0.75 + extraSlashChance * 0.65;
  const penFactor = 1 + penetration * 0.55;
  const pctHpFactor = 1 + pctHpDmg * 4.0;
  const mechDpsFactor =
    (1 + talent.swordIntentPerStack * 6.5) *
    (1 + talent.bossDmgBonus * 0.35 + talent.bossExecutePct * 0.22) *
    (1 + talent.critLightningChance * critChance * 0.48) *
    (1 + talent.skillEchoChance * 0.32) *
    (1 + talent.skillPetFollowupChance * (activePetList.length > 0 ? 0.32 : 0.05)) *
    (1 + talent.shieldDmgBonus * (talent.overhealShieldRatio > 0 || setShieldOnHitPct > 0 || mainRoot === 'fire' ? 0.62 : 0.2));
  const skillAndPetFactor =
    1 +
    (skillPowerMult - 1) * 0.42 +
    cdReduce * 0.38 +
    skillCdRefundChance * 0.24 +
    talent.petCdHaste * (activePetList.length > 0 ? 0.14 : 0) +
    petDpsShare;

  const effectiveDps = safeMul(
    safeMul(atk, atkSpeed * avgCritFactor * comboFactor * penFactor, SAFE_STAT_CAP),
    pctHpFactor * mechDpsFactor * skillAndPetFactor * synergyDpsFactor,
    SAFE_STAT_CAP
  );

  // 战力护体减伤与实战共用同一函数与同量纲参考锚点
  const refFloor = Math.max(1, save.floor);
  const playerDefMit = calcArmorMitigation(def, getPlayerDefReferenceK(refFloor), 0.12, true);
  const survivability = safeMul(
    safeMul(
      maxHp,
      (1 / Math.max(0.18, playerDefMit)) *
        (1 + lifesteal * 1.8) *
        (1 + talent.overhealShieldRatio * 0.35 + totalReflectPct * 1.5) *
        synergySurvFactor,
      SAFE_STAT_CAP
    ),
    1 / Math.max(0.09, (1 - dmgReduce) * (1 - dodgeChance * 0.85)),
    SAFE_STAT_CAP
  );

  // 对数空间几何平均强度（永不在 1e154² 处溢出成 Infinity）
  const logStrength = safeLog10GeoMean(effectiveDps, survivability);
  const combatPower = calcCombatPowerFromLogStrength(logStrength);

  return {
    stats: {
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
      trialDominationMult,
      overflowDmgMult,
      overflowHpMult,
      overflowCritBonus,
      maxEquippedSkills,
      maxActivePets,
      extraSlashChance,
      skillCdRefundChance,
      petSpeedBoost: talent.petSpeedBoost,
      pctHpDmg,
      setDmgMult,
      setHpMult,
      setSkillMult,
      setPetMult,
      setResMult,
      setBonusScale,
      setReflectPct: totalReflectPct,
      setShieldOnHitPct,
      mainRoot,
      subRoot,
      rootSynergyLv,
      rootHarmonyMult,
      chaosInfusionLevel: talent.chaosInfusionLevel,
      chaosInfusionMult: talent.chaosInfusionMult,
      swordIntentPerStack: talent.swordIntentPerStack,
      bossDmgBonus: talent.bossDmgBonus,
      bossExecutePct: talent.bossExecutePct,
      petCdHaste: talent.petCdHaste,
      skillPetFollowupChance: talent.skillPetFollowupChance,
      overhealShieldRatio: talent.overhealShieldRatio,
      shieldDmgBonus: talent.shieldDmgBonus,
      critLightningChance: talent.critLightningChance,
      skillEchoChance: talent.skillEchoChance,
      bossDoubleLootChance: talent.bossDoubleLootChance,
      offlineMult: talent.offlineMult,
      extraOfflineHours: talent.extraOfflineHours,
    },
    logStrength,
  };
}

function comparePowerDelta(
  cand: { stats: ComputedStats; logStrength: number },
  base: { stats: ComputedStats; logStrength: number }
): number {
  const diff = cand.stats.combatPower - base.stats.combatPower;
  if (diff !== 0) return diff;
  const rel = cand.logStrength - base.logStrength;
  if (Math.abs(rel) > 1e-6) return rel > 0 ? 1 : -1;
  return 0;
}

export function computePlayerStats(
  save: SaveData,
  overrideSlot?: { slot: EquipSlot; item: EquipmentItem | null }
): ComputedStats {
  const snap = buildNonEquipSnapshot(save);
  return computeStatsFromSnapshot(save, snap, overrideSlot).stats;
}

/**
 * 统一实战期望秒伤评估（供离线收益、智能回退、古剑/镇妖塔仿真共用同一真相源，涵盖普攻/连击/神通/灵兽/星图/五行/斩神）
 */
export function estimatePlayerDpsForFloor(
  save: SaveData,
  stats: ComputedStats,
  targetFloor: number,
  targetDef?: number,
  targetMaxHp?: number,
  isBoss = false
): number {
  const f = Math.max(1, targetFloor);
  const pMult = enemyPowerMult(f);
  const enemyDef =
    targetDef ?? safeMul(safeMul(80 * getEarlyDefRamp(f), levelScale(f), SAFE_STAT_CAP), pMult, SAFE_STAT_CAP);
  const kPlayer = safeMul(
    safeMul(120, levelScale(Math.max(1, save.playerLevel)), SAFE_STAT_CAP),
    pMult,
    SAFE_STAT_CAP
  );
  const pMit = calcArmorMitigation(enemyDef, kPlayer, stats.penetration, false);

  const avgCrit = 1 + stats.critChance * (stats.critMult - 1);
  const comboBoost = 1 + stats.comboChance * 0.75 + stats.extraSlashChance * 0.65;

  // 灵兽期望秒伤
  const activePets: PetId[] =
    save.activePets && save.activePets.length > 0
      ? save.activePets.filter((id) => (save.pets[id] ?? 0) > 0)
      : save.activePet && (save.pets[save.activePet] ?? 0) > 0
        ? [save.activePet]
        : [];
  let petDpsShare = 0;
  if (activePets.length > 0) {
    const leadInterval = Math.max(1.1, PETS[activePets[0]].attackInterval * (1 - stats.petSpeedBoost));
    let cycleMult = 0;
    for (const pid of activePets) {
      cycleMult += PETS[pid].attackMult(softActionScale(save.pets[pid] ?? 0));
    }
    petDpsShare = Math.min(8, (cycleMult * stats.petPowerMult) / Math.max(0.5, leadInterval * stats.atkSpeed) * 0.85);
  }

  const syn = ELEMENT_SYNERGY_MAP[stats.mainRoot].getParams(stats.rootSynergyLv);
  const synMult =
    stats.mainRoot === 'metal'
      ? 1 + (stats.comboChance + stats.extraSlashChance) * syn.secondaryVal * 0.45
      : stats.mainRoot === 'wood'
        ? 1 + syn.primaryVal * (activePets.length > 0 ? 0.3 : 0.14)
        : stats.mainRoot === 'fire'
          ? 1 + syn.secondaryVal * 0.72
          : stats.mainRoot === 'water'
            ? 1 + (activePets.length > 0 ? syn.secondaryVal * 0.22 : 0.04)
            : 1 + syn.primaryVal * 0.18;

  const mechMult =
    (1 + stats.swordIntentPerStack * 6.5) *
    (isBoss ? 1 + stats.bossDmgBonus : 1) *
    (1 + stats.critLightningChance * stats.critChance * 0.45) *
    (1 + stats.skillEchoChance * 0.32) *
    (1 + stats.skillPetFollowupChance * (activePets.length > 0 ? 0.3 : 0)) *
    (1 + stats.shieldDmgBonus * (stats.overhealShieldRatio > 0 || stats.setShieldOnHitPct > 0 || stats.mainRoot === 'fire' ? 0.6 : 0.15));

  const skillFactor =
    1 +
    (stats.skillPowerMult - 1) * 0.42 +
    stats.cdReduce * 0.38 +
    stats.skillCdRefundChance * 0.22 +
    0.35 +
    petDpsShare;

  const baseDps = safeMul(
    safeMul(stats.atk, stats.atkSpeed * avgCrit * comboBoost * pMit, SAFE_STAT_CAP),
    skillFactor * mechMult * synMult,
    SAFE_STAT_CAP
  );

  let pctDps = 0;
  if (stats.pctHpDmg > 0 && targetMaxHp && targetMaxHp > 0) {
    const bossFactor = isBoss ? 0.28 : 0.75;
    const capPerHit = safeMul(stats.atk, isBoss ? 2.5 : 3.5, SAFE_STAT_CAP);
    const perHitPct = Math.min(capPerHit, safeMul(targetMaxHp, stats.pctHpDmg * bossFactor, SAFE_STAT_CAP));
    pctDps = safeMul(perHitPct, stats.atkSpeed * (1 + stats.comboChance * 0.35), SAFE_STAT_CAP);
  }
  return Math.max(1, safeNum(baseDps + pctDps, 1, SAFE_STAT_CAP));
}

export interface BestLoadoutResult {
  loadout: Record<EquipSlot, EquipmentItem | null>;
  changedSlots: EquipSlot[];
  powerDelta: number;
}

/**
 * 套装感知的最优配装求解器（<0.4ms）：
 * 评估「纯散件最优」+「8 大套装各自 4 件套最优」+「2+2/4+2 混搭」，
 * 彻底解决单槽位贪心无法从散件凑出 4 件套、以及无法从旧 4 件套换代到高阶新 4 件套的缺陷。
 */
export function findBestLoadout(save: SaveData): BestLoadoutResult {
  const snap = buildNonEquipSnapshot(save);
  const currentRes = computeStatsFromSnapshot(save, snap);

  // 为每个槽位收集可选装备（当前穿戴 + 背包可穿戴），按单件独立评分挑出“纯最强 + 每个套装的最强件”
  const perSlotBest = {} as Record<EquipSlot, EquipmentItem | null>;
  const perSlotBySet = {} as Record<EquipSlot, Map<GearSetId, EquipmentItem>>;

  // 用无套装基准评估单件绝对面板强度，便于在套装内部挑最强件
  const nakedEquipped: Record<EquipSlot, EquipmentItem | null> = {
    weapon: null,
    armor: null,
    seal: null,
    jade: null,
    boots: null,
    artifact: null,
  };
  const itemRankScore = new Map<string, number>();

  for (const slot of SLOT_ORDER) {
    const pool: EquipmentItem[] = [];
    const cur = save.equipped[slot];
    if (cur) pool.push(cur);
    for (const it of save.bag) {
      if (it.slot === slot && canEquipItem(save, it)) {
        pool.push(it);
      }
    }
    const setMap = new Map<GearSetId, EquipmentItem>();
    let bestAny: EquipmentItem | null = cur;
    let bestAnyScore = -Infinity;

    for (const it of pool) {
      const ev = computeStatsFromSnapshot(save, snap, undefined, { ...nakedEquipped, [slot]: it });
      const sc = ev.logStrength;
      itemRankScore.set(it.id, sc);
      if (sc > bestAnyScore) {
        bestAnyScore = sc;
        bestAny = it;
      }
      if (it.setId) {
        const prevSet = setMap.get(it.setId);
        if (!prevSet || sc > (itemRankScore.get(prevSet.id) ?? -Infinity)) {
          setMap.set(it.setId, it);
        }
      }
    }
    perSlotBest[slot] = bestAny;
    perSlotBySet[slot] = setMap;
  }

  let bestLoadout: Record<EquipSlot, EquipmentItem | null> = { ...save.equipped };
  let bestRes = currentRes;

  const tryCandidate = (cand: Record<EquipSlot, EquipmentItem | null>): void => {
    const res = computeStatsFromSnapshot(save, snap, undefined, cand);
    if (comparePowerDelta(res, bestRes) > 0) {
      bestRes = res;
      bestLoadout = { ...cand };
    }
  };

  // 1. 纯最强散件组合 + 从当前装备做单轮贪心微调
  tryCandidate(perSlotBest);
  {
    const greedy: Record<EquipSlot, EquipmentItem | null> = { ...save.equipped };
    for (const slot of SLOT_ORDER) {
      const curItem = greedy[slot];
      let bestSlotItem = curItem;
      let bestSlotRes = computeStatsFromSnapshot(save, snap, undefined, greedy);
      const candidates: EquipmentItem[] = [];
      if (perSlotBest[slot]) candidates.push(perSlotBest[slot]!);
      for (const it of perSlotBySet[slot].values()) candidates.push(it);
      for (const candIt of candidates) {
        if (candIt.id === curItem?.id) continue;
        const probe = { ...greedy, [slot]: candIt };
        const res = computeStatsFromSnapshot(save, snap, undefined, probe);
        if (comparePowerDelta(res, bestSlotRes) > 0) {
          bestSlotRes = res;
          bestSlotItem = candIt;
        }
      }
      greedy[slot] = bestSlotItem;
    }
    tryCandidate(greedy);
  }

  // 2. 枚举 8 大套装各自的最优 4 件套（+ 剩余 2 槽顺带凑 2 件套）与最优 2 件套
  for (const setId of GEAR_SET_ORDER) {
    const availSlots = SLOT_ORDER.filter((sl) => perSlotBySet[sl].has(setId));
    if (availSlots.length < 2) continue;

    // 按“换上该套装件相对纯最强散件的面板牺牲最小”排序
    const sorted = [...availSlots].sort((a, b) => {
      const lossA =
        (itemRankScore.get(perSlotBest[a]?.id ?? '') ?? 0) -
        (itemRankScore.get(perSlotBySet[a].get(setId)!.id) ?? 0);
      const lossB =
        (itemRankScore.get(perSlotBest[b]?.id ?? '') ?? 0) -
        (itemRankScore.get(perSlotBySet[b].get(setId)!.id) ?? 0);
      return lossA - lossB;
    });

    // 2 件套候选
    const cand2: Record<EquipSlot, EquipmentItem | null> = { ...perSlotBest };
    for (let i = 0; i < 2; i += 1) {
      cand2[sorted[i]] = perSlotBySet[sorted[i]].get(setId)!;
    }
    tryCandidate(cand2);

    // 4 件套候选（+ 尝试在剩余 2 槽凑第二个 2 件套）
    if (sorted.length >= 4) {
      const cand4: Record<EquipSlot, EquipmentItem | null> = { ...perSlotBest };
      const picked4 = new Set<EquipSlot>(sorted.slice(0, 4));
      for (const sl of picked4) {
        cand4[sl] = perSlotBySet[sl].get(setId)!;
      }
      tryCandidate(cand4);

      const remSlots = SLOT_ORDER.filter((sl) => !picked4.has(sl));
      if (remSlots.length === 2) {
        for (const subSet of GEAR_SET_ORDER) {
          if (subSet === setId) continue;
          const s0 = perSlotBySet[remSlots[0]].get(subSet);
          const s1 = perSlotBySet[remSlots[1]].get(subSet);
          if (s0 && s1) {
            tryCandidate({ ...cand4, [remSlots[0]]: s0, [remSlots[1]]: s1 });
          }
        }
      }
    }

    // 6 件套完整候选（一键换装自动评估 6 件套 vs 4+2 vs 散件）
    if (sorted.length >= 6) {
      const cand6: Record<EquipSlot, EquipmentItem | null> = { ...perSlotBest };
      for (const sl of sorted) {
        cand6[sl] = perSlotBySet[sl].get(setId)!;
      }
      tryCandidate(cand6);
    }
  }

  const changedSlots = SLOT_ORDER.filter(
    (sl) => (bestLoadout[sl]?.id ?? null) !== (save.equipped[sl]?.id ?? null)
  );
  return {
    loadout: bestLoadout,
    changedSlots,
    powerDelta: comparePowerDelta(bestRes, currentRes),
  };
}

/** 单次预计算非装备基底快照，支持背包排序/批量炼化时以 <0.5ms 批量评估上百件装备战力差 */
export function createPowerDeltaEvaluator(save: SaveData): (item: EquipmentItem) => number {
  const snap = buildNonEquipSnapshot(save);
  const base = computeStatsFromSnapshot(save, snap);
  return (item: EquipmentItem): number =>
    comparePowerDelta(computeStatsFromSnapshot(save, snap, { slot: item.slot, item }), base);
}

export function evaluateItemScore(item: Pick<EquipmentItem, 'baseMod' | 'affixes' | 'setId'>): number {
  const flatWeight = (m: StatModifier): number => {
    switch (m.stat) {
      case 'atk':
        return m.kind === 'flat' ? safeMul(m.value, 5.2, SAFE_STAT_CAP) : 0;
      case 'maxHp':
        return m.kind === 'flat' ? safeMul(m.value, 0.62, SAFE_STAT_CAP) : 0;
      case 'def':
        return m.kind === 'flat' ? safeMul(m.value, 4.4, SAFE_STAT_CAP) : 0;
      default:
        return 0;
    }
  };
  const pctWeight = (m: StatModifier): number => {
    switch (m.stat) {
      case 'atk':
        return m.kind === 'pct' ? m.value * 0.48 : 0;
      case 'maxHp':
        return m.kind === 'pct' ? m.value * 0.26 : 0;
      case 'def':
        return m.kind === 'pct' ? m.value * 0.24 : 0;
      case 'critChance':
        return m.value * 0.95;
      case 'critMult':
        return m.value * 0.36;
      case 'atkSpeed':
        return m.value * 0.62;
      case 'lifesteal':
        return m.value * 0.76;
      case 'penetration':
        return m.value * 0.82;
      case 'comboChance':
        return m.value * 0.86;
      case 'dodgeChance':
        return m.value * 0.72;
      case 'dmgReduce':
        return m.value * 0.78;
      case 'skillPowerPct':
        return m.value * 0.42;
      case 'petPowerPct':
        return m.value * 0.31;
      case 'finalDmgPct':
        return m.value * 0.92;
      case 'qiGainPct':
        return m.value * 0.22;
      case 'stoneGainPct':
        return m.value * 0.21;
      case 'dropLuck':
        return m.value * 0.19;
    }
  };
  let flatSum = flatWeight(item.baseMod);
  let pctSum = pctWeight(item.baseMod) + (item.setId ? 0.08 : 0);
  for (const a of item.affixes) {
    flatSum = Math.min(SAFE_STAT_CAP, flatSum + flatWeight(a));
    pctSum += pctWeight(a);
  }
  const raw = safeMul(Math.max(1, flatSum), 1 + Math.max(0, pctSum), SAFE_STAT_CAP);
  return Math.min(SAFE_STAT_CAP, Math.max(1, Math.round(raw)));
}

export function getEquipPowerDelta(save: SaveData, item: EquipmentItem): number {
  const snap = buildNonEquipSnapshot(save);
  const current = computeStatsFromSnapshot(save, snap);
  const candidate = computeStatsFromSnapshot(save, snap, { slot: item.slot, item });
  return comparePowerDelta(candidate, current);
}
