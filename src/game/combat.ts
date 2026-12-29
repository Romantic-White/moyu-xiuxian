import { formatNum } from '../ui/format';
import { getBestiaryStar, invalidateBestiaryCache } from './bestiary';
import {
  doesElementCounter,
  getActiveSkillCombos,
  getRealmEcology,
  getRealmEcologyBySlot,
  getSkillAwakening,
  PET_ROLE_META,
  rollBossTraits,
  SKILL_COMBOS,
  SKILL_SCHOOL_MAP,
  SKILL_SCHOOL_META,
  type SkillComboId,
} from './builds';
import {
  AUTO_BREAKTHROUGH_UNLOCK_LEVEL,
  calcArmorMitigation,
  CLASSIC_REALM_LEVEL_CAP,
  ELEMENT_SYNERGY_MAP,
  ENDLESS_SOVEREIGNS,
  enemyPowerMult,
  floorEconScale,
  getBreakthroughConfig,
  getEarlyDefRamp,
  getEarlyHpRamp,
  getEnemyHpGapMult,
  getFieldMobHerb,
  getFloorQiDecay,
  getHerbTrialConfig,
  getHuntTrialConfig,
  getPlayerDefReferenceK,
  getQiRequired,
  getSecretRealmByIndex,
  getSecretRealmTheme,
  getSwordTrialConfig,
  getTowerStageConfig,
  getTrialQiReward,
  getTrialStoneReward,
  HUNT_TRIALS,
  isAtTribulationCap,
  levelScale,
  MONSTER_RARITIES,
  PASSIVE_SKILL_ORDER,
  PETS,
  RARITIES,
  SKILLS,
  softActionScale,
  SWORD_TRIALS,
  TOWER_STAGES,
} from './data';
import { generateEquipment, getSalvageValue } from './loot';
import {
  D,
  Decimal,
  type DecimalSource,
  decAdd,
  decMax,
  decMin,
  decMul,
  decRatio,
  decRound,
  decSub,
  ONE,
  safeDec,
  ZERO,
} from './mathSafe';
import {
  canEquipItem,
  computePlayerStats,
  createPowerDeltaEvaluator,
  estimatePlayerDpsForFloor,
  getEquipPowerDelta,
} from './stats';
import type {
  ActiveSkillId,
  ArtifactInscriptionId,
  BigNum,
  BossTraitId,
  BountyKind,
  ComputedStats,
  DamageMeterMode,
  DamageMeterState,
  DamageSourceCategory,
  EnemyState,
  EquipmentItem,
  GearSetId,
  NatalArtifactId,
  OfflineReport,
  PetId,
  RarityId,
  RuntimeState,
  SaveData,
  SkillId,
  VisualEvent,
} from './types';
import {
  CAVE_ARRAYS,
  ENCOUNTER_INTERVAL_SEC,
  getMaxArtifactInscriptions,
  getMaxEncounterSlips,
  getSectBossDaoYunDrop,
  getSectDaoYunPerMin,
  getSectDiscipleBonuses,
  hasCompletedVow,
  hasSectLaw,
  isVowActive,
  NATAL_ARTIFACTS,
  SECT_DOCTRINES,
  summarizeTempBuffs,
} from './worldSystems';

export const BOSS_TIME_LIMIT = 50;
export const TOWER_TIME_LIMIT = 60;
const RECOVER_DURATION = 2.8;
const FLOOR_ADVANCE_DELAY = 0.5;
const OVERKILL_LEAP_TRANSITION_DELAY = 0.16;
const FAST_CLIMB_TRANSITION_DELAY = 0.08;
const WAVE_TRANSITION_DELAY = 0.18;
const ASCENSION_START_PCT = 0.25;
const ASCENSION_LEAP_PCT = 0.1;
const ASCENSION_START_READINESS = 1.35;
const ASCENSION_FAST_CLIMB_READINESS = 1.2;
const ASCENSION_LEAP_READINESS = 1.28;
const OVERKILL_TRIGGER_READINESS = 1.55;
const OVERKILL_TARGET_READINESS = 1.28;
const OVERKILL_BOSS_SKIP_READINESS = 1.75;
const MUTANT_SPAWN_CHANCE = 0.08;
let enemyUid = 1;

export interface DamageMeterAttribution {
  key: string;
  label: string;
  category: DamageSourceCategory;
  color: string;
}

interface PreComboSplit {
  meter: DamageMeterAttribution;
  ampMult?: number;
  flatBonus?: Decimal;
}

const METER_BASIC_ATTACK: DamageMeterAttribution = {
  key: 'basic:attack',
  label: '普攻斩击',
  category: 'basic',
  color: '#68d9bb',
};
const METER_BASIC_COMBO: DamageMeterAttribution = {
  key: 'basic:combo',
  label: '飞剑连击',
  category: 'basic',
  color: '#78e8ff',
};
const METER_FINGER_SWORD: DamageMeterAttribution = {
  key: 'basic:finger_sword',
  label: '指尖剑气',
  category: 'basic',
  color: '#78f5ff',
};
const METER_BASIC_INTENT: DamageMeterAttribution = {
  key: 'basic:intent',
  label: '剑意爆发',
  category: 'basic',
  color: '#ffe078',
};
const METER_COMBO_ROOT_SYN: DamageMeterAttribution = {
  key: 'combo:root_syn',
  label: '五行相生',
  category: 'combo',
  color: '#7ef2c8',
};
const METER_PET_FOUR_BEASTS: DamageMeterAttribution = {
  key: 'pet:four_beasts',
  label: '四象镇天合击',
  category: 'pet',
  color: '#ff9c6e',
};
const METER_ARTIFACT_TEN_KILL: DamageMeterAttribution = {
  key: 'artifact:ten_kill',
  label: '真言·十斩天劫',
  category: 'artifact',
  color: '#c99dff',
};
const METER_SET_REFLECT: DamageMeterAttribution = {
  key: 'set:reflect',
  label: '玄甲反震',
  category: 'set_reflect',
  color: '#7ad8ff',
};
const METER_SET_DOT: DamageMeterAttribution = {
  key: 'set:dot',
  label: '灼烧/感电',
  category: 'set_reflect',
  color: '#ff8d5c',
};
const METER_SET_LIGHTNING: DamageMeterAttribution = {
  key: 'set:lightning',
  label: '会心/九霄天雷',
  category: 'set_reflect',
  color: '#c89eff',
};
const METER_SET_EXECUTE: DamageMeterAttribution = {
  key: 'set:execute',
  label: '斩神/妖王斩杀',
  category: 'set_reflect',
  color: '#ff6e7f',
};
const METER_SET_SHATTER: DamageMeterAttribution = {
  key: 'set:shatter',
  label: '玄冰碎冰/青莲剑气',
  category: 'set_reflect',
  color: '#8be6ff',
};
const METER_SET_HONGMENG: DamageMeterAttribution = {
  key: 'set:hongmeng',
  label: '鸿蒙共振',
  category: 'set_reflect',
  color: '#a8fff8',
};

function getSkillMeter(skillId: ActiveSkillId): DamageMeterAttribution {
  return {
    key: `skill:${skillId}`,
    label: SKILLS[skillId].name,
    category: 'skill',
    color: SKILL_SCHOOL_META[SKILL_SCHOOL_MAP[skillId]].color,
  };
}

function getComboMeter(comboId: SkillComboId): DamageMeterAttribution {
  const def = SKILL_COMBOS[comboId];
  return {
    key: `combo:${comboId}`,
    label: def.name,
    category: 'combo',
    color: def.color,
  };
}

function getPetMeter(petId: PetId): DamageMeterAttribution {
  return {
    key: `pet:${petId}`,
    label: PETS[petId].name,
    category: 'pet',
    color: PET_ROLE_META[petId].color,
  };
}

function getArtifactMeter(natalId: NatalArtifactId): DamageMeterAttribution {
  const def = NATAL_ARTIFACTS[natalId] ?? NATAL_ARTIFACTS.bamboo_swords;
  return {
    key: `artifact:${natalId}`,
    label: def.name,
    category: 'artifact',
    color: def.color,
  };
}

export function createEmptyDamageMeter(
  mode: DamageMeterMode = 'session',
  bossName?: string
): DamageMeterState {
  return {
    mode,
    startedAt: Date.now(),
    totalDamage: ZERO,
    ...(bossName ? { bossName } : {}),
    entries: {},
  };
}

export function recordMeterDamage(
  runtime: RuntimeState,
  key: string,
  label: string,
  category: DamageSourceCategory,
  color: string,
  damage: BigNum,
  isCrit = false
): void {
  try {
    if (!runtime || !key) return;
    const dmg = safeDec(damage, 0);
    if (dmg.lte(0)) return;
    if (!runtime.damageMeter) {
      runtime.damageMeter = createEmptyDamageMeter('session');
    }
    const meter = runtime.damageMeter;
    meter.totalDamage = decAdd(safeDec(meter.totalDamage, 0), dmg);
    const existing = meter.entries[key];
    if (existing) {
      existing.totalDamage = decAdd(safeDec(existing.totalDamage, 0), dmg);
      existing.hits += 1;
      if (isCrit) existing.crits += 1;
    } else {
      meter.entries[key] = {
        key,
        label,
        category,
        color,
        totalDamage: dmg,
        hits: 1,
        crits: isCrit ? 1 : 0,
      };
    }
  } catch {
    // 零抛错保证，绝不中断主战斗循环
  }
}

export function syncBossDamageMeterOnSpawn(runtime: RuntimeState, enemies: EnemyState[]): void {
  if (runtime.damageMeter?.mode !== 'boss') return;
  const primaryBoss = enemies.find((e) => e.isBoss);
  if (primaryBoss) {
    runtime.damageMeter = createEmptyDamageMeter('boss', primaryBoss.name);
  }
}

function assignWaveEnemies(runtime: RuntimeState, enemies: EnemyState[]): void {
  runtime.enemies = enemies;
  syncBossDamageMeterOnSpawn(runtime, enemies);
}

function getArmorKMult(floor: number): Decimal {
  return enemyPowerMult(Math.max(1, floor));
}

function bumpWaveGeneration(runtime: RuntimeState): void {
  runtime.waveGeneration = (runtime.waveGeneration ?? 0) + 1;
}

function getSetTier(stats: ComputedStats, setId: GearSetId): 0 | 2 | 4 | 6 {
  return stats.setTiers[setId] ?? 0;
}

function addBloodFury(runtime: RuntimeState, stacks = 1, duration = 8.0): void {
  if (stacks <= 0) return;
  runtime.bloodFuryStacks = Math.min(15, (runtime.bloodFuryStacks ?? 0) + stacks);
  runtime.bloodFuryTimer = Math.max(runtime.bloodFuryTimer ?? 0, duration);
}

function hasInscription(stats: ComputedStats, id: ArtifactInscriptionId): boolean {
  return stats.inscriptionSet.has(id);
}

/** 立刻引爆「万剑天威」剑势狂热状态（10s：技能冷却 ×2、攻速 +45%、最终伤害 +60%） */
export function triggerFeverEruption(runtime: RuntimeState, cb: TickCallbacks): void {
  runtime.feverGauge = 0;
  runtime.feverTimer = 10;
  runtime.feverIdleSec = 0;
  cb.onVisual({ type: 'fever_erupt', label: '万剑天威 · 暴走时刻' });
  cb.onBountyProgress?.('fever_trigger', 1);
}

/** 积攒剑势狂热能量（狂热期间不再充能；满 100 立即爆发万剑天威） */
export function addFeverCharge(runtime: RuntimeState, amount: number, cb: TickCallbacks): void {
  if ((runtime.feverTimer ?? 0) > 0 || amount <= 0) return;
  runtime.feverIdleSec = 0;
  const next = (runtime.feverGauge ?? 0) + amount;
  if (next >= 100) {
    triggerFeverEruption(runtime, cb);
  } else {
    runtime.feverGauge = next;
  }
}

function getEffectiveEquippedSkills(save: SaveData): ActiveSkillId[] {
  if (isVowActive(save, 'one_skill')) {
    return save.equippedSkills.slice(0, 1);
  }
  return save.equippedSkills;
}

function getSectEssenceBoost(save: SaveData): number {
  if (!save.sect?.founded) return 1;
  const doc = SECT_DOCTRINES[save.sect.doctrine];
  const disc = getSectDiscipleBonuses(save.sect);
  return 1 + (doc?.essenceGainBonus ?? 0) + disc.forgeEssenceBonus;
}

function getSectHerbBoost(save: SaveData): number {
  if (!save.sect?.founded) return 1;
  const doc = SECT_DOCTRINES[save.sect.doctrine];
  const disc = getSectDiscipleBonuses(save.sect);
  return 1 + (doc?.herbGainBonus ?? 0) + disc.pillQiHerbBonus;
}

function getSectBossDaoYunBoost(save: SaveData): number {
  if (!save.sect?.founded) return 1;
  const doc = SECT_DOCTRINES[save.sect.doctrine];
  const disc = getSectDiscipleBonuses(save.sect);
  return (1 + (doc?.daoYunBonus ?? 0)) * (1 + disc.slackDaoYunBonus);
}

/** 计算单件装备炼化产出的法宝灵韵（受洞府淬器阵 +60%、真言应龙赐福 +50% 及宗门器宗/炼器宗师增幅） */
export function getSalvageEssenceValue(save: SaveData, item: EquipmentItem): Decimal {
  const caveFocus = save.cave?.arrayFocus ?? 'qi';
  const forgeBoost = caveFocus === 'forge' ? 1 + CAVE_ARRAYS.forge.essenceGainBonus : 1;
  const maxInsc = getMaxArtifactInscriptions(save);
  const activeInsc = (save.natalArtifact?.inscriptions ?? []).slice(0, maxInsc);
  const luckyBoost = activeInsc.includes('lucky_dragon') ? 1.5 : 1;
  const sectBoost = getSectEssenceBoost(save);
  const floor = Math.max(1, item.itemLevel || save.floor || 1);
  const raw = (item.rarity + 1) * (1 + floor * 0.02) * forgeBoost * luckyBoost * sectBoost;
  return decMax(ONE, decRound(raw));
}

/** 计算斩杀妖王产出的法宝灵韵（平滑随层数递增，受淬器阵 / 应龙赐福 / 极速妖潮誓约圆满 / 宗门器宗与炼器宗师叠加） */
export function getBossEssenceReward(
  save: SaveData,
  stats: ComputedStats,
  floor: number
): Decimal {
  const caveFocus = save.cave?.arrayFocus ?? 'qi';
  const forgeBoost = caveFocus === 'forge' ? 1 + CAVE_ARRAYS.forge.essenceGainBonus : 1;
  const luckyBoost = hasInscription(stats, 'lucky_dragon') ? 1.5 : 1;
  const vowSwiftBoost = hasCompletedVow(save, 'swift_horde') ? 2.0 : 1;
  const sectBoost = getSectEssenceBoost(save);
  const f = Math.max(1, floor);
  const early = Math.min(f, 100);
  const mid = Math.min(Math.max(0, f - 100), 500);
  const late = Math.max(0, f - 600);
  const base = D(6 + f * 0.35)
    .mul(Decimal.pow(1.005, early))
    .mul(Decimal.pow(1.002, mid))
    .mul(Decimal.pow(1.0005, late));
  return decMax(ONE, decRound(base.mul(forgeBoost * luckyBoost * vowSwiftBoost * sectBoost)));
}

/** 挂灼烧或续期灼烧（续期时保留小数相位，避免高攻速下每击重置整秒边界导致 1s DoT 高频连跳；丹火焚天真言持续翻倍） */
function applyEnemyBurn(
  enemy: EnemyState,
  duration: number,
  power: Decimal,
  stats?: ComputedStats
): void {
  const effDur = stats && hasInscription(stats, 'flame_eternal') ? duration * 2 : duration;
  const cur = enemy.burnTimer ?? 0;
  if (cur > 0) {
    const frac = cur - Math.floor(cur);
    const refreshed = Math.max(1, Math.floor(effDur)) - 1 + (frac > 1e-4 ? frac : 0.99);
    enemy.burnTimer = Math.max(cur, refreshed);
  } else {
    enemy.burnTimer = Math.max(0.5, effDur - 0.01);
  }
  enemy.burnPower = enemy.burnPower && enemy.burnPower.gt(power) ? enemy.burnPower : power;
}

/** 挂易伤状态（丹火焚天真言持续翻倍） */
function applyEnemyVuln(enemy: EnemyState, duration: number, stats?: ComputedStats): void {
  const effDur = stats && hasInscription(stats, 'flame_eternal') ? duration * 2 : duration;
  enemy.debuffVulnTimer = Math.max(enemy.debuffVulnTimer, effDur);
}

function getActivePetList(save: SaveData, stats?: ComputedStats): PetId[] {
  if (stats?.daoHeart === 'lone_sword' || isVowActive(save, 'no_pets')) return [];
  if (save.activePets && save.activePets.length > 0) {
    return save.activePets.filter((id) => (save.pets[id] ?? 0) > 0);
  }
  if (save.activePet && (save.pets[save.activePet] ?? 0) > 0) {
    return [save.activePet];
  }
  return [];
}

function getEffectiveCrit(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  target?: EnemyState | null,
  extraCrit = 0
): { critChance: number; critMult: number } {
  let critChance = stats.critChance + extraCrit;
  let critMult = stats.critMult;
  if ((runtime.qilinBlessTimer ?? 0) > 0) {
    critChance += 0.15;
    critMult += 0.35;
  }
  if (target && target.freezeTimer > 0 && getEffectiveEquippedSkills(save).includes('frost_bind')) {
    const fBonus = getSkillAwakening('frost_bind', save.skills.frost_bind ?? 0).flags.frostCritBonus ?? 0;
    critChance += fBonus;
  }
  return { critChance: Math.min(0.98, Math.max(0, critChance)), critMult };
}

const VOW_EXTRA_BOSS_TRAITS: BossTraitId[] = [
  'aegis_shield',
  'frenzy',
  'thorns',
  'mist_evade',
  'elem_ward',
];

function applyBossEcologyAndTraits(
  enemy: EnemyState,
  floor: number,
  realmSlot: number,
  isMajorTribulation: boolean,
  isTrialBoss: boolean,
  save?: SaveData
): void {
  const eco = getRealmEcologyBySlot(realmSlot);
  const traits = [...rollBossTraits(floor, eco.realmSlot, isMajorTribulation, isTrialBoss)];
  if (save && isVowActive(save, 'mirror_gauntlet') && !isTrialBoss && floor % 5 === 0) {
    if (!traits.includes('heart_demon')) {
      traits.unshift('heart_demon');
    }
  }
  if (save && isVowActive(save, 'swift_horde')) {
    let seed = Math.abs(Math.imul(floor, 31) + realmSlot * 7);
    while (traits.length < 2) {
      const cand = VOW_EXTRA_BOSS_TRAITS[seed % VOW_EXTRA_BOSS_TRAITS.length];
      seed += 1;
      if (!traits.includes(cand)) {
        traits.push(cand);
      }
    }
  }
  enemy.traits = traits;
  enemy.element = eco.element;
  if (traits.includes('aegis_shield')) {
    enemy.maxShield = decMax(1, decRound(decMul(enemy.maxHp, 0.28)));
    enemy.shield = enemy.maxShield;
    enemy.shieldRegenTimer = 12;
    enemy.shieldBrokenTimer = 0;
  }
  if (traits.includes('mist_evade')) {
    enemy.mistTimer = 6;
    enemy.mistActiveTimer = 0;
  }
  if (traits.includes('heart_demon')) {
    enemy.mirrorSkillTimer = 5.5;
    enemy.qiReward = decMax(1, decRound(decMul(enemy.qiReward, 2)));
    enemy.stoneReward = decMax(1, decRound(decMul(enemy.stoneReward, 2)));
  }
}

/** 统一回血函数：回血不超过 maxHp，溢出血量自动按 overhealShieldRatio 化为护盾（血魔道心转为血煞，永不倒扣已有护盾） */
function applyPlayerHeal(runtime: RuntimeState, stats: ComputedStats, rawAmount: DecimalSource): Decimal {
  const heal = decRound(safeDec(rawAmount, 0));
  if (heal.lte(0)) return ZERO;
  const nextRaw = decAdd(runtime.playerHp, heal);
  const overflow = decSub(nextRaw, stats.maxHp);
  runtime.playerHp = decMin(stats.maxHp, nextRaw);
  if (overflow.gt(0)) {
    if (stats.daoHeart === 'blood_demon') {
      addBloodFury(runtime, 1, 8.0);
    } else if (stats.overhealShieldRatio > 0) {
      applyPlayerShield(runtime, stats, decRound(decMul(overflow, stats.overhealShieldRatio)));
    }
  }
  return heal;
}

/** 统一叠盾函数：普通上限 1.5×maxHp、玄甲不动上限 1.8×maxHp、血魔吞天直接将护盾转化为血煞叠层且保持护盾为 0 */
function applyPlayerShield(runtime: RuntimeState, stats: ComputedStats, rawAmount: DecimalSource): Decimal {
  const add = decRound(safeDec(rawAmount, 0));
  if (add.lte(0)) return ZERO;
  if (stats.daoHeart === 'blood_demon') {
    runtime.playerShield = ZERO;
    addBloodFury(runtime, 1, 8.0);
    return ZERO;
  }
  const capMult = stats.daoHeart === 'iron_aegis' ? 1.8 : 1.5;
  const cap = decRound(decMul(stats.maxHp, capMult));
  const next = decMax(runtime.playerShield, decMin(cap, decAdd(runtime.playerShield, add)));
  const gained = decSub(next, runtime.playerShield);
  runtime.playerShield = next;
  return gained;
}

function getActiveCombatFloor(save: SaveData, runtime: RuntimeState): number {
  const ch = runtime.activeChallenge;
  if (!ch) return Math.max(1, save.floor);
  if (ch.mode === 'tower') return getTowerStageConfig(ch.stage).powerScaleFloor;
  if (ch.mode === 'herb') return getHerbTrialConfig(ch.stage).powerScaleFloor;
  if (ch.mode === 'sword') return getSwordTrialConfig(ch.stage).powerScaleFloor;
  return getHuntTrialConfig(ch.stage).powerScaleFloor;
}

function createSingleEnemy(
  floor: number,
  isBoss: boolean,
  slotIndex: number,
  isEscort = false,
  overrideTheme?: ReturnType<typeof getSecretRealmTheme>,
  skipBossTraits = false,
  save?: SaveData
): EnemyState {
  const theme = overrideTheme ?? getSecretRealmTheme(floor);
  const eco = getRealmEcology(floor);
  const hpRamp = getEarlyHpRamp(floor);
  const defRamp = getEarlyDefRamp(floor);
  const hpGap = getEnemyHpGapMult(floor);
  const scale = levelScale(floor);
  const powerMult = enemyPowerMult(floor);
  const econScale = floorEconScale(floor);
  const statBase = decMul(powerMult, scale);

  if (isBoss) {
    const tpl = theme.bosses[(floor - 1) % theme.bosses.length];
    const rMeta = MONSTER_RARITIES[tpl.rarity];
    const maxHp = decMax(1, decRound(decMul(statBase, 19000 * hpRamp * hpGap * rMeta.hpMult)));
    const bossEnemy: EnemyState = {
      id: enemyUid++,
      slotIndex,
      bestiaryId: tpl.id,
      name: tpl.name,
      title: `${theme.name} · ${tpl.title}`,
      isBoss: true,
      monsterRarity: tpl.rarity,
      level: floor + 2,
      maxHp,
      hp: maxHp,
      atk: decMax(1, decRound(decMul(statBase, 310 * hpRamp * (tpl.rarity === 'ancient' ? 1.12 : 1)))),
      def: decRound(decMul(statBase, 105 * defRamp)),
      atkInterval: 1.65,
      atkTimer: 1.1,
      qiReward: decMax(1, decRound(decMul(econScale, 24 * rMeta.rewardMult))),
      stoneReward: decMax(1, decRound(decMul(econScale, 20 * rMeta.rewardMult))),
      herbReward: decMax(2, decRound(decMul(getFieldMobHerb(floor), 6 * rMeta.rewardMult))),
      color: tpl.color,
      shape: tpl.shape,
      spriteId: tpl.spriteId,
      paletteHue: tpl.hue,
      paletteSat: tpl.sat,
      debuffVulnTimer: 0,
      freezeTimer: 0,
      element: eco.element,
    };
    if (!skipBossTraits) {
      const isMajorTrib = floor >= 99 && (floor % 100 === 99 || floor % 100 === 0);
      applyBossEcologyAndTraits(bossEnemy, floor, eco.realmSlot, isMajorTrib, false, save);
    }
    return bossEnemy;
  }

  const tpl = theme.mobs[Math.floor(Math.random() * theme.mobs.length)];
  const rMeta = MONSTER_RARITIES[tpl.rarity];
  const isMutant = !isEscort && floor >= 3 && Math.random() < MUTANT_SPAWN_CHANCE;
  const escortMult = isEscort ? 0.72 : 1.0;
  const mutantHpMult = isMutant ? 1.85 : 1.0;
  const mutantRewardMult = isMutant ? 2.6 : 1.0;
  const maxHp = decMax(
    1,
    decRound(
      decMul(
        statBase,
        2800 * hpRamp * hpGap * escortMult * rMeta.hpMult * mutantHpMult * (0.92 + Math.random() * 0.16)
      )
    )
  );
  return {
    id: enemyUid++,
    slotIndex,
    bestiaryId: tpl.id,
    name: isEscort ? `${tpl.name}·护法` : isMutant ? `异变·${tpl.name}` : tpl.name,
    title: `${theme.name} · 第${floor}层`,
    isBoss: false,
    monsterRarity: isMutant && tpl.rarity === 'common' ? 'elite' : tpl.rarity,
    isMutant,
    level: floor + (isMutant ? 2 : 0),
    maxHp,
    hp: maxHp,
    atk: decMax(1, decRound(decMul(statBase, 92 * hpRamp * escortMult * (isMutant ? 1.18 : 1)))),
    def: decRound(decMul(statBase, 80 * defRamp * escortMult * (isMutant ? 1.15 : 1))),
    atkInterval: 1.85 + slotIndex * 0.2,
    atkTimer: 0.9 + slotIndex * 0.5,
    qiReward: decMax(3, decRound(decMul(econScale, 4.5 * escortMult * rMeta.rewardMult * mutantRewardMult))),
    stoneReward: decMax(2, decRound(decMul(econScale, 3.8 * escortMult * rMeta.rewardMult * mutantRewardMult))),
    herbReward: decMax(1, decRound(decMul(getFieldMobHerb(floor), isMutant ? 2.5 : 1))),
    color: isMutant ? '#74fff0' : tpl.color,
    shape: tpl.shape,
    spriteId: tpl.spriteId,
    paletteHue: isMutant ? ((tpl.hue ?? 0) + 180) % 360 : tpl.hue,
    paletteSat: isMutant ? 1.45 : tpl.sat,
    debuffVulnTimer: 0,
    freezeTimer: 0,
  };
}

