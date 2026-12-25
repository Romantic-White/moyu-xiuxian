import { formatNum } from '../ui/format';
import { getBestiaryStar } from './bestiary';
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
import { SAFE_RESOURCE_CAP, SAFE_STAT_CAP, safeAdd, safeMul, safeNum } from './mathSafe';
import {
  canEquipItem,
  computePlayerStats,
  createPowerDeltaEvaluator,
  estimatePlayerDpsForFloor,
  getEquipPowerDelta,
} from './stats';
import type {
  ActiveSkillId,
  ComputedStats,
  EnemyState,
  EquipmentItem,
  OfflineReport,
  RarityId,
  RuntimeState,
  SaveData,
  SkillId,
  VisualEvent,
} from './types';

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

function getArmorKMult(floor: number): number {
  return enemyPowerMult(Math.max(1, floor));
}

function bumpWaveGeneration(runtime: RuntimeState): void {
  runtime.waveGeneration = (runtime.waveGeneration ?? 0) + 1;
}

/** 统一回血函数：回血不超过 maxHp，溢出血量自动按 overhealShieldRatio 化为护盾（永不倒扣已有护盾） */
function applyPlayerHeal(runtime: RuntimeState, stats: ComputedStats, rawAmount: number): number {
  const heal = Math.max(0, Math.round(safeNum(rawAmount, 0, SAFE_STAT_CAP)));
  if (heal <= 0) return 0;
  const overflow = Math.max(0, runtime.playerHp + heal - stats.maxHp);
  runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + heal);
  if (overflow > 0 && stats.overhealShieldRatio > 0) {
    applyPlayerShield(runtime, stats, Math.round(overflow * stats.overhealShieldRatio));
  }
  return heal;
}