/** 镇妖塔专属试炼波次：1 尊镇妖至尊 Boss（无尽阶段轮换 6 尊无尽天尊）+ 2 名该秘境护法 */
export function spawnTowerWave(stage: number): EnemyState[] {
  const cfg = getTowerStageConfig(stage);
  const isEndless = cfg.stage > TOWER_STAGES.length;
  const sov = isEndless
    ? ENDLESS_SOVEREIGNS[(cfg.stage - TOWER_STAGES.length - 1) % ENDLESS_SOVEREIGNS.length]
    : null;
  const floor = cfg.powerScaleFloor;
  const hpRamp = getEarlyHpRamp(floor);
  const defRamp = getEarlyDefRamp(floor);
  const hpGap = getEnemyHpGapMult(floor);
  const scale = levelScale(floor);
  const powerMult = enemyPowerMult(floor);
  const theme = getSecretRealmByIndex(sov ? sov.realmIndex : cfg.realmIndex);
  const statBase = decMul(powerMult, scale);
  const maxHp = decMax(1, decRound(decMul(statBase, 21000 * hpRamp * hpGap)));

  const boss: EnemyState = {
    id: enemyUid++,
    slotIndex: 0,
    bestiaryId: sov ? sov.id : cfg.id,
    name: sov ? sov.name : cfg.name,
    title: cfg.title,
    isBoss: true,
    monsterRarity: 'sovereign',
    towerStage: cfg.stage,
    level: cfg.recommendedFloor + 5,
    maxHp,
    hp: maxHp,
    atk: decMax(1, decRound(decMul(statBase, 390 * hpRamp))),
    def: decRound(decMul(statBase, 115 * defRamp)),
    atkInterval: 1.6,
    atkTimer: 1.05,
    qiReward: getTrialQiReward('tower', cfg.stage),
    stoneReward: getTrialStoneReward('tower', cfg.stage),
    herbReward: decMax(6, decRound(decMul(getFieldMobHerb(floor), 10))),
    color: sov ? sov.color : cfg.color,
    shape: sov ? sov.shape : cfg.shape,
    spriteId: sov ? sov.spriteId : cfg.spriteId,
    paletteHue: sov ? sov.hue : cfg.hue,
    paletteSat: sov ? sov.sat : cfg.sat,
    debuffVulnTimer: 0,
    freezeTimer: 0,
  };
  applyBossEcologyAndTraits(boss, floor, sov ? sov.realmIndex : cfg.realmIndex, false, true);

  return [
    boss,
    createSingleEnemy(floor, false, 1, true, theme),
    createSingleEnemy(floor, false, 2, true, theme),
  ];
}

/** 灵药秘境 · 丹王试炼：3 波密集 1v4 妖潮连战（第 3 波含秘境妖王压阵） */
export function spawnHerbTrialWave(stage: number, wave: number): EnemyState[] {
  const cfg = getHerbTrialConfig(stage);
  const theme = getSecretRealmByIndex(cfg.realmIndex);
  const floor = cfg.powerScaleFloor;
  const pack: EnemyState[] = [];
  if (wave >= cfg.waves) {
    const boss = createSingleEnemy(floor, true, 0, false, theme, true);
    boss.challengeMode = 'herb';
    boss.challengeStage = cfg.stage;
    boss.maxHp = decMax(1, decRound(decMul(boss.maxHp, 0.78)));
    boss.hp = boss.maxHp;
    applyBossEcologyAndTraits(boss, floor, cfg.realmIndex, false, true);
    pack.push(boss);
    for (let i = 1; i <= 3; i += 1) {
      const m = createSingleEnemy(floor, false, i, true, theme);
      m.challengeMode = 'herb';
      m.challengeStage = cfg.stage;
      pack.push(m);
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      const m = createSingleEnemy(floor, false, i, false, theme);
      m.challengeMode = 'herb';
      m.challengeStage = cfg.stage;
      pack.push(m);
    }
  }
  return pack;
}

/** 古剑试炼 · 剑碑争锋：20 秒极速斩碑（1~6 碑收录古剑六碑，7+ 无尽剑碑轮换 6 尊无尽天尊） */
export function spawnSwordTrialWave(stage: number): EnemyState[] {
  const cfg = getSwordTrialConfig(stage);
  const isEndless = cfg.stage > SWORD_TRIALS.length;
  const sov = isEndless
    ? ENDLESS_SOVEREIGNS[(cfg.stage - SWORD_TRIALS.length - 1) % ENDLESS_SOVEREIGNS.length]
    : null;
  const floor = cfg.powerScaleFloor;
  const hpRamp = getEarlyHpRamp(floor);
  const defRamp = getEarlyDefRamp(floor);
  const hpGap = getEnemyHpGapMult(floor);
  const scale = levelScale(floor);
  const powerMult = enemyPowerMult(floor);
  const statBase = decMul(powerMult, scale);
  const maxHp = decMax(1, decRound(decMul(statBase, 21000 * hpRamp * hpGap)));
  const boss: EnemyState = {
    id: enemyUid++,
    slotIndex: 0,
    bestiaryId: sov ? sov.id : `sword_trial_${cfg.stage}`,
    name: sov ? sov.name : cfg.name,
    title: cfg.title,
    isBoss: true,
    monsterRarity: sov ? 'sovereign' : 'ancient',
    challengeMode: 'sword',
    challengeStage: cfg.stage,
    level: floor + 3,
    maxHp,
    hp: maxHp,
    atk: decMax(2, decRound(decMul(statBase, 28 * hpRamp))),
    def: decRound(decMul(statBase, 130 * defRamp)),
    atkInterval: 2.6,
    atkTimer: 2.0,
    qiReward: getTrialQiReward('sword', cfg.stage),
    stoneReward: getTrialStoneReward('sword', cfg.stage),
    herbReward: decMax(4, decRound(decMul(getFieldMobHerb(floor), 5))),
    color: sov ? sov.color : cfg.color,
    shape: sov ? sov.shape : 'swordspirit',
    spriteId: sov ? sov.spriteId : cfg.spriteId,
    paletteHue: sov ? sov.hue : cfg.hue,
    paletteSat: sov ? sov.sat : cfg.sat,
    debuffVulnTimer: 0,
    freezeTimer: 0,
  };
  applyBossEcologyAndTraits(
    boss,
    floor,
    sov ? sov.realmIndex : getRealmEcology(floor).realmSlot,
    false,
    true
  );
  return [boss];
}

/** 洪荒猎场 · 双王绝境：双古神同屏夹击（1~6 阶收录洪荒双王，7+ 无尽猎场轮换 6 尊无尽天尊） */
export function spawnHuntTrialWave(stage: number): EnemyState[] {
  const cfg = getHuntTrialConfig(stage);
  const isEndless = cfg.stage > HUNT_TRIALS.length;
  const idxA = isEndless ? (cfg.stage - HUNT_TRIALS.length - 1) % ENDLESS_SOVEREIGNS.length : -1;
  const idxB = isEndless ? (idxA + 3) % ENDLESS_SOVEREIGNS.length : -1;
  const sovA = isEndless ? ENDLESS_SOVEREIGNS[idxA] : null;
  const sovB = isEndless ? ENDLESS_SOVEREIGNS[idxB] : null;
  const floor = cfg.powerScaleFloor;
  const hpRamp = getEarlyHpRamp(floor);
  const defRamp = getEarlyDefRamp(floor);
  const hpGap = getEnemyHpGapMult(floor);
  const scale = levelScale(floor);
  const powerMult = enemyPowerMult(floor);
  const statBase = decMul(powerMult, scale);
  const twinQi = decMax(1, decRound(decMul(getTrialQiReward('hunt', cfg.stage), 0.5)));
  const twinStones = decMax(1, decRound(decMul(getTrialStoneReward('hunt', cfg.stage), 0.5)));
  const twinHerbs = decMax(4, decRound(decMul(getFieldMobHerb(floor), 6)));
  const baseRealmSlot = getRealmEcology(floor).realmSlot;
  const makeTwin = (
    tpl: HuntTrialTwin,
    bestiaryId: string,
    rarity: 'ancient' | 'sovereign',
    slotIndex: number,
    suffix: string,
    realmSlot: number
  ): EnemyState => {
    const maxHp = decMax(1, decRound(decMul(statBase, 11500 * hpRamp * hpGap)));
    const twin: EnemyState = {
      id: enemyUid++,
      slotIndex,
      bestiaryId,
      name: tpl.name,
      title: `${cfg.title} · ${suffix}`,
      isBoss: true,
      monsterRarity: rarity,
      challengeMode: 'hunt',
      challengeStage: cfg.stage,
      level: floor + 4,
      maxHp,
      hp: maxHp,
      atk: decMax(1, decRound(decMul(statBase, 300 * hpRamp))),
      def: decRound(decMul(statBase, 100 * defRamp)),
      atkInterval: 1.8 + slotIndex * 0.12,
      atkTimer: 1.0 + slotIndex * 0.45,
      qiReward: twinQi,
      stoneReward: twinStones,
      herbReward: twinHerbs,
      color: tpl.color,
      shape: tpl.shape,
      spriteId: tpl.spriteId,
      paletteHue: tpl.hue,
      paletteSat: tpl.sat,
      debuffVulnTimer: 0,
      freezeTimer: 0,
    };
    applyBossEcologyAndTraits(twin, floor, realmSlot, false, true);
    return twin;
  };
  const bossAId = sovA ? sovA.id : `hunt_${cfg.stage}a`;
  const bossBId = sovB ? sovB.id : `hunt_${cfg.stage}b`;
  const bossARarity = sovA ? 'sovereign' : 'ancient';
  const bossBRarity = sovB ? 'sovereign' : 'ancient';
  return [
    makeTwin(cfg.bossA, bossAId, bossARarity, 0, '左王', sovA ? sovA.realmIndex : baseRealmSlot),
    makeTwin(cfg.bossB, bossBId, bossBRarity, 2, '右王', sovB ? sovB.realmIndex : (baseRealmSlot + 3) % 28),
  ];
}

type HuntTrialTwin = (typeof HUNT_TRIALS)[number]['bossA'];

export function spawnWave(floor: number, isBossWave: boolean, save?: SaveData): EnemyState[] {
  if (isBossWave) {
    return [
      createSingleEnemy(floor, true, 0, false, undefined, false, save),
      createSingleEnemy(floor, false, 1, true, undefined, false, save),
      createSingleEnemy(floor, false, 2, true, undefined, false, save),
    ];
  }
  const minCount = floor >= 4 ? 3 : 2;
  const maxCount = floor >= 5 ? 4 : floor >= 2 ? 3 : 2;
  const count = minCount + Math.floor(Math.random() * (maxCount - minCount + 1));
  const pack: EnemyState[] = [];
  for (let i = 0; i < count; i += 1) {
    pack.push(createSingleEnemy(floor, false, i, false, undefined, false, save));
  }
  return pack;
}

export function getPrimaryEnemy(enemies: EnemyState[]): EnemyState | null {
  for (const e of enemies) {
    if (e.hp.gt(0)) return e;
  }
  return null;
}

export function getAliveEnemies(enemies: EnemyState[]): EnemyState[] {
  return enemies.filter((e) => e.hp.gt(0));
}

/** 万层适配护甲公式：与 stats.ts 共用 calcArmorMitigation，玩家护体走比值缓和永不归零 */
export function calculateDamage(
  rawAtk: DecimalSource,
  targetDef: DecimalSource,
  attackerLevel: number,
  critChance: number,
  critMult: number,
  vulnBonus = 0,
  penetration = 0,
  kPowerMult: DecimalSource = ONE,
  usePlayerDefCurve = false,
  overrideKRef?: DecimalSource
): { damage: Decimal; isCrit: boolean } {
  const k =
    overrideKRef !== undefined
      ? decMax(1, safeDec(overrideKRef, 1))
      : decMul(120 * levelScale(Math.max(1, attackerLevel)), decMax(0.01, safeDec(kPowerMult, 1)));
  const mitigation = calcArmorMitigation(targetDef, k, penetration, usePlayerDefCurve);
  const variance = 0.92 + Math.random() * 0.16;
  const isCrit = Math.random() < critChance;
  const critFactor = isCrit ? critMult : 1;
  const damage = decMax(
    1,
    decRound(decMul(decMax(1, safeDec(rawAtk, 1)), mitigation * variance * critFactor * (1 + vulnBonus)))
  );
  return { damage, isCrit };
}

export interface TickCallbacks {
  onVisual: (event: VisualEvent) => void;
  onLog: (text: string, tone: 'normal' | 'crit' | 'loot' | 'realm' | 'boss' | 'system') => void;
  onItemDrop: (item: EquipmentItem, salvaged: boolean, stones: Decimal) => void;
  onStatsDirty?: () => void;
  evalEquipDelta?: (item: EquipmentItem) => Decimal;
  onBountyProgress?: (kind: BountyKind, delta?: number) => void;
}

/**
 * 自动炼化判定优先级：
 * 1. 手动上锁永远保留；
 * 2. 空槽位装备永远保留（由一键换装穿戴，绝不误炼）；
 * 3. 固定铁律：战力高于当前同槽位穿戴（delta > 0，含越级待穿装备）永远保留；
 * 4. 开启「清除更低战力」且战力严格低于当前穿戴（delta < 0）→ 直接炼化（穿透高品与套装限制；同战力不处理）；
 * 5. 开启「保留套装装备」且装备带套装词条 → 防止被品质上限误炼；
 * 6. 品质 <= 设定最高可炼品质（maxRarity >= 0）→ 自动炼化。
 */
export function shouldAutoSalvageItem(
  save: SaveData,
  item: EquipmentItem,
  precomputedDelta?: Decimal,
  evalEquipDelta?: (item: EquipmentItem) => Decimal
): boolean {
  if (item.locked) return false;
  const cfg = save.autoSalvage;
  if (!cfg || !cfg.enabled) return false;
  if (!save.equipped[item.slot]) return false;

  // 快路径：未开启「清除更低战力」时，若因保留套装或品质超出上限必然留包，直接跳过战力差计算
  if (!cfg.salvageLowerPower) {
    if (cfg.keepSets && Boolean(item.setId)) return false;
    if (cfg.maxRarity < 0 || item.rarity > cfg.maxRarity) return false;
  }

  const delta =
    precomputedDelta !== undefined
      ? precomputedDelta
      : evalEquipDelta
        ? evalEquipDelta(item)
        : getEquipPowerDelta(save, item);
  if (delta.gt(0)) return false;
  if (cfg.salvageLowerPower && delta.lt(0)) return true;
  if (cfg.keepSets && Boolean(item.setId)) return false;
  return cfg.maxRarity >= 0 && item.rarity <= cfg.maxRarity;
}

export interface AutoSalvagePreview {
  matchedIds: Set<string>;
  count: number;
  stones: Decimal;
}

/** 纯函数预计算当前行囊符合自动炼化条件的装备与预计灵石（UI 预览与实际批量清理共用同一结果） */
export function previewAutoSalvage(save: SaveData): AutoSalvagePreview {
  const matchedIds = new Set<string>();
  const cfg = save.autoSalvage;
  if (!cfg || !cfg.enabled || save.bag.length === 0) {
    return { matchedIds, count: 0, stones: ZERO };
  }
  const evalDelta = createPowerDeltaEvaluator(save);
  let count = 0;
  let stones: Decimal = ZERO;
  for (const item of save.bag) {
    if (item.locked) continue;
    const delta = evalDelta(item);
    if (shouldAutoSalvageItem(save, item, delta)) {
      matchedIds.add(item.id);
      count += 1;
      stones = decAdd(stones, getSalvageValue(item));
    }
  }
  return { matchedIds, count, stones };
}

export function addItemToBagOrSalvage(
  save: SaveData,
  item: EquipmentItem,
  evalEquipDelta?: (item: EquipmentItem) => Decimal
): { salvaged: boolean; stones: Decimal; evictedStones?: Decimal } {
  if (shouldAutoSalvageItem(save, item, undefined, evalEquipDelta)) {
    const stones = getSalvageValue(item);
    save.stones = decAdd(save.stones, stones);
    save.artifactEssence = decAdd(safeDec(save.artifactEssence, 0), getSalvageEssenceValue(save, item));
    save.totalSalvaged = (save.totalSalvaged ?? 0) + 1;
    return { salvaged: true, stones };
  }

  let evictedStones: Decimal = ZERO;
  if (save.bag.length >= save.bagCapacity) {
    // 满包淘汰时优先保护空槽位可穿戴装备，避免被大量穿不上的高阶越级装挤出背包；
    // 开启「保留套装装备」时优先淘汰未锁定的非套装装备，仅当全部未锁定装备均为套装时才回退淘汰低战力套装
    const isEmptySlotWearable = (it: EquipmentItem): boolean =>
      (!save.equipped[it.slot] ||
        (it.slot === 'weapon' &&
          save.equipped.weapon?.id === 'starter_sword' &&
          save.playerLevel >= 5)) &&
      canEquipItem(save, it);
    const keepSets = Boolean(save.autoSalvage?.keepSets);

    const findWorst = (predicate: (it: EquipmentItem) => boolean): number => {
      let idx = -1;
      let score = Number.POSITIVE_INFINITY;
      for (let i = 0; i < save.bag.length; i += 1) {
        const it = save.bag[i];
        if (!it.locked && predicate(it) && it.power < score) {
          score = it.power;
          idx = i;
        }
      }
      return idx;
    };

    let worstIdx = keepSets
      ? findWorst((it) => !isEmptySlotWearable(it) && !it.setId)
      : findWorst((it) => !isEmptySlotWearable(it));
    if (worstIdx < 0 && keepSets) {
      worstIdx = findWorst((it) => !isEmptySlotWearable(it));
    }
    if (worstIdx < 0 && keepSets) {
      worstIdx = findWorst((it) => !it.setId);
    }
    if (worstIdx < 0) {
      worstIdx = findWorst(() => true);
    }
    if (worstIdx >= 0) {
      const removed = save.bag.splice(worstIdx, 1)[0];
      evictedStones = getSalvageValue(removed);
      save.stones = decAdd(save.stones, evictedStones);
      save.artifactEssence = decAdd(
        safeDec(save.artifactEssence, 0),
        getSalvageEssenceValue(save, removed)
      );
      save.totalSalvaged = (save.totalSalvaged ?? 0) + 1;
    } else {
      const stones = getSalvageValue(item);
      save.stones = decAdd(save.stones, stones);
      save.artifactEssence = decAdd(safeDec(save.artifactEssence, 0), getSalvageEssenceValue(save, item));
      save.totalSalvaged = (save.totalSalvaged ?? 0) + 1;
      return { salvaged: true, stones };
    }
  }

  save.bag.unshift(item);
  return { salvaged: false, stones: ZERO, evictedStones };
}

function triggerTenKillThunder(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  const targets = getAliveEnemies(runtime.enemies);
  if (targets.length === 0) return;
  const startGen = runtime.waveGeneration ?? 0;
  runtime.artifactKillCounter = Math.max(0, (runtime.artifactKillCounter ?? 10) - 10);
  const trueDmg = decMax(ONE, decRound(decMul(stats.atk, 4.2)));
  cb.onVisual({
    type: 'artifact_burst',
    targetSlot: targets[0].slotIndex,
    targetSlots: targets.map((e) => e.slotIndex),
    label: '十斩天劫！',
    color: '#7ee8ff',
  });
  targets.forEach((enemy, idx) => {
    if ((runtime.waveGeneration ?? 0) !== startGen || enemy.hp.lte(0)) return;
    hitEnemy(
      enemy,
      save,
      runtime,
      stats,
      trueDmg,
      true,
      'damage_pop',
      idx === 0 ? `十斩天劫 ${formatNum(trueDmg)}` : formatNum(trueDmg),
      '#7ee8ff',
      cb,
      {
        allowProcs: false,
        sureHit: true,
        procScale: 0.45,
        shieldBreakMult: 2.0,
        meter: METER_ARTIFACT_TEN_KILL,
      }
    );
  });
}

function triggerNatalArtifactBurst(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  const natal = save.natalArtifact;
  if (!natal || natal.level <= 0) return;
  const targets = getAliveEnemies(runtime.enemies);
  if (targets.length === 0) return;
  const startGen = runtime.waveGeneration ?? 0;
  const artDef = NATAL_ARTIFACTS[natal.id] ?? NATAL_ARTIFACTS.bamboo_swords;
  const artMeter = getArtifactMeter(natal.id);
  const combatFloor = getActiveCombatFloor(save, runtime);
  const playerArmorK = getArmorKMult(combatFloor);

  cb.onVisual({
    type: 'artifact_burst',
    targetSlot: targets[0].slotIndex,
    targetSlots: targets.map((e) => e.slotIndex),
    label: artDef.burstName,
    color: artDef.color,
  });

  if (natal.id === 'bamboo_swords') {
    targets.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== startGen || enemy.hp.lte(0)) return;
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.12);
      const hit = calculateDamage(
        decMul(stats.atk, 3.6),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        enemy.debuffVulnTimer > 0 ? 0.3 : 0,
        Math.min(0.95, stats.penetration + 0.25),
        playerArmorK
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `${artDef.burstName} ${formatNum(hit.damage)}` : formatNum(hit.damage),
        artDef.color,
        cb,
        {
          allowProcs: false,
          isSwordHit: true,
          sureHit: true,
          procScale: 0.4,
          shieldBreakMult: 1.5,
          meter: artMeter,
        }
      );
    });
  } else if (natal.id === 'chaos_bell') {
    const shieldAmt = decMax(ONE, decRound(decMul(stats.maxHp, 0.22)));
    applyPlayerShield(runtime, stats, shieldAmt);
    for (const enemy of targets) {
      if (enemy.hp.lte(0)) continue;
      enemy.freezeTimer = Math.max(enemy.freezeTimer, 1.4);
      enemy.atkTimer += 1.4;
    }
    cb.onVisual({
      type: 'player_recover',
      label: `${artDef.burstName} +${formatNum(shieldAmt)}盾`,
      color: artDef.color,
    });
  } else if (natal.id === 'creation_jade') {
    const healAmt = decMax(ONE, decRound(decMul(stats.maxHp, 0.05)));
    applyPlayerHeal(runtime, stats, healAmt);
    const bonusQi = decMax(
      ONE,
      decRound(decMul(floorEconScale(combatFloor), 18 * stats.qiGainMult))
    );
    save.qi = decAdd(save.qi, bonusQi);
    for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
      if (runtime.skillCooldowns[key] > 0) {
        runtime.skillCooldowns[key] = Math.max(0, Number((runtime.skillCooldowns[key] - 1.2).toFixed(2)));
      }
    }
    cb.onVisual({
      type: 'player_recover',
      label: `${artDef.burstName} +${formatNum(bonusQi)}修为`,
      color: artDef.color,
    });
  } else if (natal.id === 'soul_banner') {
    const target = targets[0];
    const crit = getEffectiveCrit(save, runtime, stats, target, 0.35);
    const hit = calculateDamage(
      decMul(stats.atk, 4.2),
      target.def,
      save.playerLevel,
      crit.critChance,
      crit.critMult,
      target.debuffVulnTimer > 0 ? 0.3 : 0,
      Math.min(0.95, stats.penetration + 0.3),
      playerArmorK
    );
    hitEnemy(
      target,
      save,
      runtime,
      stats,
      hit.damage,
      hit.isCrit,
      'damage_pop',
      `${artDef.burstName} ${formatNum(hit.damage)}`,
      artDef.color,
      cb,
      { allowProcs: false, sureHit: true, procScale: 0.5, extraExecPct: 0.1, meter: artMeter }
    );
  } else if (natal.id === 'demon_pot') {
    targets.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== startGen || enemy.hp.lte(0)) return;
      if ((enemy.shield ?? ZERO).gt(0)) {
        enemy.shield = decRound(decMul(enemy.shield!, 0.6));
      }
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.08);
      const hit = calculateDamage(
        decMul(stats.atk, 3.0),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        enemy.debuffVulnTimer > 0 ? 0.3 : 0,
        stats.penetration,
        playerArmorK
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `${artDef.burstName} ${formatNum(hit.damage)}` : formatNum(hit.damage),
        artDef.color,
        cb,
        { allowProcs: false, sureHit: true, procScale: 0.4, shieldBreakMult: 2.0, meter: artMeter }
      );
    });
    if (runtime.petAtkTimers) {
      for (const pid of getActivePetList(save, stats)) {
        if (runtime.petAtkTimers[pid] !== undefined) {
          runtime.petAtkTimers[pid] = Math.max(0, (runtime.petAtkTimers[pid] ?? 0) - 0.6);
        }
      }
    }
  }
}

function tryTriggerImmortalBody(
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): boolean {
  if (hasInscription(stats, 'immortal_body') && (runtime.immortalBodyCd ?? 0) <= 0) {
    runtime.playerHp = decMax(ONE, decRound(decMul(stats.maxHp, 0.5)));
    runtime.immortalInvulnTimer = 3.0;
    runtime.immortalBodyCd = 60;
    cb.onVisual({
      type: 'immortal_trigger',
      label: '不灭金身！',
      color: '#ffe072',
    });
    cb.onLog('触发法宝真言【不灭金身】！免死回复 50% 气血并无敌 3 秒', 'realm');
    return true;
  }
  return false;
}

function handleSingleEnemyKill(
  enemy: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  const combatFloor = getActiveCombatFloor(save, runtime);
  const qiDecay = runtime.activeChallenge ? 1.0 : getFloorQiDecay(save.playerLevel, save.floor);
  const eco = getRealmEcology(combatFloor);
  const tempBuffs = summarizeTempBuffs(save.tempBuffs);
  const stealthGain =
    save.sect?.founded && (SECT_DOCTRINES[save.sect.doctrine]?.stealthBonus ?? 0) > 0
      ? SECT_DOCTRINES[save.sect.doctrine].stealthBonus
      : 0.15;
  const stealthMult = runtime.stealthActive ? 1 + stealthGain : 1.0;
  const goldTouchMult = enemy.isBoss && hasInscription(stats, 'gold_touch') ? 2 : 1;
  const qiGain = decMax(
    1,
    decRound(decMul(enemy.qiReward, stats.qiGainMult * qiDecay * (1 + eco.qiBonusPct) * stealthMult))
  );
  const stoneGain = decMax(
    1,
    decRound(decMul(enemy.stoneReward, stats.stoneGainMult * (1 + eco.stoneBonusPct) * goldTouchMult))
  );
  const herbMult =
    (1 + stats.dropLuck * 0.12) *
    (1 + eco.herbBonusPct) *
    (1 + tempBuffs.herbMultAdd) *
    getSectHerbBoost(save) *
    stealthMult *
    goldTouchMult;
  const herbGain = enemy.isBoss
    ? decMax(2, decRound(decMul(enemy.herbReward, herbMult)))
    : Math.random() < 0.28
      ? decMax(1, decRound(decMul(enemy.herbReward, herbMult)))
      : ZERO;

  save.qi = decAdd(save.qi, qiGain);
  save.stones = decAdd(save.stones, stoneGain);
  save.herbs = decAdd(save.herbs, herbGain);
  if (enemy.isBoss) {
    const bossEss = getBossEssenceReward(save, stats, combatFloor);
    save.artifactEssence = decAdd(safeDec(save.artifactEssence, 0), bossEss);
    if (save.sect?.founded) {
      const daoYunDrop = decMax(
        ONE,
        decRound(getSectBossDaoYunDrop(combatFloor).mul(getSectBossDaoYunBoost(save)))
      );
      save.sect.daoYun = safeDec(save.sect.daoYun, 0).add(daoYunDrop);
    }
  }
  save.totalKills += 1;
  cb.onBountyProgress?.('kill_mobs', 1);
  if (enemy.isBoss) {
    cb.onBountyProgress?.('kill_boss', 1);
  }
  const feverKillGain =
    enemy.isBoss ||
    enemy.monsterRarity === 'boss' ||
    enemy.monsterRarity === 'ancient' ||
    enemy.monsterRarity === 'sovereign'
      ? 22
      : enemy.isMutant || enemy.monsterRarity === 'elite'
        ? 10
        : 5;
  addFeverCharge(runtime, feverKillGain, cb);
  if (hasInscription(stats, 'ten_kill_thunder')) {
    runtime.artifactKillCounter = (runtime.artifactKillCounter ?? 0) + 1;
  }
  const prevBestiaryKills = save.bestiary[enemy.bestiaryId] ?? 0;
  const nextBestiaryKills = prevBestiaryKills + (enemy.isMutant ? 3 : 1);
  save.bestiary[enemy.bestiaryId] = nextBestiaryKills;
  const isExclusiveBestiary =
    enemy.towerStage !== undefined ||
    enemy.challengeMode === 'sword' ||
    enemy.challengeMode === 'hunt';
  const oldStar = getBestiaryStar(prevBestiaryKills, isExclusiveBestiary);
  const newStar = getBestiaryStar(nextBestiaryKills, isExclusiveBestiary);
  if (newStar > oldStar || prevBestiaryKills === 0) {
    invalidateBestiaryCache(save.bestiary);
  }
  if (newStar > oldStar) {
    cb.onStatsDirty?.();
  }

  cb.onVisual({
    type: 'enemy_death',
    targetSlot: enemy.slotIndex,
    label: herbGain.gt(0) ? `+${formatNum(qiGain)}修为 +${formatNum(herbGain)}灵草` : `+${formatNum(qiGain)}修为`,
  });

  if (enemy.towerStage !== undefined) {
    // 镇妖至尊击杀只记首领击杀数；通关奖励与保底爆装延后到整波清场（含2名护法全部阵亡）后统一发放
    save.totalBossKills += 1;
    cb.onLog(`击溃镇妖至尊【${enemy.name}】，肃清剩余护法即算通关`, 'boss');
  } else if (!enemy.challengeMode) {
    const dropChance = enemy.isBoss
      ? 1.0
      : enemy.isMutant
        ? Math.min(0.85, 0.55 + stats.dropLuck * 0.12)
        : Math.min(0.42, 0.22 + stats.dropLuck * 0.08);
    if (Math.random() < dropChance) {
      const minRarity: RarityId = enemy.isBoss
        ? enemy.monsterRarity === 'ancient'
          ? 2
          : 1
        : enemy.isMutant
          ? 1
          : 0;
      const item = generateEquipment(save, save.floor, stats.dropLuck + (enemy.isMutant ? 0.25 : 0), {
        minRarity,
        isBossOrForge: enemy.isBoss || Boolean(enemy.isMutant),
      });
      const res = addItemToBagOrSalvage(save, item, cb.evalEquipDelta);
      cb.onVisual({
        type: 'loot_drop',
        targetSlot: enemy.slotIndex,
        rarity: item.rarity,
        label: item.name,
        ...(!res.salvaged && item.rarity >= 8 ? { itemId: item.id } : {}),
      });
      cb.onItemDrop(item, res.salvaged, res.stones);
    }

    if (enemy.isBoss) {
      save.totalBossKills += 1;
      // 天机星域【天机双宝】：主线妖王概率额外爆装 + 双倍灵草（不误触发古剑剑碑/洪荒双王）
      if (stats.bossDoubleLootChance > 0 && Math.random() < stats.bossDoubleLootChance) {
        const extraItem = generateEquipment(save, save.floor, stats.dropLuck + 0.35, {
          minRarity: enemy.monsterRarity === 'ancient' ? 2 : 1,
          isBossOrForge: true,
        });
        const extraRes = addItemToBagOrSalvage(save, extraItem, cb.evalEquipDelta);
        if (herbGain.gt(0)) save.herbs = decAdd(save.herbs, herbGain);
        const isMythicExtra = !extraRes.salvaged && extraItem.rarity >= 8;
        cb.onVisual({
          type: 'loot_drop',
          targetSlot: enemy.slotIndex,
          rarity: extraItem.rarity,
          label: isMythicExtra ? extraItem.name : `天机双宝·${extraItem.name}`,
          ...(isMythicExtra ? { itemId: extraItem.id } : {}),
        });
        cb.onItemDrop(extraItem, extraRes.salvaged, extraRes.stones);
        cb.onLog(
          `触发【天机双宝】！额外获得 ${RARITIES[extraItem.rarity].name}【${extraItem.name}】${herbGain.gt(0) ? ` +${formatNum(herbGain)}灵草` : ''}`,
          'loot'
        );
      }
      cb.onLog(`斩杀【${enemy.name}】 +${formatNum(qiGain)}修为 +${formatNum(stoneGain)}灵石 +${formatNum(herbGain)}灵草`, 'boss');
    } else if (enemy.isMutant) {
      cb.onLog(`诛灭异变妖兽【${enemy.name}】 图鉴进度+3`, 'loot');
    }
  } else if (enemy.isBoss) {
    save.totalBossKills += 1;
  }

  const remaining = getAliveEnemies(runtime.enemies);
  if (remaining.length === 0) {
    handleWaveCleared(save, runtime, stats, cb);
  } else if (
    hasInscription(stats, 'ten_kill_thunder') &&
    (runtime.artifactKillCounter ?? 0) >= 10
  ) {
    triggerTenKillThunder(save, runtime, stats, cb);
  }
}

let readinessCacheKey = '';
const readinessCache = new Map<number, number>();

/** 评估玩家在第 floor 层挂机 1v3 妖兽波次的胜率充裕度（复用统一期望 DPS 与同量纲护体模型，>= 1.25 表示可稳健通关） */
function estimateFloorReadiness(floor: number, save: SaveData, stats: ComputedStats): number {
  const f = Math.max(1, floor);
  const cacheKey = `${stats.combatPower.layer}:${stats.combatPower.mag}|${stats.maxHp.layer}:${stats.maxHp.mag}|${stats.def.layer}:${stats.def.mag}|${save.playerLevel}|${save.activeVow?.id ?? ''}|${save.ascensionCount ?? 0}`;
  if (cacheKey !== readinessCacheKey) {
    readinessCache.clear();
    readinessCacheKey = cacheKey;
  } else {
    const cached = readinessCache.get(f);
    if (cached !== undefined) return cached;
  }

  const hpRamp = getEarlyHpRamp(f);
  const defRamp = getEarlyDefRamp(f);
  const hpGap = getEnemyHpGapMult(f);
  const scale = levelScale(f);
  const pMult = enemyPowerMult(f);
  const statBase = decMul(pMult, scale);

  const mobHp = decMul(statBase, 2800 * hpRamp * hpGap);
  const mobAtk = decMul(statBase, 92 * hpRamp);
  const mobDef = decMul(statBase, 80 * defRamp);

  const estDps = estimatePlayerDpsForFloor(save, stats, f, mobDef, mobHp, false);
  const eMit = calcArmorMitigation(stats.def, getPlayerDefReferenceK(f), 0.08, true);
  const singleMobHit = decMax(1, decMul(mobAtk, eMit * (1 - stats.dmgReduce)));
  const incomingDps = decMul(singleMobHit, (3 / 2.05) * (1 - stats.dodgeChance));

  const waveHp = decMul(mobHp, 3.1);
  const clearTime = decRatio(waveHp, decMax(1, estDps), 1e12);
  const offenseRatio = 10 / Math.max(0.1, clearTime);

  const shieldBonus = stats.overhealShieldRatio > 0 || stats.mainRoot === 'fire' || stats.setShieldOnHitPct > 0 ? 1.25 : 1;
  const sustainPerSec = decAdd(decMul(estDps, stats.lifesteal), decMul(stats.maxHp, 0.025 * shieldBonus));
  const netLossPerSec = decSub(incomingDps, sustainPerSec);
  const defenseRatio = netLossPerSec.lte(0)
    ? 3.0
    : decRatio(
        decMul(stats.maxHp, 0.72 * shieldBonus),
        decMax(1, decMul(netLossPerSec, Math.min(clearTime, 12))),
        1e12
      );

  const result = Math.min(offenseRatio, defenseRatio);
  if (readinessCache.size >= 32) {
    const oldestKey = readinessCache.keys().next().value;
    if (oldestKey !== undefined) readinessCache.delete(oldestKey);
  }
  readinessCache.set(f, result);
  return result;
}

/**
 * 智能按差距计算回退层数：
 * - 若当前层与“可百分百稳健通关层”的差距 >= 10 层：按 10/20/30... 整十阶梯回退，避免版本更新后旧档死磕几十次；
 * - 若差距不足 10 层（差一点就能过）：逐层回退 1 层，直到稳稳打过并自动切入稳健挂机。
 */
function computeSmartRetreatDelta(save: SaveData, stats: ComputedStats): number {
  if (save.floor <= 1) return 0;
  const curReady = estimateFloorReadiness(save.floor, save, stats);
  if (curReady >= 1.15) return 1;

  // O(log N) 二分查找 [1, save.floor - 1] 内达到稳健标准（readiness >= 1.25）的最高安全层
  let safeFloor = 1;
  if (estimateFloorReadiness(1, save, stats) >= 1.25) {
    let lo = 1;
    let hi = save.floor - 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) * 0.5);
      if (estimateFloorReadiness(mid, save, stats) >= 1.25) {
        safeFloor = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
  }

  const gap = save.floor - safeFloor;
  if (gap >= 10) {
    // 差距达 10 层以上时按 10/20/30... 整十步幅快速回退
    const tens = Math.max(10, Math.round(gap / 10) * 10);
    return Math.min(save.floor - 1, tens);
  }
  // 差距不足 10 层，逐关退 1 层
  return 1;
}

/** 将动态百分比步幅取整到最近的整十 / 整百 / 整千 / 整万（保留 2 位有效量级，避免 150 被过度进位到 200） */
export function roundToNiceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1) return 1;
  if (raw < 10) return Math.max(2, Math.round(raw));
  if (raw < 1000) return Math.max(10, Math.round(raw / 10) * 10);
  if (raw < 10000) return Math.round(raw / 100) * 100;
  if (raw < 100000) return Math.round(raw / 1000) * 1000;
  return Math.round(raw / 10000) * 10000;
}

/** 飞升后保底起步层理论上限（历史最高层 × 25%，取最近整十/整百/整千，严格低于历史最高层） */
export function getAscensionStartFloorCap(bestFloor: number): number {
  const best = Math.max(0, Math.floor(bestFloor));
  if (best < 10) return 1;
  return Math.max(1, Math.min(best - 1, roundToNiceStep(best * ASCENSION_START_PCT)));
}

/** 轮回疾行单次跃层理论上限（历史最高层 × 10%，最低 5 层，取最近整十/整百/整千；宗门「无尽御剑跃迁」法则额外 +35%） */
export function getAscensionLeapCap(bestFloor: number, hasLeapBoost = false): number {
  const best = Math.max(0, Math.floor(bestFloor));
  if (best < 5) return 1;
  const pct = hasLeapBoost ? ASCENSION_LEAP_PCT * 1.35 : ASCENSION_LEAP_PCT;
  return Math.max(1, Math.min(best - 1, Math.max(5, roundToNiceStep(best * pct))));
}

/** 判断指定层是否处于兵解飞升后「轮回疾行」碾压重爬区间（仅限已征服旧层且开启自动推进） */
export function isAscensionFastClimbFloor(save: SaveData, stats: ComputedStats, targetFloor: number): boolean {
  if (!save.autoAdvance) return false;
  const best = Math.max(0, Math.floor(save.ascensionBestFloor ?? 0));
  if (targetFloor >= best) return false;
  return estimateFloorReadiness(targetFloor, save, stats) >= ASCENSION_FAST_CLIMB_READINESS;
}

/** 判断落入目标层时是否直接跳过小怪波次进入第 5 波妖王战（直挑妖王 / 轮回疾行 / 战力碾压） */
export function shouldStartFloorAtBoss(save: SaveData, stats: ComputedStats, targetFloor: number): boolean {
  if (save.bossRush) return true;
  if (isAscensionFastClimbFloor(save, stats, targetFloor)) return true;
  if (save.autoAdvance && estimateFloorReadiness(targetFloor, save, stats) >= OVERKILL_BOSS_SKIP_READINESS) {
    return true;
  }
  return false;
}

/**
 * 飞升后保底起步层计算（融合方案 B）：
 * 上限为历史最高层 × 25%（取整十/整百/整千）；按继承起步层对应的道行等级与渡劫阶投影面板，
 * O(log N) 二分查找 [1, startCap] 内可轻松碾压的最高安全层，避免 Lv.1 护甲墙将 25% 压成 5%。
 */
export function calcAscensionStartFloor(save: SaveData, stats: ComputedStats): number {
  const best = Math.max(0, Math.floor(save.ascensionBestFloor ?? 0));
  const cap = getAscensionStartFloorCap(best);
  if (cap <= 1) return 1;

  const maxTribCap = Math.floor(CLASSIC_REALM_LEVEL_CAP / 100);
  const evalCandidate = (floor: number): number => {
    const projLv = Math.max(save.playerLevel, floor);
    const projTrib = Math.max(
      save.tribulationStage,
      Math.min(Math.floor(floor / 100), maxTribCap)
    );
    if (projLv === save.playerLevel && projTrib === save.tribulationStage) {
      return estimateFloorReadiness(floor, save, stats);
    }
    const projSave: SaveData = {
      ...save,
      playerLevel: projLv,
      tribulationStage: projTrib,
    };
    const projStats = computePlayerStats(projSave);
    return estimateFloorReadiness(floor, projSave, projStats);
  };

  if (evalCandidate(2) < ASCENSION_START_READINESS) return 1;

  let lo = 2;
  let hi = cap;
  let ans = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) * 0.5);
    if (evalCandidate(mid) >= ASCENSION_START_READINESS) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * 轮回疾行 · 动态百分比跃层步幅计算（融合方案 A）：
 * 仅在自动推进且当前层低于历史飞升最高层（ascensionBestFloor）时生效；
 * 单次跃层上限为历史最高层 × 10%（最低 5 层，取整十/整百/整千），并用 O(log N) 二分查找在
 * [1, min(leapCap, best - floor)] 内定位当前战力可稳健碾压的最大步幅。
 */
function calcAscensionLeap(save: SaveData, stats: ComputedStats): number {
  if (!save.autoAdvance) return 1;
  const best = Math.max(0, Math.floor(save.ascensionBestFloor ?? 0));
  if (save.floor >= best) return 1;
  const dynamicCap = getAscensionLeapCap(best, hasSectLaw(save, 'sect_leap_boost'));
  const maxStep = Math.min(dynamicCap, best - save.floor);
  if (maxStep <= 1) return 1;
  if (estimateFloorReadiness(save.floor + 2, save, stats) < ASCENSION_LEAP_READINESS) return 1;

  let lo = 2;
  let hi = maxStep;
  let leap = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) * 0.5);
    if (estimateFloorReadiness(save.floor + mid, save, stats) >= ASCENSION_LEAP_READINESS) {
      leap = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return leap;
}

/**
 * 常规/破纪录后期碾压跃层（首次飞升前及突破历史最高层后均生效）：
 * 自动冲层开启且对下一层具备明显碾压余量（readiness >= 1.55）时，
 * 在动态上限 maxOverkillStep 内二分搜索 readiness >= 1.28 的最高安全目标层直跃。
 */
function calcOverkillLeap(save: SaveData, stats: ComputedStats): number {
  if (!save.autoAdvance) return 1;
  const floor = Math.max(1, save.floor);
  if (estimateFloorReadiness(floor + 1, save, stats) < OVERKILL_TRIGGER_READINESS) return 1;
  const leapBoost = hasSectLaw(save, 'sect_leap_boost') ? 1.35 : 1;
  const baseMaxStep =
    floor < 100
      ? Math.max(3, Math.floor(floor * 0.05) + 4)
      : Math.min(2000, Math.max(10, Math.floor(floor * 0.05) + 4));
  const maxOverkillStep = Math.max(3, Math.round(baseMaxStep * leapBoost));
  if (estimateFloorReadiness(floor + 2, save, stats) < OVERKILL_TARGET_READINESS) return 1;

  let lo = 2;
  let hi = maxOverkillStep;
  let leap = 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) * 0.5);
    if (estimateFloorReadiness(floor + mid, save, stats) >= OVERKILL_TARGET_READINESS) {
      leap = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return leap;
}