/** 统一叠盾函数：统一护盾上限 1.5×maxHp，且严格满足 Math.max(原护盾, 新护盾)，绝不因放技能反手削掉高额护盾 */
function applyPlayerShield(runtime: RuntimeState, stats: ComputedStats, rawAmount: number): number {
  const add = Math.max(0, Math.round(safeNum(rawAmount, 0, SAFE_STAT_CAP)));
  if (add <= 0) return 0;
  const cap = Math.round(safeMul(stats.maxHp, 1.5, SAFE_STAT_CAP));
  const next = Math.max(runtime.playerShield, Math.min(cap, runtime.playerShield + add));
  const gained = Math.max(0, next - runtime.playerShield);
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
  overrideTheme?: ReturnType<typeof getSecretRealmTheme>
): EnemyState {
  const theme = overrideTheme ?? getSecretRealmTheme(floor);
  const hpRamp = getEarlyHpRamp(floor);
  const defRamp = getEarlyDefRamp(floor);
  const hpGap = getEnemyHpGapMult(floor);
  const scale = levelScale(floor);
  const powerMult = enemyPowerMult(floor);
  const econScale = floorEconScale(floor);

  if (isBoss) {
    const tpl = theme.bosses[(floor - 1) % theme.bosses.length];
    const rMeta = MONSTER_RARITIES[tpl.rarity];
    const maxHp = Math.min(SAFE_STAT_CAP, Math.round(safeMul(19000 * hpRamp * hpGap * rMeta.hpMult, safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP)));
    return {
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
      atk: Math.min(
        SAFE_STAT_CAP,
        Math.round(safeMul(310 * hpRamp * (tpl.rarity === 'ancient' ? 1.12 : 1), safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP))
      ),
      def: Math.min(SAFE_STAT_CAP, Math.round(safeMul(105 * defRamp, safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP))),
      atkInterval: 1.65,
      atkTimer: 1.1,
      qiReward: Math.min(SAFE_RESOURCE_CAP, Math.round(safeMul(24 * rMeta.rewardMult, econScale, SAFE_RESOURCE_CAP))),
      stoneReward: Math.min(SAFE_RESOURCE_CAP, Math.round(safeMul(20 * rMeta.rewardMult, econScale, SAFE_RESOURCE_CAP))),
      herbReward: Math.min(SAFE_RESOURCE_CAP, Math.max(2, Math.round(safeMul(getFieldMobHerb(floor), 6 * rMeta.rewardMult, SAFE_RESOURCE_CAP)))),
      color: tpl.color,
      shape: tpl.shape,
      spriteId: tpl.spriteId,
      paletteHue: tpl.hue,
      paletteSat: tpl.sat,
      debuffVulnTimer: 0,
      freezeTimer: 0,
    };
  }

  const tpl = theme.mobs[Math.floor(Math.random() * theme.mobs.length)];
  const rMeta = MONSTER_RARITIES[tpl.rarity];
  const isMutant = !isEscort && floor >= 3 && Math.random() < MUTANT_SPAWN_CHANCE;
  const escortMult = isEscort ? 0.72 : 1.0;
  const mutantHpMult = isMutant ? 1.85 : 1.0;
  const mutantRewardMult = isMutant ? 2.6 : 1.0;
  const maxHp = Math.min(
    SAFE_STAT_CAP,
    Math.round(
      safeMul(
        2800 * hpRamp * hpGap * escortMult * rMeta.hpMult * mutantHpMult * (0.92 + Math.random() * 0.16),
        safeMul(scale, powerMult, SAFE_STAT_CAP),
        SAFE_STAT_CAP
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
    atk: Math.min(SAFE_STAT_CAP, Math.round(safeMul(92 * hpRamp * escortMult * (isMutant ? 1.18 : 1), safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP))),
    def: Math.min(SAFE_STAT_CAP, Math.round(safeMul(80 * defRamp * escortMult * (isMutant ? 1.15 : 1), safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP))),
    atkInterval: 1.85 + slotIndex * 0.2,
    atkTimer: 0.9 + slotIndex * 0.5,
    qiReward: Math.min(
      SAFE_RESOURCE_CAP,
      Math.max(3, Math.round(safeMul(4.5 * escortMult * rMeta.rewardMult * mutantRewardMult, econScale, SAFE_RESOURCE_CAP)))
    ),
    stoneReward: Math.min(
      SAFE_RESOURCE_CAP,
      Math.max(2, Math.round(safeMul(3.8 * escortMult * rMeta.rewardMult * mutantRewardMult, econScale, SAFE_RESOURCE_CAP)))
    ),
    herbReward: Math.min(SAFE_RESOURCE_CAP, Math.max(1, Math.round(safeMul(getFieldMobHerb(floor), isMutant ? 2.5 : 1, SAFE_RESOURCE_CAP)))),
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
  const statBase = safeMul(scale, powerMult, SAFE_STAT_CAP);
  const maxHp = Math.min(SAFE_STAT_CAP, Math.round(safeMul(21000 * hpRamp * hpGap, statBase, SAFE_STAT_CAP)));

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
    atk: Math.min(SAFE_STAT_CAP, Math.round(safeMul(390 * hpRamp, statBase, SAFE_STAT_CAP))),
    def: Math.min(SAFE_STAT_CAP, Math.round(safeMul(115 * defRamp, statBase, SAFE_STAT_CAP))),
    atkInterval: 1.6,
    atkTimer: 1.05,
    qiReward: getTrialQiReward('tower', cfg.stage),
    stoneReward: getTrialStoneReward('tower', cfg.stage),
    herbReward: Math.min(SAFE_RESOURCE_CAP, Math.max(6, Math.round(safeMul(getFieldMobHerb(floor), 10, SAFE_RESOURCE_CAP)))),
    color: sov ? sov.color : cfg.color,
    shape: sov ? sov.shape : cfg.shape,
    spriteId: sov ? sov.spriteId : cfg.spriteId,
    paletteHue: sov ? sov.hue : cfg.hue,
    paletteSat: sov ? sov.sat : cfg.sat,
    debuffVulnTimer: 0,
    freezeTimer: 0,
  };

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
    const boss = createSingleEnemy(floor, true, 0, false, theme);
    boss.challengeMode = 'herb';
    boss.challengeStage = cfg.stage;
    boss.maxHp = Math.min(SAFE_STAT_CAP, Math.round(safeMul(boss.maxHp, 0.78, SAFE_STAT_CAP)));
    boss.hp = boss.maxHp;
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
  const statBase = safeMul(scale, powerMult, SAFE_STAT_CAP);
  const maxHp = Math.min(SAFE_STAT_CAP, Math.round(safeMul(21000 * hpRamp * hpGap, statBase, SAFE_STAT_CAP)));
  return [
    {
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
      atk: Math.min(SAFE_STAT_CAP, Math.max(2, Math.round(safeMul(28 * hpRamp, statBase, SAFE_STAT_CAP)))),
      def: Math.min(SAFE_STAT_CAP, Math.round(safeMul(130 * defRamp, statBase, SAFE_STAT_CAP))),
      atkInterval: 2.6,
      atkTimer: 2.0,
      qiReward: getTrialQiReward('sword', cfg.stage),
      stoneReward: getTrialStoneReward('sword', cfg.stage),
      herbReward: Math.min(SAFE_RESOURCE_CAP, Math.max(4, Math.round(safeMul(getFieldMobHerb(floor), 5, SAFE_RESOURCE_CAP)))),
      color: sov ? sov.color : cfg.color,
      shape: sov ? sov.shape : 'swordspirit',
      spriteId: sov ? sov.spriteId : cfg.spriteId,
      paletteHue: sov ? sov.hue : cfg.hue,
      paletteSat: sov ? sov.sat : cfg.sat,
      debuffVulnTimer: 0,
      freezeTimer: 0,
    },
  ];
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
  const statBase = safeMul(scale, powerMult, SAFE_STAT_CAP);
  const twinQi = Math.max(1, Math.round(safeMul(getTrialQiReward('hunt', cfg.stage), 0.5, SAFE_RESOURCE_CAP)));
  const twinStones = Math.max(1, Math.round(safeMul(getTrialStoneReward('hunt', cfg.stage), 0.5, SAFE_RESOURCE_CAP)));
  const twinHerbs = Math.min(SAFE_RESOURCE_CAP, Math.max(4, Math.round(safeMul(getFieldMobHerb(floor), 6, SAFE_RESOURCE_CAP))));
  const makeTwin = (
    tpl: HuntTrialTwin,
    bestiaryId: string,
    rarity: 'ancient' | 'sovereign',
    slotIndex: number,
    suffix: string
  ): EnemyState => {
    const maxHp = Math.min(SAFE_STAT_CAP, Math.round(safeMul(11500 * hpRamp * hpGap, statBase, SAFE_STAT_CAP)));
    return {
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
      atk: Math.min(SAFE_STAT_CAP, Math.round(safeMul(300 * hpRamp, statBase, SAFE_STAT_CAP))),
      def: Math.min(SAFE_STAT_CAP, Math.round(safeMul(100 * defRamp, statBase, SAFE_STAT_CAP))),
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
  };
  const bossAId = sovA ? sovA.id : `hunt_${cfg.stage}a`;
  const bossBId = sovB ? sovB.id : `hunt_${cfg.stage}b`;
  const bossARarity = sovA ? 'sovereign' : 'ancient';
  const bossBRarity = sovB ? 'sovereign' : 'ancient';
  return [
    makeTwin(cfg.bossA, bossAId, bossARarity, 0, '左王'),
    makeTwin(cfg.bossB, bossBId, bossBRarity, 2, '右王'),
  ];
}

type HuntTrialTwin = (typeof HUNT_TRIALS)[number]['bossA'];

export function spawnWave(floor: number, isBossWave: boolean): EnemyState[] {
  if (isBossWave) {
    return [
      createSingleEnemy(floor, true, 0, false),
      createSingleEnemy(floor, false, 1, true),
      createSingleEnemy(floor, false, 2, true),
    ];
  }
  const minCount = floor >= 4 ? 3 : 2;
  const maxCount = floor >= 5 ? 4 : floor >= 2 ? 3 : 2;
  const count = minCount + Math.floor(Math.random() * (maxCount - minCount + 1));
  const pack: EnemyState[] = [];
  for (let i = 0; i < count; i += 1) {
    pack.push(createSingleEnemy(floor, false, i, false));
  }
  return pack;
}

export function getPrimaryEnemy(enemies: EnemyState[]): EnemyState | null {
  for (const e of enemies) {
    if (e.hp > 0) return e;
  }
  return null;
}

export function getAliveEnemies(enemies: EnemyState[]): EnemyState[] {
  return enemies.filter((e) => e.hp > 0);
}

/** 万层适配护甲公式：与 stats.ts 共用 calcArmorMitigation，玩家护体走比值缓和永不归零 */
export function calculateDamage(
  rawAtk: number,
  targetDef: number,
  attackerLevel: number,
  critChance: number,
  critMult: number,
  vulnBonus = 0,
  penetration = 0,
  kPowerMult = 1,
  usePlayerDefCurve = false,
  overrideKRef?: number
): { damage: number; isCrit: boolean } {
  const k =
    overrideKRef !== undefined
      ? Math.max(1, safeNum(overrideKRef, 1, SAFE_STAT_CAP))
      : Math.min(
          SAFE_STAT_CAP,
          safeMul(120 * levelScale(Math.max(1, attackerLevel)), Math.max(0.01, kPowerMult), SAFE_STAT_CAP)
        );
  const mitigation = calcArmorMitigation(targetDef, k, penetration, usePlayerDefCurve);
  const variance = 0.92 + Math.random() * 0.16;
  const isCrit = Math.random() < critChance;
  const critFactor = isCrit ? critMult : 1;
  const damage = Math.max(
    1,
    Math.round(safeMul(safeNum(rawAtk, 1, SAFE_STAT_CAP), mitigation * variance * critFactor * (1 + vulnBonus), SAFE_STAT_CAP))
  );
  return { damage, isCrit };
}

export interface TickCallbacks {
  onVisual: (event: VisualEvent) => void;
  onLog: (text: string, tone: 'normal' | 'crit' | 'loot' | 'realm' | 'boss' | 'system') => void;
  onItemDrop: (item: EquipmentItem, salvaged: boolean, stones: number) => void;
  onStatsDirty?: () => void;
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
  precomputedDelta?: number
): boolean {
  if (item.locked) return false;
  const cfg = save.autoSalvage;
  if (!cfg || !cfg.enabled) return false;
  if (!save.equipped[item.slot]) return false;

  const delta = precomputedDelta !== undefined ? precomputedDelta : getEquipPowerDelta(save, item);
  if (delta > 0) return false;
  if (cfg.salvageLowerPower && delta < 0) return true;
  if (cfg.keepSets && Boolean(item.setId)) return false;
  return cfg.maxRarity >= 0 && item.rarity <= cfg.maxRarity;
}

export interface AutoSalvagePreview {
  matchedIds: Set<string>;
  count: number;
  stones: number;
}

/** 纯函数预计算当前行囊符合自动炼化条件的装备与预计灵石（UI 预览与实际批量清理共用同一结果） */
export function previewAutoSalvage(save: SaveData): AutoSalvagePreview {
  const matchedIds = new Set<string>();
  const cfg = save.autoSalvage;
  if (!cfg || !cfg.enabled || save.bag.length === 0) {
    return { matchedIds, count: 0, stones: 0 };
  }
  const evalDelta = createPowerDeltaEvaluator(save);
  let count = 0;
  let stones = 0;
  for (const item of save.bag) {
    if (item.locked) continue;
    const delta = evalDelta(item);
    if (shouldAutoSalvageItem(save, item, delta)) {
      matchedIds.add(item.id);
      count += 1;
      stones = safeAdd(stones, getSalvageValue(item), SAFE_RESOURCE_CAP);
    }
  }
  return { matchedIds, count, stones };
}

export function addItemToBagOrSalvage(
  save: SaveData,
  item: EquipmentItem
): { salvaged: boolean; stones: number; evictedStones?: number } {
  if (shouldAutoSalvageItem(save, item)) {
    const stones = getSalvageValue(item);
    save.stones = safeAdd(save.stones, stones, SAFE_RESOURCE_CAP);
    save.totalSalvaged = (save.totalSalvaged ?? 0) + 1;
    return { salvaged: true, stones };
  }

  let evictedStones = 0;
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
      save.stones = safeAdd(save.stones, evictedStones, SAFE_RESOURCE_CAP);
      save.totalSalvaged = (save.totalSalvaged ?? 0) + 1;
    } else {
      const stones = getSalvageValue(item);
      save.stones = safeAdd(save.stones, stones, SAFE_RESOURCE_CAP);
      save.totalSalvaged = (save.totalSalvaged ?? 0) + 1;
      return { salvaged: true, stones };
    }
  }

  save.bag.unshift(item);
  return { salvaged: false, stones: 0, evictedStones };
}

function handleSingleEnemyKill(
  enemy: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  const qiDecay = runtime.activeChallenge ? 1.0 : getFloorQiDecay(save.playerLevel, save.floor);
  const qiGain = Math.max(1, Math.round(safeMul(enemy.qiReward, stats.qiGainMult * qiDecay, SAFE_RESOURCE_CAP)));
  const stoneGain = Math.max(1, Math.round(safeMul(enemy.stoneReward, stats.stoneGainMult, SAFE_RESOURCE_CAP)));
  const herbGain = enemy.isBoss
    ? Math.max(2, Math.round(safeMul(enemy.herbReward, 1 + stats.dropLuck * 0.12, SAFE_RESOURCE_CAP)))
    : Math.random() < 0.28
      ? Math.max(1, Math.round(safeMul(enemy.herbReward, 1 + stats.dropLuck * 0.12, SAFE_RESOURCE_CAP)))
      : 0;

  save.qi = safeAdd(save.qi, qiGain, SAFE_RESOURCE_CAP);
  save.stones = safeAdd(save.stones, stoneGain, SAFE_RESOURCE_CAP);
  save.herbs = safeAdd(save.herbs, herbGain, SAFE_RESOURCE_CAP);
  save.totalKills += 1;
  const prevBestiaryKills = save.bestiary[enemy.bestiaryId] ?? 0;
  const nextBestiaryKills = prevBestiaryKills + (enemy.isMutant ? 3 : 1);
  save.bestiary[enemy.bestiaryId] = nextBestiaryKills;
  const isExclusiveBestiary =
    enemy.towerStage !== undefined ||
    enemy.challengeMode === 'sword' ||
    enemy.challengeMode === 'hunt';
  if (
    getBestiaryStar(nextBestiaryKills, isExclusiveBestiary) >
    getBestiaryStar(prevBestiaryKills, isExclusiveBestiary)
  ) {
    cb.onStatsDirty?.();
  }

  cb.onVisual({
    type: 'enemy_death',
    targetSlot: enemy.slotIndex,
    label: herbGain > 0 ? `+${formatNum(qiGain)}修为 +${formatNum(herbGain)}灵草` : `+${formatNum(qiGain)}修为`,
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
      const res = addItemToBagOrSalvage(save, item);
      cb.onVisual({
        type: 'loot_drop',
        targetSlot: enemy.slotIndex,
        rarity: item.rarity,
        label: item.name,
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
        const extraRes = addItemToBagOrSalvage(save, extraItem);
        if (herbGain > 0) save.herbs = safeAdd(save.herbs, herbGain, SAFE_RESOURCE_CAP);
        cb.onVisual({
          type: 'loot_drop',
          targetSlot: enemy.slotIndex,
          rarity: extraItem.rarity,
          label: `天机双宝·${extraItem.name}`,
        });
        cb.onItemDrop(extraItem, extraRes.salvaged, extraRes.stones);
        cb.onLog(
          `触发【天机双宝】！额外获得 ${RARITIES[extraItem.rarity].name}【${extraItem.name}】${herbGain > 0 ? ` +${formatNum(herbGain)}灵草` : ''}`,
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
  }
}

/** 评估玩家在第 floor 层挂机 1v3 妖兽波次的胜率充裕度（复用统一期望 DPS 与同量纲护体模型，>= 1.25 表示可稳健通关） */
function estimateFloorReadiness(floor: number, save: SaveData, stats: ComputedStats): number {
  const f = Math.max(1, floor);
  const hpRamp = getEarlyHpRamp(f);
  const defRamp = getEarlyDefRamp(f);
  const hpGap = getEnemyHpGapMult(f);
  const scale = levelScale(f);
  const pMult = enemyPowerMult(f);

  const mobHp = safeMul(2800 * hpRamp * hpGap, safeMul(scale, pMult, SAFE_STAT_CAP), SAFE_STAT_CAP);
  const mobAtk = safeMul(92 * hpRamp, safeMul(scale, pMult, SAFE_STAT_CAP), SAFE_STAT_CAP);
  const mobDef = safeMul(80 * defRamp, safeMul(scale, pMult, SAFE_STAT_CAP), SAFE_STAT_CAP);

  const estDps = estimatePlayerDpsForFloor(save, stats, f, mobDef, mobHp, false);
  const eMit = calcArmorMitigation(stats.def, getPlayerDefReferenceK(f), 0.08, true);
  const singleMobHit = Math.max(1, safeMul(mobAtk, eMit * (1 - stats.dmgReduce), SAFE_STAT_CAP));
  const incomingDps = (singleMobHit / 2.05) * 3 * (1 - stats.dodgeChance);

  const waveHp = safeMul(mobHp, 3.1, SAFE_STAT_CAP);
  const clearTime = waveHp / Math.max(1, estDps);
  const offenseRatio = 10 / Math.max(0.1, clearTime);

  const shieldBonus = stats.overhealShieldRatio > 0 || stats.mainRoot === 'fire' || stats.setShieldOnHitPct > 0 ? 1.25 : 1;
  const sustainPerSec = estDps * stats.lifesteal + stats.maxHp * 0.025 * shieldBonus;
  const netLossPerSec = Math.max(0, incomingDps - sustainPerSec);
  const defenseRatio =
    netLossPerSec <= 0
      ? 3.0
      : (stats.maxHp * 0.72 * shieldBonus) / Math.max(1, netLossPerSec * Math.min(clearTime, 12));

  return Math.min(offenseRatio, defenseRatio);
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

/** 轮回疾行单次跃层理论上限（历史最高层 × 10%，最低 5 层，取最近整十/整百/整千） */
export function getAscensionLeapCap(bestFloor: number): number {
  const best = Math.max(0, Math.floor(bestFloor));
  if (best < 5) return 1;
  return Math.max(1, Math.min(best - 1, Math.max(5, roundToNiceStep(best * ASCENSION_LEAP_PCT))));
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
  const dynamicCap = getAscensionLeapCap(best);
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
  const maxOverkillStep =
    floor < 100
      ? Math.max(3, Math.floor(floor * 0.05) + 4)
      : Math.min(2000, Math.max(10, Math.floor(floor * 0.05) + 4));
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
      const res = addItemToBagOrSalvage(save, item);
      cb.onVisual({
        type: 'loot_drop',
        targetSlot: 0,
        rarity: item.rarity,
        label: item.name,
      });
      cb.onItemDrop(item, res.salvaged, res.stones);

      // 天机星域【天机双宝】：镇妖塔清场同样有概率触发双宝
      if (stats.bossDoubleLootChance > 0 && Math.random() < stats.bossDoubleLootChance) {
        const extraItem = generateEquipment(save, dropFloor, stats.dropLuck + 0.45, {
          minRarity: cfg.minDropRarity,
          isBossOrForge: true,
        });
        const extraRes = addItemToBagOrSalvage(save, extraItem);
        const bonusHerbs = Math.min(
          SAFE_RESOURCE_CAP,
          Math.max(6, Math.round(safeMul(getFieldMobHerb(cfg.powerScaleFloor), 8, SAFE_RESOURCE_CAP)))
        );
        save.herbs = safeAdd(save.herbs, bonusHerbs, SAFE_RESOURCE_CAP);
        cb.onVisual({
          type: 'loot_drop',
          targetSlot: 0,
          rarity: extraItem.rarity,
          label: `天机双宝·${extraItem.name}`,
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
        runtime.playerShield = 0;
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
        runtime.playerShield = 0;
        runtime.bossTimer = TOWER_TIME_LIMIT;
        cb.onLog(`连刷【${cfg.title}】第 ${ch.repeatCount} 轮完成！（1s 后 Boss 复活）`, 'boss');
        return;
      }
      runtime.activeTowerStage = null;
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.5));
      runtime.enemies = spawnWave(save.floor, startBoss);
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
    if (ch.mode === 'herb') {
      const cfg = getHerbTrialConfig(ch.stage);
      if (ch.wave < ch.totalWaves) {
        ch.wave += 1;
        runtime.enemies = spawnHerbTrialWave(ch.stage, ch.wave);
        cb.onLog(`【${cfg.title}】第 ${ch.wave}/${ch.totalWaves} 波妖潮来袭！`, 'boss');
        return;
      }
      const isFirst = ch.stage > (save.herbCleared ?? 0);
      const herbGain = isFirst ? cfg.herbReward : cfg.repeatHerbReward;
      save.herbs = safeAdd(save.herbs, herbGain, SAFE_RESOURCE_CAP);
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
        runtime.playerShield = 0;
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
        runtime.playerShield = 0;
        runtime.bossTimer = 75;
        cb.onLog(`连推灵药秘境：1s 后自动进入【${nextCfg.title}】`, 'realm');
        return;
      }
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = stats.maxHp;
      runtime.enemies = spawnWave(save.floor, startBoss);
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
    if (ch.mode === 'sword') {
      const cfg = getSwordTrialConfig(ch.stage);
      const isFirst = ch.stage > (save.swordCleared ?? 0);
      const isEndless = ch.stage > SWORD_TRIALS.length;
      const bonusStones = isEndless
        ? Math.min(
            SAFE_RESOURCE_CAP,
            Math.round(
              safeMul(
                safeMul(getTrialStoneReward('sword', ch.stage), 1.5, SAFE_RESOURCE_CAP),
                stats.stoneGainMult,
                SAFE_RESOURCE_CAP
              )
            )
          )
        : 0;
      const bonusQi = isEndless
        ? Math.min(
            SAFE_RESOURCE_CAP,
            Math.round(
              safeMul(
                safeMul(getTrialQiReward('sword', ch.stage), 1.5, SAFE_RESOURCE_CAP),
                stats.qiGainMult,
                SAFE_RESOURCE_CAP
              )
            )
          )
        : 0;
      if (isEndless) {
        save.stones = safeAdd(save.stones, bonusStones, SAFE_RESOURCE_CAP);
        save.qi = safeAdd(save.qi, bonusQi, SAFE_RESOURCE_CAP);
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
        runtime.playerShield = 0;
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
        runtime.playerShield = 0;
        const nextCfg = getSwordTrialConfig(ch.stage);
        runtime.bossTimer = nextCfg.timeLimitSec;
        cb.onLog(`连推古剑试炼：1s 后自动迎战【${nextCfg.title} · ${nextCfg.name}】`, 'realm');
        return;
      }
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = stats.maxHp;
      runtime.enemies = spawnWave(save.floor, startBoss);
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
      const res = addItemToBagOrSalvage(save, item);
      cb.onVisual({
        type: 'loot_drop',
        targetSlot: 0,
        rarity: item.rarity,
        label: item.name,
      });
      cb.onItemDrop(item, res.salvaged, res.stones);

      const isEndless = ch.stage > HUNT_TRIALS.length;
      const bonusStones = isEndless
        ? Math.min(
            SAFE_RESOURCE_CAP,
            Math.round(
              safeMul(
                safeMul(getTrialStoneReward('hunt', ch.stage), 1.4, SAFE_RESOURCE_CAP),
                stats.stoneGainMult,
                SAFE_RESOURCE_CAP
              )
            )
          )
        : 0;
      const bonusHerbs = isEndless
        ? Math.min(
            SAFE_RESOURCE_CAP,
            Math.max(
              8,
              Math.round(
                safeMul(
                  safeMul(getFieldMobHerb(cfg.powerScaleFloor), 18, SAFE_RESOURCE_CAP),
                  1 + stats.dropLuck * 0.12,
                  SAFE_RESOURCE_CAP
                )
              )
            )
          )
        : 0;
      if (isEndless) {
        save.stones = safeAdd(save.stones, bonusStones, SAFE_RESOURCE_CAP);
        save.herbs = safeAdd(save.herbs, bonusHerbs, SAFE_RESOURCE_CAP);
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
        runtime.playerShield = 0;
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
        runtime.playerShield = 0;
        runtime.bossTimer = 60;
        const nextCfg = getHuntTrialConfig(ch.stage);
        cb.onLog(`连推洪荒猎场：1s 后自动迎战【${nextCfg.title} · ${nextCfg.name}】`, 'realm');
        return;
      }
      runtime.activeChallenge = null;
      const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
      save.wave = startBoss ? 5 : 1;
      runtime.playerHp = stats.maxHp;
      runtime.enemies = spawnWave(save.floor, startBoss);
      runtime.bossTimer = BOSS_TIME_LIMIT;
      return;
    }
  }

  if (runtime.activeTowerStage !== null) {
    runtime.activeTowerStage = null;
    const startBoss = shouldStartFloorAtBoss(save, stats, save.floor);
    save.wave = startBoss ? 5 : 1;
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.5));
    runtime.enemies = spawnWave(save.floor, startBoss);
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
        const skipQi = Math.max(
          1,
          Math.round(
            safeMul(
              safeMul(36, econScale, SAFE_RESOURCE_CAP),
              safeMul(skipBonusMult, stats.qiGainMult * qiDecay, SAFE_RESOURCE_CAP),
              SAFE_RESOURCE_CAP
            )
          )
        );
        const skipStones = Math.max(
          1,
          Math.round(
            safeMul(
              safeMul(30, econScale, SAFE_RESOURCE_CAP),
              safeMul(skipBonusMult, stats.stoneGainMult, SAFE_RESOURCE_CAP),
              SAFE_RESOURCE_CAP
            )
          )
        );
        const skipHerbs = Math.max(
          1,
          Math.round(
            safeMul(
              safeMul(getFieldMobHerb(midFloor), 6, SAFE_RESOURCE_CAP),
              safeMul(skipBonusMult, 1 + stats.dropLuck * 0.12, SAFE_RESOURCE_CAP),
              SAFE_RESOURCE_CAP
            )
          )
        );
        save.qi = safeAdd(save.qi, skipQi, SAFE_RESOURCE_CAP);
        save.stones = safeAdd(save.stones, skipStones, SAFE_RESOURCE_CAP);
        save.herbs = safeAdd(save.herbs, skipHerbs, SAFE_RESOURCE_CAP);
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
      save.floor = nextFloor;
      save.maxFloor = Math.max(save.maxFloor, nextFloor);
      cb.onStatsDirty?.();
      const best = Math.max(0, Math.floor(save.ascensionBestFloor ?? 0));
      const fastClimb = isAscensionFastClimbFloor(save, stats, nextFloor);
      const belowBest = best > 0 && nextFloor < best;
      const skipToBoss = shouldStartFloorAtBoss(save, stats, nextFloor);
      save.wave = skipToBoss ? 5 : 1;
      runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.4));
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
    runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.4));
    runtime.enemies = [];
    runtime.floorTransitionTimer = FLOOR_ADVANCE_DELAY;
    runtime.floorTransitionMode = 'repeat';
    runtime.lastLeapDelta = undefined;
    runtime.bossTimer = BOSS_TIME_LIMIT;
    return;
  }

  // 普通波次 1→2→3→4→5（妖王）：无论自动冲层还是稳健挂机皆完整产出本层妖王，并保留 0.18s 波次衔接节拍；
  // 兵解飞升后处于「轮回疾行」区间或战力大幅碾压（readiness >= 1.75）时，清完当前波直接切入妖王战
  runtime.playerHp = Math.min(stats.maxHp, runtime.playerHp + Math.round(stats.maxHp * 0.12));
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
    safeMul(stats.atk, waveMult, SAFE_STAT_CAP),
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
    { allowProcs: false }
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
  const heal = Math.max(1, Math.round(stats.maxHp * healPct));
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
  if (stats.mainRoot !== 'earth' || enemy.hp <= 0 || runtime.playerHp <= 0) return;
  const { primaryVal: atkMult, secondaryVal: hpRatio } = ELEMENT_SYNERGY_MAP.earth.getParams(stats.rootSynergyLv);
  const hpExtra = Math.min(
    safeMul(stats.atk, 6, SAFE_STAT_CAP),
    safeMul(stats.maxHp, hpRatio, SAFE_STAT_CAP)
  );
  const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
  const hit = calculateDamage(
    safeAdd(safeMul(stats.atk, atkMult, SAFE_STAT_CAP), hpExtra, SAFE_STAT_CAP),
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
    { allowProcs: false, procScale: 0.35 }
  );
}