function handleWaveCleared(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  bumpWaveGeneration(runtime);
  if (runtime.activeChallenge) {
    const ch = runtime.activeChallenge;
    if (ch.mode === 'tower') {
      // 整波（镇妖至尊 + 2护法）全部肃清后统一结算通关、保底高品法宝与天机双宝
      const cfg = getTowerStageConfig(ch.stage);
      const dropFloor = Math.max(save.floor, Math.min(save.playerLevel, cfg.recommendedFloor));
      const item = generateEquipment(save, dropFloor, stats.dropLuck + 0.45, {
        minRarity: cfg.minDropRarity,
        isBossOrForge: true,
      });
      const res = addItemToBagOrSalvage(save, item, cb.evalEquipDelta);
      cb.onVisual({
        type: 'loot_drop',
        targetSlot: 0,
        rarity: item.rarity,
        label: item.name,
        ...(!res.salvaged && item.rarity >= 8 ? { itemId: item.id } : {}),
      });
      cb.onItemDrop(item, res.salvaged, res.stones);

      // 天机星域【天机双宝】：镇妖塔清场同样有概率触发双宝
      if (stats.bossDoubleLootChance > 0 && Math.random() < stats.bossDoubleLootChance) {
        const extraItem = generateEquipment(save, dropFloor, stats.dropLuck + 0.45, {
          minRarity: cfg.minDropRarity,
          isBossOrForge: true,
        });
        const extraRes = addItemToBagOrSalvage(save, extraItem, cb.evalEquipDelta);
        const bonusHerbs = decMax(6, decRound(decMul(getFieldMobHerb(cfg.powerScaleFloor), 8)));
        save.herbs = decAdd(save.herbs, bonusHerbs);
        const isMythicExtra = !extraRes.salvaged && extraItem.rarity >= 8;
        cb.onVisual({
          type: 'loot_drop',
          targetSlot: 0,
          rarity: extraItem.rarity,
          label: isMythicExtra ? extraItem.name : `天机双宝·${extraItem.name}`,
          ...(isMythicExtra ? { itemId: extraItem.id } : {}),
        });
        cb.onItemDrop(extraItem, extraRes.salvaged, extraRes.stones);
        cb.onLog(
          `镇妖触发【天机双宝】！额外获得 ${RARITIES[extraItem.rarity].name}【${extraItem.name}】 +${formatNum(bonusHerbs)}灵草`,
          'loot'
        );
      }

      const isFirstClear = ch.stage > (save.towerCleared ?? 0);
      if (isFirstClear) {
        save.towerCleared = ch.stage;
        for (const pid of PASSIVE_SKILL_ORDER) {
          const def = SKILLS[pid];
          if (def.unlockTowerStage && def.unlockTowerStage <= save.towerCleared && (save.skills[pid] ?? 0) === 0) {
            save.skills[pid] = 1;
          }
        }
        const isEndlessTower = ch.stage > TOWER_STAGES.length;
        cb.onVisual({
          type: 'breakthrough',
          label: isEndlessTower ? `无尽镇妖第${ch.stage}重` : `镇妖第${ch.stage}重首通`,
        });
        cb.onStatsDirty?.();
        const unlockTip = cfg.unlockRewardText ? ` · 解锁【${cfg.unlockRewardText}】` : '';
        cb.onLog(
          `首通【${cfg.title} · ${cfg.name}】！获保底${RARITIES[cfg.minDropRarity].name}法宝${unlockTip}`,
          'realm'
        );
      } else if (!ch.autoRepeat) {
        cb.onLog(`通关【${cfg.title} · ${cfg.name}】！获保底${RARITIES[cfg.minDropRarity].name}法宝`, 'boss');
      }

      if (ch.autoNext) {
        ch.stage += 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.activeTowerStage = ch.stage;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = TOWER_TIME_LIMIT;
        const nextCfg = getTowerStageConfig(ch.stage);
        cb.onLog(`连推镇妖塔：1s 后自动迎战【${nextCfg.title} · ${nextCfg.name}】`, 'realm');
        return;
      }
      if (ch.autoRepeat) {
        ch.repeatCount = (ch.repeatCount ?? 0) + 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = TOWER_TIME_LIMIT;
        cb.onLog(`连刷【${cfg.title}】第 ${ch.repeatCount} 轮完成！（1s 后 Boss 复活）`, 'boss');
        return;
      }
      runtime.activeTowerStage = null;
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = decMin(stats.maxHp, decAdd(runtime.playerHp, decRound(decMul(stats.maxHp, 0.5))));
      assignWaveEnemies(runtime, spawnWave(save.floor, startBoss, save));
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
    if (ch.mode === 'herb') {
      const cfg = getHerbTrialConfig(ch.stage);
      if (ch.wave < ch.totalWaves) {
        ch.wave += 1;
        assignWaveEnemies(runtime, spawnHerbTrialWave(ch.stage, ch.wave));
        cb.onLog(`【${cfg.title}】第 ${ch.wave}/${ch.totalWaves} 波妖潮来袭！`, 'boss');
        return;
      }
      const isFirst = ch.stage > (save.herbCleared ?? 0);
      const herbGain = isFirst ? cfg.herbReward : cfg.repeatHerbReward;
      save.herbs = decAdd(save.herbs, herbGain);
      if (isFirst) {
        save.herbCleared = ch.stage;
        cb.onVisual({
          type: 'breakthrough',
          label: `药境第${ch.stage}阶首通`,
        });
        cb.onStatsDirty?.();
        const unlockTip = cfg.unlockRewardText ? ` · 解锁【${cfg.unlockRewardText}】` : '';
        cb.onLog(
          `首通【${cfg.title}】！获 +${formatNum(herbGain)}灵草${unlockTip}`,
          'realm'
        );
      } else if (ch.autoRepeat) {
        ch.repeatCount = (ch.repeatCount ?? 0) + 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = 75;
        cb.onVisual({
          type: 'loot_drop',
          targetSlot: 0,
          rarity: 4,
          label: `+${formatNum(herbGain)}灵草`,
        });
        cb.onLog(
          `刷草【${cfg.title}】第 ${ch.repeatCount} 轮完成！获 +${formatNum(herbGain)}灵草（1s 后刷新）`,
          'loot'
        );
        return;
      } else {
        cb.onLog(`扫荡【${cfg.title}】成功！获 +${formatNum(herbGain)}灵草`, 'loot');
      }
      if (ch.autoNext) {
        ch.stage += 1;
        ch.wave = 1;
        const nextCfg = getHerbTrialConfig(ch.stage);
        ch.totalWaves = nextCfg.waves;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = 75;
        cb.onLog(`连推灵药秘境：1s 后自动进入【${nextCfg.title}】`, 'realm');
        return;
      }
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = stats.maxHp;
      assignWaveEnemies(runtime, spawnWave(save.floor, startBoss, save));
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
    if (ch.mode === 'sword') {
      const cfg = getSwordTrialConfig(ch.stage);
      const isFirst = ch.stage > (save.swordCleared ?? 0);
      const isEndless = ch.stage > SWORD_TRIALS.length;
      const bonusStones = isEndless
        ? decRound(decMul(decMul(getTrialStoneReward('sword', ch.stage), 1.5), stats.stoneGainMult))
        : ZERO;
      const bonusQi = isEndless
        ? decRound(decMul(decMul(getTrialQiReward('sword', ch.stage), 1.5), stats.qiGainMult))
        : ZERO;
      if (isEndless) {
        save.stones = decAdd(save.stones, bonusStones);
        save.qi = decAdd(save.qi, bonusQi);
      }
      const bonusTip = isEndless
        ? ` · +${formatNum(bonusStones)}灵石 +${formatNum(bonusQi)}修为`
        : '';
      if (isFirst) {
        save.swordCleared = ch.stage;
        if (cfg.unlockSkillId && (save.skills[cfg.unlockSkillId] ?? 0) === 0) {
          save.skills[cfg.unlockSkillId] = 1;
          if (
            save.equippedSkills.length < stats.maxEquippedSkills &&
            !save.equippedSkills.includes(cfg.unlockSkillId)
          ) {
            save.equippedSkills.push(cfg.unlockSkillId);
          }
        }
        cb.onVisual({
          type: 'breakthrough',
          label: `斩破【${cfg.name}】`,
        });
        cb.onStatsDirty?.();
        const unlockTip = cfg.unlockRewardText ? `领悟【${cfg.unlockRewardText}】` : '斩破无尽剑碑';
        cb.onLog(
          `首通【${cfg.title}】！${unlockTip}${bonusTip}`,
          'realm'
        );
      } else if (ch.autoRepeat) {
        ch.repeatCount = (ch.repeatCount ?? 0) + 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = cfg.timeLimitSec;
        cb.onLog(`连刷【${cfg.title}】第 ${ch.repeatCount} 轮完成！${bonusTip}（1s 后重铸剑碑）`, 'boss');
        return;
      } else {
        cb.onLog(`再破【${cfg.name}】！剑意精进${bonusTip}`, 'boss');
      }
      if (ch.autoNext) {
        ch.stage += 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        const nextCfg = getSwordTrialConfig(ch.stage);
        runtime.bossTimer = nextCfg.timeLimitSec;
        cb.onLog(`连推古剑试炼：1s 后自动迎战【${nextCfg.title} · ${nextCfg.name}】`, 'realm');
        return;
      }
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = stats.maxHp;
      assignWaveEnemies(runtime, spawnWave(save.floor, startBoss, save));
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
    if (ch.mode === 'hunt') {
      const cfg = getHuntTrialConfig(ch.stage);
      const dropFloor = Math.max(save.floor, Math.min(save.playerLevel, cfg.recommendedFloor));
      const item = generateEquipment(save, dropFloor, stats.dropLuck + 0.45, {
        minRarity: cfg.minDropRarity,
        isBossOrForge: true,
      });
      const res = addItemToBagOrSalvage(save, item, cb.evalEquipDelta);
      cb.onVisual({
        type: 'loot_drop',
        targetSlot: 0,
        rarity: item.rarity,
        label: item.name,
        ...(!res.salvaged && item.rarity >= 8 ? { itemId: item.id } : {}),
      });
      cb.onItemDrop(item, res.salvaged, res.stones);

      const isEndless = ch.stage > HUNT_TRIALS.length;
      const bonusStones = isEndless
        ? decRound(decMul(decMul(getTrialStoneReward('hunt', ch.stage), 1.4), stats.stoneGainMult))
        : ZERO;
      const bonusHerbs = isEndless
        ? decMax(
            8,
            decRound(decMul(decMul(getFieldMobHerb(cfg.powerScaleFloor), 18), 1 + stats.dropLuck * 0.12))
          )
        : ZERO;
      if (isEndless) {
        save.stones = decAdd(save.stones, bonusStones);
        save.herbs = decAdd(save.herbs, bonusHerbs);
      }
      const bonusTip = isEndless
        ? ` · +${formatNum(bonusStones)}灵石 +${formatNum(bonusHerbs)}灵草`
        : '';

      const isFirst = ch.stage > (save.huntCleared ?? 0);
      if (isFirst) {
        save.huntCleared = ch.stage;
        if (cfg.unlockPassiveId && (save.skills[cfg.unlockPassiveId] ?? 0) === 0) {
          save.skills[cfg.unlockPassiveId] = 1;
        }
        cb.onVisual({
          type: 'breakthrough',
          label: `猎场第${ch.stage}阶首通`,
        });
        cb.onStatsDirty?.();
        const unlockTip = cfg.unlockRewardText ? ` · 解锁【${cfg.unlockRewardText}】` : '';
        cb.onLog(
          `首通【${cfg.title} · ${cfg.name}】！获保底${RARITIES[cfg.minDropRarity].name}法宝${unlockTip}${bonusTip}`,
          'realm'
        );
      } else if (ch.autoRepeat) {
        ch.repeatCount = (ch.repeatCount ?? 0) + 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = 60;
        cb.onLog(
          `连刷【${cfg.title}】第 ${ch.repeatCount} 轮完成！获保底${RARITIES[cfg.minDropRarity].name}法宝${bonusTip}（1s 后双王复活）`,
          'boss'
        );
        return;
      } else {
        cb.onLog(`再斩【${cfg.name}】！获保底${RARITIES[cfg.minDropRarity].name}法宝${bonusTip}`, 'boss');
      }
      if (ch.autoNext) {
        ch.stage += 1;
        ch.wave = 1;
        ch.respawnTimer = 1.0;
        runtime.enemies = [];
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        runtime.bossTimer = 60;
        const nextCfg = getHuntTrialConfig(ch.stage);
        cb.onLog(`连推洪荒猎场：1s 后自动迎战【${nextCfg.title} · ${nextCfg.name}】`, 'realm');
        return;
      }
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = stats.maxHp;
      assignWaveEnemies(runtime, spawnWave(save.floor, startBoss, save));
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
  }

  if (runtime.activeTowerStage !== null) {
    runtime.activeTowerStage = null;
    const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
    save.wave = startBoss ? 5 : 1;
    runtime.playerHp = decMin(stats.maxHp, decAdd(runtime.playerHp, decRound(decMul(stats.maxHp, 0.5))));
    assignWaveEnemies(runtime, spawnWave(save.floor, startBoss, save));
    runtime.bossTimer = BOSS_TIME_LIMIT;
    return;
  }

  const wasBossWave = runtime.enemies.some((e) => e.isBoss);
  if (wasBossWave) {
    if (save.autoAdvance) {
      const prevFloor = save.floor;
      const ascensionLeap = calcAscensionLeap(save, stats);
      const overkillLeap = calcOverkillLeap(save, stats);
      const leap = Math.max(ascensionLeap, overkillLeap);
      const nextFloor = prevFloor + leap;
      if (leap > 1) {
        const skippedFloors = leap - 1;
        const midFloor = Math.floor((prevFloor + nextFloor) * 0.5);
        const skipBonusMult = skippedFloors * 0.65;
        const econScale = floorEconScale(midFloor);
        const qiDecay = getFloorQiDecay(save.playerLevel, midFloor);
        const skipQi = decMax(
          1,
          decRound(decMul(decMul(36, econScale), decMul(skipBonusMult, stats.qiGainMult * qiDecay)))
        );
        const skipStones = decMax(
          1,
          decRound(decMul(decMul(30, econScale), decMul(skipBonusMult, stats.stoneGainMult)))
        );
        const skipHerbs = decMax(
          1,
          decRound(
            decMul(
              decMul(getFieldMobHerb(midFloor), 6),
              decMul(skipBonusMult, (1 + stats.dropLuck * 0.12) * getSectHerbBoost(save))
            )
          )
        );
        save.qi = decAdd(save.qi, skipQi);
        save.stones = decAdd(save.stones, skipStones);
        save.herbs = decAdd(save.herbs, skipHerbs);
        save.totalKills += skippedFloors * 4;
        save.totalBossKills += skippedFloors;
        const isAscensionLeap = ascensionLeap > 1 && ascensionLeap >= overkillLeap;
        cb.onLog(
          isAscensionLeap
            ? `轮回疾行 · 碾压跃层 +${leap} → 第 ${nextFloor} 层！`
            : `碾压跃层 +${leap} → 第 ${nextFloor} 层！`,
          'realm'
        );
      } else {
        cb.onLog(`踏入第 ${nextFloor} 层`, 'realm');
      }
      const prevMaxFloor = save.maxFloor;
      save.floor = nextFloor;
      save.maxFloor = Math.max(save.maxFloor, nextFloor);
      if (save.maxFloor > prevMaxFloor && Boolean(save.sect?.founded)) {
        cb.onStatsDirty?.();
      }
      const best = Math.max(0, Math.floor(save.ascensionBestFloor ?? 0));
      const fastClimb = isAscensionFastClimbFloor(save, stats, nextFloor);
      const belowBest = best > 0 && nextFloor < best;
      const skipToBoss = shouldStartFloorAtBoss(save, stats, nextFloor);
      save.wave = skipToBoss ? 5 : 1;
      runtime.playerHp = decMin(stats.maxHp, decAdd(runtime.playerHp, decRound(decMul(stats.maxHp, 0.4))));
      runtime.enemies = [];
      if (leap > 1) {
        runtime.floorTransitionMode = 'leap';
        runtime.lastLeapDelta = leap;
        runtime.floorTransitionTimer = fastClimb ? FAST_CLIMB_TRANSITION_DELAY : OVERKILL_LEAP_TRANSITION_DELAY;
      } else {
        runtime.floorTransitionMode = 'advance';
        runtime.lastLeapDelta = undefined;
        runtime.floorTransitionTimer = fastClimb
          ? FAST_CLIMB_TRANSITION_DELAY
          : belowBest
            ? OVERKILL_LEAP_TRANSITION_DELAY
            : FLOOR_ADVANCE_DELAY;
      }
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
    if (save.floor >= save.maxFloor) {
      save.maxFloor = save.floor + 1;
    }
    // 稳健挂机重复同层：妖王击杀后计 0.5s 过渡节拍，若开启直挑妖王则跳过小怪波次续刷妖王
    save.wave = save.bossRush ? 5 : 1;
    runtime.playerHp = decMin(stats.maxHp, decAdd(runtime.playerHp, decRound(decMul(stats.maxHp, 0.4))));
    runtime.enemies = [];
    runtime.floorTransitionTimer = FLOOR_ADVANCE_DELAY;
    runtime.floorTransitionMode = 'repeat';
    runtime.lastLeapDelta = undefined;
    runtime.bossTimer = BOSS_TIME_LIMIT;
    return;
  }

  // 普通波次 1→2→3→4→5（妖王）：无论自动冲层还是稳健挂机皆完整产出本层妖王，并保留 0.18s 波次衔接节拍；
  // 兵解飞升后处于「轮回疾行」区间或战力大幅碾压（readiness >= 1.75）时，清完当前波直接切入妖王战
  runtime.playerHp = decMin(stats.maxHp, decAdd(runtime.playerHp, decRound(decMul(stats.maxHp, 0.12))));
  const fastClimbWave = save.wave < 5 && isAscensionFastClimbFloor(save, stats, save.floor);
  const overkillSkipWave =
    save.wave < 5 &&
    save.autoAdvance &&
    estimateFloorReadiness(save.floor, save, stats) >= OVERKILL_BOSS_SKIP_READINESS;
  save.wave = fastClimbWave || overkillSkipWave ? 5 : save.wave < 4 ? save.wave + 1 : 5;
  runtime.enemies = [];
  runtime.floorTransitionTimer = fastClimbWave ? FAST_CLIMB_TRANSITION_DELAY : WAVE_TRANSITION_DELAY;
  runtime.floorTransitionMode = 'wave';
  runtime.lastLeapDelta = undefined;
  runtime.bossTimer = BOSS_TIME_LIMIT;
}

/** 五行相生·金生水【断流剑阵】：连击/剑影缩减全神通冷却并追加水剑气 */
function triggerMetalWaterFlow(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (stats.mainRoot !== 'metal') return;
  const { primaryVal: cdCut, secondaryVal: waveMult } = ELEMENT_SYNERGY_MAP.metal.getParams(stats.rootSynergyLv);
  for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
    if (runtime.skillCooldowns[key] > 0) {
      runtime.skillCooldowns[key] = Math.max(0, Number((runtime.skillCooldowns[key] - cdCut).toFixed(2)));
    }
  }
  const target = getPrimaryEnemy(runtime.enemies);
  if (!target) return;
  const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
  const hit = calculateDamage(
    decMul(stats.atk, waveMult),
    target.def,
    save.playerLevel,
    stats.critChance,
    stats.critMult,
    target.debuffVulnTimer > 0 ? 0.3 : 0,
    Math.min(0.92, stats.penetration + 0.15),
    playerArmorK
  );
  hitEnemy(
    target,
    save,
    runtime,
    stats,
    hit.damage,
    hit.isCrit,
    'player_combo',
    `金生水 ${formatNum(hit.damage)}`,
    '#6ad8f5',
    cb,
    { allowProcs: false, meter: METER_COMBO_ROOT_SYN }
  );
}

/** 五行相生·水生木【灵泉润生】：闪避或放神通回血并强化灵兽下次攻击 */
function triggerWaterWoodSpring(
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (stats.mainRoot !== 'water') return;
  const { primaryVal: healPct } = ELEMENT_SYNERGY_MAP.water.getParams(stats.rootSynergyLv);
  const heal = decMax(1, decRound(decMul(stats.maxHp, healPct)));
  applyPlayerHeal(runtime, stats, heal);
  runtime.waterSpringBuff = true;
  cb.onVisual({ type: 'player_recover', label: `水生木 +${formatNum(heal)}`, color: '#63e3a6' });
}

/** 五行相生·土生金【山岳淬锋】：受击或闪避回敬必中破甲80%金锋反斩 */
function triggerEarthMetalCounter(
  enemy: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (stats.mainRoot !== 'earth' || enemy.hp.lte(0) || runtime.playerHp.lte(0)) return;
  const { primaryVal: atkMult, secondaryVal: hpRatio } = ELEMENT_SYNERGY_MAP.earth.getParams(stats.rootSynergyLv);
  const hpExtra = decMin(decMul(stats.atk, 6), decMul(stats.maxHp, hpRatio));
  const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
  const hit = calculateDamage(
    decAdd(decMul(stats.atk, atkMult), hpExtra),
    enemy.def,
    save.playerLevel,
    stats.critChance,
    stats.critMult,
    enemy.debuffVulnTimer > 0 ? 0.3 : 0,
    0.8,
    playerArmorK
  );
  hitEnemy(
    enemy,
    save,
    runtime,
    stats,
    hit.damage,
    hit.isCrit,
    'player_combo',
    `土生金·反斩 ${formatNum(hit.damage)}`,
    '#f2d06b',
    cb,
    { allowProcs: false, procScale: 0.35, meter: METER_COMBO_ROOT_SYN }
  );
}

function executeSinglePetAttack(
  pid: PetId,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks,
  dmgScale = 1,
  tagPrefix?: string,
  meterOverride?: DamageMeterAttribution
): boolean {
  if (stats.daoHeart === 'lone_sword' || isVowActive(save, 'no_pets')) return false;
  const petLv = save.pets[pid] ?? 0;
  if (petLv <= 0) return false;
  const aliveNow = getAliveEnemies(runtime.enemies);
  if (aliveNow.length === 0) return false;

  // 五行相生·水生木：消耗灵泉加持，大幅强化本次灵兽攻击
  let springBoost = 1;
  let effectivePrefix = tagPrefix;
  if (stats.mainRoot === 'water' && runtime.waterSpringBuff) {
    const { secondaryVal: petAmp } = ELEMENT_SYNERGY_MAP.water.getParams(stats.rootSynergyLv);
    springBoost = 1 + petAmp;
    runtime.waterSpringBuff = false;
    effectivePrefix = effectivePrefix ? `${effectivePrefix}·灵泉` : '灵泉';
  }

  const petMeta = PETS[pid];
  const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
  const hasIceFireBond =
    stats.activePetBondIds.includes('ice_fire_phoenix') &&
    (pid === 'phoenix' || pid === 'ice_phoenix');
  const bondAmp = hasIceFireBond ? 1.55 : 1.0;

  let sureHit = pid === 'crane' || pid === 'roc' || hasIceFireBond;
  let shieldBreakMult = hasIceFireBond ? 2.0 : 1.0;
  if (pid === 'dragon') shieldBreakMult = Math.max(shieldBreakMult, 1.8);
  if (pid === 'white_tiger') shieldBreakMult = Math.max(shieldBreakMult, 2.5);

  // 十大灵兽各自专属战术特效（出招即生效）
  if (pid === 'turtle') {
    const heal = decRound(decMul(stats.maxHp, 0.06 * dmgScale));
    const shield = decRound(decMul(stats.maxHp, 0.1 * dmgScale));
    applyPlayerHeal(runtime, stats, heal);
    applyPlayerShield(runtime, stats, shield);
  } else if (pid === 'crane') {
    // 缩减当前处于冷却中、剩余冷却最短的主动神通 0.4s
    let lowestKey: ActiveSkillId | null = null;
    let lowestCd = Infinity;
    for (const skId of getEffectiveEquippedSkills(save)) {
      const cd = runtime.skillCooldowns[skId] ?? 0;
      if (cd > 0 && cd < lowestCd) {
        lowestCd = cd;
        lowestKey = skId;
      }
    }
    if (lowestKey) {
      runtime.skillCooldowns[lowestKey] = Math.max(
        0,
        Number((runtime.skillCooldowns[lowestKey] - 0.4).toFixed(2))
      );
    }
  } else if (pid === 'qilin') {
    runtime.qilinBlessTimer = Math.max(runtime.qilinBlessTimer ?? 0, 3.2);
  } else if (pid === 'roc') {
    const deployed = getActivePetList(save, stats);
    if (runtime.petAtkTimers) {
      for (const other of deployed) {
        if (other !== pid && runtime.petAtkTimers[other] !== undefined) {
          runtime.petAtkTimers[other] = Math.max(0, (runtime.petAtkTimers[other] ?? 0) - 0.35);
        }
      }
    }
  }

  const chosen = pid === 'chaos_beast' ? aliveNow : aliveNow.slice(0, petMeta.aoeTargets);
  const startGen = runtime.waveGeneration ?? 0;
  chosen.forEach((t, idx) => {
    if ((runtime.waveGeneration ?? 0) !== startGen || t.hp.lte(0)) return;
    if (pid === 'fox') {
      applyEnemyVuln(t, 4.0, stats);
    } else if (pid === 'dragon') {
      t.shockTimer = Math.max(t.shockTimer ?? 0, 4.0);
    } else if (pid === 'chaos_beast' && (t.shield ?? ZERO).gt(0)) {
      t.shield = decRound(decMul(t.shield!, 0.8));
    }

    const vuln = t.debuffVulnTimer > 0 ? 0.3 : 0;
    const tigerExecBoost =
      pid === 'white_tiger' && decRatio(t.hp, decMax(1, t.maxHp)) < 0.5 ? 1.2 : 1.0;
    const petMult = decMul(
      decMul(petMeta.attackMult(softActionScale(petLv)), stats.petPowerMult),
      dmgScale * springBoost * bondAmp * tigerExecBoost
    );
    const petRaw = decMul(stats.atk, petMult);
    const crit = getEffectiveCrit(save, runtime, stats, t);
    const petHit = calculateDamage(
      petRaw,
      t.def,
      save.playerLevel,
      crit.critChance * 0.85,
      crit.critMult,
      vuln,
      stats.penetration,
      playerArmorK
    );

    if (pid === 'phoenix' && t.hp.gt(0)) {
      applyEnemyBurn(t, 4.0, decMax(1, decRound(decMul(petHit.damage, 0.35))), stats);
    } else if (pid === 'ice_phoenix' && t.hp.gt(0) && Math.random() < 0.35) {
      t.freezeTimer = Math.max(t.freezeTimer, 1.2);
      t.atkTimer += 1.2;
    }

    // 五行相生·木生火：灵兽击中为敌人挂 6s「灼魂木印」
    if (stats.mainRoot === 'wood' && t.hp.gt(0)) {
      t.woodMarkTimer = 6.0;
    }

    const label =
      idx === 0
        ? `${effectivePrefix ? `${effectivePrefix}·` : ''}${petMeta.skillLabel} ${formatNum(petHit.damage)}`
        : formatNum(petHit.damage);
    hitEnemy(t, save, runtime, stats, petHit.damage, petHit.isCrit, 'pet_attack', label, petMeta.color, cb, {
      allowProcs: dmgScale >= 1,
      isPetHit: true,
      procScale: 0.35,
      sureHit,
      shieldBreakMult,
      meter: meterOverride ?? getPetMeter(pid),
    });
  });

  // 御兽星域【兽灵减冷】：常规灵兽出手缩减全部正在冷却的主动神通时间
  if (dmgScale >= 1 && stats.petCdHaste > 0) {
    for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
      if (runtime.skillCooldowns[key] > 0) {
        runtime.skillCooldowns[key] = Math.max(
          0,
          Number((runtime.skillCooldowns[key] - stats.petCdHaste).toFixed(2))
        );
      }
    }
  }
  return true;
}

function executeActivePetsAttack(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks,
  dmgScale = 1,
  tagPrefix?: string,
  meterOverride?: DamageMeterAttribution
): boolean {
  const activePetList = getActivePetList(save, stats);
  if (activePetList.length === 0) return false;
  if (getAliveEnemies(runtime.enemies).length === 0) return false;
  const startGen = runtime.waveGeneration ?? 0;
  let fired = false;
  for (const pid of activePetList) {
    if ((runtime.waveGeneration ?? 0) !== startGen) break;
    if (getAliveEnemies(runtime.enemies).length === 0) break;
    if (executeSinglePetAttack(pid, save, runtime, stats, cb, dmgScale, tagPrefix, meterOverride)) {
      fired = true;
    }
  }
  return fired;
}

function hitEnemy(
  target: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  damage: DecimalSource,
  isCrit: boolean,
  visualType: VisualEvent['type'],
  label: string | undefined,
  color: string | undefined,
  cb: TickCallbacks,
  options?: {
    allowProcs?: boolean;
    isSwordHit?: boolean;
    isPetHit?: boolean;
    procScale?: number;
    sureHit?: boolean;
    shieldBreakMult?: number;
    isDot?: boolean;
    isReflect?: boolean;
    cleanReflect?: boolean;
    extraExecPct?: number;
    meter?: DamageMeterAttribution;
    preCombos?: PreComboSplit[];
    x?: number;
    y?: number;
  }
): void {
  if (target.hp.lte(0)) return;
  const startGen = runtime.waveGeneration ?? 0;
  const procScale = options?.procScale ?? 1;

  // 妖雾遁形（mist_evade）：25% 闪避常规攻击与非必中神通，必中技能/灵鹤/星穹雷劫/连击完全无视
  if (
    !options?.sureHit &&
    !options?.isDot &&
    !options?.isReflect &&
    (target.mistActiveTimer ?? 0) > 0 &&
    Math.random() < 0.25
  ) {
    cb.onVisual({
      type: 'damage_pop',
      targetSlot: target.slotIndex,
      label: '妖雾闪避',
      color: '#7ef2d4',
    });
    return;
  }

  const initialInput = decMax(1, safeDec(damage, 1));
  let finalDamage = initialInput;
  let displayLabel = label;
  let displayColor = color;
  let shatterBonus: Decimal = ZERO;
  let intentBurstBonus: Decimal = ZERO;
  let pctHpBonus: Decimal = ZERO;
  let shieldPierceFactor = 1;

  // 合并标量乘法增伤为单次 decMul，大幅减少高频连击期的 Decimal 临时分配
  let dmgMult = 1;
  let shatterMult = 1;
  let intentBurstMult = 1;

  // 炼体星域【金身镇威】+ 五行相生·火生土【熔岩铸甲】：持有护盾时全伤害增幅
  if (runtime.playerShield.gt(0)) {
    let shieldAmp = stats.shieldDmgBonus;
    if (stats.mainRoot === 'fire') {
      shieldAmp += ELEMENT_SYNERGY_MAP.fire.getParams(stats.rootSynergyLv).secondaryVal;
    }
    if (shieldAmp > 0) {
      dmgMult *= 1 + shieldAmp;
    }
  }
  // 血魔吞天 / 幽冥套【血煞】：每层终伤 +6%（最高 15 层）
  if ((runtime.bloodFuryStacks ?? 0) > 0 && (runtime.bloodFuryTimer ?? 0) > 0) {
    dmgMult *= 1 + (runtime.bloodFuryStacks ?? 0) * 0.06;
  }
  // 剑道星域【首领特攻】：对妖王/历练首领专属增伤
  if (target.isBoss && stats.bossDmgBonus > 0) {
    dmgMult *= 1 + stats.bossDmgBonus;
  }
  // 妖王词缀【五行灵障】：克制目标秘境五行时纯正向 +45% 增伤
  if (
    target.traits?.includes('elem_ward') &&
    target.element &&
    doesElementCounter(stats.mainRoot, target.element)
  ) {
    dmgMult *= 1.45;
  }
  // 玄冰套装 4/6 件：命中冰封目标触发 +65% / +130% 碎冰爆发
  if (target.freezeTimer > 0 && !options?.isDot) {
    const xbTier = getSetTier(stats, 'xuanbing');
    if (xbTier >= 4) {
      shatterMult = xbTier >= 6 ? 2.3 : 1.65;
      dmgMult *= shatterMult;
    }
  }
  // 妖王词缀【玄罡护盾】破盾瘫痪期间承受 +80% 伤害（完成「极速妖潮」誓约后翻倍至 +160%）
  if ((target.shieldBrokenTimer ?? 0) > 0) {
    dmgMult *= hasCompletedVow(save, 'swift_horde') ? 2.6 : 1.8;
  }
  // 真言【吞盾化刃】：破盾后 6 秒内全伤害 +65%
  if ((runtime.shieldDevourTimer ?? 0) > 0) {
    dmgMult *= 1.65;
  }
  // 真言【破魔明心】：对携带词缀的妖王或心魔镜像全伤害 +45%
  if (
    hasInscription(stats, 'mirror_breaker') &&
    ((target.traits && target.traits.length > 0) || target.traits?.includes('heart_demon'))
  ) {
    dmgMult *= 1.45;
  }
  // V1.1 剑势狂热【万剑天威】：持续期间全最终伤害 +60%
  if ((runtime.feverTimer ?? 0) > 0) {
    dmgMult *= 1.6;
  }

  // 剑道星域 / 孤剑无兽【剑意叠层】：常规上限 10 层，孤剑无兽上限翻倍至 20 层
  const intentCap = stats.daoHeart === 'lone_sword' ? 20 : 10;
  const effectiveIntentPerStack =
    stats.swordIntentPerStack > 0
      ? stats.swordIntentPerStack
      : stats.daoHeart === 'lone_sword'
        ? 0.03
        : 0;
  if (effectiveIntentPerStack > 0) {
    let stacks = Math.min(intentCap, runtime.swordIntentStacks ?? 0);
    if (stacks > 0) {
      dmgMult *= 1 + stacks * effectiveIntentPerStack;
    }
    if (options?.isSwordHit) {
      stacks += hasCompletedVow(save, 'no_pets') ? 2 : 1;
      if (stacks >= intentCap) {
        runtime.swordIntentStacks = 0;
        const baseBurst = stats.daoHeart === 'lone_sword' ? 2.25 : 1.9;
        intentBurstMult = hasInscription(stats, 'eternal_intent') ? baseBurst * 1.3 : baseBurst;
        dmgMult *= intentBurstMult;
      } else {
        runtime.swordIntentStacks = stacks;
      }
    }
  }

  if (Number.isFinite(dmgMult) && dmgMult > 0 && dmgMult !== 1) {
    finalDamage = decMax(1, decRound(decMul(finalDamage, dmgMult)));
  }
  if (intentBurstMult > 1) {
    intentBurstBonus = decRound(decMul(finalDamage, (intentBurstMult - 1) / intentBurstMult));
    displayLabel = `剑意爆发 ${formatNum(finalDamage)}`;
    displayColor = '#58f7d2';
  }
  if (shatterMult > 1) {
    const preIntentDmg = intentBurstBonus.gt(0) ? decSub(finalDamage, intentBurstBonus) : finalDamage;
    shatterBonus = decRound(decMul(preIntentDmg, (shatterMult - 1) / shatterMult));
  }

  // 斩神百分比真伤（按主攻击/子段触发系数 procScale 缩放，避免高频子段无限白嫖满额上限）
  if (stats.pctHpDmg > 0 && !options?.isDot && !options?.isReflect) {
    const bossFactor = target.isBoss ? 0.28 : 0.75;
    const pctCap = decRound(decMul(stats.atk, (target.isBoss ? 2.5 : 3.5) * procScale));
    const pctBonus = decMin(
      pctCap,
      decRound(decMul(target.maxHp, stats.pctHpDmg * bossFactor * procScale))
    );
    if (pctBonus.gt(0)) {
      finalDamage = decAdd(finalDamage, pctBonus);
      pctHpBonus = pctBonus;
    }
  }

  // 妖王词缀【玄罡护盾】：存盾时减伤 45%（高破盾倍率可穿盾），并按 shieldBreakMult 削盾
  if ((target.shield ?? ZERO).gt(0)) {
    let natalBonusBreak =
      NATAL_ARTIFACTS[save.natalArtifact?.id ?? 'bamboo_swords']?.statBonuses.shieldBreakBonus ?? 0;
    if (
      hasSectLaw(save, 'dual_artifact') &&
      save.sect?.subArtifactId &&
      save.sect.subArtifactId !== save.natalArtifact?.id
    ) {
      natalBonusBreak +=
        (NATAL_ARTIFACTS[save.sect.subArtifactId]?.statBonuses.shieldBreakBonus ?? 0) * 0.5;
    }
    const caveBonusBreak =
      CAVE_ARRAYS[save.cave?.arrayFocus ?? 'qi']?.shieldBreakBonus ?? 0;
    const breakMult = Math.max(1, (options?.shieldBreakMult ?? 1) + natalBonusBreak + caveBonusBreak);
    const shieldDmg = decMax(1, decRound(decMul(finalDamage, breakMult)));
    target.shield = decMax(ZERO, decSub(target.shield!, shieldDmg));
    const pierceFactor = breakMult >= 2.2 ? 0.9 : breakMult >= 1.5 ? 0.75 : 0.55;
    shieldPierceFactor = pierceFactor;
    finalDamage = decMax(1, decRound(decMul(finalDamage, pierceFactor)));
    if (target.shield.lte(0)) {
      target.shield = ZERO;
      target.shieldBrokenTimer = 4.0;
      target.shieldRegenTimer = 12;
      if (hasInscription(stats, 'shield_devour')) {
        runtime.shieldDevourTimer = 6.0;
      }
      cb.onVisual({
        type: 'shield_break',
        targetSlot: target.slotIndex,
        label: '破盾瘫痪！',
        color: '#7ceeff',
      });
      addFeverCharge(runtime, 18, cb);
      cb.onBountyProgress?.('shield_break', 1);
    }
  }

  target.hp = decSub(target.hp, finalDamage);
  runtime.dpsWindowDamage = decAdd(runtime.dpsWindowDamage, finalDamage);

  // 实时伤害统计仪归因（总和严格守恒 === finalDamage，零性能开销、零抛错）
  {
    let rem = finalDamage;
    if (pctHpBonus.gt(0) && rem.gt(0)) {
      const part = decMin(
        rem,
        shieldPierceFactor < 1 ? decRound(decMul(pctHpBonus, shieldPierceFactor)) : pctHpBonus
      );
      if (part.gt(0)) {
        recordMeterDamage(
          runtime,
          METER_SET_EXECUTE.key,
          METER_SET_EXECUTE.label,
          METER_SET_EXECUTE.category,
          METER_SET_EXECUTE.color,
          part,
          false
        );
        rem = decSub(rem, part);
      }
    }
    if (intentBurstBonus.gt(0) && rem.gt(0)) {
      const part = decMin(
        rem,
        shieldPierceFactor < 1
          ? decRound(decMul(intentBurstBonus, shieldPierceFactor))
          : intentBurstBonus
      );
      if (part.gt(0)) {
        recordMeterDamage(
          runtime,
          METER_BASIC_INTENT.key,
          METER_BASIC_INTENT.label,
          METER_BASIC_INTENT.category,
          METER_BASIC_INTENT.color,
          part,
          isCrit
        );
        rem = decSub(rem, part);
      }
    }
    if (shatterBonus.gt(0) && rem.gt(0)) {
      const part = decMin(
        rem,
        shieldPierceFactor < 1 ? decRound(decMul(shatterBonus, shieldPierceFactor)) : shatterBonus
      );
      if (part.gt(0)) {
        recordMeterDamage(
          runtime,
          METER_SET_SHATTER.key,
          METER_SET_SHATTER.label,
          METER_SET_SHATTER.category,
          METER_SET_SHATTER.color,
          part,
          isCrit
        );
        rem = decSub(rem, part);
      }
    }
    if (options?.preCombos && options.preCombos.length > 0 && rem.gt(0)) {
      const flatScale = decRatio(rem, initialInput, 1e6);
      for (const pc of options.preCombos) {
        if (rem.lte(0)) break;
        let comboPart: Decimal = ZERO;
        if (pc.flatBonus && pc.flatBonus.gt(0)) {
          const scaledFlat = decMin(rem, decRound(decMul(pc.flatBonus, flatScale)));
          comboPart = decAdd(comboPart, scaledFlat);
          rem = decSub(rem, scaledFlat);
        }
        if (pc.ampMult && pc.ampMult > 1 && rem.gt(0)) {
          const share = (pc.ampMult - 1) / pc.ampMult;
          const ampPart = decMin(rem, decRound(decMul(rem, share)));
          comboPart = decAdd(comboPart, ampPart);
          rem = decSub(rem, ampPart);
        }
        if (comboPart.gt(0)) {
          recordMeterDamage(
            runtime,
            pc.meter.key,
            pc.meter.label,
            pc.meter.category,
            pc.meter.color,
            comboPart,
            isCrit
          );
        }
      }
    }
    const primaryMeter = options?.meter ?? METER_BASIC_ATTACK;
    if (rem.gt(0)) {
      recordMeterDamage(
        runtime,
        primaryMeter.key,
        primaryMeter.label,
        primaryMeter.category,
        primaryMeter.color,
        rem,
        isCrit
      );
    }
  }

  // 剑道星域 + 真意觉醒【妖王斩杀】：每只妖王血量首次跌破斩杀线时触发一次强力斩杀爆发
  const effectiveExecPct = stats.bossExecutePct + (options?.extraExecPct ?? 0);
  if (
    target.isBoss &&
    !target.executedOnce &&
    target.hp.gt(0) &&
    effectiveExecPct > 0 &&
    decRatio(target.hp, decMax(1, target.maxHp)) <= effectiveExecPct
  ) {
    target.executedOnce = true;
    const execDmg = decMin(decRound(decMul(stats.atk, 10)), target.hp);
    if (execDmg.gt(0)) {
      target.hp = decSub(target.hp, execDmg);
      runtime.dpsWindowDamage = decAdd(runtime.dpsWindowDamage, execDmg);
      recordMeterDamage(
        runtime,
        METER_SET_EXECUTE.key,
        METER_SET_EXECUTE.label,
        METER_SET_EXECUTE.category,
        METER_SET_EXECUTE.color,
        execDmg,
        true
      );
      cb.onVisual({
        type: 'damage_pop',
        targetSlot: target.slotIndex,
        value: execDmg,
        isCrit: true,
        label: `斩杀 ${formatNum(execDmg)}`,
        color: '#ffe278',
      });
    }
  }

  if (stats.lifesteal > 0 && !options?.isDot && !options?.isReflect) {
    const heal = decMax(1, decRound(decMul(finalDamage, stats.lifesteal)));
    applyPlayerHeal(runtime, stats, heal);
  }

  // 妖王词缀【荆棘反震】：非 DoT/反伤命中受控反伤（护盾优先吸收，太虚吐纳净煞护盾可完全免疫）
  if (
    !options?.isDot &&
    !options?.isReflect &&
    !options?.cleanReflect &&
    target.traits?.includes('thorns') &&
    runtime.playerHp.gt(0)
  ) {
    const lotusClean =
      runtime.playerShield.gt(0) &&
      Boolean(getSkillAwakening('lotus_guard', save.skills.lotus_guard ?? 0).flags.cleanReflect);
    if (!lotusClean) {
      let thornRem = decMax(
        1,
        decRound(decMin(decMul(finalDamage, 0.03), decMul(stats.maxHp, 0.035)))
      );
      if (runtime.playerShield.gt(0)) {
        const abs = decMin(runtime.playerShield, thornRem);
        runtime.playerShield = decSub(runtime.playerShield, abs);
        thornRem = decSub(thornRem, abs);
      }
      if (thornRem.gt(0)) {
        runtime.playerHp = decMax(ONE, decSub(runtime.playerHp, thornRem));
      }
    }
  }

  cb.onVisual({
    type: visualType,
    targetSlot: target.slotIndex,
    value: finalDamage,
    isCrit,
    label: displayLabel,
    color: displayColor,
    ...(options?.x !== undefined ? { x: options.x } : {}),
    ...(options?.y !== undefined ? { y: options.y } : {}),
  });

  if (isCrit && !options?.isDot && !options?.isReflect) {
    addFeverCharge(runtime, 1.8, cb);
    if (stats.activeSkillComboIds.length === 0) {
      cb.onBountyProgress?.('combo_or_crit', 1);
    }
  }

  // 五行相生·火生土【熔岩铸甲】：打出会心凝聚熔岩护盾（内置 0.6s 冷却）
  if (
    isCrit &&
    options?.allowProcs !== false &&
    stats.mainRoot === 'fire' &&
    (runtime.fireShieldCd ?? 0) <= 0
  ) {
    const { primaryVal: shieldPct } = ELEMENT_SYNERGY_MAP.fire.getParams(stats.rootSynergyLv);
    const addShield = decMax(1, decRound(decMul(stats.maxHp, shieldPct)));
    applyPlayerShield(runtime, stats, addShield);
    runtime.fireShieldCd = 0.6;
    cb.onVisual({ type: 'player_recover', label: `火生土 +${formatNum(addShield)}盾`, color: '#f5b85d' });
  }

  // 五行相生·木生火无宠兜底：尚未出战任何灵兽时，人物剑击有 25% 概率自行挂「灼魂印」
  const hadWoodMark = (target.woodMarkTimer ?? 0) > 0;
  if (
    !hadWoodMark &&
    target.hp.gt(0) &&
    options?.isSwordHit &&
    stats.mainRoot === 'wood' &&
    getActivePetList(save, stats).length === 0 &&
    Math.random() < 0.25
  ) {
    target.woodMarkTimer = 6.0;
  }

  if (target.hp.lte(0)) {
    handleSingleEnemyKill(target, save, runtime, stats, cb);
  }

  // 波次或试炼已切换：立即中止本帧剩余追击，杜绝跨波次穿伤！
  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return;
  }

  // 感电目标受暴击触发追加微型天雷
  if (
    isCrit &&
    options?.allowProcs !== false &&
    !options?.isDot &&
    (target.shockTimer ?? 0) > 0 &&
    target.hp.gt(0)
  ) {
    const shockDmg = decMax(1, decRound(decMul(stats.atk, 0.55)));
    hitEnemy(
      target,
      save,
      runtime,
      stats,
      shockDmg,
      false,
      'damage_pop',
      `感电追雷 ${formatNum(shockDmg)}`,
      '#78b8ff',
      cb,
      { allowProcs: false, procScale: 0.25, sureHit: true, shieldBreakMult: 1.5, meter: METER_SET_DOT }
    );
  }

  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return;
  }

  // 九霄套装 4/6 件：会心连锁追击天雷（+45% / +90%，2× 破盾）
  if (isCrit && options?.allowProcs !== false && !options?.isDot) {
    const jxTier = getSetTier(stats, 'jiuxiao');
    if (jxTier >= 4) {
      const chainTargets = getAliveEnemies(runtime.enemies).slice(0, 2);
      if (chainTargets.length > 0) {
        const chainDmg = decMax(1, decRound(decMul(finalDamage, jxTier >= 6 ? 0.9 : 0.45)));
        cb.onVisual({ type: 'skill_thunder', targetSlots: chainTargets.map((e) => e.slotIndex), isProc: true });
        chainTargets.forEach((e, idx) => {
          if ((runtime.waveGeneration ?? 0) !== startGen || e.hp.lte(0)) return;
          hitEnemy(
            e,
            save,
            runtime,
            stats,
            chainDmg,
            false,
            'damage_pop',
            idx === 0 ? `九霄雷链 ${formatNum(chainDmg)}` : formatNum(chainDmg),
            '#8fd0ff',
            cb,
            { allowProcs: false, procScale: 0.25, sureHit: true, shieldBreakMult: 2.0, meter: METER_SET_LIGHTNING }
          );
        });
      }
    }
  }

  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return;
  }

  // 赤炎套装 4/6 件：挂灼烧并引爆已有灼烧 / 灼魂木印造成范围爆燃
  if (options?.allowProcs !== false && !options?.isDot && target.hp.gt(0)) {
    const cyTier = getSetTier(stats, 'chiyan');
    if (cyTier >= 4) {
      const burnTick = decMax(1, decRound(decMul(stats.atk, cyTier >= 6 ? 0.9 : 0.55)));
      if ((target.burnTimer ?? 0) > 0 || (target.woodMarkTimer ?? 0) > 0) {
        const burstDmg = decMax(1, decRound(decMul(finalDamage, cyTier >= 6 ? 0.65 : 0.35)));
        applyEnemyBurn(target, 4.0, burnTick, stats);
        hitEnemy(
          target,
          save,
          runtime,
          stats,
          burstDmg,
          false,
          'damage_pop',
          `赤炎爆燃 ${formatNum(burstDmg)}`,
          '#ff8a5c',
          cb,
          { allowProcs: false, procScale: 0.25, sureHit: true, meter: METER_SET_DOT }
        );
      } else {
        applyEnemyBurn(target, 4.0, burnTick, stats);
      }
    }
  }

  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return;
  }

  // 五行相生·木生火【燃木焚天】：人物命中带「灼魂印」目标立即引爆范围火伤
  if (options?.allowProcs !== false && !options?.isPetHit && stats.mainRoot === 'wood' && hadWoodMark) {
    target.woodMarkTimer = 0;
    const { primaryVal: burstMult, secondaryVal: maxTargets } = ELEMENT_SYNERGY_MAP.wood.getParams(stats.rootSynergyLv);
    const fireTargets = getAliveEnemies(runtime.enemies).slice(0, maxTargets);
    if (fireTargets.length > 0) {
      const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
      cb.onVisual({ type: 'skill_flame', targetSlots: fireTargets.map((e) => e.slotIndex) });
      fireTargets.forEach((e, idx) => {
        if ((runtime.waveGeneration ?? 0) !== startGen || e.hp.lte(0)) return;
        const crit = getEffectiveCrit(save, runtime, stats, e);
        const fHit = calculateDamage(
          decMul(stats.atk, burstMult),
          e.def,
          save.playerLevel,
          crit.critChance,
          crit.critMult,
          e.debuffVulnTimer > 0 ? 0.3 : 0,
          Math.min(0.92, stats.penetration + 0.15),
          playerArmorK
        );
        hitEnemy(
          e,
          save,
          runtime,
          stats,
          fHit.damage,
          fHit.isCrit,
          'damage_pop',
          idx === 0 ? `木生火·引爆 ${formatNum(fHit.damage)}` : formatNum(fHit.damage),
          '#ff8a5c',
          cb,
          { allowProcs: false, procScale: 0.35, meter: METER_COMBO_ROOT_SYN }
        );
      });
    }
  }

  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return;
  }

  // 雷法星域【会心引雷】：会心概率引落连锁天雷轰击最多 2 名存活敌人（非递归且防跨波穿伤）
  if (
    isCrit &&
    options?.allowProcs !== false &&
    stats.critLightningChance > 0 &&
    Math.random() < stats.critLightningChance
  ) {
    const arcTargets = getAliveEnemies(runtime.enemies).slice(0, 2);
    if (arcTargets.length > 0) {
      const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
      const arcMult = decAdd(0.95, decMul(decSub(stats.skillPowerMult, ONE), 0.6));
      cb.onVisual({ type: 'skill_thunder', targetSlots: arcTargets.map((e) => e.slotIndex), isProc: true });
      arcTargets.forEach((e, idx) => {
        if ((runtime.waveGeneration ?? 0) !== startGen || e.hp.lte(0)) return;
        const crit = getEffectiveCrit(save, runtime, stats, e);
        const arcHit = calculateDamage(
          decMul(stats.atk, arcMult),
          e.def,
          save.playerLevel,
          crit.critChance * 0.5,
          crit.critMult,
          e.debuffVulnTimer > 0 ? 0.3 : 0,
          Math.min(0.92, stats.penetration + 0.2),
          playerArmorK
        );
        hitEnemy(
          e,
          save,
          runtime,
          stats,
          arcHit.damage,
          arcHit.isCrit,
          'damage_pop',
          idx === 0 ? `引雷 ${formatNum(arcHit.damage)}` : formatNum(arcHit.damage),
          '#c598ff',
          cb,
          { allowProcs: false, procScale: 0.35, shieldBreakMult: 1.5, meter: METER_SET_LIGHTNING }
        );
      });
    }
  }
}

export function tryCastSkill(
  skillId: ActiveSkillId,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): boolean {
  const startGen = runtime.waveGeneration ?? 0;
  const casted = executeSkillCastCore(skillId, save, runtime, stats, cb);
  if (!casted) return false;

  // 五行相生·水生木【灵泉润生】：释放主动神通触发回血与灵兽增伤
  if (stats.mainRoot === 'water') {
    triggerWaterWoodSpring(runtime, stats, cb);
  }

  // 若主神通已清场切波，不再对新波次追加残影或协战穿伤
  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return true;
  }

  // 雷法星域【神通重鸣】：释放任意神通概率追加一道 65% 威力神通残影轰击全场最多 3 敌
  if (stats.skillEchoChance > 0 && Math.random() < stats.skillEchoChance) {
    const echoTargets = getAliveEnemies(runtime.enemies).slice(0, 3);
    if (echoTargets.length > 0) {
      const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
      const echoScale = decMul(
        1.35 + softActionScale(save.skills[skillId] ?? 1) * 0.14,
        decMul(stats.skillPowerMult, 0.65)
      );
      cb.onVisual({ type: 'skill_star', targetSlots: echoTargets.map((e) => e.slotIndex) });
      echoTargets.forEach((enemy, idx) => {
        if ((runtime.waveGeneration ?? 0) !== startGen || enemy.hp.lte(0)) return;
        const hit = calculateDamage(
          decMul(stats.atk, echoScale),
          enemy.def,
          save.playerLevel,
          stats.critChance,
          stats.critMult,
          enemy.debuffVulnTimer > 0 ? 0.3 : 0,
          Math.min(0.92, stats.penetration + 0.15),
          playerArmorK
        );
        hitEnemy(
          enemy,
          save,
          runtime,
          stats,
          hit.damage,
          hit.isCrit,
          'damage_pop',
          idx === 0 ? `重鸣 ${formatNum(hit.damage)}` : formatNum(hit.damage),
          '#d9a6ff',
          cb,
          { allowProcs: false, procScale: 0.35, meter: getSkillMeter(skillId) }
        );
      });
    }
  }

  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return true;
  }

  // 御兽星域【人兽合击】：释放主动神通概率触发出战灵兽协同追加扑击（孤剑无兽或「无兽独行」誓约封印灵兽）
  if (
    stats.daoHeart !== 'lone_sword' &&
    !isVowActive(save, 'no_pets') &&
    stats.skillPetFollowupChance > 0 &&
    Math.random() < stats.skillPetFollowupChance
  ) {
    executeActivePetsAttack(save, runtime, stats, cb, 0.72, '协战');
  }

  return true;
}