function executeActivePetsAttack(
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks,
  dmgScale = 1,
  tagPrefix?: string
): boolean {
  const activePetList =
    save.activePets && save.activePets.length > 0
      ? save.activePets.filter((id) => (save.pets[id] ?? 0) > 0)
      : save.activePet && (save.pets[save.activePet] ?? 0) > 0
        ? [save.activePet]
        : [];
  if (activePetList.length === 0) return false;
  if (getAliveEnemies(runtime.enemies).length === 0) return false;

  // 五行相生·水生木：消耗灵泉加持，大幅强化本次全灵兽攻击
  let springBoost = 1;
  let effectivePrefix = tagPrefix;
  if (stats.mainRoot === 'water' && runtime.waterSpringBuff) {
    const { secondaryVal: petAmp } = ELEMENT_SYNERGY_MAP.water.getParams(stats.rootSynergyLv);
    springBoost = 1 + petAmp;
    runtime.waterSpringBuff = false;
    effectivePrefix = effectivePrefix ? `${effectivePrefix}·灵泉` : '灵泉';
  }

  const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));
  for (const pid of activePetList) {
    const aliveNow = getAliveEnemies(runtime.enemies);
    if (aliveNow.length === 0) break;
    const petMeta = PETS[pid];
    const petLv = save.pets[pid];
    const chosen = aliveNow.slice(0, petMeta.aoeTargets);
    if (pid === 'turtle') {
      const heal = Math.round(stats.maxHp * 0.05 * dmgScale);
      applyPlayerHeal(runtime, stats, heal);
    }
    const startGen = runtime.waveGeneration ?? 0;
    chosen.forEach((t, idx) => {
      if ((runtime.waveGeneration ?? 0) !== startGen || t.hp <= 0) return;
      const vuln = t.debuffVulnTimer > 0 ? 0.3 : 0;
      const petMult = safeMul(
        safeMul(petMeta.attackMult(softActionScale(petLv)), stats.petPowerMult, SAFE_STAT_CAP),
        dmgScale * springBoost,
        SAFE_STAT_CAP
      );
      const petRaw = safeMul(stats.atk, petMult, SAFE_STAT_CAP);
      const petHit = calculateDamage(
        petRaw,
        t.def,
        save.playerLevel,
        stats.critChance * 0.85,
        stats.critMult,
        vuln,
        stats.penetration,
        playerArmorK
      );
      // 五行相生·木生火：灵兽击中为敌人挂 6s「灼魂木印」
      if (stats.mainRoot === 'wood' && t.hp > 0) {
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
      });
    });
  }

  // 御兽星域【兽灵减冷】：常规灵兽出手缩减全部正在冷却的主动神通时间
  if (dmgScale >= 1 && stats.petCdHaste > 0) {
    for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
      if (runtime.skillCooldowns[key] > 0) {
        runtime.skillCooldowns[key] = Math.max(0, Number((runtime.skillCooldowns[key] - stats.petCdHaste).toFixed(2)));
      }
    }
  }
  return true;
}