function executeSkillCastCore(
  skillId: ActiveSkillId,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): boolean {
  const def = SKILLS[skillId];
  const rawLevel = save.skills[skillId] ?? 0;
  if (def.kind !== 'active' || rawLevel <= 0 || runtime.recoveringTimer > 0) return false;
  const effectiveSkills = getEffectiveEquippedSkills(save);
  if (!effectiveSkills.includes(skillId)) return false;
  const level = softActionScale(rawLevel);
  if (runtime.skillCooldowns[skillId] > 0) return false;

  const alive = getAliveEnemies(runtime.enemies);
  if (alive.length === 0) return false;

  const awaken = getSkillAwakening(skillId, rawLevel);
  const af = awaken.flags;
  const school = SKILL_SCHOOL_MAP[skillId];
  const activeCombos = new Set(getActiveSkillCombos(effectiveSkills).map((c) => c.id));
  const comboDamageScale =
    (hasInscription(stats, 'combo_master') ? 1.85 : 1.0) +
    (hasCompletedVow(save, 'one_skill') ? 0.4 : 0);
  const prevSchool = runtime.lastCastSchool;
  const intentCap = stats.daoHeart === 'lone_sword' ? 20 : 10;

  const rawBaseCd = Math.max(1.2, def.cooldown - (af.cdCut ?? 0));
  const baseCd = rawBaseCd * (1 - stats.cdReduce);
  const refunded = stats.skillCdRefundChance > 0 && Math.random() < stats.skillCdRefundChance;
  runtime.skillCooldowns[skillId] = Number((refunded ? baseCd * 0.55 : baseCd).toFixed(2));
  const castGen = runtime.waveGeneration ?? 0;
  const combatFloor = getActiveCombatFloor(save, runtime);
  const playerArmorK = getArmorKMult(combatFloor);

  // 幽冥套装 4/6 件：施放主动神通安全献祭 4% 当前气血（永不致死），叠血煞增伤 +35%/+65% 持续 5s
  const ymTier = getSetTier(stats, 'youming');
  if (ymTier >= 4 && runtime.playerHp.gt(2)) {
    const sac = decRound(decMul(runtime.playerHp, 0.04));
    runtime.playerHp = decMax(ONE, decSub(runtime.playerHp, sac));
    addBloodFury(runtime, ymTier >= 6 ? 11 : 6, 5.0);
  }

  // 秘境五行生态偏爱派系 +12% 伤害
  const eco = getRealmEcology(combatFloor);
  let castAmp = eco.favoredSchool && eco.favoredSchool === school ? 1.12 : 1.0;
  let comboShieldBreak = af.shieldBreakMult ?? 1.0;
  let comboTriggered = false;
  let guardTrueBonus: Decimal = ZERO;

  const skillMeter = getSkillMeter(skillId);
  let guardAmpMult = 1;
  let elemComboId: SkillComboId | null = null;
  let elemComboAmpMult = 1;

  // 6 大神通连携（前置增益型：护道反潮 / 碎冰天雷 / 焚血爆燃；受真言「器灵连携」与誓约「孤剑登天」放大）
  if (school === 'guard' && activeCombos.has('guard_empower')) {
    runtime.guardEmpowerPending = true;
  } else if (school !== 'guard' && runtime.guardEmpowerPending) {
    runtime.guardEmpowerPending = false;
    guardAmpMult = 1 + 0.8 * comboDamageScale;
    castAmp *= guardAmpMult;
    guardTrueBonus = decRound(decMul(runtime.playerShield, 0.25 * comboDamageScale));
    comboTriggered = true;
    cb.onVisual({
      type: 'combo_proc',
      targetSlots: alive.map((e) => e.slotIndex),
      label: '护道反潮！',
      color: '#c49eff',
    });
    addFeverCharge(runtime, 12, cb);
    cb.onBountyProgress?.('combo_or_crit', 1);
  }

  if (
    school === 'thunder' &&
    activeCombos.has('frost_thunder') &&
    (prevSchool === 'frost' || alive.some((e) => e.freezeTimer > 0))
  ) {
    elemComboId = 'frost_thunder';
    elemComboAmpMult = 1 + 1.4 * comboDamageScale;
    castAmp *= elemComboAmpMult;
    comboShieldBreak = Math.max(comboShieldBreak, 2.2);
    comboTriggered = true;
    cb.onVisual({
      type: 'combo_proc',
      targetSlots: alive.map((e) => e.slotIndex),
      label: '碎冰天雷！',
      color: '#7ceeff',
    });
    addFeverCharge(runtime, 12, cb);
    cb.onBountyProgress?.('combo_or_crit', 1);
  }

  if (
    school === 'blood' &&
    activeCombos.has('flame_blood') &&
    (prevSchool === 'flame' || alive.some((e) => (e.burnTimer ?? 0) > 0))
  ) {
    elemComboId = 'flame_blood';
    elemComboAmpMult = 1 + 1.25 * comboDamageScale;
    castAmp *= elemComboAmpMult;
    applyPlayerHeal(runtime, stats, decRound(decMul(stats.maxHp, 0.15)));
    comboTriggered = true;
    cb.onVisual({
      type: 'combo_proc',
      targetSlots: [alive[0].slotIndex],
      label: '焚血爆燃！',
      color: '#ff7452',
    });
    addFeverCharge(runtime, 12, cb);
    cb.onBountyProgress?.('combo_or_crit', 1);
  }

  if (af.extraIntent && af.extraIntent > 0) {
    runtime.swordIntentStacks = Math.min(intentCap, (runtime.swordIntentStacks ?? 0) + af.extraIntent);
  }

  const buildPreCombos = (includeGuardFlat: boolean): PreComboSplit[] | undefined => {
    const list: PreComboSplit[] = [];
    if (guardAmpMult > 1) {
      list.push({
        meter: getComboMeter('guard_empower'),
        ampMult: guardAmpMult,
        ...(includeGuardFlat && guardTrueBonus.gt(0) ? { flatBonus: guardTrueBonus } : {}),
      });
    }
    if (elemComboId && elemComboAmpMult > 1) {
      list.push({
        meter: getComboMeter(elemComboId),
        ampMult: elemComboAmpMult,
      });
    }
    return list.length > 0 ? list : undefined;
  };
  const preCombosMain = buildPreCombos(true);
  const preCombosSub = buildPreCombos(false);

  const baseHitOpts = {
    sureHit: Boolean(af.sureHit),
    shieldBreakMult: comboShieldBreak,
    extraExecPct: af.extraExecPct,
    cleanReflect: Boolean(af.cleanReflect),
    meter: skillMeter,
    preCombos: preCombosSub,
  };
  const primaryHitOpts =
    guardAmpMult > 1 && guardTrueBonus.gt(0)
      ? { ...baseHitOpts, preCombos: preCombosMain }
      : baseHitOpts;

  let casted = false;
  let anyCrit = false;

  if (skillId === 'sword_slash') {
    const mult = decMul(decMul(1.65 + level * 0.18, stats.skillPowerMult), castAmp);
    const targets = alive.slice(0, 3);
    cb.onVisual({ type: 'skill_sword', targetSlots: targets.map((e) => e.slotIndex) });
    targets.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      const ratio = idx === 0 ? 1.0 : 0.55;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.12);
      const hit = calculateDamage(
        decMul(stats.atk, decMul(mult, ratio)),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        stats.penetration,
        playerArmorK
      );
      if (hit.isCrit) anyCrit = true;
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `青莲剑诀 ${formatNum(dmg)}` : formatNum(dmg),
        '#6df2cb',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    casted = true;
  } else if (skillId === 'sky_thunder') {
    const mult = decMul(decMul(1.8 + level * 0.22, stats.skillPowerMult), castAmp);
    const targets = alive.slice(0, 3);
    cb.onVisual({ type: 'skill_thunder', targetSlots: targets.map((e) => e.slotIndex) });
    targets.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      applyEnemyVuln(enemy, 5.0, stats);
      if (af.applyShock) {
        enemy.shockTimer = Math.max(enemy.shockTimer ?? 0, 5.0);
      }
      const crit = getEffectiveCrit(save, runtime, stats, enemy);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        0.3,
        Math.min(0.92, stats.penetration + 0.25),
        playerArmorK
      );
      if (hit.isCrit) anyCrit = true;
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `九霄引雷 ${formatNum(dmg)}` : `雷链 ${formatNum(dmg)}`,
        '#8fd0ff',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    casted = true;
  } else if (skillId === 'lotus_guard') {
    const healAmt = decRound(decMul(stats.maxHp, 0.15 + level * 0.014));
    const shieldAmt = decRound(decMul(stats.maxHp, 0.18 + level * 0.016));
    applyPlayerHeal(runtime, stats, healAmt);
    applyPlayerShield(runtime, stats, shieldAmt);
    cb.onVisual({ type: 'skill_lotus', value: healAmt, label: `回血+${formatNum(healAmt)}` });
    casted = true;
  } else if (skillId === 'flame_ring') {
    const mult = decMul(decMul(1.45 + level * 0.18, stats.skillPowerMult), castAmp);
    cb.onVisual({ type: 'skill_flame', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      if (af.applyBurn) {
        applyEnemyBurn(enemy, 5.0, decMax(1, decRound(decMul(stats.atk, 0.75))), stats);
      }
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        stats.penetration,
        playerArmorK
      );
      if (hit.isCrit) anyCrit = true;
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `红莲业火 ${formatNum(dmg)}` : formatNum(dmg),
        '#ff8552',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    casted = true;
  } else if (skillId === 'myriad_swords') {
    const mult = decMul(decMul(2.35 + level * 0.28, stats.skillPowerMult), castAmp);
    cb.onVisual({ type: 'skill_myriad', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.1);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.15),
        playerArmorK
      );
      if (hit.isCrit) anyCrit = true;
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `万剑归宗 ${formatNum(dmg)}` : formatNum(dmg),
        '#ffd26b',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    if (
      af.myriadReset &&
      (runtime.myriadEchoCd ?? 0) <= 0 &&
      (anyCrit || (runtime.swordIntentStacks ?? 0) >= Math.floor(intentCap * 0.7))
    ) {
      runtime.skillCooldowns[skillId] = Number((runtime.skillCooldowns[skillId] * 0.5).toFixed(2));
      runtime.myriadEchoCd = 6.0;
    }
    casted = true;
  } else if (skillId === 'blood_blade') {
    const target = alive[0];
    const mult = decMul(decMul(3.1 + level * 0.36, stats.skillPowerMult), castAmp);
    const vuln = target.debuffVulnTimer > 0 ? 0.3 : 0;
    const crit = getEffectiveCrit(save, runtime, stats, target, 0.08);
    const hit = calculateDamage(
      decMul(stats.atk, mult),
      target.def,
      save.playerLevel,
      crit.critChance,
      crit.critMult,
      vuln,
      stats.penetration,
      playerArmorK
    );
    const dmg = guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
    const vampHeal = decMax(1, decRound(decMul(dmg, 0.45)));
    applyPlayerHeal(runtime, stats, vampHeal);
    cb.onVisual({
      type: 'skill_blood',
      targetSlot: target.slotIndex,
      value: vampHeal,
      label: `嗜血 ${formatNum(dmg)}`,
    });
    hitEnemy(target, save, runtime, stats, dmg, hit.isCrit, 'damage_pop', undefined, '#ff7a8a', cb, primaryHitOpts);
    casted = true;
  } else if (skillId === 'frost_bind') {
    const mult = decMul(decMul(1.7 + level * 0.22, stats.skillPowerMult), castAmp);
    const freezeDur = 1.8 + (af.freezeExt ?? 0);
    cb.onVisual({ type: 'skill_frost', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      enemy.freezeTimer = Math.max(enemy.freezeTimer, freezeDur);
      enemy.atkTimer += freezeDur;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        stats.penetration,
        playerArmorK
      );
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `玄冰镇狱 ${formatNum(dmg)}` : `冰封 ${formatNum(dmg)}`,
        '#78dcff',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    casted = true;
  } else if (skillId === 'star_fall') {
    const mult = decMul(decMul(3.2 + level * 0.38, stats.skillPowerMult), castAmp);
    cb.onVisual({ type: 'skill_star', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.1);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.5),
        playerArmorK
      );
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `太虚星陨 ${formatNum(dmg)}` : formatNum(dmg),
        '#d1adff',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    // 太虚星陨 Lv.300+ 双星坠落追加 55% 必中星陨
    if (af.doubleMeteor && (runtime.waveGeneration ?? 0) === castGen) {
      const rem = getAliveEnemies(runtime.enemies);
      if (rem.length > 0) {
        cb.onVisual({ type: 'skill_star', targetSlots: rem.map((e) => e.slotIndex) });
        rem.forEach((enemy, idx) => {
          if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
          const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.1);
          const hit2 = calculateDamage(
            decMul(stats.atk, decMul(mult, 0.55)),
            enemy.def,
            save.playerLevel,
            crit.critChance,
            crit.critMult,
            enemy.debuffVulnTimer > 0 ? 0.3 : 0,
            Math.min(0.92, stats.penetration + 0.5),
            playerArmorK
          );
          hitEnemy(
            enemy,
            save,
            runtime,
            stats,
            hit2.damage,
            hit2.isCrit,
            'damage_pop',
            idx === 0 ? `双星陨落 ${formatNum(hit2.damage)}` : formatNum(hit2.damage),
            '#ffe072',
            cb,
            { ...baseHitOpts, sureHit: true, allowProcs: false, procScale: 0.35 }
          );
        });
      }
    }
    casted = true;
  } else if (skillId === 'void_cleave') {
    const target = alive[0];
    const mult = decMul(decMul(5.8 + level * 0.48, stats.skillPowerMult), castAmp);
    const vuln = target.debuffVulnTimer > 0 ? 0.3 : 0;
    const crit = getEffectiveCrit(save, runtime, stats, target, 0.18);
    const hit = calculateDamage(
      decMul(stats.atk, mult),
      target.def,
      save.playerLevel,
      crit.critChance,
      crit.critMult,
      vuln,
      Math.min(0.92, stats.penetration + 0.35),
      playerArmorK
    );
    const dmg = guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
    cb.onVisual({ type: 'skill_sword', targetSlots: [target.slotIndex] });
    cb.onVisual({
      type: 'skill_blood',
      targetSlot: target.slotIndex,
      label: `裂空斩仙 ${formatNum(dmg)}`,
    });
    hitEnemy(target, save, runtime, stats, dmg, hit.isCrit, 'damage_pop', undefined, '#74fff0', cb, {
      ...primaryHitOpts,
      sureHit: true,
    });
    casted = true;
  } else if (skillId === 'nether_flames') {
    const mult = decMul(decMul(4.0 + level * 0.38, stats.skillPowerMult), castAmp);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_flame', targetSlots: slots });
    cb.onVisual({ type: 'skill_thunder', targetSlots: slots.slice(0, 3) });
    let totalDmg: Decimal = ZERO;
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      applyEnemyVuln(enemy, 6.0, stats);
      applyEnemyBurn(enemy, 5.0, decMax(1, decRound(decMul(stats.atk, 0.85))), stats);
      const crit = getEffectiveCrit(save, runtime, stats, enemy);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        0.3,
        stats.penetration,
        playerArmorK
      );
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      totalDmg = decAdd(totalDmg, dmg);
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `九幽冥火 ${formatNum(dmg)}` : formatNum(dmg),
        '#ff6e8a',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    if (totalDmg.gt(0)) {
      applyPlayerHeal(runtime, stats, decRound(decMul(totalDmg, 0.2)));
    }
    casted = true;
  } else if (skillId === 'dao_aegis') {
    const healAmt = decRound(decMul(stats.maxHp, 0.25));
    const shieldAmt = decRound(decMul(stats.maxHp, 0.32));
    applyPlayerHeal(runtime, stats, healAmt);
    applyPlayerShield(runtime, stats, shieldAmt);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_lotus', value: healAmt, label: `护道+${formatNum(healAmt)}` });
    cb.onVisual({ type: 'skill_myriad', targetSlots: slots });
    const mult = decMul(decMul(3.6 + level * 0.34, stats.skillPowerMult), castAmp);
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        stats.penetration,
        playerArmorK
      );
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `护道剑阵 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#68f0cf',
        cb,
        { ...baseHitOpts, cleanReflect: true }
      );
    });
    casted = true;
  } else if (skillId === 'heaven_tribulation') {
    const mult = decMul(decMul(5.5 + level * 0.46, stats.skillPowerMult), castAmp);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_thunder', targetSlots: slots });
    cb.onVisual({ type: 'skill_frost', targetSlots: slots });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      enemy.freezeTimer = Math.max(enemy.freezeTimer, 1.2);
      enemy.atkTimer += 1.2;
      enemy.shockTimer = Math.max(enemy.shockTimer ?? 0, 5.0);
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.1);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.6),
        playerArmorK
      );
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `紫霄神雷 ${formatNum(dmg)}` : formatNum(dmg),
        '#c49eff',
        cb,
        { ...(idx === 0 ? primaryHitOpts : baseHitOpts), shieldBreakMult: Math.max(comboShieldBreak, 1.8) }
      );
    });
    casted = true;
  } else if (skillId === 'beast_roar') {
    const mult = decMul(
      decMul(decMul(4.8 + level * 0.44, stats.skillPowerMult), decMin(4.5, stats.petPowerMult)),
      castAmp
    );
    const slots = alive.map((e) => e.slotIndex);
    runtime.petAtkTimer = 0; // 立即重置全部灵兽独立攻冷，触发连携爆发
    if (runtime.petAtkTimers) {
      for (const pid of Object.keys(runtime.petAtkTimers) as PetId[]) {
        runtime.petAtkTimers[pid] = 0;
      }
    }
    cb.onVisual({ type: 'skill_myriad', targetSlots: slots });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        stats.penetration,
        playerArmorK
      );
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'pet_attack',
        idx === 0 ? `万兽天啸 ${formatNum(dmg)}` : formatNum(dmg),
        '#ffe072',
        cb,
        idx === 0 ? primaryHitOpts : baseHitOpts
      );
    });
    casted = true;
  } else if (skillId === 'primordial_slash') {
    const mult = decMul(decMul(7.8 + level * 0.65, stats.skillPowerMult), castAmp);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_star', targetSlots: slots });
    cb.onVisual({ type: 'skill_myriad', targetSlots: slots });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.25);
      const hit = calculateDamage(
        decMul(stats.atk, mult),
        enemy.def,
        save.playerLevel,
        crit.critChance,
        crit.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.75),
        playerArmorK
      );
      const dmg = idx === 0 && guardTrueBonus.gt(0) ? decAdd(hit.damage, guardTrueBonus) : hit.damage;
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        dmg,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `鸿蒙开天 ${formatNum(dmg)}` : formatNum(dmg),
        '#94fff6',
        cb,
        {
          ...(idx === 0 ? primaryHitOpts : baseHitOpts),
          sureHit: true,
          shieldBreakMult: Math.max(comboShieldBreak, 1.8),
        }
      );
    });
    casted = true;
  }

  if (!casted) return false;
  runtime.lastCastSchool = school;

  // 6 大神通连携（后置触发型：三才剑阵 / 星穹雷劫 / 万兽合鸣）
  if (school === 'sword' && activeCombos.has('three_swords')) {
    runtime.swordChainCount = (runtime.swordChainCount ?? 0) + 1;
    if (runtime.swordChainCount >= 3) {
      runtime.swordChainCount = 0;
      runtime.swordIntentStacks = Math.min(intentCap, (runtime.swordIntentStacks ?? 0) + 2);
      comboTriggered = true;
      if ((runtime.waveGeneration ?? 0) === castGen) {
        const rem = getAliveEnemies(runtime.enemies);
        if (rem.length > 0) {
          cb.onVisual({
            type: 'combo_proc',
            targetSlots: rem.map((e) => e.slotIndex),
            label: '三才剑阵！',
            color: '#68f0cf',
          });
          addFeverCharge(runtime, 12, cb);
          cb.onBountyProgress?.('combo_or_crit', 1);
          const volleyMult = decMul(1.8 * comboDamageScale, stats.skillPowerMult);
          rem.forEach((enemy, idx) => {
            if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
            const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.12);
            const vHit = calculateDamage(
              decMul(stats.atk, volleyMult),
              enemy.def,
              save.playerLevel,
              crit.critChance,
              crit.critMult,
              enemy.debuffVulnTimer > 0 ? 0.3 : 0,
              Math.min(0.92, stats.penetration + 0.2),
              playerArmorK
            );
            hitEnemy(
              enemy,
              save,
              runtime,
              stats,
              vHit.damage,
              vHit.isCrit,
              'damage_pop',
              idx === 0 ? `三才剑阵 ${formatNum(vHit.damage)}` : formatNum(vHit.damage),
              '#68f0cf',
              cb,
              { allowProcs: false, procScale: 0.35, sureHit: true, meter: getComboMeter('three_swords') }
            );
          });
        }
      }
    }
  }

  if ((school === 'star' || school === 'thunder') && activeCombos.has('star_thunder')) {
    comboTriggered = true;
    if ((runtime.waveGeneration ?? 0) === castGen) {
      const rem = getAliveEnemies(runtime.enemies);
      if (rem.length > 0) {
        cb.onVisual({
          type: 'combo_proc',
          targetSlots: rem.map((e) => e.slotIndex),
          label: '星穹雷劫！',
          color: '#ffe072',
        });
        addFeverCharge(runtime, 12, cb);
        cb.onBountyProgress?.('combo_or_crit', 1);
        const boltMult = decMul(1.1 * comboDamageScale, stats.skillPowerMult);
        rem.forEach((enemy, idx) => {
          if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
          const crit = getEffectiveCrit(save, runtime, stats, enemy, 0.1);
          const bHit = calculateDamage(
            decMul(stats.atk, boltMult),
            enemy.def,
            save.playerLevel,
            crit.critChance,
            crit.critMult,
            enemy.debuffVulnTimer > 0 ? 0.3 : 0,
            Math.min(0.92, stats.penetration + 0.3),
            playerArmorK
          );
          hitEnemy(
            enemy,
            save,
            runtime,
            stats,
            bHit.damage,
            bHit.isCrit,
            'damage_pop',
            idx === 0 ? `星穹雷劫 ${formatNum(bHit.damage)}` : formatNum(bHit.damage),
            '#ffe072',
            cb,
            {
              allowProcs: false,
              procScale: 0.35,
              sureHit: true,
              shieldBreakMult: 1.6,
              meter: getComboMeter('star_thunder'),
            }
          );
        });
      }
    }
  }

  if (
    skillId === 'beast_roar' &&
    activeCombos.has('beast_echo') &&
    stats.daoHeart !== 'lone_sword' &&
    !isVowActive(save, 'no_pets') &&
    (runtime.waveGeneration ?? 0) === castGen
  ) {
    comboTriggered = true;
    const rem = getAliveEnemies(runtime.enemies);
    if (rem.length > 0) {
      cb.onVisual({
        type: 'combo_proc',
        targetSlots: rem.map((e) => e.slotIndex),
        label: '万兽合鸣！',
        color: '#7ef5a8',
      });
      addFeverCharge(runtime, 12, cb);
      cb.onBountyProgress?.('combo_or_crit', 1);
      executeActivePetsAttack(
        save,
        runtime,
        stats,
        cb,
        1.0 * comboDamageScale,
        '合鸣',
        getComboMeter('beast_echo')
      );
    }
  }

  // 鸿蒙套装 4/6 件：触发任意神通连携或五行克制时追加 +25% / +55% 鸿蒙共振爆发
  const hmTier = getSetTier(stats, 'hongmeng');
  if (hmTier >= 4 && (runtime.waveGeneration ?? 0) === castGen) {
    const rem = getAliveEnemies(runtime.enemies);
    const hasElemSyn = rem.some((e) => e.element && doesElementCounter(stats.mainRoot, e.element));
    if (rem.length > 0 && (comboTriggered || hasElemSyn)) {
      const hmMult = decMul(hmTier >= 6 ? 0.55 : 0.25, stats.skillPowerMult);
      rem.slice(0, 3).forEach((enemy, idx) => {
        if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp.lte(0)) return;
        const crit = getEffectiveCrit(save, runtime, stats, enemy);
        const hHit = calculateDamage(
          decMul(stats.atk, hmMult),
          enemy.def,
          save.playerLevel,
          crit.critChance,
          crit.critMult,
          enemy.debuffVulnTimer > 0 ? 0.3 : 0,
          Math.min(0.92, stats.penetration + 0.25),
          playerArmorK
        );
        hitEnemy(
          enemy,
          save,
          runtime,
          stats,
          hHit.damage,
          hHit.isCrit,
          'damage_pop',
          idx === 0 ? `鸿蒙共振 ${formatNum(hHit.damage)}` : formatNum(hHit.damage),
          '#a8fff8',
          cb,
          { allowProcs: false, procScale: 0.3, sureHit: true, meter: METER_SET_HONGMENG }
        );
      });
    }
  }

  return true;
}

function triggerIronAegisReflect(
  shieldSnapshot: Decimal,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (stats.daoHeart !== 'iron_aegis' || runtime.playerHp.lte(0)) return;
  const startGen = runtime.waveGeneration ?? 0;
  const alive = getAliveEnemies(runtime.enemies);
  if (alive.length === 0) return;
  const aegisDmg = decMax(
    1,
    decRound(decAdd(decMul(stats.maxHp, 0.18), decMul(shieldSnapshot, 0.35)))
  );
  alive.forEach((e, idx) => {
    if ((runtime.waveGeneration ?? 0) !== startGen || e.hp.lte(0)) return;
    hitEnemy(
      e,
      save,
      runtime,
      stats,
      aegisDmg,
      false,
      'player_slash',
      idx === 0 ? `玄甲震荡 ${formatNum(aegisDmg)}` : formatNum(aegisDmg),
      '#b684e8',
      cb,
      { allowProcs: false, isReflect: true, sureHit: true, procScale: 0.25, meter: METER_SET_REFLECT }
    );
  });
}

function handlePlayerDefeat(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (runtime.activeChallenge || runtime.activeTowerStage !== null) {
    const ch = runtime.activeChallenge;
    const modeLabel = ch
      ? ch.mode === 'tower'
        ? `镇妖塔第 ${ch.stage} 重`
        : ch.mode === 'herb'
          ? `灵药秘境第 ${ch.stage} 阶`
          : ch.mode === 'sword'
            ? `古剑试炼第 ${ch.stage} 碑`
            : `洪荒猎场第 ${ch.stage} 阶`
      : `镇妖塔第 ${runtime.activeTowerStage} 重`;
    runtime.activeTowerStage = null;
    runtime.activeChallenge = null;
    save.wave = 1;
    runtime.recoveringTimer = 1.6;
    cb.onLog(`不敌${modeLabel}，退回第 ${save.floor} 层调息`, 'system');
    return;
  }
  runtime.recoveringTimer = RECOVER_DURATION;
  const wasBoss = runtime.enemies.some((e) => e.isBoss);
  const prevFloor = save.floor;
  save.autoAdvance = false;
  runtime.floorTransitionTimer = 0;
  runtime.floorTransitionMode = undefined;
  runtime.lastLeapDelta = undefined;
  if (prevFloor > 1) {
    const retreat = Math.max(1, computeSmartRetreatDelta(save, stats));
    save.floor = Math.max(1, prevFloor - retreat);
    cb.onStatsDirty?.();
    const canBossRushSafe =
      Boolean(save.bossRush) &&
      (save.floor > 1 || estimateFloorReadiness(1, save, stats) >= 1.25);
    save.wave = canBossRushSafe ? 5 : 1;
    if (retreat >= 10) {
      cb.onLog(`战力差距较大，智能回退 ${retreat} 层至第 ${save.floor} 层稳健挂机`, 'system');
    } else if (wasBoss) {
      cb.onLog(`不敌妖王，退守第 ${save.floor} 层稳健挂机`, 'system');
    } else {
      cb.onLog(`气血耗尽，退守第 ${save.floor} 层稳健挂机`, 'system');
    }
  } else {
    // 已在第 1 层无法再退：强制回第 1 波小怪，杜绝直挑妖王在第 1 层死循环
    save.wave = 1;
    cb.onLog(
      wasBoss && save.bossRush
        ? `不敌第 1 层妖王，调息后切回小怪波次积攒实力`
        : `气血耗尽，调息后再战第 1 层`,
      'system'
    );
  }
}

/** V1.1 互动点击战斗画布触发「指尖剑气」（55% 攻击必中、剑势 +4.5、缩短最短冷却神通 0.15s） */
export function performFingerSwordStrike(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks,
  preferredSlot?: number,
  clickX?: number,
  clickY?: number
): boolean {
  if (runtime.recoveringTimer > 0) return false;
  const preferred =
    preferredSlot !== undefined
      ? runtime.enemies.find((e) => e.slotIndex === preferredSlot && e.hp.gt(0)) ?? null
      : null;
  const target = preferred ?? getPrimaryEnemy(runtime.enemies);
  if (!target) return false;

  const combatFloor = getActiveCombatFloor(save, runtime);
  const playerArmorK = getArmorKMult(combatFloor);
  const vuln = target.debuffVulnTimer > 0 ? 0.3 : 0;
  const crit = getEffectiveCrit(save, runtime, stats, target);
  const hit = calculateDamage(
    decMul(stats.atk, 0.55),
    target.def,
    save.playerLevel,
    crit.critChance,
    crit.critMult,
    vuln,
    stats.penetration,
    playerArmorK
  );

  // 缩短当前处于冷却中的最短主动神通 0.15s
  let lowestKey: ActiveSkillId | null = null;
  let lowestCd = Infinity;
  for (const skId of getEffectiveEquippedSkills(save)) {
    const cd = runtime.skillCooldowns[skId] ?? 0;
    if (cd > 0 && cd < lowestCd) {
      lowestCd = cd;
      lowestKey = skId;
    }
  }
  if (lowestKey) {
    runtime.skillCooldowns[lowestKey] = Math.max(
      0,
      Number((runtime.skillCooldowns[lowestKey] - 0.15).toFixed(2))
    );
  }

  hitEnemy(
    target,
    save,
    runtime,
    stats,
    hit.damage,
    hit.isCrit,
    'finger_sword',
    undefined,
    '#78f5ff',
    cb,
    {
      allowProcs: false,
      sureHit: true,
      procScale: 0.25,
      meter: METER_FINGER_SWORD,
      x: clickX,
      y: clickY,
    }
  );

  addFeverCharge(runtime, 4.5, cb);
  return true;
}

export function stepCombat(
  dt: number,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  // V1.1 剑势狂热（万剑天威）计时与脱战衰减
  const isFever = (runtime.feverTimer ?? 0) > 0;
  if (isFever) {
    runtime.feverTimer = Math.max(0, (runtime.feverTimer ?? 0) - dt);
  } else if (runtime.recoveringTimer > 0 || getAliveEnemies(runtime.enemies).length === 0) {
    runtime.feverIdleSec = (runtime.feverIdleSec ?? 0) + dt;
    if (runtime.feverIdleSec > 6) {
      runtime.feverGauge = Math.max(0, (runtime.feverGauge ?? 0) - 3 * dt);
    }
  } else {
    runtime.feverIdleSec = 0;
  }

  if (runtime.recoveringTimer > 0) {
    runtime.recoveringTimer = Math.max(0, runtime.recoveringTimer - dt);
    if (runtime.recoveringTimer <= 0) {
      runtime.playerHp = stats.maxHp;
      runtime.playerShield = ZERO;
      const isBoss = save.wave === 5;
      assignWaveEnemies(runtime, spawnWave(save.floor, isBoss, save));
      runtime.bossTimer = BOSS_TIME_LIMIT;
      cb.onVisual({ type: 'player_recover', label: '调息圆满' });
    }
    return;
  }

  const cdDt = dt * (isFever ? 2 : 1);
  for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
    if (runtime.skillCooldowns[key] > 0) {
      runtime.skillCooldowns[key] = Math.max(0, runtime.skillCooldowns[key] - cdDt);
    }
  }

  // 历练副本自动重刷循环：击败副本 Boss 后进入 1s 复活等待，到点自动开启下一轮
  if (runtime.activeChallenge && (runtime.activeChallenge.respawnTimer ?? 0) > 0) {
    const ch = runtime.activeChallenge;
    ch.respawnTimer = Math.max(0, (ch.respawnTimer ?? 0) - dt);
    if (ch.respawnTimer <= 1e-4) {
      ch.respawnTimer = 0;
      runtime.playerHp = stats.maxHp;
      runtime.playerShield = ZERO;
      if (ch.mode === 'tower') {
        assignWaveEnemies(runtime, spawnTowerWave(ch.stage));
        runtime.bossTimer = TOWER_TIME_LIMIT;
      } else if (ch.mode === 'herb') {
        assignWaveEnemies(runtime, spawnHerbTrialWave(ch.stage, ch.wave));
        runtime.bossTimer = 75;
      } else if (ch.mode === 'sword') {
        const sCfg = getSwordTrialConfig(ch.stage);
        assignWaveEnemies(runtime, spawnSwordTrialWave(ch.stage));
        runtime.bossTimer = sCfg.timeLimitSec;
      } else {
        assignWaveEnemies(runtime, spawnHuntTrialWave(ch.stage));
        runtime.bossTimer = 60;
      }
    }
    return;
  }

  // 推层 / 重复同层妖王（0.5s）、跃层（0.16s/0.08s）及波次衔接（0.18s）节拍计时
  if (!runtime.activeChallenge && (runtime.floorTransitionTimer ?? 0) > 0) {
    runtime.floorTransitionTimer = Math.max(0, (runtime.floorTransitionTimer ?? 0) - dt);
    if (runtime.floorTransitionTimer <= 1e-4) {
      runtime.floorTransitionTimer = 0;
      runtime.floorTransitionMode = undefined;
      runtime.lastLeapDelta = undefined;
      const isBoss = save.wave === 5;
      assignWaveEnemies(runtime, spawnWave(save.floor, isBoss, save));
      runtime.bossTimer = BOSS_TIME_LIMIT;
      if (isBoss && runtime.enemies[0]) {
        if (isVowActive(save, 'mirror_gauntlet') && runtime.enemies[0].traits?.includes('heart_demon')) {
          runtime.vowMirrorFloorTracker = save.floor;
        }
        cb.onLog(`第 ${save.floor} 层妖王【${runtime.enemies[0].name}】现身`, 'boss');
      }
    }
    return;
  }

  const aliveList = getAliveEnemies(runtime.enemies);
  if (aliveList.length === 0) {
    assignWaveEnemies(runtime, spawnWave(save.floor, save.wave === 5, save));
    return;
  }

  if ((runtime.fireShieldCd ?? 0) > 0) {
    runtime.fireShieldCd = Math.max(0, (runtime.fireShieldCd ?? 0) - dt);
  }
  if ((runtime.bloodFuryTimer ?? 0) > 0) {
    runtime.bloodFuryTimer = Math.max(0, (runtime.bloodFuryTimer ?? 0) - dt);
    if (runtime.bloodFuryTimer <= 0) {
      runtime.bloodFuryStacks = 0;
    }
  }
  if ((runtime.qilinBlessTimer ?? 0) > 0) {
    runtime.qilinBlessTimer = Math.max(0, (runtime.qilinBlessTimer ?? 0) - dt);
  }
  if ((runtime.myriadEchoCd ?? 0) > 0) {
    runtime.myriadEchoCd = Math.max(0, (runtime.myriadEchoCd ?? 0) - dt);
  }
  if ((runtime.immortalBodyCd ?? 0) > 0) {
    runtime.immortalBodyCd = Math.max(0, (runtime.immortalBodyCd ?? 0) - dt);
  }
  if ((runtime.immortalInvulnTimer ?? 0) > 0) {
    runtime.immortalInvulnTimer = Math.max(0, (runtime.immortalInvulnTimer ?? 0) - dt);
  }
  if ((runtime.shieldDevourTimer ?? 0) > 0) {
    runtime.shieldDevourTimer = Math.max(0, (runtime.shieldDevourTimer ?? 0) - dt);
  }

  // 太虚套装 4/6 件：战斗中每秒回复 2% / 4% 最大气血
  const taixuTier = getSetTier(stats, 'taixu');
  if (taixuTier >= 4 && runtime.playerHp.gt(0)) {
    const regenPct = taixuTier >= 6 ? 0.04 : 0.02;
    applyPlayerHeal(runtime, stats, decRound(decMul(stats.maxHp, regenPct * dt)));
  }

  const preTickGen = runtime.waveGeneration ?? 0;
  for (const e of aliveList) {
    if ((runtime.waveGeneration ?? 0) !== preTickGen) return;
    if (e.hp.lte(0)) continue;
    if (e.debuffVulnTimer > 0) e.debuffVulnTimer = Math.max(0, e.debuffVulnTimer - dt);
    if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
    if ((e.woodMarkTimer ?? 0) > 0) e.woodMarkTimer = Math.max(0, (e.woodMarkTimer ?? 0) - dt);
    if ((e.shockTimer ?? 0) > 0) e.shockTimer = Math.max(0, (e.shockTimer ?? 0) - dt);
    if ((e.shieldBrokenTimer ?? 0) > 0) {
      e.shieldBrokenTimer = Math.max(0, (e.shieldBrokenTimer ?? 0) - dt);
    }

    // 妖王词缀【玄罡护盾】：破盾瘫痪结束后每 12s 重凝 22% 最大气血护盾
    if (e.traits?.includes('aegis_shield') && (e.shield ?? ZERO).lte(0) && (e.shieldBrokenTimer ?? 0) <= 0) {
      e.shieldRegenTimer = (e.shieldRegenTimer ?? 12) - dt;
      if (e.shieldRegenTimer <= 0) {
        e.shieldRegenTimer = 12;
        const regen = decMax(1, decRound(decMul(e.maxHp, 0.22)));
        e.maxShield = e.maxShield && e.maxShield.gt(0) ? e.maxShield : regen;
        e.shield = decMin(e.maxShield, regen);
        cb.onVisual({
          type: 'boss_trait_proc',
          targetSlot: e.slotIndex,
          label: '玄甲重凝',
          color: '#6bb8f0',
        });
      }
    }

    // 妖王词缀【妖雾遁形】：每 9s 获得 4s 妖雾闪避态
    if (e.traits?.includes('mist_evade')) {
      if ((e.mistActiveTimer ?? 0) > 0) {
        e.mistActiveTimer = Math.max(0, (e.mistActiveTimer ?? 0) - dt);
      } else {
        e.mistTimer = (e.mistTimer ?? 9) - dt;
        if (e.mistTimer <= 0) {
          e.mistTimer = 9;
          e.mistActiveTimer = 4;
          cb.onVisual({
            type: 'boss_trait_proc',
            targetSlot: e.slotIndex,
            label: '妖雾遁形',
            color: '#7ef2d4',
          });
        }
      }
    }

    // 妖王词缀【血怒狂暴】：气血 < 40% 触发嗜血狂潮
    if (
      e.traits?.includes('frenzy') &&
      !e.frenzyActive &&
      decRatio(e.hp, decMax(1, e.maxHp)) < 0.4
    ) {
      e.frenzyActive = true;
      cb.onVisual({
        type: 'boss_trait_proc',
        targetSlot: e.slotIndex,
        label: '嗜血狂潮！',
        color: '#ff5e78',
      });
    }

    // 灼烧 DoT：每秒结算一次灼烧伤害（丹火焚天真言提升 +60%）
    if ((e.burnTimer ?? 0) > 0 && e.hp.gt(0)) {
      const prevSec = Math.floor(e.burnTimer!);
      e.burnTimer = Math.max(0, e.burnTimer! - dt);
      const nextSec = Math.floor(e.burnTimer);
      if (nextSec < prevSec || e.burnTimer <= 0) {
        const baseBurn = decMax(
          1,
          e.burnPower ? safeDec(e.burnPower, 1) : decRound(decMul(stats.atk, 0.55))
        );
        const burnDmg = hasInscription(stats, 'flame_eternal')
          ? decMax(1, decRound(decMul(baseBurn, 1.6)))
          : baseBurn;
        hitEnemy(
          e,
          save,
          runtime,
          stats,
          burnDmg,
          false,
          'damage_pop',
          `灼烧 ${formatNum(burnDmg)}`,
          '#ff8a5c',
          cb,
          { allowProcs: false, isDot: true, sureHit: true, procScale: 0.2, meter: METER_SET_DOT }
        );
        if ((runtime.waveGeneration ?? 0) !== preTickGen) return;
      }
    }
  }

  const hasBoss = aliveList.some((e) => e.isBoss);
  const inTimedChallenge = runtime.activeChallenge !== null;
  if (hasBoss || inTimedChallenge) {
    runtime.bossTimer -= dt;
    if (runtime.bossTimer <= 0) {
      if (runtime.activeChallenge) {
        const ch = runtime.activeChallenge;
        const modeLabel =
          ch.mode === 'tower'
            ? `镇妖塔第 ${ch.stage} 重`
            : ch.mode === 'herb'
              ? `灵药秘境第 ${ch.stage} 阶`
              : ch.mode === 'sword'
                ? `古剑试炼第 ${ch.stage} 碑`
                : `洪荒猎场第 ${ch.stage} 阶`;
        runtime.activeTowerStage = null;
        runtime.activeChallenge = null;
        save.wave = 1;
        cb.onLog(`${modeLabel}超时未过，退回第 ${save.floor} 层挂机`, 'system');
        runtime.playerHp = stats.maxHp;
        runtime.playerShield = ZERO;
        assignWaveEnemies(runtime, spawnWave(save.floor, false, save));
        runtime.bossTimer = BOSS_TIME_LIMIT;
        return;
      }
      const prevFloor = save.floor;
      save.autoAdvance = false;
      bumpWaveGeneration(runtime);
      runtime.floorTransitionTimer = 0;
      runtime.floorTransitionMode = undefined;
      runtime.lastLeapDelta = undefined;
      if (prevFloor > 1) {
        const retreat = Math.max(1, computeSmartRetreatDelta(save, stats));
        save.floor = Math.max(1, prevFloor - retreat);
        cb.onStatsDirty?.();
        const canBossRushSafe =
          Boolean(save.bossRush) &&
          (save.floor > 1 || estimateFloorReadiness(1, save, stats) >= 1.25);
        save.wave = canBossRushSafe ? 5 : 1;
        cb.onLog(`超时未斩妖王，退守第 ${save.floor} 层稳健挂机`, 'system');
      } else {
        // 已在第 1 层无法再退：强制回第 1 波小怪积攒实力，防止直挑妖王死循环
        save.wave = 1;
        cb.onLog(
          save.bossRush
            ? `超时未斩第 1 层妖王，切回小怪波次积攒实力`
            : `超时未斩妖王，调息后再战第 1 层`,
          'system'
        );
      }
      runtime.playerHp = stats.maxHp;
      runtime.playerShield = ZERO;
      runtime.bossTimer = BOSS_TIME_LIMIT;
      assignWaveEnemies(runtime, spawnWave(save.floor, save.wave === 5, save));
      return;
    }
  }

  const tickGen = runtime.waveGeneration ?? 0;

  // 真言【十斩天劫】：若上一波击杀凑满 10 斩，在新波次开场立即引落天劫神雷
  if (
    hasInscription(stats, 'ten_kill_thunder') &&
    (runtime.artifactKillCounter ?? 0) >= 10
  ) {
    triggerTenKillThunder(save, runtime, stats, cb);
    if ((runtime.waveGeneration ?? 0) !== tickGen) return;
  }

  // 本命法宝周期大招（每 7.5s 触发一次，需本命法宝 Lv.1+）
  if ((save.natalArtifact?.level ?? 0) > 0 && getAliveEnemies(runtime.enemies).length > 0) {
    runtime.artifactBurstTimer = (runtime.artifactBurstTimer ?? 7.5) - dt;
    if (runtime.artifactBurstTimer <= 0) {
      runtime.artifactBurstTimer = 7.5;
      triggerNatalArtifactBurst(save, runtime, stats, cb);
      if ((runtime.waveGeneration ?? 0) !== tickGen) return;
    }
  }

  // 自动释放已装配的主动神通（0.5s 轮转节拍，避免开场同帧齐爆秒怪；天道誓约「孤剑登天」仅首槽可放）
  const activeCombosNow = new Set(stats.activeSkillComboIds);
  runtime.skillAutoCastTimer = Math.max(0, (runtime.skillAutoCastTimer ?? 0) - dt);
  if (runtime.skillAutoCastTimer <= 0) {
    for (const skId of getEffectiveEquippedSkills(save)) {
      if (
        skId === 'lotus_guard' &&
        decRatio(runtime.playerHp, stats.maxHp) >= 0.75 &&
        !(
          (activeCombosNow.has('guard_empower') || stats.daoHeart === 'iron_aegis') &&
          runtime.playerShield.lt(decMul(stats.maxHp, 0.5))
        )
      ) {
        continue;
      }
      if (tryCastSkill(skId, save, runtime, stats, cb)) {
        runtime.skillAutoCastTimer = 0.5;
        break;
      }
    }
  }
  if ((runtime.waveGeneration ?? 0) !== tickGen) return;

  const combatFloor = getActiveCombatFloor(save, runtime);
  const playerArmorK = getArmorKMult(combatFloor);

  // 玩家普攻 + 连击 + 青莲 4/6 件剑影 + 万兽代战减兽冷
  runtime.playerAtkTimer -= dt;
  const primary = getPrimaryEnemy(runtime.enemies);
  if (runtime.playerAtkTimer <= 0 && primary) {
    const atkGen = runtime.waveGeneration ?? 0;
    const lotusSpeedBonus =
      runtime.playerShield.gt(0)
        ? (getSkillAwakening('lotus_guard', save.skills.lotus_guard ?? 0).flags.shieldSpeedBonus ?? 0)
        : 0;
    runtime.playerAtkTimer = 1 / (stats.atkSpeed * (1 + lotusSpeedBonus + (isFever ? 0.45 : 0)));
    const vuln = primary.debuffVulnTimer > 0 ? 0.3 : 0;
    const baseAtkRaw =
      stats.daoHeart === 'beast_lord' ? decMul(stats.atk, 0.45) : stats.atk;
    const crit = getEffectiveCrit(save, runtime, stats, primary);
    const hit = calculateDamage(
      baseAtkRaw,
      primary.def,
      save.playerLevel,
      crit.critChance,
      crit.critMult,
      vuln,
      stats.penetration,
      playerArmorK
    );
    hitEnemy(primary, save, runtime, stats, hit.damage, hit.isCrit, 'player_slash', undefined, undefined, cb, {
      isSwordHit: true,
      meter: METER_BASIC_ATTACK,
    });

    // 万兽代战：每次普攻缩减全部出战灵兽独立攻冷 0.25s
    if (stats.daoHeart === 'beast_lord' && runtime.petAtkTimers) {
      for (const pid of getActivePetList(save, stats)) {
        if (runtime.petAtkTimers[pid] !== undefined) {
          runtime.petAtkTimers[pid] = Math.max(0, (runtime.petAtkTimers[pid] ?? 0) - 0.25);
        }
      }
    }

    // 青莲套装 4/6 件：每第 4 次普攻召唤青莲剑影追加斩击
    const qlTier = getSetTier(stats, 'qinglian');
    if (qlTier >= 4) {
      runtime.qinglianHitCount = (runtime.qinglianHitCount ?? 0) + 1;
      if (runtime.qinglianHitCount >= 4) {
        runtime.qinglianHitCount = 0;
        const qlTarget =
          (runtime.waveGeneration ?? 0) === atkGen ? getPrimaryEnemy(runtime.enemies) : null;
        if (qlTarget) {
          const qCrit = getEffectiveCrit(save, runtime, stats, qlTarget);
          const qlHit = calculateDamage(
            decMul(stats.atk, qlTier >= 6 ? 1.35 : 0.95),
            qlTarget.def,
            save.playerLevel,
            qCrit.critChance,
            qCrit.critMult,
            qlTarget.debuffVulnTimer > 0 ? 0.3 : 0,
            stats.penetration,
            playerArmorK
          );
          hitEnemy(
            qlTarget,
            save,
            runtime,
            stats,
            qlHit.damage,
            qlHit.isCrit,
            'player_combo',
            `青莲剑影 ${formatNum(qlHit.damage)}`,
            '#68f0cf',
            cb,
            { isSwordHit: true, sureHit: qlTier >= 6, procScale: 0.35, meter: METER_SET_SHATTER }
          );
        }
      }
    }

    const comboTarget = (runtime.waveGeneration ?? 0) === atkGen ? getPrimaryEnemy(runtime.enemies) : null;
    if (comboTarget && Math.random() < stats.comboChance) {
      const cVuln = comboTarget.debuffVulnTimer > 0 ? 0.3 : 0;
      const cCrit = getEffectiveCrit(save, runtime, stats, comboTarget);
      const comboHit = calculateDamage(
        decMul(baseAtkRaw, 0.72),
        comboTarget.def,
        save.playerLevel,
        cCrit.critChance,
        cCrit.critMult,
        cVuln,
        stats.penetration,
        playerArmorK
      );
      hitEnemy(
        comboTarget,
        save,
        runtime,
        stats,
        comboHit.damage,
        comboHit.isCrit,
        'player_combo',
        `连击 ${formatNum(comboHit.damage)}`,
        undefined,
        cb,
        { isSwordHit: true, sureHit: true, procScale: 0.35, meter: METER_BASIC_COMBO }
      );
      if ((runtime.waveGeneration ?? 0) === atkGen) {
        triggerMetalWaterFlow(save, runtime, stats, cb);
      }
    }

    // 道果星图基石【剑影分光】+ 孤剑无兽追加飞剑
    const extraTarget = (runtime.waveGeneration ?? 0) === atkGen ? getPrimaryEnemy(runtime.enemies) : null;
    if (extraTarget && stats.extraSlashChance > 0 && Math.random() < stats.extraSlashChance) {
      const eVuln = extraTarget.debuffVulnTimer > 0 ? 0.3 : 0;
      const eCrit = getEffectiveCrit(save, runtime, stats, extraTarget);
      const extraHit = calculateDamage(
        decMul(baseAtkRaw, 0.85),
        extraTarget.def,
        save.playerLevel,
        eCrit.critChance,
        eCrit.critMult,
        eVuln,
        stats.penetration,
        playerArmorK
      );
      hitEnemy(
        extraTarget,
        save,
        runtime,
        stats,
        extraHit.damage,
        extraHit.isCrit,
        'player_combo',
        `剑影 ${formatNum(extraHit.damage)}`,
        '#68f0cf',
        cb,
        { isSwordHit: true, sureHit: true, procScale: 0.35, meter: METER_BASIC_COMBO }
      );
      if ((runtime.waveGeneration ?? 0) === atkGen) {
        triggerMetalWaterFlow(save, runtime, stats, cb);
      }
    }
  }
  if ((runtime.waveGeneration ?? 0) !== tickGen) return;

  // 出战灵兽独立攻冷计时 + 10 兽专属战术效果 + 四象天阵合击（孤剑无兽封印灵兽）
  const activePetList = getActivePetList(save, stats);
  if (activePetList.length > 0 && getAliveEnemies(runtime.enemies).length > 0) {
    if (!runtime.petAtkTimers) runtime.petAtkTimers = {};
    let minPetTimer = Infinity;
    for (let i = 0; i < activePetList.length; i += 1) {
      if ((runtime.waveGeneration ?? 0) !== tickGen) return;
      if (getAliveEnemies(runtime.enemies).length === 0) break;
      const pid = activePetList[i];
      const interval = Math.max(0.85, PETS[pid].attackInterval * (1 - stats.petSpeedBoost));
      if (runtime.petAtkTimers[pid] === undefined) {
        runtime.petAtkTimers[pid] = Math.min(interval, 0.55 + i * 0.35);
      }
      runtime.petAtkTimers[pid] = (runtime.petAtkTimers[pid] ?? interval) - dt;
      if ((runtime.petAtkTimers[pid] ?? 0) <= 0) {
        runtime.petAtkTimers[pid] = interval;
        executeSinglePetAttack(pid, save, runtime, stats, cb, 1);
      }
      if ((runtime.petAtkTimers[pid] ?? interval) < minPetTimer) {
        minPetTimer = runtime.petAtkTimers[pid] ?? interval;
      }
    }
    if (Number.isFinite(minPetTimer)) {
      runtime.petAtkTimer = Math.max(0, minPetTimer);
    }

    // 四象天阵（four_beasts_4）：每 6s（万兽狂潮真言缩至 4s）降临四象镇天合击轰击全场
    if (stats.petBondFourBeasts && (runtime.waveGeneration ?? 0) === tickGen) {
      const fourBeastsInterval = hasInscription(stats, 'beast_frenzy') ? 4 : 6;
      runtime.fourBeastsTimer = (runtime.fourBeastsTimer ?? fourBeastsInterval) - dt;
      if (runtime.fourBeastsTimer <= 0) {
        runtime.fourBeastsTimer = fourBeastsInterval;
        const targets = getAliveEnemies(runtime.enemies);
        if (targets.length > 0) {
          cb.onVisual({
            type: 'combo_proc',
            targetSlots: targets.map((e) => e.slotIndex),
            label: '四象镇天合击！',
            color: '#ffe072',
          });
          addFeverCharge(runtime, 12, cb);
          cb.onBountyProgress?.('combo_or_crit', 1);
          const fbMult = decMul(2.4, decMin(6, stats.petPowerMult));
          targets.forEach((t, idx) => {
            if ((runtime.waveGeneration ?? 0) !== tickGen || t.hp.lte(0)) return;
            const crit = getEffectiveCrit(save, runtime, stats, t, 0.15);
            const fbHit = calculateDamage(
              decMul(stats.atk, fbMult),
              t.def,
              save.playerLevel,
              crit.critChance,
              crit.critMult,
              t.debuffVulnTimer > 0 ? 0.3 : 0,
              Math.min(0.92, stats.penetration + 0.25),
              playerArmorK
            );
            hitEnemy(
              t,
              save,
              runtime,
              stats,
              fbHit.damage,
              fbHit.isCrit,
              'pet_attack',
              idx === 0 ? `四象天阵 ${formatNum(fbHit.damage)}` : formatNum(fbHit.damage),
              '#ffe072',
              cb,
              {
                allowProcs: false,
                isPetHit: true,
                procScale: 0.45,
                sureHit: true,
                shieldBreakMult: 2.2,
                meter: METER_PET_FOUR_BEASTS,
              }
            );
          });
        }
      }
    }
  }
  if ((runtime.waveGeneration ?? 0) !== tickGen) return;

  // 1vN 多怪轮番进攻（玩家护体采用同量纲比值缓和模型，永不在高层归零）
  const playerDefKRef = getPlayerDefReferenceK(combatFloor);
  const flameLv = save.skills.flame_ring ?? 0;
  const vowSwiftMult = isVowActive(save, 'swift_horde') ? 1.8 : 1;
  for (const enemy of getAliveEnemies(runtime.enemies)) {
    if ((runtime.waveGeneration ?? 0) !== tickGen) return;
    if (enemy.hp.lte(0)) continue;

    // 妖王词缀【心魔幻象】：每 6s 释放一次 1.45× 攻击的心魔剑气
    if (enemy.traits?.includes('heart_demon')) {
      enemy.mirrorSkillTimer = (enemy.mirrorSkillTimer ?? 6) - dt * vowSwiftMult;
      if (enemy.mirrorSkillTimer <= 0 && enemy.freezeTimer <= 0) {
        enemy.mirrorSkillTimer = 6;
        if ((runtime.immortalInvulnTimer ?? 0) > 0) {
          cb.onVisual({
            type: 'player_dodge',
            targetSlot: enemy.slotIndex,
            label: '金身免疫',
            color: '#ffe072',
          });
        } else {
          const mHit = calculateDamage(
            decMul(enemy.atk, 1.45),
            stats.def,
            enemy.level,
            0.18,
            1.5,
            0,
            0.2,
            1,
            true,
            playerDefKRef
          );
          let mRem = decMax(1, decRound(decMul(mHit.damage, 1 - stats.dmgReduce)));
          let mShieldAbsorbed: Decimal = ZERO;
          const mPrevShield = runtime.playerShield;
          if (runtime.playerShield.gt(0)) {
            mShieldAbsorbed = decMin(runtime.playerShield, mRem);
            runtime.playerShield = decSub(runtime.playerShield, mShieldAbsorbed);
            mRem = decSub(mRem, mShieldAbsorbed);
          }
          if (mRem.gt(0)) {
            runtime.playerHp = decSub(runtime.playerHp, mRem);
          }
          cb.onVisual({
            type: 'boss_trait_proc',
            targetSlot: enemy.slotIndex,
            value: mRem,
            label: '心魔剑气',
            color: '#ff70a6',
          });
          if (mShieldAbsorbed.gt(0) && runtime.playerHp.gt(0)) {
            triggerIronAegisReflect(mPrevShield, save, runtime, stats, cb);
            if ((runtime.waveGeneration ?? 0) !== tickGen) return;
          }
          if (runtime.playerHp.lte(0)) {
            if (!tryTriggerImmortalBody(runtime, stats, cb)) {
              handlePlayerDefeat(save, runtime, stats, cb);
              return;
            }
          }
        }
      }
    }

    // 嗜血狂潮加速与增攻（冰封期间压制狂暴，红莲业火 Lv.600+ 灼烧压制 50%）
    let frenzySpeedMult = 1;
    let frenzyAtkMult = 1;
    if (enemy.frenzyActive && enemy.freezeTimer <= 0) {
      const dampen = (enemy.burnTimer ?? 0) > 0 && flameLv >= 600 ? 0.5 : 1;
      frenzySpeedMult = 1 + 0.45 * dampen;
      frenzyAtkMult = 1 + 0.35 * dampen;
    }

    enemy.atkTimer -= dt * frenzySpeedMult * vowSwiftMult;
    if (enemy.atkTimer <= 0) {
      enemy.atkTimer = enemy.atkInterval;
      if ((runtime.immortalInvulnTimer ?? 0) > 0) {
        cb.onVisual({
          type: 'player_dodge',
          targetSlot: enemy.slotIndex,
          label: '金身无敌',
          color: '#ffe072',
        });
        continue;
      }
      if (Math.random() < stats.dodgeChance) {
        cb.onVisual({ type: 'player_dodge', targetSlot: enemy.slotIndex, label: '闪避' });
        triggerWaterWoodSpring(runtime, stats, cb);
        triggerEarthMetalCounter(enemy, save, runtime, stats, cb);
        continue;
      }

      const isHeavyBossBlow = enemy.isBoss && Math.random() < 0.28;
      const hit = calculateDamage(
        decMul(enemy.atk, (isHeavyBossBlow ? 1.55 : 1) * frenzyAtkMult),
        stats.def,
        enemy.level,
        enemy.isBoss ? 0.15 : 0.06,
        1.5,
        0,
        enemy.isBoss ? 0.18 : 0.08,
        1,
        true,
        playerDefKRef
      );
      let remaining = decMax(1, decRound(decMul(hit.damage, 1 - stats.dmgReduce)));
      // 玄武镇岳 4 件：将本次受击部分伤害转化为护盾（先由既有护盾与气血承伤，转化护盾留作后续抵挡）
      let shieldGainAfterHit: Decimal = ZERO;
      if (stats.setShieldOnHitPct > 0) {
        shieldGainAfterHit = decRound(decMul(remaining, stats.setShieldOnHitPct));
        remaining = decMax(1, decSub(remaining, shieldGainAfterHit));
      }
      const prevShield = runtime.playerShield;
      let shieldAbsorbed: Decimal = ZERO;
      if (runtime.playerShield.gt(0)) {
        shieldAbsorbed = decMin(runtime.playerShield, remaining);
        runtime.playerShield = decSub(runtime.playerShield, shieldAbsorbed);
        remaining = decSub(remaining, shieldAbsorbed);
      }
      if (remaining.gt(0)) {
        runtime.playerHp = decSub(runtime.playerHp, remaining);
      }
      if (shieldGainAfterHit.gt(0) && runtime.playerHp.gt(0)) {
        applyPlayerShield(runtime, stats, shieldGainAfterHit);
      }
      cb.onVisual({
        type: 'enemy_hit',
        targetSlot: enemy.slotIndex,
        value: remaining,
        isCrit: hit.isCrit || isHeavyBossBlow,
        label: isHeavyBossBlow ? `重击 -${formatNum(remaining)}` : undefined,
      });

      // 玄甲不动道心：护盾承伤时震荡全场造成 18% 最大气血 + 35% 护盾真伤
      if (shieldAbsorbed.gt(0) && runtime.playerHp.gt(0)) {
        triggerIronAegisReflect(prevShield, save, runtime, stats, cb);
        if ((runtime.waveGeneration ?? 0) !== tickGen) return;
      }

      // 五行相生·土生金【山岳淬锋】：受击回敬必中破甲金锋反斩
      triggerEarthMetalCounter(enemy, save, runtime, stats, cb);
      if ((runtime.waveGeneration ?? 0) !== tickGen) return;

      if (stats.setReflectPct > 0 && runtime.playerHp.gt(0) && enemy.hp.gt(0)) {
        const refDmg = decMin(
          decRound(decMul(stats.atk, 18)),
          decMax(1, decRound(decMul(stats.maxHp, stats.setReflectPct)))
        );
        enemy.hp = decSub(enemy.hp, refDmg);
        runtime.dpsWindowDamage = decAdd(runtime.dpsWindowDamage, refDmg);
        recordMeterDamage(
          runtime,
          METER_SET_REFLECT.key,
          METER_SET_REFLECT.label,
          METER_SET_REFLECT.category,
          METER_SET_REFLECT.color,
          refDmg,
          false
        );
        cb.onVisual({
          type: 'player_slash',
          targetSlot: enemy.slotIndex,
          value: refDmg,
          label: `反震 ${formatNum(refDmg)}`,
          color: '#b684e8',
        });
        if (enemy.hp.lte(0)) {
          handleSingleEnemyKill(enemy, save, runtime, stats, cb);
          if ((runtime.waveGeneration ?? 0) !== tickGen) return;
        }
      }

      if (runtime.playerHp.lte(0)) {
        if (!tryTriggerImmortalBody(runtime, stats, cb)) {
          handlePlayerDefeat(save, runtime, stats, cb);
          return;
        }
      }
    }
  }
}

const MIN_OFFLINE_POPUP_SEC = 30;
let offlineReportSeq = 1;

/** 确定性离线期望小怪模型（按当前秘境怪池均值 + 8% 异变期望计算，彻底消除单次随机变异导致的 2.63× 收益波动） */
function getExpectedMobStats(floor: number): { maxHp: Decimal; def: Decimal; rewardMult: number } {
  const f = Math.max(1, floor);
  const theme = getSecretRealmTheme(f);
  const hpRamp = getEarlyHpRamp(f);
  const defRamp = getEarlyDefRamp(f);
  const hpGap = getEnemyHpGapMult(f);
  const scale = levelScale(f);
  const powerMult = enemyPowerMult(f);
  const statBase = decMul(powerMult, scale);
  const mobs = theme.mobs;
  let avgHpMult = 1;
  let avgRewardMult = 1;
  if (mobs.length > 0) {
    let sumHp = 0;
    let sumRew = 0;
    for (const m of mobs) {
      sumHp += MONSTER_RARITIES[m.rarity].hpMult;
      sumRew += MONSTER_RARITIES[m.rarity].rewardMult;
    }
    avgHpMult = sumHp / mobs.length;
    avgRewardMult = sumRew / mobs.length;
  }
  const mutantChance = f >= 3 ? MUTANT_SPAWN_CHANCE : 0;
  const mutantHpExpect = (1 - mutantChance) * 1.0 + mutantChance * 1.85;
  const mutantDefExpect = (1 - mutantChance) * 1.0 + mutantChance * 1.15;
  const mutantRewExpect = (1 - mutantChance) * 1.0 + mutantChance * 2.6;
  const maxHp = decMax(1, decRound(decMul(statBase, 2800 * hpRamp * hpGap * avgHpMult * mutantHpExpect)));
  const def = decRound(decMul(statBase, 80 * defRamp * mutantDefExpect));
  return { maxHp, def, rewardMult: avgRewardMult * mutantRewExpect };
}

export function computeAndApplyOfflineProgress(
  save: SaveData,
  explicitElapsedSec?: number
): OfflineReport | null {
  const now = Date.now();
  if (explicitElapsedSec === undefined && save.lastSavedAt > now) {
    // 系统时钟倒拨校正：避免负时间差卡死后续离线收益
    save.lastSavedAt = now;
    return null;
  }
  const rawElapsedSec =
    explicitElapsedSec !== undefined
      ? Math.max(0, Math.floor(explicitElapsedSec))
      : Math.floor((now - save.lastSavedAt) / 1000);
  if (rawElapsedSec < MIN_OFFLINE_POPUP_SEC) return null;

  const initStats = computePlayerStats(save);
  const maxOfflineSec = (24 + initStats.extraOfflineHours) * 3600;
  const capped = rawElapsedSec > maxOfflineSec;
  const elapsedSec = Math.min(rawElapsedSec, maxOfflineSec);
  const levelBefore = save.playerLevel;
  const floorBefore = Math.max(1, save.floor);
  const essenceBefore = safeDec(save.artifactEssence, 0);
  let offlineAdvanceBossKills = 0;

  let simFloor = floorBefore;
  let simLv = save.playerLevel;
  let simTrib = save.tribulationStage;
  let simBestTrib = Math.max(save.highestTribulationStage ?? 0, simTrib);
  let simQi: Decimal = safeDec(save.qi, 0);
  let tribulationsCleared = 0;

  let rawKills = 0;
  let qiGained: Decimal = ZERO;
  let stonesGained: Decimal = ZERO;
  let herbsGained: Decimal = ZERO;

  const bestiaryMobAccum = new Map<string, number>();
  const simSave: SaveData = {
    ...save,
    playerLevel: simLv,
    tribulationStage: simTrib,
    highestTribulationStage: simBestTrib,
    floor: simFloor,
    maxFloor: Math.max(save.maxFloor, simFloor),
  };
  let simStats = initStats;

  // 分段模拟离线修炼、自动渡劫与安全推层：消除渡劫卡死与长期离线收益停滞
  const chunks = Math.min(48, Math.max(4, Math.ceil(elapsedSec / 1800)));
  const segSec = elapsedSec / chunks;

  for (let c = 0; c < chunks; c += 1) {
    const expectedMob = getExpectedMobStats(simFloor);
    const estDps = estimatePlayerDpsForFloor(simSave, simStats, simFloor, expectedMob.def, expectedMob.maxHp, false);
    const secPerKill = Math.max(1.8, decRatio(expectedMob.maxHp, decMax(1, estDps), 1e12) + 0.6);
    const segKills = (segSec / secPerKill) * 0.82 * simStats.offlineMult;
    rawKills += segKills;

    const econScale = floorEconScale(simFloor);
    const qiPerKill = decMax(3, decMul(4.5 * expectedMob.rewardMult, econScale));
    const stonePerKill = decMax(2, decMul(3.8 * expectedMob.rewardMult, econScale));
    const herbPerKill = decMul(
      getFieldMobHerb(simFloor),
      0.28 * (1 + simStats.dropLuck * 0.12) * getSectHerbBoost(save)
    );

    const decay = getFloorQiDecay(simLv, simFloor);
    const chunkQi = decMul(segKills, decMul(qiPerKill, simStats.qiGainMult * decay));
    const chunkStones = decMul(segKills, decMul(stonePerKill, simStats.stoneGainMult));
    const chunkHerbs = decMul(segKills, herbPerKill);

    qiGained = decAdd(qiGained, chunkQi);
    simQi = decAdd(simQi, chunkQi);
    stonesGained = decAdd(stonesGained, chunkStones);
    herbsGained = decAdd(herbsGained, chunkHerbs);

    const segTheme = getSecretRealmTheme(simFloor);
    if (segTheme.mobs.length > 0) {
      const share = segKills / segTheme.mobs.length;
      for (const m of segTheme.mobs) {
        bestiaryMobAccum.set(m.id, (bestiaryMobAccum.get(m.id) ?? 0) + share);
      }
    }

    let progressed = false;
    let guard = 0;
    while (guard < 80) {
      if (isAtTribulationCap(simLv, simTrib)) {
        const autoBreakAllowed =
          save.autoBreakthrough &&
          (simLv >= AUTO_BREAKTHROUGH_UNLOCK_LEVEL || (save.ascensionCount ?? 0) > 0);
        if (!autoBreakAllowed) break;

        const req = getQiRequired(simLv, simTrib);
        let effectiveReq = req;
        if (simTrib >= simBestTrib) {
          const cfg = getBreakthroughConfig(simLv, 0);
          effectiveReq = decRound(
            decMul(
              req,
              1 + cfg.failLossRatio * ((1 - cfg.baseRate) / Math.max(0.2, cfg.baseRate))
            )
          );
        }
        if (simQi.lt(effectiveReq)) break;
        simQi = decSub(simQi, effectiveReq);
        simTrib += 1;
        simLv += 1;
        tribulationsCleared += 1;
        simBestTrib = Math.max(simBestTrib, simTrib);
        save.highestTribulationStage = Math.max(save.highestTribulationStage ?? 0, simTrib);
        progressed = true;
        guard += 1;
      } else {
        const req = getQiRequired(simLv, simTrib);
        if (simQi.lt(req)) break;
        simQi = decSub(simQi, req);
        simLv += 1;
        progressed = true;
        guard += 1;
      }
    }

    simSave.playerLevel = simLv;
    simSave.tribulationStage = simTrib;
    simSave.highestTribulationStage = simBestTrib;

    if (save.autoAdvance) {
      if (progressed) {
        simStats = computePlayerStats(simSave);
      }
      if (estimateFloorReadiness(simFloor + 1, simSave, simStats) >= 1.35) {
        const maxAdvanceStep = Math.max(5, Math.min(200, Math.round(segKills * 0.25)));
        let lo = 1;
        let hi = maxAdvanceStep;
        let bestStep = 1;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) * 0.5);
          if (estimateFloorReadiness(simFloor + mid, simSave, simStats) >= 1.35) {
            bestStep = mid;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        const prevSimFloor = simFloor;
        simFloor += bestStep;
        simSave.floor = simFloor;
        simSave.maxFloor = Math.max(simSave.maxFloor, simFloor);
        save.floor = simFloor;
        save.maxFloor = Math.max(save.maxFloor, simFloor);
        save.totalBossKills += bestStep;
        for (let cf = prevSimFloor; cf < simFloor; cf += 1) {
          const cfTheme = getSecretRealmTheme(cf);
          if (cfTheme.bosses.length > 0) {
            const bossTpl = cfTheme.bosses[(cf - 1) % cfTheme.bosses.length];
            save.bestiary[bossTpl.id] = (save.bestiary[bossTpl.id] ?? 0) + 1;
          }
          save.artifactEssence = decAdd(
            safeDec(save.artifactEssence, 0),
            getBossEssenceReward(save, simStats, cf)
          );
          offlineAdvanceBossKills += 1;
        }
        simStats = computePlayerStats(simSave);
      }
    } else if (progressed) {
      simStats = computePlayerStats(simSave);
    }
  }

  const kills = Math.max(1, Math.floor(rawKills));
  qiGained = decMax(1, decRound(qiGained));
  stonesGained = decMax(1, decRound(stonesGained));
  herbsGained = decRound(herbsGained);

  save.playerLevel = simLv;
  save.tribulationStage = simTrib;
  save.highestTribulationStage = Math.max(save.highestTribulationStage ?? 0, simBestTrib);
  if (tribulationsCleared > 0) {
    save.breakthroughFailStreak = 0;
  }
  save.qi = decRound(simQi);
  save.stones = decAdd(save.stones, stonesGained);
  save.herbs = decAdd(save.herbs, herbsGained);
  save.totalKills += kills;

  // 离线击杀均摊计入途经各秘境的妖兽图鉴进度
  let creditedAnyMob = false;
  for (const [mobId, acc] of bestiaryMobAccum) {
    const cnt = Math.floor(acc);
    if (cnt > 0) {
      save.bestiary[mobId] = (save.bestiary[mobId] ?? 0) + cnt;
      creditedAnyMob = true;
    }
  }
  if (!creditedAnyMob) {
    const realmTheme = getSecretRealmTheme(save.floor);
    if (realmTheme.mobs.length > 0) {
      const perMob = Math.max(1, Math.floor(kills / realmTheme.mobs.length));
      for (const m of realmTheme.mobs) {
        save.bestiary[m.id] = (save.bestiary[m.id] ?? 0) + perMob;
      }
    }
  }

  invalidateBestiaryCache(save.bestiary);
  const finalStats = computePlayerStats(save);
  const estTotalOfflineBosses = Math.floor(kills / 18);
  const extraFarmBosses = Math.max(0, estTotalOfflineBosses - offlineAdvanceBossKills);
  if (extraFarmBosses > 0) {
    const farmBossEss = decRound(
      decMul(getBossEssenceReward(save, finalStats, save.floor), extraFarmBosses)
    );
    save.artifactEssence = decAdd(safeDec(save.artifactEssence, 0), farmBossEss);
  }
  const theoreticalDrops = Math.max(2, Math.floor(kills * 0.18));
  const simulatedDrops = Math.min(120, theoreticalDrops);
  const overflowDrops = Math.max(0, theoreticalDrops - 120);
  const bossForgeCount = Math.min(12, Math.max(1, Math.floor(elapsedSec / 600)));

  const droppedIds = new Set<string>();
  let itemsSalvaged = 0;
  let salvageStones: Decimal = ZERO;
  const offlineEvalDelta = createPowerDeltaEvaluator(save);

  for (let i = 0; i < simulatedDrops; i += 1) {
    const item = generateEquipment(save, save.floor, finalStats.dropLuck, {
      isBossOrForge: i < bossForgeCount,
    });
    const res = addItemToBagOrSalvage(save, item, offlineEvalDelta);
    if (res.salvaged) {
      itemsSalvaged += 1;
      salvageStones = decAdd(salvageStones, res.stones);
    } else {
      droppedIds.add(item.id);
      if (res.evictedStones && res.evictedStones.gt(0)) {
        itemsSalvaged += 1;
        salvageStones = decAdd(salvageStones, res.evictedStones);
      }
    }
  }

  // 超出 120 件模拟上限的离线掉落按当前层数与气运折算保底炼化灵石与法宝灵韵并推进保底计数，杜绝静默吞装
  if (overflowDrops > 0) {
    const perOverflowStones = decMul(
      1.85 * (1 + Math.min(2.5, finalStats.dropLuck * 0.35)),
      floorEconScale(save.floor)
    );
    const overflowStones = decMax(overflowDrops, decRound(decMul(overflowDrops, perOverflowStones)));
    save.stones = decAdd(save.stones, overflowStones);
    salvageStones = decAdd(salvageStones, overflowStones);
    const caveFocus = save.cave?.arrayFocus ?? 'qi';
    const forgeBoost = caveFocus === 'forge' ? 1 + CAVE_ARRAYS.forge.essenceGainBonus : 1;
    const luckyBoost = finalStats.activeInscriptions.includes('lucky_dragon') ? 1.5 : 1;
    const sectEssBoost = getSectEssenceBoost(save);
    const overflowEss = decMax(
      overflowDrops,
      decRound(
        overflowDrops * 2.2 * (1 + Math.max(1, save.floor) * 0.02) * forgeBoost * luckyBoost * sectEssBoost
      )
    );
    save.artifactEssence = decAdd(safeDec(save.artifactEssence, 0), overflowEss);
    itemsSalvaged += overflowDrops;
    save.totalSalvaged = (save.totalSalvaged ?? 0) + overflowDrops;
    save.pityMid = Math.min(25, (save.pityMid ?? 0) + Math.min(25, Math.ceil(overflowDrops * 0.25)));
    save.pityHigh = Math.min(80, (save.pityHigh ?? 0) + Math.min(80, Math.ceil(overflowDrops * 0.35)));
  }

  // 离线期间同步凝聚奇遇玉简（受洞府聚气阵加速影响，受上限封顶）
  const maxSlips = getMaxEncounterSlips(save);
  const curSlips = save.encounterSlips ?? 0;
  let encounterSlipsGained = 0;
  if (curSlips < maxSlips) {
    const caveFocus = save.cave?.arrayFocus ?? 'qi';
    const speedMult = 1 + (CAVE_ARRAYS[caveFocus]?.encounterSpeedBonus ?? 0);
    const totalTimer = (save.encounterTimerSec ?? 0) + elapsedSec * speedMult;
    const gainedSlips = Math.min(maxSlips - curSlips, Math.floor(totalTimer / ENCOUNTER_INTERVAL_SEC));
    encounterSlipsGained = Math.max(0, gainedSlips);
    save.encounterSlips = curSlips + encounterSlipsGained;
    save.encounterTimerSec =
      save.encounterSlips >= maxSlips ? 0 : totalTimer % ENCOUNTER_INTERVAL_SEC;
  }

  const essenceGained = decMax(ZERO, decSub(safeDec(save.artifactEssence, 0), essenceBefore));
  const expeditionsCompleted = (save.cave?.expeditions ?? []).reduce(
    (acc, exp) => (exp.startedAt + exp.durationSec * 1000 <= now ? acc + 1 : acc),
    0
  );

  // V1.0 离线宗门道韵产出（受摸鱼执事离线效率加成）
  let daoYunGained: Decimal | undefined;
  if (save.sect?.founded) {
    const daoYunPerMin = getSectDaoYunPerMin(
      save.sect,
      Math.max(save.maxFloor, save.ascensionBestFloor ?? 0)
    );
    const sectBonuses = getSectDiscipleBonuses(save.sect);
    const gained = decRound(
      daoYunPerMin.mul(elapsedSec / 60).mul(1 + sectBonuses.slackOfflineBonus)
    );
    if (gained.gt(0)) {
      save.sect.daoYun = decAdd(safeDec(save.sect.daoYun, 0), gained);
      daoYunGained = gained;
    }
  }

  // 只统计最终真正留在行囊里的离线掉落装备，绝不虚报超出 bagCapacity 的留包数量
  const itemsKept = save.bag.filter((it) => droppedIds.has(it.id));
  itemsKept.sort((a, b) => (b.rarity !== a.rarity ? b.rarity - a.rarity : b.power - a.power));

  save.lastSavedAt = now;
  return {
    id: offlineReportSeq++,
    rawElapsedSec,
    elapsedSec,
    capped,
    floor: save.floor,
    floorBefore,
    levelBefore,
    levelAfter: save.playerLevel,
    tribulationsCleared,
    kills,
    qiGained,
    stonesGained,
    herbsGained,
    itemsKept,
    itemsSalvaged,
    overflowDropsSalvaged: overflowDrops,
    salvageStones,
    essenceGained,
    encounterSlipsGained,
    expeditionsCompleted,
    daoYunGained,
  };
}