function hitEnemy(
  target: EnemyState,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  damage: number,
  isCrit: boolean,
  visualType: VisualEvent['type'],
  label: string | undefined,
  color: string | undefined,
  cb: TickCallbacks,
  options?: { allowProcs?: boolean; isSwordHit?: boolean; isPetHit?: boolean; procScale?: number }
): void {
  if (target.hp <= 0) return;
  const startGen = runtime.waveGeneration ?? 0;
  const procScale = options?.procScale ?? 1;
  let finalDamage = safeNum(damage, 1, SAFE_STAT_CAP);
  let displayLabel = label;
  let displayColor = color;

  // 炼体星域【金身镇威】+ 五行相生·火生土【熔岩铸甲】：持有护盾时全伤害增幅
  if (runtime.playerShield > 0) {
    let shieldAmp = stats.shieldDmgBonus;
    if (stats.mainRoot === 'fire') {
      shieldAmp += ELEMENT_SYNERGY_MAP.fire.getParams(stats.rootSynergyLv).secondaryVal;
    }
    if (shieldAmp > 0) {
      finalDamage = Math.round(safeMul(finalDamage, 1 + shieldAmp, SAFE_STAT_CAP));
    }
  }
  // 剑道星域【首领特攻】：对妖王/历练首领专属增伤
  if (target.isBoss && stats.bossDmgBonus > 0) {
    finalDamage = Math.round(safeMul(finalDamage, 1 + stats.bossDmgBonus, SAFE_STAT_CAP));
  }
  // 剑道星域【剑意叠层】：每层增伤，普攻/连击/剑影叠满 10 层触发「剑意爆发」
  if (stats.swordIntentPerStack > 0) {
    let stacks = runtime.swordIntentStacks ?? 0;
    if (stacks > 0) {
      finalDamage = Math.round(safeMul(finalDamage, 1 + stacks * stats.swordIntentPerStack, SAFE_STAT_CAP));
    }
    if (options?.isSwordHit) {
      stacks += 1;
      if (stacks >= 10) {
        runtime.swordIntentStacks = 0;
        finalDamage = Math.round(safeMul(finalDamage, 1.9, SAFE_STAT_CAP));
        displayLabel = `剑意爆发 ${formatNum(finalDamage)}`;
        displayColor = '#58f7d2';
      } else {
        runtime.swordIntentStacks = stacks;
      }
    }
  }

  // 斩神百分比真伤（按主攻击/子段触发系数 procScale 缩放，避免高频子段无限白嫖满额上限）
  if (stats.pctHpDmg > 0) {
    const bossFactor = target.isBoss ? 0.28 : 0.75;
    const pctCap = Math.round(safeMul(stats.atk, (target.isBoss ? 2.5 : 3.5) * procScale, SAFE_STAT_CAP));
    const pctBonus = Math.min(
      pctCap,
      Math.round(safeMul(target.maxHp, stats.pctHpDmg * bossFactor * procScale, SAFE_STAT_CAP))
    );
    if (pctBonus > 0) {
      finalDamage = safeAdd(finalDamage, pctBonus, SAFE_STAT_CAP);
    }
  }

  target.hp = Math.max(0, target.hp - finalDamage);
  runtime.dpsWindowDamage = safeAdd(runtime.dpsWindowDamage, finalDamage, SAFE_STAT_CAP);

  // 剑道星域【妖王斩杀】：每只妖王血量首次跌破斩杀线时触发一次强力斩杀爆发（防高频子段连爆）
  if (
    target.isBoss &&
    !target.executedOnce &&
    target.hp > 0 &&
    stats.bossExecutePct > 0 &&
    target.hp / Math.max(1, target.maxHp) <= stats.bossExecutePct
  ) {
    target.executedOnce = true;
    const execDmg = Math.min(Math.round(safeMul(stats.atk, 10, SAFE_STAT_CAP)), target.hp);
    if (execDmg > 0) {
      target.hp = Math.max(0, target.hp - execDmg);
      runtime.dpsWindowDamage = safeAdd(runtime.dpsWindowDamage, execDmg, SAFE_STAT_CAP);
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

  if (stats.lifesteal > 0) {
    const heal = Math.max(1, Math.round(safeMul(finalDamage, stats.lifesteal, SAFE_STAT_CAP)));
    applyPlayerHeal(runtime, stats, heal);
  }

  cb.onVisual({
    type: visualType,
    targetSlot: target.slotIndex,
    value: finalDamage,
    isCrit,
    label: displayLabel,
    color: displayColor,
  });

  // 五行相生·火生土【熔岩铸甲】：打出会心凝聚熔岩护盾（内置 0.6s 冷却）
  if (
    isCrit &&
    options?.allowProcs !== false &&
    stats.mainRoot === 'fire' &&
    (runtime.fireShieldCd ?? 0) <= 0
  ) {
    const { primaryVal: shieldPct } = ELEMENT_SYNERGY_MAP.fire.getParams(stats.rootSynergyLv);
    const addShield = Math.max(1, Math.round(stats.maxHp * shieldPct));
    applyPlayerShield(runtime, stats, addShield);
    runtime.fireShieldCd = 0.6;
    cb.onVisual({ type: 'player_recover', label: `火生土 +${formatNum(addShield)}盾`, color: '#f5b85d' });
  }

  // 五行相生·木生火无宠兜底：尚未出战任何灵兽时，人物剑击有 25% 概率自行挂「灼魂印」
  const hadWoodMark = (target.woodMarkTimer ?? 0) > 0;
  if (
    !hadWoodMark &&
    target.hp > 0 &&
    options?.isSwordHit &&
    stats.mainRoot === 'wood' &&
    (save.activePets?.length ?? 0) === 0 &&
    Math.random() < 0.25
  ) {
    target.woodMarkTimer = 6.0;
  }

  if (target.hp <= 0) {
    handleSingleEnemyKill(target, save, runtime, stats, cb);
  }

  // 波次或试炼已切换：立即中止本帧剩余追击，杜绝跨波次穿伤！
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
        if ((runtime.waveGeneration ?? 0) !== startGen || e.hp <= 0) return;
        const fHit = calculateDamage(
          safeMul(stats.atk, burstMult, SAFE_STAT_CAP),
          e.def,
          save.playerLevel,
          stats.critChance,
          stats.critMult,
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
          { allowProcs: false, procScale: 0.35 }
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
      cb.onVisual({ type: 'skill_thunder', targetSlots: arcTargets.map((e) => e.slotIndex) });
      arcTargets.forEach((e, idx) => {
        if ((runtime.waveGeneration ?? 0) !== startGen || e.hp <= 0) return;
        const arcHit = calculateDamage(
          safeMul(stats.atk, 0.95 + (stats.skillPowerMult - 1) * 0.6, SAFE_STAT_CAP),
          e.def,
          save.playerLevel,
          stats.critChance * 0.5,
          stats.critMult,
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
          { allowProcs: false, procScale: 0.35 }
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
      const echoScale = safeMul(
        1.35 + softActionScale(save.skills[skillId] ?? 1) * 0.14,
        stats.skillPowerMult * 0.65,
        SAFE_STAT_CAP
      );
      cb.onVisual({ type: 'skill_star', targetSlots: echoTargets.map((e) => e.slotIndex) });
      echoTargets.forEach((enemy, idx) => {
        if ((runtime.waveGeneration ?? 0) !== startGen || enemy.hp <= 0) return;
        const hit = calculateDamage(
          safeMul(stats.atk, echoScale, SAFE_STAT_CAP),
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
          { allowProcs: false, procScale: 0.35 }
        );
      });
    }
  }

  if ((runtime.waveGeneration ?? 0) !== startGen) {
    return true;
  }

  // 御兽星域【人兽合击】：释放主动神通概率触发出战灵兽协同追加扑击
  if (stats.skillPetFollowupChance > 0 && Math.random() < stats.skillPetFollowupChance) {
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
  if (!save.equippedSkills.includes(skillId)) return false;
  const level = softActionScale(rawLevel);
  if (runtime.skillCooldowns[skillId] > 0) return false;

  const alive = getAliveEnemies(runtime.enemies);
  if (alive.length === 0) return false;

  const baseCd = def.cooldown * (1 - stats.cdReduce);
  const refunded = stats.skillCdRefundChance > 0 && Math.random() < stats.skillCdRefundChance;
  runtime.skillCooldowns[skillId] = Number((refunded ? baseCd * 0.55 : baseCd).toFixed(2));
  const castGen = runtime.waveGeneration ?? 0;
  const playerArmorK = getArmorKMult(getActiveCombatFloor(save, runtime));

  if (skillId === 'sword_slash') {
    const mult = safeMul(1.65 + level * 0.18, stats.skillPowerMult, SAFE_STAT_CAP);
    const targets = alive.slice(0, 3);
    cb.onVisual({ type: 'skill_sword', targetSlots: targets.map((e) => e.slotIndex) });
    targets.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const ratio = idx === 0 ? 1.0 : 0.55;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, safeMul(mult, ratio, SAFE_STAT_CAP), SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.12),
        stats.critMult,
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
        idx === 0 ? `青莲剑诀 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#6df2cb',
        cb
      );
    });
    return true;
  }

  if (skillId === 'sky_thunder') {
    const mult = safeMul(1.8 + level * 0.22, stats.skillPowerMult, SAFE_STAT_CAP);
    const targets = alive.slice(0, 3);
    cb.onVisual({ type: 'skill_thunder', targetSlots: targets.map((e) => e.slotIndex) });
    targets.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      enemy.debuffVulnTimer = 5.0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
        0.3,
        Math.min(0.92, stats.penetration + 0.25),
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
        idx === 0 ? `九霄引雷 ${formatNum(hit.damage)}` : `雷链 ${formatNum(hit.damage)}`,
        '#8fd0ff',
        cb
      );
    });
    return true;
  }

  if (skillId === 'lotus_guard') {
    const healAmt = Math.round(stats.maxHp * (0.15 + level * 0.014));
    const shieldAmt = Math.round(stats.maxHp * (0.18 + level * 0.016));
    applyPlayerHeal(runtime, stats, healAmt);
    applyPlayerShield(runtime, stats, shieldAmt);
    cb.onVisual({ type: 'skill_lotus', value: healAmt, label: `回血+${formatNum(healAmt)}` });
    return true;
  }

  if (skillId === 'flame_ring') {
    const mult = safeMul(1.45 + level * 0.18, stats.skillPowerMult, SAFE_STAT_CAP);
    cb.onVisual({ type: 'skill_flame', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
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
        idx === 0 ? `红莲业火 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#ff8552',
        cb
      );
    });
    return true;
  }

  if (skillId === 'myriad_swords') {
    const mult = safeMul(2.35 + level * 0.28, stats.skillPowerMult, SAFE_STAT_CAP);
    cb.onVisual({ type: 'skill_myriad', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.1),
        stats.critMult,
        vuln,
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
        idx === 0 ? `万剑归宗 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#ffd26b',
        cb
      );
    });
    return true;
  }

  if (skillId === 'blood_blade') {
    const target = alive[0];
    const mult = safeMul(3.1 + level * 0.36, stats.skillPowerMult, SAFE_STAT_CAP);
    const vuln = target.debuffVulnTimer > 0 ? 0.3 : 0;
    const hit = calculateDamage(
      safeMul(stats.atk, mult, SAFE_STAT_CAP),
      target.def,
      save.playerLevel,
      Math.min(0.95, stats.critChance + 0.08),
      stats.critMult,
      vuln,
      stats.penetration,
      playerArmorK
    );
    const vampHeal = Math.max(1, Math.round(hit.damage * 0.45));
    applyPlayerHeal(runtime, stats, vampHeal);
    cb.onVisual({
      type: 'skill_blood',
      targetSlot: target.slotIndex,
      value: vampHeal,
      label: `嗜血 ${formatNum(hit.damage)}`,
    });
    hitEnemy(target, save, runtime, stats, hit.damage, hit.isCrit, 'damage_pop', undefined, '#ff7a8a', cb);
    return true;
  }

  if (skillId === 'frost_bind') {
    const mult = safeMul(1.7 + level * 0.22, stats.skillPowerMult, SAFE_STAT_CAP);
    cb.onVisual({ type: 'skill_frost', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      enemy.freezeTimer = 1.8;
      enemy.atkTimer += 1.8;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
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
        idx === 0 ? `玄冰镇狱 ${formatNum(hit.damage)}` : `冰封 ${formatNum(hit.damage)}`,
        '#78dcff',
        cb
      );
    });
    return true;
  }

  if (skillId === 'star_fall') {
    const mult = safeMul(3.2 + level * 0.38, stats.skillPowerMult, SAFE_STAT_CAP);
    cb.onVisual({ type: 'skill_star', targetSlots: alive.map((e) => e.slotIndex) });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.1),
        stats.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.5),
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
        idx === 0 ? `太虚星陨 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#d1adff',
        cb
      );
    });
    return true;
  }

  if (skillId === 'void_cleave') {
    const target = alive[0];
    const mult = safeMul(5.8 + level * 0.48, stats.skillPowerMult, SAFE_STAT_CAP);
    const vuln = target.debuffVulnTimer > 0 ? 0.3 : 0;
    const hit = calculateDamage(
      safeMul(stats.atk, mult, SAFE_STAT_CAP),
      target.def,
      save.playerLevel,
      Math.min(0.98, stats.critChance + 0.18),
      stats.critMult,
      vuln,
      Math.min(0.92, stats.penetration + 0.35),
      playerArmorK
    );
    cb.onVisual({ type: 'skill_sword', targetSlots: [target.slotIndex] });
    cb.onVisual({
      type: 'skill_blood',
      targetSlot: target.slotIndex,
      label: `裂空斩仙 ${formatNum(hit.damage)}`,
    });
    hitEnemy(target, save, runtime, stats, hit.damage, hit.isCrit, 'damage_pop', undefined, '#74fff0', cb);
    return true;
  }

  if (skillId === 'nether_flames') {
    const mult = safeMul(4.0 + level * 0.38, stats.skillPowerMult, SAFE_STAT_CAP);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_flame', targetSlots: slots });
    cb.onVisual({ type: 'skill_thunder', targetSlots: slots.slice(0, 3) });
    let totalDmg = 0;
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      enemy.debuffVulnTimer = Math.max(enemy.debuffVulnTimer, 6.0);
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
        0.3,
        stats.penetration,
        playerArmorK
      );
      totalDmg = safeAdd(totalDmg, hit.damage, SAFE_STAT_CAP);
      hitEnemy(
        enemy,
        save,
        runtime,
        stats,
        hit.damage,
        hit.isCrit,
        'damage_pop',
        idx === 0 ? `九幽冥火 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#ff6e8a',
        cb
      );
    });
    if (totalDmg > 0) {
      applyPlayerHeal(runtime, stats, Math.round(totalDmg * 0.2));
    }
    return true;
  }

  if (skillId === 'dao_aegis') {
    const healAmt = Math.round(stats.maxHp * 0.25);
    const shieldAmt = Math.round(stats.maxHp * 0.32);
    applyPlayerHeal(runtime, stats, healAmt);
    applyPlayerShield(runtime, stats, shieldAmt);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_lotus', value: healAmt, label: `护道+${formatNum(healAmt)}` });
    cb.onVisual({ type: 'skill_myriad', targetSlots: slots });
    const mult = safeMul(3.6 + level * 0.34, stats.skillPowerMult, SAFE_STAT_CAP);
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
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
        cb
      );
    });
    return true;
  }

  if (skillId === 'heaven_tribulation') {
    const mult = safeMul(5.5 + level * 0.46, stats.skillPowerMult, SAFE_STAT_CAP);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_thunder', targetSlots: slots });
    cb.onVisual({ type: 'skill_frost', targetSlots: slots });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      enemy.freezeTimer = Math.max(enemy.freezeTimer, 1.2);
      enemy.atkTimer += 1.2;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        Math.min(0.95, stats.critChance + 0.1),
        stats.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.6),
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
        idx === 0 ? `紫霄神雷 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#c49eff',
        cb
      );
    });
    return true;
  }

  if (skillId === 'beast_roar') {
    const mult = safeMul(
      safeMul(4.8 + level * 0.44, stats.skillPowerMult, SAFE_STAT_CAP),
      Math.min(4.5, stats.petPowerMult),
      SAFE_STAT_CAP
    );
    const slots = alive.map((e) => e.slotIndex);
    runtime.petAtkTimer = 0; // 立即重置灵兽攻冷，触发连携爆发
    cb.onVisual({ type: 'skill_myriad', targetSlots: slots });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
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
        'pet_attack',
        idx === 0 ? `万兽天啸 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#ffe072',
        cb
      );
    });
    return true;
  }

  if (skillId === 'primordial_slash') {
    const mult = safeMul(7.8 + level * 0.65, stats.skillPowerMult, SAFE_STAT_CAP);
    const slots = alive.map((e) => e.slotIndex);
    cb.onVisual({ type: 'skill_star', targetSlots: slots });
    cb.onVisual({ type: 'skill_myriad', targetSlots: slots });
    alive.forEach((enemy, idx) => {
      if ((runtime.waveGeneration ?? 0) !== castGen || enemy.hp <= 0) return;
      const vuln = enemy.debuffVulnTimer > 0 ? 0.3 : 0;
      const hit = calculateDamage(
        safeMul(stats.atk, mult, SAFE_STAT_CAP),
        enemy.def,
        save.playerLevel,
        Math.min(0.98, stats.critChance + 0.25),
        stats.critMult,
        vuln,
        Math.min(0.92, stats.penetration + 0.75),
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
        idx === 0 ? `鸿蒙开天 ${formatNum(hit.damage)}` : formatNum(hit.damage),
        '#94fff6',
        cb
      );
    });
    return true;
  }

  return false;
}

export function stepCombat(
  dt: number,
  save: SaveData,
  runtime: RuntimeState,
  stats: ComputedStats,
  cb: TickCallbacks
): void {
  if (runtime.recoveringTimer > 0) {
    runtime.recoveringTimer = Math.max(0, runtime.recoveringTimer - dt);
    if (runtime.recoveringTimer <= 0) {
      runtime.playerHp = stats.maxHp;
      runtime.playerShield = 0;
      const isBoss = save.wave === 5;
      runtime.enemies = spawnWave(save.floor, isBoss);
      runtime.bossTimer = BOSS_TIME_LIMIT;
      cb.onVisual({ type: 'player_recover', label: '调息圆满' });
    }
    return;
  }

  for (const key of Object.keys(runtime.skillCooldowns) as SkillId[]) {
    if (runtime.skillCooldowns[key] > 0) {
      runtime.skillCooldowns[key] = Math.max(0, runtime.skillCooldowns[key] - dt);
    }
  }

  // 历练副本自动重刷循环：击败副本 Boss 后进入 1s 复活等待，到点自动开启下一轮
  if (runtime.activeChallenge && (runtime.activeChallenge.respawnTimer ?? 0) > 0) {
    const ch = runtime.activeChallenge;
    ch.respawnTimer = Math.max(0, (ch.respawnTimer ?? 0) - dt);
    if (ch.respawnTimer <= 1e-4) {
      ch.respawnTimer = 0;
      runtime.playerHp = stats.maxHp;
      runtime.playerShield = 0;
      if (ch.mode === 'tower') {
        runtime.enemies = spawnTowerWave(ch.stage);
        runtime.bossTimer = TOWER_TIME_LIMIT;
      } else if (ch.mode === 'herb') {
        runtime.enemies = spawnHerbTrialWave(ch.stage, ch.wave);
        runtime.bossTimer = 75;
      } else if (ch.mode === 'sword') {
        const sCfg = getSwordTrialConfig(ch.stage);
        runtime.enemies = spawnSwordTrialWave(ch.stage);
        runtime.bossTimer = sCfg.timeLimitSec;
      } else {
        runtime.enemies = spawnHuntTrialWave(ch.stage);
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
      runtime.enemies = spawnWave(save.floor, isBoss);
      runtime.bossTimer = BOSS_TIME_LIMIT;
      if (isBoss && runtime.enemies[0]) {
        cb.onLog(`第 ${save.floor} 层妖王【${runtime.enemies[0].name}】现身`, 'boss');
      }
    }
    return;
  }

  const aliveList = getAliveEnemies(runtime.enemies);
  if (aliveList.length === 0) {
    runtime.enemies = spawnWave(save.floor, save.wave === 5);
    return;
  }

  if ((runtime.fireShieldCd ?? 0) > 0) {
    runtime.fireShieldCd = Math.max(0, (runtime.fireShieldCd ?? 0) - dt);
  }

  for (const e of aliveList) {
    if (e.debuffVulnTimer > 0) e.debuffVulnTimer = Math.max(0, e.debuffVulnTimer - dt);
    if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
    if ((e.woodMarkTimer ?? 0) > 0) e.woodMarkTimer = Math.max(0, (e.woodMarkTimer ?? 0) - dt);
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
        runtime.playerShield = 0;
        runtime.enemies = spawnWave(save.floor, false);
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
      runtime.playerShield = 0;
      runtime.bossTimer = BOSS_TIME_LIMIT;
      runtime.enemies = spawnWave(save.floor, save.wave === 5);
      return;
    }
  }

  const tickGen = runtime.waveGeneration ?? 0;

  // 自动释放已装配的主动神通（0.5s 轮转节拍，避免开场同帧齐爆秒怪）
  runtime.skillAutoCastTimer = Math.max(0, (runtime.skillAutoCastTimer ?? 0) - dt);
  if (runtime.skillAutoCastTimer <= 0) {
    for (const skId of save.equippedSkills) {
      if (skId === 'lotus_guard' && runtime.playerHp >= stats.maxHp * 0.75) {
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

  // 玩家普攻 + 连击
  runtime.playerAtkTimer -= dt;
  const primary = getPrimaryEnemy(runtime.enemies);
  if (runtime.playerAtkTimer <= 0 && primary) {
    const atkGen = runtime.waveGeneration ?? 0;
    runtime.playerAtkTimer = 1 / stats.atkSpeed;
    const vuln = primary.debuffVulnTimer > 0 ? 0.3 : 0;
    const hit = calculateDamage(
      stats.atk,
      primary.def,
      save.playerLevel,
      stats.critChance,
      stats.critMult,
      vuln,
      stats.penetration,
      playerArmorK
    );
    hitEnemy(primary, save, runtime, stats, hit.damage, hit.isCrit, 'player_slash', undefined, undefined, cb, {
      isSwordHit: true,
    });

    const comboTarget = (runtime.waveGeneration ?? 0) === atkGen ? getPrimaryEnemy(runtime.enemies) : null;
    if (comboTarget && Math.random() < stats.comboChance) {
      const cVuln = comboTarget.debuffVulnTimer > 0 ? 0.3 : 0;
      const comboHit = calculateDamage(
        safeMul(stats.atk, 0.72, SAFE_STAT_CAP),
        comboTarget.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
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
        { isSwordHit: true, procScale: 0.35 }
      );
      if ((runtime.waveGeneration ?? 0) === atkGen) {
        triggerMetalWaterFlow(save, runtime, stats, cb);
      }
    }

    // 道果星图基石【剑影分光】：普攻概率额外追击飞剑
    const extraTarget = (runtime.waveGeneration ?? 0) === atkGen ? getPrimaryEnemy(runtime.enemies) : null;
    if (extraTarget && stats.extraSlashChance > 0 && Math.random() < stats.extraSlashChance) {
      const eVuln = extraTarget.debuffVulnTimer > 0 ? 0.3 : 0;
      const extraHit = calculateDamage(
        safeMul(stats.atk, 0.85, SAFE_STAT_CAP),
        extraTarget.def,
        save.playerLevel,
        stats.critChance,
        stats.critMult,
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
        { isSwordHit: true, procScale: 0.35 }
      );
      if ((runtime.waveGeneration ?? 0) === atkGen) {
        triggerMetalWaterFlow(save, runtime, stats, cb);
      }
    }
  }
  if ((runtime.waveGeneration ?? 0) !== tickGen) return;

  // 出战灵兽协战（支持多灵兽同时出战 + 御兽星域兽灵减冷）
  const activePetList =
    save.activePets && save.activePets.length > 0
      ? save.activePets.filter((id) => (save.pets[id] ?? 0) > 0)
      : save.activePet && (save.pets[save.activePet] ?? 0) > 0
        ? [save.activePet]
        : [];
  if (activePetList.length > 0 && getAliveEnemies(runtime.enemies).length > 0) {
    const leadMeta = PETS[activePetList[0]];
    runtime.petAtkTimer -= dt;
    if (runtime.petAtkTimer <= 0) {
      runtime.petAtkTimer = Math.max(1.1, leadMeta.attackInterval * (1 - stats.petSpeedBoost));
      executeActivePetsAttack(save, runtime, stats, cb, 1);
    }
  }
  if ((runtime.waveGeneration ?? 0) !== tickGen) return;

  // 1vN 多怪轮番进攻（玩家护体采用同量纲比值缓和模型，永不在高层归零）
  const playerDefKRef = getPlayerDefReferenceK(combatFloor);
  for (const enemy of getAliveEnemies(runtime.enemies)) {
    if ((runtime.waveGeneration ?? 0) !== tickGen) return;
    if (enemy.hp <= 0) continue;
    enemy.atkTimer -= dt;
    if (enemy.atkTimer <= 0) {
      enemy.atkTimer = enemy.atkInterval;
      if (Math.random() < stats.dodgeChance) {
        cb.onVisual({ type: 'player_dodge', targetSlot: enemy.slotIndex, label: '闪避' });
        triggerWaterWoodSpring(runtime, stats, cb);
        triggerEarthMetalCounter(enemy, save, runtime, stats, cb);
        continue;
      }

      const isHeavyBossBlow = enemy.isBoss && Math.random() < 0.28;
      const hit = calculateDamage(
        enemy.atk * (isHeavyBossBlow ? 1.55 : 1),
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
      let remaining = Math.max(1, Math.round(hit.damage * (1 - stats.dmgReduce)));
      // 玄武镇岳 4 件：将本次受击部分伤害转化为护盾（先由既有护盾与气血承伤，转化护盾留作后续抵挡）
      let shieldGainAfterHit = 0;
      if (stats.setShieldOnHitPct > 0) {
        shieldGainAfterHit = Math.round(remaining * stats.setShieldOnHitPct);
        remaining = Math.max(1, remaining - shieldGainAfterHit);
      }
      if (runtime.playerShield > 0) {
        const absorbed = Math.min(runtime.playerShield, remaining);
        runtime.playerShield -= absorbed;
        remaining -= absorbed;
      }
      if (remaining > 0) {
        runtime.playerHp = Math.max(0, runtime.playerHp - remaining);
      }
      if (shieldGainAfterHit > 0 && runtime.playerHp > 0) {
        applyPlayerShield(runtime, stats, shieldGainAfterHit);
      }
      cb.onVisual({
        type: 'enemy_hit',
        targetSlot: enemy.slotIndex,
        value: remaining,
        isCrit: hit.isCrit || isHeavyBossBlow,
        label: isHeavyBossBlow ? `重击 -${formatNum(remaining)}` : undefined,
      });

      // 五行相生·土生金【山岳淬锋】：受击回敬必中破甲金锋反斩
      triggerEarthMetalCounter(enemy, save, runtime, stats, cb);

      if (stats.setReflectPct > 0 && runtime.playerHp > 0 && enemy.hp > 0) {
        const refDmg = Math.min(
          Math.round(safeMul(stats.atk, 18, SAFE_STAT_CAP)),
          Math.max(1, Math.round(safeMul(stats.maxHp, stats.setReflectPct, SAFE_STAT_CAP)))
        );
        enemy.hp = Math.max(0, enemy.hp - refDmg);
        runtime.dpsWindowDamage = safeAdd(runtime.dpsWindowDamage, refDmg, SAFE_STAT_CAP);
        cb.onVisual({
          type: 'player_slash',
          targetSlot: enemy.slotIndex,
          value: refDmg,
          label: `反震 ${formatNum(refDmg)}`,
          color: '#b684e8',
        });
        if (enemy.hp <= 0) {
          handleSingleEnemyKill(enemy, save, runtime, stats, cb);
        }
      }

      if (runtime.playerHp <= 0) {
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
        return;
      }
    }
  }
}

const MIN_OFFLINE_POPUP_SEC = 30;
let offlineReportSeq = 1;

/** 确定性离线期望小怪模型（按当前秘境怪池均值 + 8% 异变期望计算，彻底消除单次随机变异导致的 2.63× 收益波动） */
function getExpectedMobStats(floor: number): { maxHp: number; def: number; rewardMult: number } {
  const f = Math.max(1, floor);
  const theme = getSecretRealmTheme(f);
  const hpRamp = getEarlyHpRamp(f);
  const defRamp = getEarlyDefRamp(f);
  const hpGap = getEnemyHpGapMult(f);
  const scale = levelScale(f);
  const powerMult = enemyPowerMult(f);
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
  const maxHp = Math.min(
    SAFE_STAT_CAP,
    Math.round(safeMul(2800 * hpRamp * hpGap * avgHpMult * mutantHpExpect, safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP))
  );
  const def = Math.min(
    SAFE_STAT_CAP,
    Math.round(safeMul(80 * defRamp * mutantDefExpect, safeMul(scale, powerMult, SAFE_STAT_CAP), SAFE_STAT_CAP))
  );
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

  let simFloor = floorBefore;
  let simLv = save.playerLevel;
  let simTrib = save.tribulationStage;
  let simBestTrib = Math.max(save.highestTribulationStage ?? 0, simTrib);
  let simQi = save.qi;
  let tribulationsCleared = 0;

  let rawKills = 0;
  let qiGained = 0;
  let stonesGained = 0;
  let herbsGained = 0;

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
    const secPerKill = Math.max(1.8, expectedMob.maxHp / Math.max(1, estDps) + 0.6);
    const segKills = (segSec / secPerKill) * 0.82 * simStats.offlineMult;
    rawKills += segKills;

    const econScale = floorEconScale(simFloor);
    const qiPerKill = Math.max(3, safeMul(4.5 * expectedMob.rewardMult, econScale, SAFE_RESOURCE_CAP));
    const stonePerKill = Math.max(2, safeMul(3.8 * expectedMob.rewardMult, econScale, SAFE_RESOURCE_CAP));
    const herbPerKill = safeMul(getFieldMobHerb(simFloor), 0.28 * (1 + simStats.dropLuck * 0.12), SAFE_RESOURCE_CAP);

    const decay = getFloorQiDecay(simLv, simFloor);
    const chunkQi = safeMul(segKills, safeMul(qiPerKill, simStats.qiGainMult * decay, SAFE_RESOURCE_CAP), SAFE_RESOURCE_CAP);
    const chunkStones = safeMul(segKills, safeMul(stonePerKill, simStats.stoneGainMult, SAFE_RESOURCE_CAP), SAFE_RESOURCE_CAP);
    const chunkHerbs = safeMul(segKills, herbPerKill, SAFE_RESOURCE_CAP);

    qiGained = safeAdd(qiGained, chunkQi, SAFE_RESOURCE_CAP);
    simQi = safeAdd(simQi, chunkQi, SAFE_RESOURCE_CAP);
    stonesGained = safeAdd(stonesGained, chunkStones, SAFE_RESOURCE_CAP);
    herbsGained = safeAdd(herbsGained, chunkHerbs, SAFE_RESOURCE_CAP);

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
          effectiveReq = Math.round(
            safeMul(
              req,
              1 + cfg.failLossRatio * ((1 - cfg.baseRate) / Math.max(0.2, cfg.baseRate)),
              SAFE_RESOURCE_CAP
            )
          );
        }
        if (simQi < effectiveReq) break;
        simQi = Math.max(0, simQi - effectiveReq);
        simTrib += 1;
        simLv += 1;
        tribulationsCleared += 1;
        simBestTrib = Math.max(simBestTrib, simTrib);
        save.highestTribulationStage = Math.max(save.highestTribulationStage ?? 0, simTrib);
        progressed = true;
        guard += 1;
      } else {
        const req = getQiRequired(simLv, simTrib);
        if (simQi < req) break;
        simQi = Math.max(0, simQi - req);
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
        }
        simStats = computePlayerStats(simSave);
      }
    } else if (progressed) {
      simStats = computePlayerStats(simSave);
    }
  }

  const kills = Math.max(1, Math.floor(rawKills));
  qiGained = Math.min(SAFE_RESOURCE_CAP, Math.max(1, Math.round(qiGained)));
  stonesGained = Math.min(SAFE_RESOURCE_CAP, Math.max(1, Math.round(stonesGained)));
  herbsGained = Math.min(SAFE_RESOURCE_CAP, Math.max(0, Math.round(herbsGained)));

  save.playerLevel = simLv;
  save.tribulationStage = simTrib;
  save.highestTribulationStage = Math.max(save.highestTribulationStage ?? 0, simBestTrib);
  if (tribulationsCleared > 0) {
    save.breakthroughFailStreak = 0;
  }
  save.qi = Math.min(SAFE_RESOURCE_CAP, Math.max(0, Math.round(simQi)));
  save.stones = safeAdd(save.stones, stonesGained, SAFE_RESOURCE_CAP);
  save.herbs = safeAdd(save.herbs, herbsGained, SAFE_RESOURCE_CAP);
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

  const finalStats = computePlayerStats(save);
  const theoreticalDrops = Math.max(2, Math.floor(kills * 0.18));
  const simulatedDrops = Math.min(120, theoreticalDrops);
  const overflowDrops = Math.max(0, theoreticalDrops - 120);
  const bossForgeCount = Math.min(12, Math.max(1, Math.floor(elapsedSec / 600)));

  const droppedIds = new Set<string>();
  let itemsSalvaged = 0;
  let salvageStones = 0;

  for (let i = 0; i < simulatedDrops; i += 1) {
    const item = generateEquipment(save, save.floor, finalStats.dropLuck, {
      isBossOrForge: i < bossForgeCount,
    });
    const res = addItemToBagOrSalvage(save, item);
    if (res.salvaged) {
      itemsSalvaged += 1;
      salvageStones = safeAdd(salvageStones, res.stones, SAFE_RESOURCE_CAP);
    } else {
      droppedIds.add(item.id);
      if (res.evictedStones && res.evictedStones > 0) {
        itemsSalvaged += 1;
        salvageStones = safeAdd(salvageStones, res.evictedStones, SAFE_RESOURCE_CAP);
      }
    }
  }

  // 超出 120 件模拟上限的离线掉落按当前层数与气运折算保底炼化灵石并推进保底计数，杜绝静默吞装
  if (overflowDrops > 0) {
    const perOverflowStones = safeMul(
      1.85 * (1 + Math.min(2.5, finalStats.dropLuck * 0.35)),
      floorEconScale(save.floor),
      SAFE_RESOURCE_CAP
    );
    const overflowStones = Math.min(
      SAFE_RESOURCE_CAP,
      Math.max(overflowDrops, Math.round(safeMul(overflowDrops, perOverflowStones, SAFE_RESOURCE_CAP)))
    );
    save.stones = safeAdd(save.stones, overflowStones, SAFE_RESOURCE_CAP);
    salvageStones = safeAdd(salvageStones, overflowStones, SAFE_RESOURCE_CAP);
    itemsSalvaged += overflowDrops;
    save.totalSalvaged = (save.totalSalvaged ?? 0) + overflowDrops;
    save.pityMid = Math.min(25, (save.pityMid ?? 0) + Math.min(25, Math.ceil(overflowDrops * 0.25)));
    save.pityHigh = Math.min(80, (save.pityHigh ?? 0) + Math.min(80, Math.ceil(overflowDrops * 0.35)));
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
  };
}
