import { formatDuration, formatModifier, formatMult, formatNum, setNumberFormatMode } from '../ui/format';
import { evaluateAchievementsAndSkins, getPlayerSkin, PLAYER_SKINS } from './achievements';
import { SoundSynth } from './audio';
import {
  DAO_HEARTS,
  isValidDaoHeart,
  isValidLoadoutPreset,
  LOADOUT_PRESETS,
} from './builds';
import {
  addItemToBagOrSalvage,
  BOSS_TIME_LIMIT,
  calcAscensionStartFloor,
  computeAndApplyOfflineProgress,
  createEmptyDamageMeter,
  getAscensionLeapCap,
  getBossEssenceReward,
  getSalvageEssenceValue,
  performFingerSwordStrike,
  previewAutoSalvage,
  shouldStartFloorAtBoss,
  spawnHerbTrialWave,
  spawnHuntTrialWave,
  spawnSwordTrialWave,
  spawnTowerWave,
  spawnWave,
  stepCombat,
  syncBossDamageMeterOnSpawn,
  TOWER_TIME_LIMIT,
  triggerFeverEruption,
  tryCastSkill,
} from './combat';
import {
  ACTIVE_SKILL_ORDER,
  AUTO_BREAKTHROUGH_UNLOCK_LEVEL,
  BAG_EXPAND_STEP,
  calcBulkPill,
  calcBulkUpgrade,
  CLASSIC_REALM_LEVEL_CAP,
  ELEMENT_ROOT_ORDER,
  ELEMENT_ROOTS,
  ELEMENT_SYNERGY_MAP,
  floorEconScale,
  GEAR_SETS,
  getBagExpandCost,
  getBreakthroughConfig,
  getFieldMobHerb,
  getForgeCost,
  getHerbTrialConfig,
  getHuntTrialConfig,
  getPetUpgradeCost,
  getPillCost,
  getQiRequired,
  getRealmDisplay,
  getRootUpgradeCost,
  getSecretRealmTheme,
  getSkillUpgradeCost,
  getSlotEnhanceCost,
  getSwordTrialConfig,
  getTowerStageConfig,
  getTrialRecommendedPower,
  HERB_TRIALS,
  HUNT_TRIALS,
  INFINITE_UPGRADE_CAP,
  isAtTribulationCap,
  isPetUnlocked,
  isPillUnlocked,
  isSkillUnlocked,
  MAX_BAG_CAPACITY,
  PASSIVE_SKILL_ORDER,
  PET_ORDER,
  PETS,
  PILL_ORDER,
  PILLS,
  RARITIES,
  SKILL_ORDER,
  SKILLS,
  SLOT_ORDER,
  SLOTS,
  SWORD_TRIALS,
  TOWER_STAGES,
  type BulkMode,
} from './data';
import {
  createStarterWeapon,
  generateEquipment,
  getAffixQualityTier,
  getReforgeAffixCost,
  getSalvageValue,
  rollReforgedAffix,
  type AffixQualityTier,
} from './loot';
import {
  canAddWithinBudgetDec,
  D,
  Decimal,
  decAdd,
  decFloor,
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
import { findRedeemCode, normalizeRedeemCode } from './redeemCodes';
import {
  clearSave,
  consumeLastStarRefundNotice,
  createInitialSave,
  exportSaveCode,
  importSaveCode,
  loadSave,
  writeSave,
} from './save';
import { canEquipItem, computePlayerStats, createPowerDeltaEvaluator, findBestLoadout } from './stats';
import {
  ASCENSION_BRACKET_QUOTA,
  calcAscensionPreview,
  canRefundTalentNode,
  findShortestPathToNode,
  getAvailableTalentPoints,
  getBranchRefundNodes,
  getPathTalentCost,
  planChaosInfusion,
  TALENT_TREE,
} from './talents';
import type {
  ActiveSkillId,
  ArtifactInscriptionId,
  AutoSalvageConfig,
  BountyKind,
  BuildLoadoutSlot,
  CaveArrayFocus,
  ChallengeMode,
  CombatLogEntry,
  ComputedStats,
  DamageMeterMode,
  DaoHeartId,
  ElementRootId,
  EquipSlot,
  EquipmentItem,
  ExpeditionZoneId,
  GearSetId,
  HeavenlyVowId,
  LoadoutPreset,
  NatalArtifactId,
  NumberFormatMode,
  PetId,
  PillId,
  PlayerSkinId,
  RuntimeState,
  SaveData,
  SectDiscipleId,
  SectDoctrineId,
  SectLawId,
  SkillId,
  TacticalElixirId,
  TempBuffState,
  TrialRunMode,
  VisualEvent,
} from './types';
import {
  ARTIFACT_INSCRIPTIONS,
  calcBountyReward,
  calcBulkArtifactUpgrade,
  calcBulkCaveVeinUpgrade,
  calcBulkDiscipleUpgrade,
  calcVowStartFloor,
  calcVowTargetFloor,
  CAVE_ARRAYS,
  createDefaultCaveAbode,
  createDefaultNatalArtifact,
  createDefaultSectState,
  DEFAULT_SECT_NAME,
  ENCOUNTER_BY_ID,
  ENCOUNTER_INTERVAL_SEC,
  EXPEDITION_ZONES,
  getArtifactRealmTier,
  getArtifactUpgradeCost,
  getCaveVeinCost,
  getDiscipleUpgradeCost,
  getElixirBrewCost,
  getMaxEncounterSlips,
  getSectBossDaoYunDrop,
  getSectDaoYunPerMin,
  getSectDiscipleBonuses,
  hasCompletedVow,
  hasSectLaw,
  HEAVENLY_VOWS,
  isSectUnlocked,
  isValidCaveArrayFocus,
  isValidExpeditionZoneId,
  isValidHeavenlyVowId,
  isValidInscriptionId,
  isValidNatalArtifactId,
  isValidSectDiscipleId,
  isValidSectDoctrineId,
  isValidSectLawId,
  isValidTacticalElixirId,
  NATAL_ARTIFACTS,
  pickRandomEncounter,
  rollNextBounty,
  sanitizeBounties,
  SECT_DISCIPLE_ORDER,
  SECT_DISCIPLES,
  SECT_DOCTRINES,
  SECT_FOUND_WELCOME_DAOYUN,
  SECT_LAW_ORDER,
  SECT_LAWS,
  summarizeTempBuffs,
  TACTICAL_ELIXIR_ORDER,
  TACTICAL_ELIXIRS,
  type EncounterDef,
  type WorldBulkMode,
} from './worldSystems';

type StateListener = () => void;
type VisualListener = (ev: VisualEvent) => void;

const DEFAULT_BUILD_SLOT_NAMES = [
  '方案一·冲层爆发',
  '方案二·破盾攻坚',
  '方案三·挂机刷宝',
] as const;

export interface NavigationBadges {
  bagUpgrades: number;
  skillsReady: boolean;
  activeReady: boolean;
  passiveReady: boolean;
  petsReady: boolean;
  rootsReady: boolean;
  pillsReady: boolean;
  cultivateReady: boolean;
  enhanceReady: boolean;
  trialsReady: boolean;
  ascensionReady: boolean;
  ascensionPoints: number;
  ascensionIsRecord: boolean;
  encounterSlips: number;
  expeditionsReady: number;
  artifactReady: boolean;
  caveReady: boolean;
}

export class GameEngine {
  save: SaveData;
  runtime: RuntimeState;
  stats: ComputedStats;
  sound = new SoundSynth();

  private listeners = new Set<StateListener>();
  private visualListeners = new Set<VisualListener>();
  private logId = 1;
  private saveTimer = 0;
  private saveDirty = false;
  private saveDebounceId: number | null = null;
  private saveIdleId: number | null = null;
  private dpsTimer = 0;
  private uiNotifyTimer = 0;
  private autoBreakTimer = 0;
  private achievementCheckTimer = 0;
  private unseenAchievements = 0;
  private lastTickAt = 0;
  private lastWallClockAt = Date.now();
  private hiddenAt: number | null = null;
  private hiddenMonoAt: number | null = null;
  private intervalId: number | null = null;
  private disguised = false;
  private stealthSessionSec = 0;
  private lastMilestoneFloor = 0;
  private autoExpeditionTimer = 0;
  private sectTributeTimer = 0;
  private sectLeapDaoYunTimer = 0;
  private lastFingerSwordAt = 0;
  private stoneAvgCache = new Map<
    string,
    { stateSig: string; val: number; minBudget: Decimal; nextBudget: Decimal | null }
  >();
  private pillAvgCache: {
    stateSig: string;
    val: number;
    minHerbs: Decimal;
    minStones: Decimal;
    nextReqs: Array<[Decimal, Decimal]>;
  } | null = null;
  private bagEvalCache: {
    sig: string;
    deltaById: Map<string, Decimal>;
    bestLoadout: ReturnType<typeof findBestLoadout>;
    upgradesCount: number;
  } | null = null;
  private navBadgesCache: { at: number; value: NavigationBadges } | null = null;
  private powerDeltaEvaluator: ((item: EquipmentItem) => Decimal) | null = null;

  constructor() {
    this.save = loadSave();
    this.ensureWorldState();
    const refundedStarPts = consumeLastStarRefundNotice();
    setNumberFormatMode(this.save.numberFormat);
    this.syncAudioSettings();
    this.stats = computePlayerStats(this.save);
    const offlineReport = computeAndApplyOfflineProgress(this.save);
    this.ensureWorldState();
    this.stats = computePlayerStats(this.save);
    this.lastMilestoneFloor = Math.floor((this.save.maxFloor ?? 1) / 50) * 50;

    this.runtime = {
      playerHp: this.stats.maxHp,
      playerShield: ZERO,
      playerAtkTimer: 0.4,
      petAtkTimer: 1.5,
      skillCooldowns: Object.fromEntries(SKILL_ORDER.map((id) => [id, 0])) as Record<
        SkillId,
        number
      >,
      enemies: spawnWave(this.save.floor, this.save.wave === 5, this.save),
      activeTowerStage: null,
      activeChallenge: null,
      recoveringTimer: 0,
      floorTransitionTimer: 0,
      waveGeneration: 1,
      bossTimer: BOSS_TIME_LIMIT,
      artifactKillCounter: 0,
      artifactBurstTimer: 7.5,
      immortalBodyCd: 0,
      immortalInvulnTimer: 0,
      shieldDevourTimer: 0,
      feverGauge: 0,
      feverTimer: 0,
      feverIdleSec: 0,
      goldenOrb: null,
      goldenOrbCooldown: 25,
      sectSparCd: 0,
      lastSectSparMsg: null,
      dpsWindowDamage: ZERO,
      dpsSample: ZERO,
      damageMeter: createEmptyDamageMeter('session'),
      logs: [],
      pendingOfflineReport: offlineReport,
    };

    this.unlockEligibleSkills();
    this.processAutoLevelUps(false);
    this.checkAchievements(true);
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = this.stats.maxHp;

    if (refundedStarPts > 0) {
      this.pushLog(
        `星图升级至九环千星：旧版星图已全额返还 ${refundedStarPts} 点道果，请前往「星图」重新规划`,
        'realm'
      );
    }
    if (offlineReport) {
      offlineReport.levelAfter = this.save.playerLevel;
      this.pushLog(
        `离线 ${formatDuration(offlineReport.rawElapsedSec)}：斩妖 ${formatNum(offlineReport.kills)} +${formatNum(offlineReport.qiGained)}修为`,
        'realm'
      );
      this.scheduleSave(true);
    }
  }

  private cancelPendingSave(): void {
    if (this.saveDebounceId !== null) {
      window.clearTimeout(this.saveDebounceId);
      this.saveDebounceId = null;
    }
    if (this.saveIdleId !== null) {
      const win = typeof window !== 'undefined'
        ? (window as unknown as {
            cancelIdleCallback?: (id: number) => void;
            clearTimeout: (id: number) => void;
          })
        : null;
      if (win?.cancelIdleCallback) {
        win.cancelIdleCallback(this.saveIdleId);
      } else {
        win?.clearTimeout(this.saveIdleId);
      }
      this.saveIdleId = null;
    }
  }

  private flushSaveIdle(): void {
    if (!this.saveDirty || this.saveIdleId !== null) return;
    const run = () => {
      this.saveIdleId = null;
      if (this.saveDirty) {
        this.saveDirty = false;
        writeSave(this.save);
      }
    };
    const win = typeof window !== 'undefined'
      ? (window as unknown as {
          requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          setTimeout: (cb: () => void, ms: number) => number;
        })
      : null;
    if (win?.requestIdleCallback) {
      this.saveIdleId = win.requestIdleCallback(run, { timeout: 2500 });
    } else if (win) {
      this.saveIdleId = win.setTimeout(run, 0);
    } else {
      run();
    }
  }

  private scheduleSave(immediate = false): void {
    if (immediate) {
      this.cancelPendingSave();
      this.saveDirty = false;
      writeSave(this.save);
      return;
    }
    this.saveDirty = true;
    if (this.saveDebounceId === null) {
      this.saveDebounceId = window.setTimeout(() => {
        this.saveDebounceId = null;
        this.flushSaveIdle();
      }, 3000);
    }
  }

  private invalidateBagEvalCache(): void {
    this.bagEvalCache = null;
    this.navBadgesCache = null;
  }

  private invalidateNavBadgesCache(): void {
    this.navBadgesCache = null;
  }

  private getPowerDeltaEvaluator(): (item: EquipmentItem) => Decimal {
    if (!this.powerDeltaEvaluator) {
      this.powerDeltaEvaluator = createPowerDeltaEvaluator(this.save);
    }
    return this.powerDeltaEvaluator;
  }

  /** 共享缓存的行囊战力差与最优配装评估器（仅按装备相关状态键失效，供红点与行囊视图复用） */
  getCachedBagEval(): {
    deltaById: Map<string, Decimal>;
    bestLoadout: ReturnType<typeof findBestLoadout>;
    upgradesCount: number;
  } {
    const bag = this.save.bag;
    const playerLv = this.save.playerLevel;
    let wearableCount = 0;
    const bagIds: string[] = new Array(bag.length);
    for (let i = 0; i < bag.length; i += 1) {
      const it = bag[i];
      bagIds[i] = it.id;
      if (it.itemLevel <= playerLv) wearableCount += 1;
    }
    const eqSig = SLOT_ORDER.map(
      (s) => `${this.save.equipped[s]?.id ?? ''}:${this.save.slotEnhance[s] ?? 0}`
    ).join(',');
    const preset = isValidLoadoutPreset(this.save.loadoutPreset)
      ? this.save.loadoutPreset
      : 'balanced';
    const sig = `${eqSig}|${bagIds.join(',')}|${preset}|${this.stats.setBonusScale}|${wearableCount}`;

    if (this.bagEvalCache && this.bagEvalCache.sig === sig) {
      return {
        deltaById: this.bagEvalCache.deltaById,
        bestLoadout: this.bagEvalCache.bestLoadout,
        upgradesCount: this.bagEvalCache.upgradesCount,
      };
    }

    const deltaById = new Map<string, Decimal>();
    let upgradesCount = 0;
    if (bag.length > 0) {
      const evalDelta = this.getPowerDeltaEvaluator();
      for (const it of bag) {
        const d = evalDelta(it);
        deltaById.set(it.id, d);
        if (it.itemLevel <= playerLv && d.gt(0)) {
          upgradesCount += 1;
        }
      }
    }
    const bestLoadout = findBestLoadout(this.save);
    this.bagEvalCache = { sig, deltaById, bestLoadout, upgradesCount };
    return { deltaById, bestLoadout, upgradesCount };
  }

  start(): void {
    if (this.intervalId !== null) return;
    this.lastTickAt = performance.now();
    this.lastWallClockAt = Date.now();
    this.intervalId = window.setInterval(() => {
      // 标签页不可见时暂不空转，切回时统一按真实墙钟时长离线结算
      if (document.visibilityState === 'hidden') return;

      const nowWall = Date.now();
      const nowMono = performance.now();
      const wallJumpSec = (nowWall - this.lastWallClockAt) / 1000;
      const monoJumpSec = Math.max(0, (nowMono - this.lastTickAt) / 1000);
      this.lastWallClockAt = nowWall;

      // 系统时钟被倒拨时自动校正存档时间戳，避免后续离线卡死
      if (wallJumpSec < -5) {
        this.lastTickAt = nowMono;
        if (this.save.lastSavedAt > nowWall) {
          this.save.lastSavedAt = nowWall;
          this.scheduleSave(true);
        }
        return;
      }

      // 墙钟与单调时钟取较小值，防止运行中手动调快系统时间直接刷离线
      const trustedJumpSec = Math.min(Math.max(0, wallJumpSec), monoJumpSec);
      if (trustedJumpSec >= 30) {
        this.lastTickAt = nowMono;
        this.applyAwayOfflineProgress(Math.floor(trustedJumpSec));
        return;
      }

      this.lastTickAt = nowMono;
      const dt = Math.min(monoJumpSec, 2.0);
      this.tick(dt);
    }, 50);

    window.addEventListener('beforeunload', this.handleBeforeUnload);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  stop(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.scheduleSave(true);
  }

  private handleBeforeUnload = (): void => {
    this.scheduleSave(true);
  };

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.hiddenAt = Date.now();
      this.hiddenMonoAt = performance.now();
      this.scheduleSave(true);
      return;
    }
    // 从后台标签页切回前台：对比墙钟与单调时钟取较小值，防切后台调快系统时间刷离线
    const nowWall = Date.now();
    const nowMono = performance.now();
    const awayWallStart = this.hiddenAt ?? this.lastWallClockAt;
    const awayMonoStart = this.hiddenMonoAt ?? this.lastTickAt;
    this.hiddenAt = null;
    this.hiddenMonoAt = null;
    this.lastWallClockAt = nowWall;
    this.lastTickAt = nowMono;

    const wallAwaySec = Math.floor((nowWall - awayWallStart) / 1000);
    const monoAwaySec = Math.max(0, Math.floor((nowMono - awayMonoStart) / 1000));

    // 后台期间系统时钟被倒拨时自动校正存档时间戳
    if (wallAwaySec < 0) {
      if (this.save.lastSavedAt > nowWall) {
        this.save.lastSavedAt = nowWall;
        this.scheduleSave(true);
      }
      return;
    }

    const awaySec = Math.min(wallAwaySec, monoAwaySec);
    if (awaySec >= 30) {
      this.applyAwayOfflineProgress(awaySec);
    } else if (awaySec > 2) {
      // 短暂切走（3~29秒）静默补算，不弹窗打扰
      let remain = awaySec;
      while (remain > 0) {
        const step = Math.min(1.5, remain);
        this.tick(step);
        remain -= step;
      }
    }
  };

  private applyAwayOfflineProgress(awaySec: number): void {
    const report = computeAndApplyOfflineProgress(this.save, awaySec);
    if (!report) return;
    this.processAutoLevelUps(false);
    this.checkAchievements(false);
    report.levelAfter = this.save.playerLevel;
    this.powerDeltaEvaluator = null;
    this.invalidateBagEvalCache();
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = decMin(
      this.stats.maxHp,
      decMax(this.runtime.playerHp, decRound(this.stats.maxHp.mul(0.85)))
    );

    const prev = this.runtime.pendingOfflineReport;
    if (prev) {
      const maxOfflineSec = (24 + this.stats.extraOfflineHours) * 3600;
      const bagIds = new Set(this.save.bag.map((it) => it.id));
      const mergedItems = [...prev.itemsKept, ...report.itemsKept]
        .filter((it) => bagIds.has(it.id))
        .sort((a, b) => (b.rarity !== a.rarity ? b.rarity - a.rarity : b.power - a.power));
      this.runtime.pendingOfflineReport = {
        id: report.id,
        rawElapsedSec: prev.rawElapsedSec + report.rawElapsedSec,
        elapsedSec: Math.min(maxOfflineSec, prev.elapsedSec + report.elapsedSec),
        capped: prev.capped || report.capped || prev.elapsedSec + report.elapsedSec > maxOfflineSec,
        floor: report.floor,
        floorBefore: prev.floorBefore ?? prev.floor,
        levelBefore: prev.levelBefore,
        levelAfter: report.levelAfter,
        tribulationsCleared: (prev.tribulationsCleared ?? 0) + (report.tribulationsCleared ?? 0),
        kills: prev.kills + report.kills,
        qiGained: decAdd(prev.qiGained, report.qiGained),
        stonesGained: decAdd(prev.stonesGained, report.stonesGained),
        herbsGained: decAdd(prev.herbsGained, report.herbsGained),
        itemsKept: mergedItems,
        itemsSalvaged: prev.itemsSalvaged + report.itemsSalvaged,
        overflowDropsSalvaged:
          (prev.overflowDropsSalvaged ?? 0) + (report.overflowDropsSalvaged ?? 0),
        salvageStones: decAdd(prev.salvageStones, report.salvageStones),
        essenceGained: decAdd(safeDec(prev.essenceGained, 0), safeDec(report.essenceGained, 0)),
        encounterSlipsGained:
          (prev.encounterSlipsGained ?? 0) + (report.encounterSlipsGained ?? 0),
        expeditionsCompleted:
          (prev.expeditionsCompleted ?? 0) + (report.expeditionsCompleted ?? 0),
        daoYunGained:
          prev.daoYunGained || report.daoYunGained
            ? decAdd(safeDec(prev.daoYunGained, 0), safeDec(report.daoYunGained, 0))
            : undefined,
      };
    } else {
      this.runtime.pendingOfflineReport = report;
    }

    this.pushLog(
      `离线 ${formatDuration(report.rawElapsedSec)}：斩妖 ${formatNum(report.kills)} +${formatNum(report.qiGained)}修为`,
      'realm'
    );
    this.scheduleSave(true);
    this.emitState();
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onVisualEvent(listener: VisualListener): () => void {
    this.visualListeners.add(listener);
    return () => this.visualListeners.delete(listener);
  }

  private emitState(): void {
    for (const fn of this.listeners) fn();
  }

  private emitVisual(ev: VisualEvent): void {
    if (
      ev.type === 'player_slash' ||
      ev.type === 'player_combo' ||
      ev.type === 'skill_sword' ||
      ev.type === 'skill_myriad' ||
      ev.type === 'skill_blood'
    ) {
      this.sound.playSword(Boolean(ev.isCrit));
    } else if (ev.type === 'skill_thunder') {
      this.sound.playThunder();
    } else if (ev.type === 'skill_flame') {
      this.sound.playFlame();
    } else if (ev.type === 'skill_frost') {
      this.sound.playFrost();
    } else if (ev.type === 'skill_star') {
      this.sound.playStar();
    } else if (ev.type === 'skill_lotus' || ev.type === 'player_recover') {
      this.sound.playHeal();
    } else if (ev.type === 'player_dodge') {
      this.sound.playDodge();
    } else if (ev.type === 'enemy_death') {
      const dyingEnemy =
        ev.targetSlot !== undefined
          ? this.runtime.enemies.find((e) => e.slotIndex === ev.targetSlot)
          : undefined;
      this.sound.playEnemyDeath(Boolean(ev.isCrit || dyingEnemy?.isBoss));
    } else if (ev.type === 'loot_drop') {
      this.sound.playLoot(ev.rarity ?? 0);
    } else if (ev.type === 'breakthrough') {
      if (!ev.label?.startsWith('兵解飞升')) {
        this.sound.playBreakthrough();
      }
    } else if (ev.type === 'tribulation_storm') {
      this.sound.playBreakthrough();
    } else if (ev.type === 'breakthrough_fail') {
      this.sound.playBreakthroughFail();
    } else if (ev.type === 'combo_proc') {
      this.sound.playStar();
    } else if (ev.type === 'shield_break') {
      this.sound.playUiForge();
    } else if (ev.type === 'boss_trait_proc') {
      this.sound.playBossAppear();
    } else if (ev.type === 'artifact_burst') {
      this.sound.playStar();
    } else if (ev.type === 'immortal_trigger') {
      this.sound.playBreakthrough();
    } else if (ev.type === 'encounter_ready') {
      this.sound.playLoot(4);
    } else if (ev.type === 'fever_erupt') {
      this.sound.playFeverErupt();
    } else if (ev.type === 'finger_sword') {
      this.sound.playSword(Boolean(ev.isCrit));
    } else if (ev.type === 'golden_orb_claim') {
      this.sound.playLoot(5);
    }

    if (this.disguised) return;
    for (const fn of this.visualListeners) fn(ev);
  }

  setDisguised(disguised: boolean): void {
    const wasDisguised = this.disguised;
    this.disguised = disguised;
    this.runtime.stealthActive = disguised;
    this.sound.setSuppressed(disguised);
    if (disguised) {
      if (!wasDisguised) {
        this.stealthSessionSec = 0;
      }
    } else {
      if (this.stealthSessionSec >= 15) {
        const totalSec = Math.floor(this.stealthSessionSec);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        const stealthBonusPct =
          this.save.sect?.founded &&
          (SECT_DOCTRINES[this.save.sect.doctrine]?.stealthBonus ?? 0) > 0
            ? Math.round(SECT_DOCTRINES[this.save.sect.doctrine].stealthBonus * 100)
            : 15;
        this.pushLog(
          `摸鱼禅定 ${mins}m${secs}s，心静如水，期间修为与灵草收益 +${stealthBonusPct}%！`,
          'realm'
        );
      }
      this.stealthSessionSec = 0;
      this.emitState();
    }
  }

  isDisguised(): boolean {
    return this.disguised;
  }

  private syncAudioSettings(): void {
    this.sound.setSfxVolume(this.save.sfxVolume ?? 0.75);
    this.sound.setBgmVolume(this.save.bgmVolume ?? 0.45);
    this.sound.setEnabled(this.save.soundEnabled);
    this.sound.setBgmEnabled(Boolean(this.save.bgmEnabled));
  }

  toggleSound(): void {
    this.save.soundEnabled = !this.save.soundEnabled;
    this.sound.setEnabled(this.save.soundEnabled);
    if (this.save.soundEnabled) {
      this.sound.playUiUpgrade();
    }
    this.scheduleSave();
    this.emitState();
  }

  toggleBgm(): boolean {
    const next = !this.save.bgmEnabled;
    this.save.bgmEnabled = next;
    this.sound.setBgmEnabled(next);
    this.scheduleSave();
    this.emitState();
    return next;
  }

  setAudioVolumes(sfx?: number, bgm?: number): void {
    if (sfx !== undefined && Number.isFinite(sfx)) {
      const clampedSfx = Math.max(0, Math.min(1, sfx));
      this.save.sfxVolume = clampedSfx;
      this.sound.setSfxVolume(clampedSfx);
    }
    if (bgm !== undefined && Number.isFinite(bgm)) {
      const clampedBgm = Math.max(0, Math.min(1, bgm));
      this.save.bgmVolume = clampedBgm;
      this.sound.setBgmVolume(clampedBgm);
    }
    this.scheduleSave();
    this.emitState();
  }

  setDaoName(rawName: string): boolean {
    const name = typeof rawName === 'string' ? rawName.trim().slice(0, 10) : '';
    if (!name) return false;
    this.save.daoName = name;
    this.pushLog(`道号已更名为「${name}」`, 'realm');
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  dismissGuide(): void {
    if (this.save.guideDismissed) return;
    this.save.guideDismissed = true;
    this.scheduleSave();
    this.emitState();
  }

  toggleDisableShake(): boolean {
    const next = !this.save.disableShake;
    this.save.disableShake = next;
    this.scheduleSave();
    this.emitState();
    return next;
  }

  toggleDisableFloatingText(): boolean {
    const next = !this.save.disableFloatingText;
    this.save.disableFloatingText = next;
    this.scheduleSave();
    this.emitState();
    return next;
  }

  toggleDisableBanners(): boolean {
    const next = !this.save.disableBanners;
    this.save.disableBanners = next;
    this.scheduleSave();
    this.emitState();
    return next;
  }

  reforgeEquippedAffix(
    slot: EquipSlot,
    affixIndex: number
  ): { ok: boolean; oldText?: string; newText?: string; tier?: AffixQualityTier; reason?: string } {
    this.ensureWorldState();
    const item = this.save.equipped[slot];
    if (!item) {
      return { ok: false, reason: '该部位尚未穿戴装备' };
    }
    if (!Number.isInteger(affixIndex) || affixIndex < 0 || affixIndex >= item.affixes.length) {
      return { ok: false, reason: '词条槽位无效' };
    }
    const rawCost = getReforgeAffixCost(item);
    const reforgeMult = this.save.sect?.founded
      ? (SECT_DOCTRINES[this.save.sect.doctrine]?.reforgeCostMult ?? 1)
      : 1;
    const cost = {
      stones: decMax(ONE, decRound(rawCost.stones.mul(reforgeMult))),
      essence: decMax(ONE, decRound(rawCost.essence.mul(reforgeMult))),
    };
    if (this.save.stones.lt(cost.stones)) {
      return { ok: false, reason: '灵石不足' };
    }
    const essence = safeDec(this.save.artifactEssence, 0);
    if (essence.lt(cost.essence)) {
      return { ok: false, reason: '法宝灵韵不足' };
    }

    const oldText = formatModifier(item.affixes[affixIndex]);
    const nextMod = rollReforgedAffix(item, affixIndex);
    if (!nextMod) {
      return { ok: false, reason: '词条洗炼失败' };
    }

    this.save.stones = decSub(this.save.stones, cost.stones);
    this.save.artifactEssence = decSub(essence, cost.essence);
    this.save.totalReforged = (this.save.totalReforged ?? 0) + 1;
    const newText = formatModifier(nextMod);
    const tier = getAffixQualityTier(nextMod, item.itemLevel, item.rarity);

    this.progressBounty('reforge_once', 1);
    this.invalidateBagEvalCache();
    this.recomputeStatsPreserveHp();
    if (tier.id === 'ji') {
      this.sound.playLoot(5);
      this.pushLog(`洗炼【${item.name}】喜获【极】金词条！`, 'loot');
    } else {
      this.sound.playUiForge();
      this.pushLog(`洗炼【${item.name}】词条成功！`, 'loot');
    }
    this.scheduleSave();
    this.emitState();
    return { ok: true, oldText, newText, tier };
  }

  togglePowerSaver(): boolean {
    const next = !this.save.powerSaver;
    this.save.powerSaver = next;
    this.scheduleSave(true);
    this.emitState();
    return next;
  }

  setNumberFormat(mode: NumberFormatMode): void {
    if (this.save.numberFormat === mode) return;
    this.save.numberFormat = mode;
    setNumberFormatMode(mode);
    this.scheduleSave();
    this.emitState();
  }

  private pushLog(text: string, tone: CombatLogEntry['tone']): void {
    if (!this.runtime) return;
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    this.runtime.logs.unshift({
      id: this.logId++,
      time: `${hh}:${mm}:${ss}`,
      text,
      tone,
    });
    if (this.runtime.logs.length > 40) {
      this.runtime.logs.length = 40;
    }
  }

  private unlockEligibleSkills(): void {
    const maxSlots = this.stats.maxEquippedSkills;
    for (const id of SKILL_ORDER) {
      if (this.save.skills[id] === 0 && isSkillUnlocked(this.save, id)) {
        this.save.skills[id] = 1;
        if (
          SKILLS[id].kind === 'active' &&
          this.save.equippedSkills.length < maxSlots &&
          !this.save.equippedSkills.includes(id as ActiveSkillId)
        ) {
          this.save.equippedSkills.push(id as ActiveSkillId);
        }
        this.pushLog(`领悟【${SKILLS[id].name}】`, 'realm');
      }
    }
  }

  /** 非渡劫瓶颈期自动消耗修为晋升道行等级；到达每 100 级渡劫节点停下等待手动渡劫 */
  private processAutoLevelUps(emitLogs = true, recomputeStats = true): void {
    let leveled = false;
    let guard = 0;
    while (guard < 200 && !isAtTribulationCap(this.save.playerLevel, this.save.tribulationStage)) {
      const req = getQiRequired(this.save.playerLevel, this.save.tribulationStage);
      if (this.save.qi.lt(req)) break;
      this.save.qi = decSub(this.save.qi, req);
      this.save.playerLevel += 1;
      leveled = true;
      guard += 1;
    }
    if (leveled) {
      this.unlockEligibleSkills();
      if (recomputeStats) {
        this.powerDeltaEvaluator = null;
        this.invalidateNavBadgesCache();
        this.stats = computePlayerStats(this.save);
        if (this.runtime) {
          this.runtime.playerHp = decMin(
            this.stats.maxHp,
            decAdd(this.runtime.playerHp, decRound(this.stats.maxHp.mul(0.2)))
          );
        }
      }
      if (emitLogs) {
        this.pushLog(`晋升 ${getRealmDisplay(this.save.playerLevel)}`, 'realm');
      }
    }
  }

  private ensureWorldState(): void {
    if (!this.save.natalArtifact) {
      this.save.natalArtifact = createDefaultNatalArtifact();
    }
    if (!Array.isArray(this.save.natalArtifact.inscriptions)) {
      this.save.natalArtifact.inscriptions = [];
    }
    if (!Array.isArray(this.save.natalArtifact.unlockedInscriptions)) {
      this.save.natalArtifact.unlockedInscriptions = [];
    }
    if (!this.save.cave) {
      this.save.cave = createDefaultCaveAbode();
    }
    if (!this.save.cave.elixirs) {
      this.save.cave.elixirs = createDefaultCaveAbode().elixirs;
    }
    if (!this.save.cave.autoElixirs) {
      this.save.cave.autoElixirs = createDefaultCaveAbode().autoElixirs;
    }
    if (!Array.isArray(this.save.cave.expeditions)) {
      this.save.cave.expeditions = [];
    }
    this.save.artifactEssence = decFloor(safeDec(this.save.artifactEssence, 0));
    if (!Array.isArray(this.save.tempBuffs)) {
      this.save.tempBuffs = [];
    }
    if (!Array.isArray(this.save.completedVows)) {
      this.save.completedVows = [];
    }
    if (!Array.isArray(this.save.encounterHistory)) {
      this.save.encounterHistory = [];
    }
    if (this.save.encounterSlips === undefined) {
      this.save.encounterSlips = 1;
    }
    if (this.save.encounterTimerSec === undefined) {
      this.save.encounterTimerSec = 0;
    }
    if (this.save.totalEncounters === undefined) {
      this.save.totalEncounters = 0;
    }
    if (!Array.isArray(this.save.buildLoadouts) || this.save.buildLoadouts.length !== 3) {
      const raw = Array.isArray(this.save.buildLoadouts) ? this.save.buildLoadouts : [];
      this.save.buildLoadouts = [raw[0] ?? null, raw[1] ?? null, raw[2] ?? null];
    }
    if (
      this.save.activeBuildSlot !== 0 &&
      this.save.activeBuildSlot !== 1 &&
      this.save.activeBuildSlot !== 2
    ) {
      this.save.activeBuildSlot = null;
    } else if (!this.save.buildLoadouts[this.save.activeBuildSlot]) {
      this.save.activeBuildSlot = null;
    }
    if (!this.save.sect) {
      this.save.sect = createDefaultSectState();
    } else {
      if (!this.save.sect.name || typeof this.save.sect.name !== 'string') {
        this.save.sect.name = DEFAULT_SECT_NAME;
      }
      if (!isValidSectDoctrineId(this.save.sect.doctrine)) {
        this.save.sect.doctrine = 'slack_sect';
      }
      this.save.sect.daoYun = decMax(ZERO, safeDec(this.save.sect.daoYun, 0));
      if (!this.save.sect.disciples) {
        this.save.sect.disciples = createDefaultSectState().disciples;
      } else {
        for (const did of SECT_DISCIPLE_ORDER) {
          const lv = this.save.sect.disciples[did];
          if (typeof lv !== 'number' || !Number.isFinite(lv) || lv < 0) {
            this.save.sect.disciples[did] = 0;
          }
        }
      }
      if (!Array.isArray(this.save.sect.laws)) {
        this.save.sect.laws = [];
      }
      if (
        this.save.sect.subArtifactId &&
        (!isValidNatalArtifactId(this.save.sect.subArtifactId) ||
          this.save.sect.subArtifactId === this.save.natalArtifact?.id ||
          !hasSectLaw(this.save, 'dual_artifact'))
      ) {
        this.save.sect.subArtifactId = null;
      }
    }
    this.save.bounties = sanitizeBounties(this.save.bounties, this.save);
  }

  private getElixirDurationMult(): number {
    return this.save.sect?.founded
      ? (SECT_DOCTRINES[this.save.sect.doctrine]?.elixirDurationMult ?? 1)
      : 1;
  }

  private isBuildSlotMatchingCurrent(slot: BuildLoadoutSlot | null): boolean {
    if (!slot) return false;
    if (slot.daoHeart !== (this.save.daoHeart ?? 'none')) return false;
    if (slot.mainRoot !== (this.save.mainRoot ?? 'metal')) return false;
    if (slot.loadoutPreset !== (this.save.loadoutPreset ?? 'balanced')) return false;
    if (slot.natalArtifactId !== this.save.natalArtifact?.id) return false;
    if (slot.caveArrayFocus !== this.save.cave?.arrayFocus) return false;
    const eqSkills = this.save.equippedSkills;
    if (slot.equippedSkills.length !== eqSkills.length) return false;
    for (let i = 0; i < eqSkills.length; i += 1) {
      if (slot.equippedSkills[i] !== eqSkills[i]) return false;
    }
    const actPets = this.save.activePets;
    if (slot.activePets.length !== actPets.length) return false;
    const petSet = new Set(actPets);
    for (const p of slot.activePets) {
      if (!petSet.has(p)) return false;
    }
    const eqInsc = this.save.natalArtifact?.inscriptions ?? [];
    if (slot.inscriptions.length !== eqInsc.length) return false;
    const inscSet = new Set(eqInsc);
    for (const iid of slot.inscriptions) {
      if (!inscSet.has(iid)) return false;
    }
    return true;
  }

  private syncActiveBuildSlot(): void {
    this.ensureWorldState();
    const slots = this.save.buildLoadouts!;
    const cur = this.save.activeBuildSlot;
    if (cur !== null && cur !== undefined && this.isBuildSlotMatchingCurrent(slots[cur])) {
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      if (this.isBuildSlotMatchingCurrent(slots[i])) {
        this.save.activeBuildSlot = i;
        return;
      }
    }
    this.save.activeBuildSlot = null;
  }

  private upsertTempBuff(buff: TempBuffState): void {
    this.ensureWorldState();
    const list = this.save.tempBuffs!;
    const idx = list.findIndex((b) => b.id === buff.id);
    if (idx >= 0) {
      list[idx] = { ...buff };
    } else {
      if (list.length >= 16) list.shift();
      list.push({ ...buff });
    }
  }

  private calcWorldEssenceBase(floor: number): Decimal {
    const f = Math.max(1, floor);
    const early = Math.min(f, 100);
    const mid = Math.min(Math.max(0, f - 100), 500);
    const late = Math.max(0, f - 600);
    return D(20 + f * 0.85)
      .mul(Decimal.pow(1.005, early))
      .mul(Decimal.pow(1.002, mid))
      .mul(Decimal.pow(1.0005, late));
  }

  private tick(dt: number): void {
    let statsDirty = false;

    // 0. 宗门演武冷却与天降聚灵金珠生命周期
    if ((this.runtime.sectSparCd ?? 0) > 0) {
      this.runtime.sectSparCd = Math.max(0, (this.runtime.sectSparCd ?? 0) - dt);
    }
    if (this.runtime.recoveringTimer <= 0) {
      const orb = this.runtime.goldenOrb;
      if (orb?.active) {
        orb.age += dt;
        orb.x += orb.vx * dt;
        orb.phase += dt * 2.4;
        orb.y = Math.max(0.18, Math.min(0.36, 0.27 + Math.sin(orb.phase) * 0.07));
        if (orb.age >= orb.duration) {
          this.runtime.goldenOrb = null;
          this.runtime.goldenOrbCooldown = 55 + Math.random() * 35;
        }
      } else {
        this.runtime.goldenOrbCooldown = (this.runtime.goldenOrbCooldown ?? 25) - dt;
        if (this.runtime.goldenOrbCooldown <= 0) {
          const fromLeft = Math.random() < 0.5;
          const phase = Math.random() * Math.PI * 2;
          this.runtime.goldenOrb = {
            active: true,
            x: fromLeft ? -0.04 : 1.04,
            vx: (fromLeft ? 1.08 : -1.08) / 14,
            y: Math.max(0.18, Math.min(0.36, 0.27 + Math.sin(phase) * 0.07)),
            age: 0,
            duration: 14,
            phase,
            kind: Math.random() < 0.7 ? 'gold' : 'jade',
          };
        }
      }
    }

    // 1. 临时丹药/奇遇 Buff 倒计时（仅当有 Buff 实际过期时才重算面板）
    const buffs = this.save.tempBuffs!;
    if (buffs.length > 0) {
      let expired = false;
      for (let i = buffs.length - 1; i >= 0; i -= 1) {
        buffs[i].remainingSec -= dt;
        if (buffs[i].remainingSec <= 0) {
          buffs.splice(i, 1);
          expired = true;
        }
      }
      if (expired) {
        statsDirty = true;
        this.scheduleSave();
      }
    }

    // 2. 洞府自动服丹（遭遇妖王或试炼且勾选自动服丹、库存>0、当前无该丹药加持时自动服用）
    if (
      this.runtime.recoveringTimer <= 0 &&
      (this.runtime.activeChallenge !== null ||
        this.runtime.enemies.some((e) => e.hp.gt(0) && e.isBoss))
    ) {
      const cave = this.save.cave!;
      for (const eid of TACTICAL_ELIXIR_ORDER) {
        if (!cave.autoElixirs[eid] || (cave.elixirs[eid] ?? 0) <= 0) continue;
        const buffId = `elixir_${eid}`;
        if (!buffs.some((b) => b.id === buffId && b.remainingSec > 0)) {
          cave.elixirs[eid] -= 1;
          const def = TACTICAL_ELIXIRS[eid];
          const b = def.createBuff();
          b.remainingSec = Math.round(b.remainingSec * this.getElixirDurationMult());
          this.upsertTempBuff(b);
          statsDirty = true;
          this.pushLog(`自动服用【${def.name}】！激活【${b.label}】`, 'realm');
          this.scheduleSave();
        }
      }
    }

    if (statsDirty) {
      this.recomputeStatsPreserveHp();
      statsDirty = false;
    }

    stepCombat(dt, this.save, this.runtime, this.stats, {
      onVisual: (ev) => this.emitVisual(ev),
      onLog: (text, tone) => this.pushLog(text, tone),
      onItemDrop: (item, salvaged, stones) => {
        if (!salvaged) {
          this.invalidateBagEvalCache();
        }
        const rName = RARITIES[item.rarity].name;
        if (salvaged) {
          this.pushLog(`炼化 ${rName}【${item.name}】 +${formatNum(stones)}灵石`, 'normal');
        } else if (item.rarity >= 2) {
          this.pushLog(`掉落 ${rName} Lv.${item.itemLevel}【${item.name}】`, 'loot');
        }
      },
      onStatsDirty: () => {
        statsDirty = true;
      },
      evalEquipDelta: this.getPowerDeltaEvaluator(),
      onBountyProgress: (k, d) => this.progressBounty(k, d),
    });
    if (statsDirty) {
      this.recomputeStatsPreserveHp();
      this.achievementCheckTimer = 0;
      this.checkAchievements(false);
    }

    // 3. 奇遇玉简定时凝聚（受洞府聚气阵加速）+ 每突破 50 层里程碑赠 1 枚玉简
    const maxSlips = this.stats.maxEncounterSlips;
    const curMilestone = Math.floor((this.save.maxFloor ?? 1) / 50) * 50;
    if (curMilestone > this.lastMilestoneFloor) {
      const gainedMilestones = Math.floor((curMilestone - this.lastMilestoneFloor) / 50);
      this.lastMilestoneFloor = curMilestone;
      const curSlipsNow = this.save.encounterSlips ?? 0;
      if (curSlipsNow < maxSlips) {
        const add = Math.min(maxSlips - curSlipsNow, gainedMilestones);
        this.save.encounterSlips = curSlipsNow + add;
        this.emitVisual({ type: 'encounter_ready', label: '机缘玉简已成！' });
        this.pushLog(`突破第 ${curMilestone} 层里程碑，获赠 ${add} 枚【奇遇玉简】！`, 'loot');
        this.scheduleSave();
      }
    }

    const caveFocus = this.save.cave?.arrayFocus ?? 'qi';
    const encSpeed = 1 + (CAVE_ARRAYS[caveFocus]?.encounterSpeedBonus ?? 0);
    if ((this.save.encounterSlips ?? 0) < maxSlips) {
      this.save.encounterTimerSec = (this.save.encounterTimerSec ?? 0) + dt * encSpeed;
      while (
        this.save.encounterTimerSec >= ENCOUNTER_INTERVAL_SEC &&
        (this.save.encounterSlips ?? 0) < maxSlips
      ) {
        this.save.encounterTimerSec -= ENCOUNTER_INTERVAL_SEC;
        this.save.encounterSlips = (this.save.encounterSlips ?? 0) + 1;
        this.emitVisual({ type: 'encounter_ready', label: '机缘玉简已成！' });
        this.pushLog('秘境灵机涌动，凝聚 1 枚【奇遇玉简】！', 'loot');
        this.scheduleSave();
      }
    } else if (hasSectLaw(this.save, 'auto_encounter_refine')) {
      this.save.encounterTimerSec = (this.save.encounterTimerSec ?? 0) + dt * encSpeed;
      if (this.save.encounterTimerSec >= ENCOUNTER_INTERVAL_SEC) {
        const floor = Math.max(1, this.save.maxFloor || this.save.floor || 1);
        const doc = this.save.sect?.founded ? SECT_DOCTRINES[this.save.sect.doctrine] : null;
        const disc = getSectDiscipleBonuses(this.save.sect);
        const essBoost = 1 + (doc?.essenceGainBonus ?? 0) + disc.forgeEssenceBonus;
        const herbBoost = 1 + (doc?.herbGainBonus ?? 0) + disc.pillQiHerbBonus;
        let refined = 0;
        let totalEss: Decimal = ZERO;
        let totalHerbs: Decimal = ZERO;
        while (this.save.encounterTimerSec >= ENCOUNTER_INTERVAL_SEC && refined < 20) {
          this.save.encounterTimerSec -= ENCOUNTER_INTERVAL_SEC;
          const essGain = decMax(5, decRound(this.calcWorldEssenceBase(floor).mul(1.8 * essBoost)));
          const herbGain = decMax(4, decRound(decMul(getFieldMobHerb(floor), 18 * herbBoost)));
          totalEss = decAdd(totalEss, essGain);
          totalHerbs = decAdd(totalHerbs, herbGain);
          refined += 1;
        }
        if (refined > 0) {
          this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), totalEss);
          this.save.herbs = decAdd(this.save.herbs, totalHerbs);
          this.pushLog(
            `奇遇玉简溢流化韵：+${formatNum(totalEss)} 灵韵 · +${formatNum(totalHerbs)} 灵草`,
            'loot'
          );
          this.scheduleSave();
        }
      }
    } else {
      this.save.encounterTimerSec = 0;
    }

    // 3.5 V1.0 宗门被动道韵产出与全部自动化法则运转
    if (this.save.sect?.founded) {
      if (this.stats.sectDaoYunPerMin.gt(0)) {
        this.save.sect.daoYun = decAdd(
          safeDec(this.save.sect.daoYun, 0),
          this.stats.sectDaoYunPerMin.mul(dt / 60)
        );
      }

      // 自动巡山重派（每 2s 检查已完成巡山，静默收菜并原路再派）
      if (hasSectLaw(this.save, 'auto_expedition')) {
        this.autoExpeditionTimer += dt;
        if (this.autoExpeditionTimer >= 2.0) {
          this.autoExpeditionTimer = 0;
          const cave = this.save.cave!;
          const now = Date.now();
          const completedPairs = cave.expeditions
            .filter((ex) => now >= ex.startedAt + ex.durationSec * 1000)
            .map((ex) => ({ zoneId: ex.zoneId, petId: ex.petId }));
          if (completedPairs.length > 0) {
            const res = this.claimReadyExpeditions(true);
            const speedBonus = SECT_DOCTRINES[this.save.sect.doctrine]?.expeditionSpeedBonus ?? 0;
            let redispatched = 0;
            for (const pair of completedPairs) {
              if (
                cave.expeditions.length < this.stats.maxExpeditionSlots &&
                (this.save.pets[pair.petId] ?? 0) > 0 &&
                !this.save.activePets.includes(pair.petId) &&
                !cave.expeditions.some((ex) => ex.petId === pair.petId)
              ) {
                const zone = EXPEDITION_ZONES[pair.zoneId];
                const durationSec = Math.max(60, Math.round(zone.durationSec / (1 + speedBonus)));
                cave.expeditions.push({
                  zoneId: pair.zoneId,
                  petId: pair.petId,
                  startedAt: now,
                  durationSec,
                });
                redispatched += 1;
              }
            }
            this.pushLog(
              `宗门自动巡山（${res.claimed} 队归来并重派 ${redispatched} 队）：${res.summary}`,
              'loot'
            );
            this.scheduleSave();
          }
        }
      } else {
        this.autoExpeditionTimer = 0;
      }

      // 宗门秘库供奉（每 30s 自动供奉 1 件同层高品装备，走自动炼化链路）
      if (hasSectLaw(this.save, 'auto_sect_tribute')) {
        this.sectTributeTimer += dt;
        if (this.sectTributeTimer >= 30) {
          this.sectTributeTimer %= 30;
          const tributeItem = generateEquipment(
            this.save,
            this.save.floor,
            this.stats.dropLuck + 0.35,
            {
              minRarity: 2,
              isBossOrForge: true,
              wishSetId: this.save.forgeWishSet ?? null,
            }
          );
          const res = addItemToBagOrSalvage(this.save, tributeItem, this.getPowerDeltaEvaluator());
          const rName = RARITIES[tributeItem.rarity].name;
          if (res.salvaged) {
            this.pushLog(
              `宗门秘库供奉：${rName}【${tributeItem.name}】自动炼化 +${formatNum(res.stones)}灵石`,
              'normal'
            );
          } else {
            this.invalidateBagEvalCache();
            if (tributeItem.rarity >= 8) {
              this.emitVisual({
                type: 'loot_drop',
                targetSlot: 0,
                rarity: tributeItem.rarity,
                label: tributeItem.name,
                itemId: tributeItem.id,
              });
            }
            this.pushLog(
              `宗门秘库供奉：获赠 ${rName} Lv.${tributeItem.itemLevel}【${tributeItem.name}】`,
              'loot'
            );
          }
          this.scheduleSave();
        }
      } else {
        this.sectTributeTimer = 0;
      }

      // 无尽御剑跃迁（每 5s 额外凝练宗门道韵）
      if (hasSectLaw(this.save, 'sect_leap_boost')) {
        this.sectLeapDaoYunTimer += dt;
        if (this.sectLeapDaoYunTimer >= 5) {
          this.sectLeapDaoYunTimer %= 5;
          const bonusDaoYun = getSectBossDaoYunDrop(this.save.floor).mul(0.35);
          this.save.sect.daoYun = decAdd(safeDec(this.save.sect.daoYun, 0), bonusDaoYun);
        }
      } else {
        this.sectLeapDaoYunTimer = 0;
      }
    } else {
      this.autoExpeditionTimer = 0;
      this.sectTributeTimer = 0;
      this.sectLeapDaoYunTimer = 0;
    }

    // 4. 天道誓约达成检测
    if (
      this.save.activeVow &&
      (this.save.floor >= this.save.activeVow.targetFloor ||
        this.save.maxFloor >= this.save.activeVow.targetFloor)
    ) {
      const completedId = this.save.activeVow.id;
      const vowDef = HEAVENLY_VOWS[completedId];
      if (!this.save.completedVows!.includes(completedId)) {
        this.save.completedVows!.push(completedId);
      }
      this.save.activeVow = null;
      this.recomputeStatsPreserveHp();
      this.emitVisual({
        type: 'breakthrough',
        label: `天道誓约圆满 · ${vowDef.name}`,
      });
      this.pushLog(
        `天道誓约【${vowDef.name}】圆满达成！永久解锁：${vowDef.rewardText}（全局誓约倍率 ×${formatNum(this.stats.vowMult)}）`,
        'realm'
      );
      this.scheduleSave(true);
      this.emitState();
    }

    if (this.disguised) {
      this.save.stealthSeconds = (this.save.stealthSeconds ?? 0) + dt;
      this.stealthSessionSec += dt;
    }

    this.processAutoLevelUps(true);

    this.achievementCheckTimer += dt;
    if (this.achievementCheckTimer >= 2.0) {
      this.achievementCheckTimer = 0;
      this.checkAchievements(false);
    }

    // 炼气二重（Lv.100）或已完成兵解飞升起支持自动渡劫；重爬历史已渡之劫 0.15s 极速必成，新劫沿用 1.5s 与连败保底
    if (
      (this.save.playerLevel >= AUTO_BREAKTHROUGH_UNLOCK_LEVEL || (this.save.ascensionCount ?? 0) > 0) &&
      this.save.autoBreakthrough &&
      this.canBreakthrough()
    ) {
      const isAlreadyCleared = this.save.tribulationStage < (this.save.highestTribulationStage ?? 0);
      const interval = isAlreadyCleared ? 0.15 : 1.5;
      this.autoBreakTimer += dt;
      if (this.autoBreakTimer >= interval) {
        this.autoBreakTimer = 0;
        this.breakthrough();
      }
    } else {
      this.autoBreakTimer = 0;
    }

    this.dpsTimer += dt;
    if (this.dpsTimer >= 1.5) {
      const instant = this.runtime.dpsWindowDamage.div(this.dpsTimer);
      this.runtime.dpsSample = this.runtime.dpsSample.eq(0)
        ? instant
        : this.runtime.dpsSample.mul(0.65).add(instant.mul(0.35));
      this.runtime.dpsWindowDamage = ZERO;
      this.dpsTimer = 0;
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 25.0) {
      this.saveTimer = 0;
      this.saveDirty = true;
      this.flushSaveIdle();
    }

    this.uiNotifyTimer += dt;
    if (!this.disguised && this.uiNotifyTimer >= 0.16) {
      this.uiNotifyTimer = 0;
      this.emitState();
    }
  }

  private recomputeStatsPreserveHp(): void {
    const oldMaxHp = this.stats.maxHp;
    const prevHp = this.runtime.playerHp;
    const hpRatio = oldMaxHp.gt(0)
      ? Math.max(0, Math.min(1, decRatio(prevHp, oldMaxHp, 1)))
      : 1;
    this.powerDeltaEvaluator = null;
    this.invalidateNavBadgesCache();
    this.stats = computePlayerStats(this.save);
    if (prevHp.lte(0)) {
      this.runtime.playerHp = ZERO;
    } else {
      const scaled = decRound(this.stats.maxHp.mul(hpRatio));
      this.runtime.playerHp = decMin(this.stats.maxHp, scaled.gt(0) ? scaled : prevHp);
    }
  }

  private checkAchievements(silent = false): void {
    const { newlyUnlockedAchievements, newlyUnlockedSkins } = evaluateAchievementsAndSkins(this.save);
    if (newlyUnlockedAchievements.length === 0 && newlyUnlockedSkins.length === 0) {
      return;
    }
    if (!silent) {
      this.unseenAchievements += newlyUnlockedAchievements.length + newlyUnlockedSkins.length;
      for (const a of newlyUnlockedAchievements) {
        this.pushLog(`达成成就【${a.name}】`, 'realm');
      }
      for (const sk of newlyUnlockedSkins) {
        this.pushLog(`解锁道尊法相【${sk.name}】！可前往「仙途」换装`, 'realm');
      }
    }
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
  }

  getNavigationBadges(): NavigationBadges {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.navBadgesCache && nowMs - this.navBadgesCache.at < 400) {
      return this.navBadgesCache.value;
    }

    const stones = this.save.stones;
    const herbs = this.save.herbs;

    const bagUpgrades = this.save.bag.length > 0 ? this.getCachedBagEval().upgradesCount : 0;

    let activeReady = false;
    for (const id of ACTIVE_SKILL_ORDER) {
      if (!isSkillUnlocked(this.save, id)) continue;
      const lv = this.save.skills[id] ?? 0;
      if (lv < SKILLS[id].maxLevel && stones.gte(getSkillUpgradeCost(id, lv))) {
        activeReady = true;
        break;
      }
    }

    let passiveReady = false;
    for (const id of PASSIVE_SKILL_ORDER) {
      if (!isSkillUnlocked(this.save, id)) continue;
      const lv = this.save.skills[id] ?? 0;
      if (lv < SKILLS[id].maxLevel && stones.gte(getSkillUpgradeCost(id, lv))) {
        passiveReady = true;
        break;
      }
    }

    let petsReady = false;
    for (const id of PET_ORDER) {
      if (!isPetUnlocked(this.save, id)) continue;
      const lv = this.save.pets[id] ?? 0;
      if (lv < INFINITE_UPGRADE_CAP && stones.gte(getPetUpgradeCost(id, lv))) {
        petsReady = true;
        break;
      }
    }
    const skillsReady = activeReady || passiveReady || petsReady;

    let rootsReady = false;
    for (const id of ELEMENT_ROOT_ORDER) {
      const lv = this.save.roots[id] ?? 0;
      if (lv < INFINITE_UPGRADE_CAP && stones.gte(getRootUpgradeCost(lv))) {
        rootsReady = true;
        break;
      }
    }

    let pillsReady = false;
    for (const id of PILL_ORDER) {
      if (!isPillUnlocked(this.save, id)) continue;
      const eaten = this.save.pills[id] ?? 0;
      if (eaten >= PILLS[id].maxCount) continue;
      const cost = getPillCost(id, eaten);
      if (herbs.gte(cost.herbs) && stones.gte(cost.stones)) {
        pillsReady = true;
        break;
      }
    }
    const cultivateReady = rootsReady || pillsReady;

    let enhanceReady = false;
    for (const slot of SLOT_ORDER) {
      const lv = this.save.slotEnhance[slot] ?? 0;
      if (lv < INFINITE_UPGRADE_CAP && stones.gte(getSlotEnhanceCost(lv))) {
        enhanceReady = true;
        break;
      }
    }

    const cp = this.stats.combatPower;
    const nextTower = (this.save.towerCleared ?? 0) + 1;
    const nextHerb = (this.save.herbCleared ?? 0) + 1;
    const nextSword = (this.save.swordCleared ?? 0) + 1;
    const nextHunt = (this.save.huntCleared ?? 0) + 1;
    const trialsReady =
      (nextTower <= TOWER_STAGES.length &&
        decRatio(cp, getTrialRecommendedPower('tower', nextTower)) >= 0.95) ||
      (nextHerb <= HERB_TRIALS.length &&
        decRatio(cp, getTrialRecommendedPower('herb', nextHerb)) >= 0.95) ||
      (nextSword <= SWORD_TRIALS.length &&
        decRatio(cp, getTrialRecommendedPower('sword', nextSword)) >= 0.95) ||
      (nextHunt <= HUNT_TRIALS.length &&
        decRatio(cp, getTrialRecommendedPower('hunt', nextHunt)) >= 0.95);

    const pv = calcAscensionPreview(this.save);
    const ascensionReady = pv.canAscend && pv.pointsGain > 0;

    const encounterSlips = this.save.encounterSlips ?? 0;
    const now = Date.now();
    const expeditionsReady = (this.save.cave?.expeditions ?? []).filter(
      (ex) => now - ex.startedAt >= ex.durationSec * 1000
    ).length;
    const essence = safeDec(this.save.artifactEssence, 0);
    const artLv = this.save.natalArtifact?.level ?? 0;
    const artifactReady = essence.gte(getArtifactUpgradeCost(artLv));
    const veinLv = this.save.cave?.veinLevel ?? 0;
    const canUpgradeVein = stones.gte(getCaveVeinCost(veinLv));
    const sect = this.save.sect;
    const canFoundSect = isSectUnlocked(this.save) && !sect?.founded;
    const sectDaoYun = safeDec(sect?.daoYun, 0);
    const canUnlockSectLaw = Boolean(
      sect?.founded &&
        SECT_LAW_ORDER.some((id) => !sect.laws.includes(id) && sectDaoYun.gte(SECT_LAWS[id].costDaoYun))
    );
    const caveReady =
      expeditionsReady > 0 || artifactReady || canUpgradeVein || canFoundSect || canUnlockSectLaw;

    const badges: NavigationBadges = {
      bagUpgrades,
      skillsReady,
      activeReady,
      passiveReady,
      petsReady,
      rootsReady,
      pillsReady,
      cultivateReady,
      enhanceReady,
      trialsReady,
      ascensionReady,
      ascensionPoints: pv.pointsGain,
      ascensionIsRecord: pv.recordPointsGain > 0,
      encounterSlips,
      expeditionsReady,
      artifactReady,
      caveReady,
    };
    this.navBadgesCache = { at: nowMs, value: badges };
    return badges;
  }

  getUnseenAchievementCount(): number {
    return this.unseenAchievements;
  }

  markAchievementsSeen(): void {
    if (this.unseenAchievements === 0) return;
    this.unseenAchievements = 0;
    this.emitState();
  }

  equipSkin(skinId: PlayerSkinId): boolean {
    if (skinId !== 'default' && !(this.save.unlockedSkins ?? []).includes(skinId)) {
      return false;
    }
    this.save.activeSkin = skinId;
    this.pushLog(`已切换法相【${getPlayerSkin(skinId).name}】`, 'realm');
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  redeemCode(rawCode: string): {
    ok: boolean;
    message: string;
    title?: string;
    rewards?: string[];
  } {
    const norm = normalizeRedeemCode(rawCode);
    if (!norm) {
      return { ok: false, message: '请输入兑换码' };
    }
    const def = findRedeemCode(norm);
    if (!def) {
      return { ok: false, message: '兑换码无效或不存在' };
    }
    if (!Array.isArray(this.save.redeemedCodes)) {
      this.save.redeemedCodes = [];
    }
    if (this.save.redeemedCodes.includes(def.code)) {
      return { ok: false, message: '该兑换码当前存档已领取过' };
    }

    const rewards: string[] = [];
    if (def.stones && def.stones > 0) {
      this.save.stones = decAdd(this.save.stones, def.stones);
      rewards.push(`灵石 +${formatNum(def.stones)}`);
    }
    if (def.herbs && def.herbs > 0) {
      this.save.herbs = decAdd(this.save.herbs, def.herbs);
      rewards.push(`灵草 +${formatNum(def.herbs)}`);
    }
    if (def.talentPoints && def.talentPoints > 0) {
      this.save.ascensionPoints = (this.save.ascensionPoints ?? 0) + def.talentPoints;
      rewards.push(`星图道果 +${def.talentPoints}`);
    }
    if (def.skinId && PLAYER_SKINS[def.skinId]) {
      if (!Array.isArray(this.save.unlockedSkins)) {
        this.save.unlockedSkins = ['default'];
      }
      if (!this.save.unlockedSkins.includes(def.skinId)) {
        this.save.unlockedSkins.push(def.skinId);
      }
      if (def.autoEquipSkin) {
        this.save.activeSkin = def.skinId;
      }
      rewards.push(`限定法相【${PLAYER_SKINS[def.skinId].name}】`);
    }

    this.save.redeemedCodes.push(def.code);
    this.recomputeStatsPreserveHp();
    this.checkAchievements(false);
    const summary = rewards.length > 0 ? rewards.join(' · ') : '专属礼遇';
    this.pushLog(`兑换【${def.title}】成功：${summary}`, 'realm');
    this.scheduleSave(true);
    this.emitState();
    return {
      ok: true,
      message: `兑换成功！获得 ${summary}`,
      title: def.title,
      rewards,
    };
  }

  /** 支持每行一个（或逗号/分号分隔）一次性批量兑换多个离线兑换码 */
  redeemCodesBatch(rawInput: string): {
    ok: boolean;
    message: string;
    succeeded: number;
    alreadyClaimed: number;
    invalid: number;
  } {
    const tokens = rawInput
      .split(/[\r\n,，;；]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (tokens.length === 0) {
      return {
        ok: false,
        message: '请输入兑换码（支持多行粘贴，每行一个）',
        succeeded: 0,
        alreadyClaimed: 0,
        invalid: 0,
      };
    }
    if (tokens.length === 1) {
      const single = this.redeemCode(tokens[0]);
      const msg = single.ok && single.title ? `【${single.title}】${single.message}` : single.message;
      const already = !single.ok && single.message.includes('已领取');
      return {
        ok: single.ok,
        message: msg,
        succeeded: single.ok ? 1 : 0,
        alreadyClaimed: already ? 1 : 0,
        invalid: !single.ok && !already ? 1 : 0,
      };
    }

    if (!Array.isArray(this.save.redeemedCodes)) {
      this.save.redeemedCodes = [];
    }
    const seenCanonical = new Set<string>();
    let succeeded = 0;
    let alreadyClaimed = 0;
    const invalidTokens: string[] = [];
    let totalStones: Decimal = ZERO;
    let totalHerbs: Decimal = ZERO;
    let totalTalentPoints = 0;
    const unlockedSkinNames: string[] = [];

    for (const raw of tokens) {
      const norm = normalizeRedeemCode(raw);
      if (!norm) continue;
      const def = findRedeemCode(norm);
      if (!def) {
        invalidTokens.push(raw.slice(0, 24));
        continue;
      }
      if (seenCanonical.has(def.code) || this.save.redeemedCodes.includes(def.code)) {
        alreadyClaimed += 1;
        seenCanonical.add(def.code);
        continue;
      }
      seenCanonical.add(def.code);
      if (def.stones && def.stones > 0) {
        this.save.stones = decAdd(this.save.stones, def.stones);
        totalStones = decAdd(totalStones, def.stones);
      }
      if (def.herbs && def.herbs > 0) {
        this.save.herbs = decAdd(this.save.herbs, def.herbs);
        totalHerbs = decAdd(totalHerbs, def.herbs);
      }
      if (def.talentPoints && def.talentPoints > 0) {
        this.save.ascensionPoints = (this.save.ascensionPoints ?? 0) + def.talentPoints;
        totalTalentPoints += def.talentPoints;
      }
      if (def.skinId && PLAYER_SKINS[def.skinId]) {
        if (!Array.isArray(this.save.unlockedSkins)) {
          this.save.unlockedSkins = ['default'];
        }
        if (!this.save.unlockedSkins.includes(def.skinId)) {
          this.save.unlockedSkins.push(def.skinId);
        }
        if (def.autoEquipSkin) {
          this.save.activeSkin = def.skinId;
        }
        unlockedSkinNames.push(PLAYER_SKINS[def.skinId].name);
      }
      this.save.redeemedCodes.push(def.code);
      succeeded += 1;
    }

    const rewardParts: string[] = [];
    if (totalStones.gt(0)) rewardParts.push(`灵石 +${formatNum(totalStones)}`);
    if (totalHerbs.gt(0)) rewardParts.push(`灵草 +${formatNum(totalHerbs)}`);
    if (totalTalentPoints > 0) rewardParts.push(`星图道果 +${formatNum(totalTalentPoints)}`);
    if (unlockedSkinNames.length > 0) rewardParts.push(`限定法相【${unlockedSkinNames.join('、')}】`);

    if (succeeded > 0) {
      this.recomputeStatsPreserveHp();
      this.checkAchievements(false);
      const rewardSummary = rewardParts.length > 0 ? rewardParts.join(' · ') : '专属礼遇';
      this.pushLog(`批量兑换成功 ${succeeded} 个：${rewardSummary}`, 'realm');
      this.scheduleSave(true);
      this.emitState();
    }

    const statusParts: string[] = [];
    if (succeeded > 0) statusParts.push(`成功 ${succeeded} 个`);
    if (alreadyClaimed > 0) statusParts.push(`已领过 ${alreadyClaimed} 个`);
    if (invalidTokens.length > 0) statusParts.push(`无效 ${invalidTokens.length} 个`);

    const lines: string[] = [`批量兑换完成：${statusParts.join(' · ')}`];
    if (rewardParts.length > 0) {
      lines.push(`共获得：${rewardParts.join(' · ')}`);
    }
    if (invalidTokens.length > 0) {
      const sample = invalidTokens.slice(0, 3).join('、');
      lines.push(`无效码：${sample}${invalidTokens.length > 3 ? ` 等 ${invalidTokens.length} 个` : ''}`);
    }

    return {
      ok: succeeded > 0,
      message: lines.join('\n'),
      succeeded,
      alreadyClaimed,
      invalid: invalidTokens.length,
    };
  }

  // ===== 玩家操作 =====

  dismissOfflineReport(): void {
    this.runtime.pendingOfflineReport = null;
    this.emitState();
  }

  canBreakthrough(): boolean {
    if (!isAtTribulationCap(this.save.playerLevel, this.save.tribulationStage)) return false;
    return this.save.qi.gte(getQiRequired(this.save.playerLevel, this.save.tribulationStage));
  }

  toggleAutoBreakthrough(): void {
    if (this.save.playerLevel < AUTO_BREAKTHROUGH_UNLOCK_LEVEL && (this.save.ascensionCount ?? 0) <= 0) return;
    this.save.autoBreakthrough = !this.save.autoBreakthrough;
    this.autoBreakTimer = 0;
    this.scheduleSave();
    this.emitState();
  }

  breakthrough(): boolean {
    if (!this.canBreakthrough()) return false;
    this.ensureWorldState();
    const cost = getQiRequired(this.save.playerLevel, this.save.tribulationStage);
    const isAlreadyCleared = this.save.tribulationStage < (this.save.highestTribulationStage ?? 0);
    // 若开启了破劫护心丹自动服用且非重爬已渡之劫，渡劫前自动服用 1 枚
    if (
      !isAlreadyCleared &&
      this.save.cave!.autoElixirs.tribulation_ward &&
      (this.save.cave!.elixirs.tribulation_ward ?? 0) > 0 &&
      !this.save.tempBuffs!.some((b) => b.id === 'elixir_tribulation_ward' && b.remainingSec > 0)
    ) {
      this.save.cave!.elixirs.tribulation_ward -= 1;
      const wardDef = TACTICAL_ELIXIRS.tribulation_ward;
      const wardBuff = wardDef.createBuff();
      wardBuff.remainingSec = Math.round(wardBuff.remainingSec * this.getElixirDurationMult());
      this.upsertTempBuff(wardBuff);
      this.recomputeStatsPreserveHp();
      this.pushLog(`渡劫前自动服用【${wardDef.name}】！成功率 +25% 且失败免损修为`, 'realm');
    }
    const streak = this.save.breakthroughFailStreak ?? 0;
    const cfg = getBreakthroughConfig(this.save.playerLevel, streak);
    const tribBuffBonus = summarizeTempBuffs(this.save.tempBuffs).tribulationRateBonus;
    const successRate = isAlreadyCleared ? 1 : Math.min(1, cfg.successRate + tribBuffBonus);

    if (Math.random() >= successRate) {
      const hasWard = tribBuffBonus > 0;
      const loss = hasWard ? ZERO : decMax(ONE, decRound(cost.mul(cfg.failLossRatio)));
      if (loss.gt(0)) {
        this.save.qi = decSub(this.save.qi, loss);
      }
      this.save.breakthroughFailStreak = streak + 1;
      const nextRatePct = Math.round(
        Math.min(
          1,
          getBreakthroughConfig(this.save.playerLevel, this.save.breakthroughFailStreak).successRate +
            tribBuffBonus
        ) * 100
      );
      if (hasWard) {
        this.pushLog(`破劫护心丹护体！渡劫未成但修为毫发无损（下次概率升至 ${nextRatePct}%）`, 'system');
        this.emitVisual({ type: 'breakthrough_fail', label: '护心免损' });
      } else {
        const pct = Math.round(cfg.failLossRatio * 100);
        this.pushLog(`渡劫失败，损耗 ${pct}% 修为（下次概率升至 ${nextRatePct}%）`, 'system');
        this.emitVisual({ type: 'breakthrough_fail', label: `渡劫失败 -${pct}%` });
      }
      this.scheduleSave();
      this.emitState();
      return false;
    }

    const prevLevel = this.save.playerLevel;
    this.save.qi = decSub(this.save.qi, cost);
    this.save.breakthroughFailStreak = 0;
    this.save.playerLevel += 1;
    this.save.tribulationStage = Math.max(
      this.save.tribulationStage + 1,
      Math.floor(this.save.playerLevel / 100)
    );
    this.save.highestTribulationStage = Math.max(
      this.save.highestTribulationStage ?? 0,
      this.save.tribulationStage
    );

    if (prevLevel < AUTO_BREAKTHROUGH_UNLOCK_LEVEL && this.save.playerLevel >= AUTO_BREAKTHROUGH_UNLOCK_LEVEL) {
      this.save.autoBreakthrough = true;
      this.pushLog(`踏入炼气二重，解锁自动渡劫`, 'realm');
    }

    this.processAutoLevelUps(false, false);
    this.unlockEligibleSkills();
    this.powerDeltaEvaluator = null;
    this.invalidateNavBadgesCache();
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = this.stats.maxHp;

    const realmDisplay = getRealmDisplay(this.save.playerLevel);
    this.pushLog(`渡劫 → ${realmDisplay}`, 'realm');
    this.checkAchievements(false);
    this.runtime.playerHp = this.stats.maxHp;
    this.emitVisual({ type: 'breakthrough', label: `渡劫 · ${realmDisplay}` });
    if (cfg.isMajor) {
      this.emitVisual({ type: 'tribulation_storm', label: realmDisplay });
    }
    this.scheduleSave();
    this.emitState();
    return true;
  }

  castSkillManual(skillId: ActiveSkillId): void {
    let statsDirty = false;
    const ok = tryCastSkill(skillId, this.save, this.runtime, this.stats, {
      onVisual: (ev) => this.emitVisual(ev),
      onLog: (text, tone) => this.pushLog(text, tone),
      onItemDrop: (item, salvaged, stones) => {
        if (!salvaged) {
          this.invalidateBagEvalCache();
        }
        const rName = RARITIES[item.rarity].name;
        if (salvaged) {
          this.pushLog(`炼化 ${rName}【${item.name}】 +${formatNum(stones)}灵石`, 'normal');
        } else if (item.rarity >= 2) {
          this.pushLog(`掉落 ${rName} Lv.${item.itemLevel}【${item.name}】`, 'loot');
        }
      },
      onStatsDirty: () => {
        statsDirty = true;
      },
      evalEquipDelta: this.getPowerDeltaEvaluator(),
      onBountyProgress: (k, d) => this.progressBounty(k, d),
    });
    if (statsDirty) {
      this.recomputeStatsPreserveHp();
      this.achievementCheckTimer = 0;
      this.checkAchievements(false);
    }
    this.processAutoLevelUps(true);
    if (ok) this.emitState();
  }

  /** V1.1 互动点击画布触发「指尖剑气」（120ms 节流，支持点怪定向、充能剑势与减冷） */
  triggerFingerSword(preferredSlot?: number, clickX?: number, clickY?: number): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastFingerSwordAt < 120) return false;
    const aliveBefore = this.runtime.enemies.reduce((acc, e) => (e.hp.gt(0) ? acc + 1 : acc), 0);
    const feverBefore = (this.runtime.feverTimer ?? 0) > 0;
    let statsDirty = false;

    const ok = performFingerSwordStrike(
      this.save,
      this.runtime,
      this.stats,
      {
        onVisual: (ev) => this.emitVisual(ev),
        onLog: (text, tone) => this.pushLog(text, tone),
        onItemDrop: (item, salvaged, stones) => {
          if (!salvaged) {
            this.invalidateBagEvalCache();
          }
          const rName = RARITIES[item.rarity].name;
          if (salvaged) {
            this.pushLog(`炼化 ${rName}【${item.name}】 +${formatNum(stones)}灵石`, 'normal');
          } else if (item.rarity >= 2) {
            this.pushLog(`掉落 ${rName} Lv.${item.itemLevel}【${item.name}】`, 'loot');
          }
        },
        onStatsDirty: () => {
          statsDirty = true;
        },
        evalEquipDelta: this.getPowerDeltaEvaluator(),
        onBountyProgress: (k, d) => this.progressBounty(k, d),
      },
      preferredSlot,
      clickX,
      clickY
    );
    if (!ok) return false;
    this.lastFingerSwordAt = now;

    if (statsDirty) {
      this.recomputeStatsPreserveHp();
      this.achievementCheckTimer = 0;
      this.checkAchievements(false);
    }
    this.processAutoLevelUps(true);

    const aliveAfter = this.runtime.enemies.reduce((acc, e) => (e.hp.gt(0) ? acc + 1 : acc), 0);
    const feverAfter = (this.runtime.feverTimer ?? 0) > 0;
    if (aliveAfter !== aliveBefore || feverAfter !== feverBefore || statsDirty) {
      this.emitState();
    }
    return true;
  }

  /** V1.1 点破天降「聚灵金珠」领取加权仙缘大奖 */
  claimGoldenOrb(): boolean {
    const orb = this.runtime.goldenOrb;
    if (!orb || !orb.active) return false;
    const { x, y } = orb;
    this.runtime.goldenOrb = null;
    this.runtime.goldenOrbCooldown = 55 + Math.random() * 35;

    const r = Math.random();
    let rewardSummary = '';

    if (r < 0.35) {
      this.upsertTempBuff({
        id: 'golden_orb_frenzy',
        label: '聚灵金珠·仙缘狂热',
        color: '#ffd65c',
        remainingSec: 15,
        stoneMultAdd: 1.5,
        qiMultAdd: 1.5,
        dropLuckAdd: 0.6,
      });
      this.recomputeStatsPreserveHp();
      rewardSummary = '仙缘狂热 15s（灵石/修为+150% · 掉宝+60%）';
    } else if (r < 0.6) {
      const essGain = decMax(
        D(30),
        decRound(decMul(getBossEssenceReward(this.save, this.stats, this.save.floor), 3))
      );
      this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), essGain);
      rewardSummary = `法宝灵韵 +${formatNum(essGain)}`;
    } else if (r < 0.75) {
      const eid = TACTICAL_ELIXIR_ORDER[Math.floor(Math.random() * TACTICAL_ELIXIR_ORDER.length)];
      this.save.cave!.elixirs[eid] = (this.save.cave!.elixirs[eid] ?? 0) + 1;
      rewardSummary = `${TACTICAL_ELIXIRS[eid].name} ×1`;
    } else if (r < 0.9) {
      if ((this.save.encounterSlips ?? 0) < getMaxEncounterSlips(this.save)) {
        this.save.encounterSlips = (this.save.encounterSlips ?? 0) + 1;
        rewardSummary = '奇遇玉简 +1';
      } else {
        const essGain = decMax(
          D(20),
          decRound(decMul(getBossEssenceReward(this.save, this.stats, this.save.floor), 2))
        );
        const stoneGain = decMax(
          D(50),
          decRound(decMul(floorEconScale(this.save.floor), 60 * this.stats.stoneGainMult))
        );
        this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), essGain);
        this.save.stones = decAdd(this.save.stones, stoneGain);
        rewardSummary = `法宝灵韵 +${formatNum(essGain)} · 灵石 +${formatNum(stoneGain)}`;
      }
    } else {
      triggerFeverEruption(this.runtime, {
        onVisual: (ev) => this.emitVisual(ev),
        onLog: (text, tone) => this.pushLog(text, tone),
        onItemDrop: () => {},
        onBountyProgress: (k, d) => this.progressBounty(k, d),
      });
      rewardSummary = '万剑天威 · 瞬间暴走！';
    }

    this.emitVisual({ type: 'golden_orb_claim', x, y, label: rewardSummary });
    this.pushLog(`点破聚灵金珠！获得【${rewardSummary}】`, 'loot');
    this.invalidateNavBadgesCache();
    this.scheduleSave();
    this.emitState();
    return true;
  }

  /** V1.1 推进三槽仙途悬赏进度 */
  progressBounty(kind: BountyKind, delta = 1): void {
    if (delta <= 0 || !this.save.bounties?.slots) return;
    let changed = false;
    for (const slot of this.save.bounties.slots) {
      if (slot.kind === kind && slot.progress < slot.target) {
        slot.progress = Math.min(slot.target, slot.progress + delta);
        changed = true;
      }
    }
    if (changed) {
      this.invalidateNavBadgesCache();
    }
  }

  /** V1.1 领取已完成的仙途悬赏并滚动刷新（每第 5 轮双倍厚赏 + 赠战术灵丹） */
  claimBounty(slotIndex: number): boolean {
    const bounties = this.save.bounties;
    if (!bounties || !Array.isArray(bounties.slots)) return false;
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= bounties.slots.length) {
      return false;
    }
    const slot = bounties.slots[slotIndex];
    if (!slot || slot.progress < slot.target) return false;

    const nextCompleted = (bounties.completedCount ?? 0) + 1;
    const isDouble = nextCompleted % 5 === 0;
    const reward = calcBountyReward(this.save, slot, isDouble);
    const rewardParts: string[] = [];

    if (reward.kind === 'daoyun' && this.save.sect?.founded) {
      this.save.sect.daoYun = decAdd(safeDec(this.save.sect.daoYun, 0), reward.amount);
      rewardParts.push(reward.text);
    } else if (reward.kind === 'elixir') {
      const gainedNames: string[] = [];
      for (let i = 0; i < reward.count; i += 1) {
        const eid =
          TACTICAL_ELIXIR_ORDER[Math.floor(Math.random() * TACTICAL_ELIXIR_ORDER.length)];
        this.save.cave!.elixirs[eid] = (this.save.cave!.elixirs[eid] ?? 0) + 1;
        gainedNames.push(TACTICAL_ELIXIRS[eid].name);
      }
      rewardParts.push(`${gainedNames.join('、')}`);
    } else if (reward.kind === 'slip') {
      const maxSlips = getMaxEncounterSlips(this.save);
      const curSlips = this.save.encounterSlips ?? 0;
      const addSlips = Math.max(0, Math.min(reward.count, maxSlips - curSlips));
      if (addSlips > 0) {
        this.save.encounterSlips = curSlips + addSlips;
        rewardParts.push(`奇遇玉简 ×${addSlips}`);
      }
      if (addSlips < reward.count) {
        const fallback = calcBountyReward(
          this.save,
          { ...slot, rewardKind: 'essence' },
          isDouble
        );
        this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), fallback.amount);
        rewardParts.push(`满上限折算${fallback.text}`);
      }
    } else {
      this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), reward.amount);
      rewardParts.push(reward.text);
    }

    if (isDouble) {
      const bonusEid =
        TACTICAL_ELIXIR_ORDER[Math.floor(Math.random() * TACTICAL_ELIXIR_ORDER.length)];
      this.save.cave!.elixirs[bonusEid] = (this.save.cave!.elixirs[bonusEid] ?? 0) + 1;
      rewardParts.push(`连环厚赏·${TACTICAL_ELIXIRS[bonusEid].name}×1`);
    }

    bounties.completedCount = nextCompleted;
    const existingKinds = new Set<BountyKind>();
    for (let i = 0; i < bounties.slots.length; i += 1) {
      if (i !== slotIndex) existingKinds.add(bounties.slots[i].kind);
    }
    bounties.slots[slotIndex] = rollNextBounty(this.save, existingKinds, nextCompleted + 1);

    const summary = rewardParts.join(' · ');
    const badgeLabel = isDouble ? `双倍悬赏 · ${reward.shortText}+灵丹` : `悬赏完成 · ${reward.shortText}`;
    this.sound.playLoot(isDouble ? 5 : 4);
    this.emitVisual({ type: 'bounty_claim', label: badgeLabel });
    this.pushLog(
      isDouble
        ? `仙途悬赏【${slot.label}】第 ${nextCompleted} 轮双倍厚赏！获得 ${summary}`
        : `完成仙途悬赏【${slot.label}】！获得 ${summary}`,
      'loot'
    );
    this.invalidateNavBadgesCache();
    this.scheduleSave();
    this.emitState();
    return true;
  }

  toggleEquipSkill(skillId: ActiveSkillId): void {
    if ((this.save.skills[skillId] ?? 0) <= 0) return;
    const maxSlots = this.stats.maxEquippedSkills;
    const idx = this.save.equippedSkills.indexOf(skillId);
    if (idx >= 0) {
      if (this.save.equippedSkills.length <= 1) return;
      this.save.equippedSkills.splice(idx, 1);
    } else {
      if (this.save.equippedSkills.length >= maxSlots) {
        this.save.equippedSkills.shift();
      }
      this.save.equippedSkills.push(skillId);
    }
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  moveEquippedSkill(id: ActiveSkillId, dir: -1 | 1): void {
    const idx = this.save.equippedSkills.indexOf(id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= this.save.equippedSkills.length) return;
    const next = [...this.save.equippedSkills];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    this.save.equippedSkills = next;
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  setDaoHeart(id: DaoHeartId): void {
    if (!isValidDaoHeart(id)) return;
    if ((this.save.daoHeart ?? 'none') === id) return;
    this.save.daoHeart = id;
    if (id === 'blood_demon') {
      this.runtime.playerShield = ZERO;
    } else {
      this.runtime.bloodFuryStacks = 0;
      this.runtime.bloodFuryTimer = 0;
    }
    if (id === 'lone_sword') {
      this.runtime.petAtkTimers = {};
    }
    const intentCap = id === 'lone_sword' ? 20 : 10;
    this.runtime.swordIntentStacks = Math.min(this.runtime.swordIntentStacks ?? 0, intentCap);
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.pushLog(`本命道心切换 → 【${DAO_HEARTS[id].name}】`, 'realm');
    this.scheduleSave();
    this.emitState();
  }

  setLoadoutPreset(preset: LoadoutPreset): void {
    if (!isValidLoadoutPreset(preset)) return;
    if ((this.save.loadoutPreset ?? 'balanced') === preset) return;
    this.save.loadoutPreset = preset;
    this.invalidateBagEvalCache();
    this.syncActiveBuildSlot();
    this.pushLog(`一键换装方案切换 → 【${LOADOUT_PRESETS[preset].name}】`, 'system');
    this.scheduleSave();
    this.emitState();
  }

  recordStealthAction(): void {
    this.save.stealthActions = (this.save.stealthActions ?? 0) + 1;
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
  }

  equipItem(itemId: string): void {
    const idx = this.save.bag.findIndex((it) => it.id === itemId);
    if (idx < 0) return;
    const item = this.save.bag[idx];
    if (!canEquipItem(this.save, item)) return;
    this.save.bag.splice(idx, 1);
    const previous = this.save.equipped[item.slot];
    this.save.equipped[item.slot] = item;
    if (previous) {
      this.save.bag.unshift(previous);
    }
    this.invalidateBagEvalCache();
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  unequipSlot(slot: EquipSlot): void {
    const current = this.save.equipped[slot];
    if (!current) return;
    if (this.save.bag.length >= this.save.bagCapacity) {
      this.pushLog('行囊已满，请先炼化或扩充行囊后再卸下', 'system');
      this.emitState();
      return;
    }
    this.save.equipped[slot] = null;
    this.save.bag.unshift(current);
    this.invalidateBagEvalCache();
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  /** 统一清理战斗运行态（杜绝兵解/导入/重置/切试炼/换层时冷却、剑意、水生木、熔岩冷却、秒伤残留） */
  private resetRuntimeCombatState(preserveIntent = false, fullReset = false): void {
    for (const key of SKILL_ORDER) {
      this.runtime.skillCooldowns[key] = 0;
    }
    this.runtime.playerAtkTimer = 0.4;
    this.runtime.petAtkTimer = 1.2;
    this.runtime.skillAutoCastTimer = 0;
    this.runtime.playerShield = ZERO;
    this.runtime.recoveringTimer = 0;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.floorTransitionMode = undefined;
    this.runtime.lastLeapDelta = undefined;
    if (!(preserveIntent && this.stats.activeInscriptions.includes('eternal_intent'))) {
      this.runtime.swordIntentStacks = 0;
    }
    this.runtime.waterSpringBuff = false;
    this.runtime.fireShieldCd = 0;
    this.runtime.petAtkTimers = {};
    this.runtime.bloodFuryStacks = 0;
    this.runtime.bloodFuryTimer = 0;
    this.runtime.qilinBlessTimer = 0;
    this.runtime.guardEmpowerPending = false;
    this.runtime.swordChainCount = 0;
    this.runtime.qinglianHitCount = 0;
    this.runtime.fourBeastsTimer = this.stats.activeInscriptions.includes('beast_frenzy') ? 4 : 6;
    this.runtime.myriadEchoCd = 0;
    this.runtime.lastCastSchool = undefined;
    this.runtime.stealthActive = this.disguised;
    this.runtime.artifactBurstTimer = 7.5;
    this.runtime.immortalInvulnTimer = 0;
    this.runtime.shieldDevourTimer = 0;
    if (fullReset) {
      this.runtime.artifactKillCounter = 0;
      this.runtime.immortalBodyCd = 0;
      this.runtime.vowMirrorFloorTracker = undefined;
      this.runtime.feverGauge = 0;
      this.runtime.feverTimer = 0;
      this.runtime.feverIdleSec = 0;
      this.runtime.goldenOrb = null;
      this.runtime.goldenOrbCooldown = 25;
      this.runtime.sectSparCd = 0;
      this.runtime.lastSectSparMsg = null;
    }
    this.runtime.dpsWindowDamage = ZERO;
    this.runtime.dpsSample = ZERO;
    this.runtime.waveGeneration = (this.runtime.waveGeneration ?? 0) + 1;
  }

  equipBestAll(): number {
    const preset: LoadoutPreset = isValidLoadoutPreset(this.save.loadoutPreset)
      ? this.save.loadoutPreset
      : 'balanced';
    const solved = findBestLoadout(this.save);
    const swapped = solved.changedSlots.length;
    if (swapped === 0 || (preset === 'balanced' && solved.powerDelta.lte(0))) {
      return 0;
    }

    // 把新装从背包取出、旧装放回背包
    const chosenIds = new Set<string>();
    for (const slot of solved.changedSlots) {
      const target = solved.loadout[slot];
      if (target) chosenIds.add(target.id);
    }
    const nextBag: EquipmentItem[] = [];
    for (const it of this.save.bag) {
      if (!chosenIds.has(it.id)) {
        nextBag.push(it);
      }
    }
    for (const slot of solved.changedSlots) {
      const prev = this.save.equipped[slot];
      if (prev && !chosenIds.has(prev.id)) {
        nextBag.push(prev);
      }
      this.save.equipped[slot] = solved.loadout[slot];
    }
    this.save.bag = nextBag;
    this.invalidateBagEvalCache();
    this.recomputeStatsPreserveHp();
    let autoSalvaged = 0;
    let salvagedStones: Decimal = ZERO;
    if (this.save.autoSalvage.salvageReplacedOnEquip !== false) {
      const cleanupEvalDelta = this.getPowerDeltaEvaluator();
      const keepSets = Boolean(this.save.autoSalvage.keepSets);
      const kept: EquipmentItem[] = [];
      for (const it of this.save.bag) {
        // 若勾选了「保留套装」且不是单件可穿的低级淘汰品（或高稀有度套装），避免刚换完装就把另一套潜力套装误熔
        if (it.locked) {
          kept.push(it);
          continue;
        }
        const delta = cleanupEvalDelta(it);
        if (
          delta.lte(0) &&
          !(
            keepSets &&
            !(this.save.autoSalvage.enabled && this.save.autoSalvage.salvageLowerPower) &&
            Boolean(it.setId) &&
            it.itemLevel >= Math.max(1, this.save.floor - 40)
          )
        ) {
          const val = getSalvageValue(it);
          this.save.stones = decAdd(this.save.stones, val);
          this.save.artifactEssence = decAdd(
            safeDec(this.save.artifactEssence, 0),
            getSalvageEssenceValue(this.save, it)
          );
          salvagedStones = decAdd(salvagedStones, val);
          autoSalvaged += 1;
          this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + 1;
        } else {
          kept.push(it);
        }
      }
      this.save.bag = kept;
      this.invalidateBagEvalCache();
    }
    const deltaStr = solved.powerDelta.gte(0)
      ? `+${formatNum(solved.powerDelta)}`
      : formatNum(solved.powerDelta);
    const presetTag = preset === 'balanced' ? '' : `·${LOADOUT_PRESETS[preset].short}`;
    this.pushLog(
      autoSalvaged > 0
        ? `智能换装${presetTag} ${swapped} 件（战力 ${deltaStr}），顺手炼化低战 ${autoSalvaged} 件 +${formatNum(salvagedStones)}灵石`
        : `智能换装${presetTag} ${swapped} 件（战力 ${deltaStr}）`,
      'loot'
    );
    this.scheduleSave();
    this.emitState();
    return swapped;
  }

  toggleItemLock(itemId: string): void {
    const item = this.save.bag.find((it) => it.id === itemId);
    if (!item) return;
    item.locked = !item.locked;
    this.scheduleSave();
    this.emitState();
  }

  lockAllBagItems(): number {
    let locked = 0;
    for (const item of this.save.bag) {
      if (!item.locked) {
        item.locked = true;
        locked += 1;
      }
    }
    if (locked > 0) {
      this.pushLog(`已锁定行囊内 ${locked} 件装备`, 'normal');
      this.scheduleSave();
      this.emitState();
    }
    return locked;
  }

  unlockAllBagItems(): number {
    let unlocked = 0;
    for (const item of this.save.bag) {
      if (item.locked) {
        item.locked = false;
        unlocked += 1;
      }
    }
    if (unlocked > 0) {
      this.pushLog(`已解锁行囊内 ${unlocked} 件装备`, 'normal');
      this.scheduleSave();
      this.emitState();
    }
    return unlocked;
  }

  expandBag(): boolean {
    if (this.save.bagCapacity >= MAX_BAG_CAPACITY) return false;
    const cost = getBagExpandCost(this.save.bagCapacity);
    if (this.save.stones.lt(cost)) return false;
    this.save.stones = decSub(this.save.stones, cost);
    this.save.bagCapacity = Math.min(MAX_BAG_CAPACITY, this.save.bagCapacity + BAG_EXPAND_STEP);
    this.progressBounty('spend_upgrade', 1);
    this.pushLog(`行囊扩至 ${this.save.bagCapacity} 格`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  salvageItem(itemId: string): void {
    const idx = this.save.bag.findIndex((it) => it.id === itemId);
    if (idx < 0) return;
    if (this.save.bag[idx].locked) return;
    const item = this.save.bag.splice(idx, 1)[0];
    const stones = getSalvageValue(item);
    this.save.stones = decAdd(this.save.stones, stones);
    this.save.artifactEssence = decAdd(
      safeDec(this.save.artifactEssence, 0),
      getSalvageEssenceValue(this.save, item)
    );
    this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + 1;
    this.invalidateBagEvalCache();
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
  }

  salvageWeakerAll(): { count: number; stones: Decimal } {
    let count = 0;
    let stones: Decimal = ZERO;
    let essence: Decimal = ZERO;
    const evalDelta = this.getPowerDeltaEvaluator();
    const keepSets = Boolean(this.save.autoSalvage.keepSets);
    const minSetKeepLv = Math.max(1, this.save.floor - 60);
    const kept: EquipmentItem[] = [];
    for (const item of this.save.bag) {
      if (item.locked) {
        kept.push(item);
        continue;
      }
      if (keepSets && Boolean(item.setId) && item.itemLevel >= minSetKeepLv) {
        kept.push(item);
        continue;
      }
      const delta = evalDelta(item);
      if (delta.lte(0)) {
        count += 1;
        stones = decAdd(stones, getSalvageValue(item));
        essence = decAdd(essence, getSalvageEssenceValue(this.save, item));
      } else {
        kept.push(item);
      }
    }
    if (count > 0) {
      this.save.bag = kept;
      this.save.stones = decAdd(this.save.stones, stones);
      this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), essence);
      this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + count;
      this.invalidateBagEvalCache();
      this.pushLog(`炼化 ${count} 件 +${formatNum(stones)}灵石 +${formatNum(essence)}灵韵`, 'normal');
      this.checkAchievements(false);
      this.scheduleSave();
      this.emitState();
    }
    return { count, stones };
  }

  /** 计算当前行囊中会被「一键换装」穿戴的装备 ID 集合（用于全炼化自动保护） */
  private getBestLoadoutBagIds(): Set<string> {
    const ids = new Set<string>();
    if (this.save.bag.length === 0) return ids;
    const preset: LoadoutPreset = isValidLoadoutPreset(this.save.loadoutPreset)
      ? this.save.loadoutPreset
      : 'balanced';
    const solved = findBestLoadout(this.save);
    if (solved.changedSlots.length > 0 && (preset !== 'balanced' || solved.powerDelta.gt(0))) {
      for (const slot of solved.changedSlots) {
        const target = solved.loadout[slot];
        if (target) ids.add(target.id);
      }
    }
    return ids;
  }

  /** 预览「炼化全部未锁定」将影响的数量、潜在提升件数、自动保留的一键换装件数、套装件数与可得灵石 */
  getSalvageAllUnlockedPreview(): {
    count: number;
    upgradeCount: number;
    protectedUpgradeCount: number;
    setCount: number;
    stones: Decimal;
  } {
    let count = 0;
    let upgradeCount = 0;
    let protectedUpgradeCount = 0;
    let setCount = 0;
    let stones: Decimal = ZERO;
    let hasUnlocked = false;
    for (const it of this.save.bag) {
      if (!it.locked) {
        hasUnlocked = true;
        break;
      }
    }
    if (!hasUnlocked) {
      return { count: 0, upgradeCount: 0, protectedUpgradeCount: 0, setCount: 0, stones: ZERO };
    }
    const bestLoadoutBagIds = this.getBestLoadoutBagIds();
    const toSalvage: EquipmentItem[] = [];
    for (const it of this.save.bag) {
      if (it.locked) continue;
      if (bestLoadoutBagIds.has(it.id)) {
        protectedUpgradeCount += 1;
        continue;
      }
      toSalvage.push(it);
    }
    if (toSalvage.length === 0) {
      return { count: 0, upgradeCount: 0, protectedUpgradeCount, setCount: 0, stones: ZERO };
    }
    const evalDelta = createPowerDeltaEvaluator(this.save);
    for (const it of toSalvage) {
      count += 1;
      if (evalDelta(it).gt(0)) upgradeCount += 1;
      if (it.setId) setCount += 1;
      stones = decAdd(stones, getSalvageValue(it));
    }
    return { count, upgradeCount, protectedUpgradeCount, setCount, stones };
  }

  /** 炼化行囊内全部未锁定且非「一键换装」候选的装备（严格保留所有已锁定与可一键换装的装备） */
  salvageAllUnlocked(): { count: number; stones: Decimal; protectedUpgradeCount: number } {
    let count = 0;
    let stones: Decimal = ZERO;
    let essence: Decimal = ZERO;
    let protectedUpgradeCount = 0;
    const bestLoadoutBagIds = this.getBestLoadoutBagIds();
    const kept: EquipmentItem[] = [];
    for (const item of this.save.bag) {
      if (item.locked) {
        kept.push(item);
      } else if (bestLoadoutBagIds.has(item.id)) {
        kept.push(item);
        protectedUpgradeCount += 1;
      } else {
        count += 1;
        stones = decAdd(stones, getSalvageValue(item));
        essence = decAdd(essence, getSalvageEssenceValue(this.save, item));
      }
    }
    if (count > 0) {
      this.save.bag = kept;
      this.save.stones = decAdd(this.save.stones, stones);
      this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), essence);
      this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + count;
      this.invalidateBagEvalCache();
      this.pushLog(
        protectedUpgradeCount > 0
          ? `全炼化 ${count} 件 +${formatNum(stones)}灵石 +${formatNum(essence)}灵韵（已自动保留 ${protectedUpgradeCount} 件可一键换装装备）`
          : `全炼化 ${count} 件（保留锁定） +${formatNum(stones)}灵石 +${formatNum(essence)}灵韵`,
        'normal'
      );
      this.checkAchievements(false);
      this.scheduleSave();
      this.emitState();
    } else if (protectedUpgradeCount > 0) {
      this.pushLog(`已自动保留行囊内 ${protectedUpgradeCount} 件可一键换装装备，无可炼化项`, 'normal');
      this.emitState();
    }
    return { count, stones, protectedUpgradeCount };
  }

  setAutoSalvageRarity(rarity: number): void {
    if (rarity < 0) {
      this.save.autoSalvage.enabled = false;
      this.save.autoSalvageRarity = -1;
    } else {
      const clamped = Math.max(0, Math.min(11, Math.floor(rarity))) as AutoSalvageConfig['maxRarity'];
      this.save.autoSalvage.enabled = true;
      this.save.autoSalvage.maxRarity = clamped;
      this.save.autoSalvageRarity = clamped;
    }
    this.scheduleSave();
    this.emitState();
  }

  updateAutoSalvageConfig(patch: Partial<AutoSalvageConfig>): void {
    const cur = this.save.autoSalvage;
    this.save.autoSalvage = {
      enabled: patch.enabled !== undefined ? patch.enabled : cur.enabled,
      maxRarity: patch.maxRarity !== undefined ? patch.maxRarity : cur.maxRarity,
      salvageLowerPower:
        patch.salvageLowerPower !== undefined ? patch.salvageLowerPower : cur.salvageLowerPower,
      keepSets: patch.keepSets !== undefined ? patch.keepSets : cur.keepSets,
      keepHigherPower:
        patch.keepHigherPower !== undefined ? patch.keepHigherPower : cur.keepHigherPower,
      salvageReplacedOnEquip:
        patch.salvageReplacedOnEquip !== undefined
          ? patch.salvageReplacedOnEquip
          : cur.salvageReplacedOnEquip !== false,
    };
    this.save.autoSalvageRarity = this.save.autoSalvage.enabled
      ? this.save.autoSalvage.maxRarity
      : -1;
    this.scheduleSave();
    this.emitState();
  }

  previewAutoSalvageBag(): { count: number; stones: Decimal } {
    const res = previewAutoSalvage(this.save);
    return { count: res.count, stones: res.stones };
  }

  applyAutoSalvageToBag(): { count: number; stones: Decimal } {
    const res = previewAutoSalvage(this.save);
    if (res.count <= 0) return { count: 0, stones: ZERO };
    let essence: Decimal = ZERO;
    for (const item of this.save.bag) {
      if (res.matchedIds.has(item.id)) {
        essence = decAdd(essence, getSalvageEssenceValue(this.save, item));
      }
    }
    this.save.bag = this.save.bag.filter((item) => !res.matchedIds.has(item.id));
    this.save.stones = decAdd(this.save.stones, res.stones);
    this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), essence);
    this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + res.count;
    this.invalidateBagEvalCache();
    this.pushLog(`按自动炼化规则清理 ${res.count} 件 +${formatNum(res.stones)}灵石 +${formatNum(essence)}灵韵`, 'normal');
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
    return { count: res.count, stones: res.stones };
  }

  enhanceSlot(slot: EquipSlot, mode: BulkMode = '1'): boolean {
    const lv = this.save.slotEnhance[slot] ?? 0;
    const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, this.save.stones, mode, getSlotEnhanceCost);
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones = decSub(this.save.stones, plan.cost);
    this.save.slotEnhance[slot] = lv + plan.count;
    this.progressBounty('spend_upgrade', 1);
    this.invalidateBagEvalCache();
    this.recomputeStatsPreserveHp();
    this.pushLog(`${SLOTS[slot].name}淬炼 +${lv + plan.count}`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  /** 设置炼宝定轨许愿套装（40% 概率定向出该套装，缓解 8 套装池稀释） */
  setForgeWishSet(setId: GearSetId | null): void {
    this.save.forgeWishSet = setId;
    if (setId && GEAR_SETS[setId]) {
      this.pushLog(`炼宝定轨 → 【${GEAR_SETS[setId].name}】（出套装时 40% 定向）`, 'realm');
    } else {
      this.pushLog('炼宝定轨已取消（全套装等权随机）', 'normal');
    }
    this.scheduleSave();
    this.emitState();
  }

  getForgeBatchCost(count = 1): Decimal {
    const safeCount = Math.max(1, Math.min(50, Math.floor(count)));
    const rawForgeFloor = Math.max(this.save.floor, this.save.maxFloor);
    return getForgeCost(rawForgeFloor).mul(safeCount);
  }

  forgeEquipment(count = 1): number {
    const safeCount = Math.max(1, Math.min(50, Math.floor(count)));
    const rawForgeFloor = Math.max(this.save.floor, this.save.maxFloor);
    const singleCost = getForgeCost(rawForgeFloor);
    const forgeLevel = Math.max(1, Math.min(rawForgeFloor, this.save.playerLevel));

    let forgedCount = 0;
    let keptCount = 0;
    let salvagedCount = 0;
    let salvagedStones: Decimal = ZERO;
    let bestItem: EquipmentItem | null = null;
    let bestMythicItem: EquipmentItem | null = null;
    const evalDelta = this.getPowerDeltaEvaluator();

    for (let i = 0; i < safeCount; i += 1) {
      if (this.save.stones.lt(singleCost)) break;
      this.save.stones = decSub(this.save.stones, singleCost);
      this.save.totalForged = (this.save.totalForged ?? 0) + 1;
      const item = generateEquipment(
        this.save,
        forgeLevel,
        this.stats.dropLuck + 0.35,
        {
          minRarity: 1,
          isBossOrForge: true,
          wishSetId: this.save.forgeWishSet ?? null,
        }
      );
      if (item.itemLevel > this.save.playerLevel) {
        item.itemLevel = Math.max(1, this.save.playerLevel);
      }
      const res = addItemToBagOrSalvage(this.save, item, evalDelta);
      forgedCount += 1;
      if (res.salvaged) {
        salvagedCount += 1;
        salvagedStones = decAdd(salvagedStones, res.stones);
      } else {
        keptCount += 1;
        if (
          item.rarity >= 8 &&
          (!bestMythicItem ||
            item.rarity > bestMythicItem.rarity ||
            (item.rarity === bestMythicItem.rarity && item.power > bestMythicItem.power))
        ) {
          bestMythicItem = item;
        }
      }
      if (
        !bestItem ||
        item.rarity > bestItem.rarity ||
        (item.rarity === bestItem.rarity && item.power > bestItem.power)
      ) {
        bestItem = item;
      }
    }

    if (forgedCount === 0 || !bestItem) return 0;

    this.progressBounty('spend_upgrade', 1);
    if (keptCount > 0) {
      this.invalidateBagEvalCache();
    }

    this.emitVisual({
      type: 'loot_drop',
      targetSlot: 0,
      rarity: bestMythicItem ? bestMythicItem.rarity : bestItem.rarity,
      label: bestMythicItem
        ? bestMythicItem.name
        : forgedCount > 1
          ? `炼宝×${forgedCount}`
          : bestItem.name,
      ...(bestMythicItem ? { itemId: bestMythicItem.id } : {}),
    });

    if (safeCount === 1) {
      if (salvagedCount > 0) {
        this.pushLog(`炼宝自动炼化 +${formatNum(salvagedStones)}灵石`, 'normal');
      } else {
        this.pushLog(
          `炼出 ${RARITIES[bestItem.rarity].name} Lv.${bestItem.itemLevel}【${bestItem.name}】`,
          'loot'
        );
      }
    } else {
      const prefix = safeCount === 10 ? '十连炼宝' : '批量炼宝';
      this.pushLog(
        salvagedCount > 0
          ? `${prefix}：铸造 ${forgedCount} 件，留包 ${keptCount} 件，自动炼化 ${salvagedCount} 件 (+${formatNum(salvagedStones)}灵石)`
          : `${prefix}：铸造 ${forgedCount} 件，留包 ${keptCount} 件`,
        keptCount > 0 ? 'loot' : 'normal'
      );
    }

    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
    return forgedCount;
  }

  upgradeSkill(skillId: SkillId, mode: BulkMode = '1'): boolean {
    const def = SKILLS[skillId];
    const lv = this.save.skills[skillId] ?? 0;
    if (!isSkillUnlocked(this.save, skillId)) return false;
    if (lv >= def.maxLevel) return false;
    const plan = calcBulkUpgrade(lv, def.maxLevel, this.save.stones, mode, (l) =>
      getSkillUpgradeCost(skillId, l)
    );
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones = decSub(this.save.stones, plan.cost);
    this.save.skills[skillId] = lv + plan.count;
    this.progressBounty('spend_upgrade', 1);
    if (
      lv === 0 &&
      def.kind === 'active' &&
      this.save.equippedSkills.length < this.stats.maxEquippedSkills &&
      ACTIVE_SKILL_ORDER.includes(skillId as ActiveSkillId) &&
      !this.save.equippedSkills.includes(skillId as ActiveSkillId)
    ) {
      this.save.equippedSkills.push(skillId as ActiveSkillId);
    }
    this.recomputeStatsPreserveHp();
    this.pushLog(`【${def.name}】→ Lv.${lv + plan.count}`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  upgradeRoot(rootId: ElementRootId, mode: BulkMode = '1'): boolean {
    const lv = this.save.roots[rootId] ?? 0;
    const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, this.save.stones, mode, getRootUpgradeCost);
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones = decSub(this.save.stones, plan.cost);
    this.save.roots[rootId] = lv + plan.count;
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`${ELEMENT_ROOTS[rootId].name} → ${lv + plan.count}重`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  /** 随时免费切换五行灵根「主脉」，立即激活对应五行相生绝技 */
  setMainRoot(rootId: ElementRootId): void {
    if (this.save.mainRoot === rootId) return;
    this.save.mainRoot = rootId;
    this.runtime.waterSpringBuff = false;
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    const syn = ELEMENT_SYNERGY_MAP[rootId];
    this.pushLog(`灵根定脉切换 → 【${syn.pairLabel} · ${syn.name}】`, 'realm');
    this.scheduleSave();
    this.emitState();
  }

  upgradeOrUnlockPet(petId: PetId, mode: BulkMode = '1'): boolean {
    if (!isPetUnlocked(this.save, petId)) return false;
    const lv = this.save.pets[petId] ?? 0;
    const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, this.save.stones, mode, (l) =>
      getPetUpgradeCost(petId, l)
    );
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones = decSub(this.save.stones, plan.cost);
    this.save.pets[petId] = lv + plan.count;
    this.progressBounty('spend_upgrade', 1);
    if (this.save.activePets.length === 0) {
      this.save.activePets = [petId];
      this.save.activePet = petId;
    } else if (
      this.save.activePets.length < this.stats.maxActivePets &&
      !this.save.activePets.includes(petId)
    ) {
      this.save.activePets.push(petId);
      this.save.activePet = this.save.activePets[0];
    }
    this.recomputeStatsPreserveHp();
    this.pushLog(
      lv === 0
        ? plan.count > 1
          ? `唤灵【${PETS[petId].name}】→ ${lv + plan.count}阶`
          : `唤灵【${PETS[petId].name}】`
        : `【${PETS[petId].name}】→ ${lv + plan.count}阶`,
      'realm'
    );
    this.scheduleSave();
    this.emitState();
    return true;
  }

  upgradePet(petId: PetId, mode: BulkMode = '1'): boolean {
    return this.upgradeOrUnlockPet(petId, mode);
  }

  setActivePet(petId: PetId): void {
    if ((this.save.pets[petId] ?? 0) <= 0) return;
    if (this.save.cave?.expeditions.some((ex) => ex.petId === petId)) {
      this.pushLog(`【${PETS[petId].name}】正在洞府巡山，归来后再上阵`, 'system');
      this.emitState();
      return;
    }
    const maxPets = this.stats.maxActivePets;
    const idx = this.save.activePets.indexOf(petId);
    if (idx >= 0) {
      // 多灵兽时允许点击下阵；仅剩1只时保持出战
      if (this.save.activePets.length <= 1) return;
      this.save.activePets.splice(idx, 1);
    } else if (this.save.activePets.length < maxPets) {
      this.save.activePets.push(petId);
    } else {
      // 槽位满时替换最早的一只
      this.save.activePets.shift();
      this.save.activePets.push(petId);
    }
    this.save.activePet = this.save.activePets[0] ?? null;
    this.runtime.petAtkTimer = 0.8;
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  /** 道果星图：沿最小道果消耗路径加点（支持单点或一次连点整条最省路径） */
  allocateTalentNode(targetId: string): boolean {
    const allocated = new Set<string>(this.save.talentNodes ?? ['origin']);
    allocated.add('origin');
    const path = findShortestPathToNode(allocated, targetId);
    if (!path || path.length === 0) return false;
    const avail = getAvailableTalentPoints(this.save);
    const totalCost = getPathTalentCost(path);
    if (avail < totalCost) return false;
    for (const id of path) {
      allocated.add(id);
    }
    this.save.talentNodes = Array.from(allocated);
    this.recomputeStatsPreserveHp();
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
    return true;
  }

  /** 道果星图：规划从内到外一键加点（按环层 → 离原点半径 → 编号顺序严格连通扩展） */
  private planAutoAllocateTalents(): { added: string[]; cost: number } {
    const allocated = new Set<string>(this.save.talentNodes ?? ['origin']);
    allocated.add('origin');
    let avail = getAvailableTalentPoints(this.save);
    const added: string[] = [];
    let totalCost = 0;
    if (avail <= 0) return { added, cost: totalCost };

    const frontier = new Set<string>();
    for (const id of allocated) {
      for (const nb of TALENT_TREE.adj.get(id) ?? []) {
        if (!allocated.has(nb)) frontier.add(nb);
      }
    }

    while (avail > 0 && frontier.size > 0) {
      let bestId: string | null = null;
      let bestRing = Infinity;
      let bestDist = Infinity;
      let bestNum = Infinity;

      for (const nb of frontier) {
        const node = TALENT_TREE.byId.get(nb);
        if (!node || node.cost > avail) continue;
        const dist = Math.hypot(node.x, node.y);
        if (
          node.ringTier < bestRing ||
          (node.ringTier === bestRing && dist < bestDist - 0.5) ||
          (node.ringTier === bestRing && Math.abs(dist - bestDist) <= 0.5 && node.num < bestNum)
        ) {
          bestId = nb;
          bestRing = node.ringTier;
          bestDist = dist;
          bestNum = node.num;
        }
      }

      if (!bestId) break;
      const picked = TALENT_TREE.byId.get(bestId)!;
      allocated.add(bestId);
      frontier.delete(bestId);
      for (const nb of TALENT_TREE.adj.get(bestId) ?? []) {
        if (!allocated.has(nb)) frontier.add(nb);
      }
      added.push(bestId);
      avail -= picked.cost;
      totalCost += picked.cost;
    }

    return { added, cost: totalCost };
  }

  previewAutoAllocateTalents(): { count: number; cost: number } {
    const plan = this.planAutoAllocateTalents();
    return { count: plan.added.length, cost: plan.cost };
  }

  /** 道果星图：一键从内到外自动加点 */
  autoAllocateTalents(): { count: number; cost: number } {
    const plan = this.planAutoAllocateTalents();
    if (plan.added.length === 0) return { count: 0, cost: 0 };
    const allocated = new Set<string>(this.save.talentNodes ?? ['origin']);
    allocated.add('origin');
    for (const id of plan.added) {
      allocated.add(id);
    }
    this.save.talentNodes = Array.from(allocated);
    this.recomputeStatsPreserveHp();
    this.pushLog(
      `星图一键加点：从内到外点亮 ${plan.added.length} 颗星辰（消耗 ${plan.cost} 道果）`,
      'realm'
    );
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
    return { count: plan.added.length, cost: plan.cost };
  }

  /** 道果星图：右键退点（保证剩余星图仍连通至原点，并自动对齐灵兽/神通出战槽上限） */
  refundTalentNode(nodeId: string): boolean {
    const allocated = new Set<string>(this.save.talentNodes ?? ['origin']);
    if (!canRefundTalentNode(allocated, nodeId)) return false;
    allocated.delete(nodeId);
    this.save.talentNodes = Array.from(allocated);
    this.recomputeStatsPreserveHp();
    let trimmed = false;
    if (this.save.activePets.length > this.stats.maxActivePets) {
      this.save.activePets = this.save.activePets.slice(0, this.stats.maxActivePets);
      this.save.activePet = this.save.activePets[0] ?? null;
      trimmed = true;
    }
    if (this.save.equippedSkills.length > this.stats.maxEquippedSkills) {
      this.save.equippedSkills = this.save.equippedSkills.slice(0, this.stats.maxEquippedSkills);
      trimmed = true;
    }
    if (trimmed) this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
    return true;
  }

  /** 道果星图：整枝退点（退回目标节点及其外侧所有失去原点连通性的星点，并自动对齐灵兽/神通出战槽上限） */
  refundTalentBranch(nodeId: string): number {
    const current = this.save.talentNodes ?? ['origin'];
    const toRemove = getBranchRefundNodes(current, nodeId);
    if (toRemove.length === 0) return 0;
    const removeSet = new Set<string>(toRemove);
    this.save.talentNodes = current.filter((id) => !removeSet.has(id));
    if (!this.save.talentNodes.includes('origin')) {
      this.save.talentNodes.unshift('origin');
    }
    this.recomputeStatsPreserveHp();
    let trimmed = false;
    if (this.save.activePets.length > this.stats.maxActivePets) {
      this.save.activePets = this.save.activePets.slice(0, this.stats.maxActivePets);
      this.save.activePet = this.save.activePets[0] ?? null;
      trimmed = true;
    }
    if (this.save.equippedSkills.length > this.stats.maxEquippedSkills) {
      this.save.equippedSkills = this.save.equippedSkills.slice(0, this.stats.maxEquippedSkills);
      trimmed = true;
    }
    if (trimmed) this.recomputeStatsPreserveHp();
    this.pushLog(`已退回整条星脉共 ${toRemove.length} 颗星点`, 'system');
    this.scheduleSave();
    this.emitState();
    return toRemove.length;
  }

  /** 无尽星图巅峰：投入剩余道果点数强化「混沌道果」（消化 F2500+ 溢出道果） */
  infuseChaosPoints(maxSteps = 1): { levels: number; cost: number } {
    const avail = getAvailableTalentPoints(this.save);
    const curLv = Math.max(0, Math.floor(this.save.chaosInfusion ?? 0));
    const plan = planChaosInfusion(avail, curLv, maxSteps);
    if (plan.levels <= 0) return { levels: 0, cost: 0 };
    this.save.chaosInfusion = curLv + plan.levels;
    this.recomputeStatsPreserveHp();
    this.pushLog(
      `混沌道果注入 +${plan.levels} 阶（共 ${this.save.chaosInfusion} 阶，独立攻血 ${formatMult(this.stats.chaosInfusionMult)}）`,
      'realm'
    );
    this.scheduleSave();
    this.emitState();
    return { levels: plan.levels, cost: plan.cost };
  }

  /** 道果星图：一键洗点重置（同步返还全部混沌道果投入） */
  resetTalentTree(): void {
    if ((this.save.talentNodes?.length ?? 1) <= 1 && (this.save.chaosInfusion ?? 0) <= 0) return;
    this.save.talentNodes = ['origin'];
    this.save.chaosInfusion = 0;
    this.recomputeStatsPreserveHp();
    let trimmed = false;
    if (this.save.activePets.length > this.stats.maxActivePets) {
      this.save.activePets = this.save.activePets.slice(0, this.stats.maxActivePets);
      this.save.activePet = this.save.activePets[0] ?? null;
      trimmed = true;
    }
    if (this.save.equippedSkills.length > this.stats.maxEquippedSkills) {
      this.save.equippedSkills = this.save.equippedSkills.slice(0, this.stats.maxEquippedSkills);
      trimmed = true;
    }
    if (trimmed) this.recomputeStatsPreserveHp();
    this.pushLog('道果星图已重塑，点数全部返还', 'system');
    this.scheduleSave();
    this.emitState();
  }

  /** 兵解飞升（轮回闭环）：重置层数、道行等级/修为、身上装备与行囊及战斗运行态；永久保留养成、图鉴、历练与星图 */
  performAscension(): boolean {
    const preview = calcAscensionPreview(this.save);
    if (!preview.canAscend || preview.pointsGain <= 0) return false;
    const nextBest = Math.max(this.save.ascensionBestFloor ?? 0, this.save.maxFloor);
    this.save.highestTribulationStage = Math.max(
      this.save.highestTribulationStage ?? 0,
      this.save.tribulationStage
    );
    this.save.ascensionBestFloor = nextBest;
    if (preview.willRefreshBracket) {
      this.save.ascensionBracketUsed = 0;
      this.save.ascensionBracketFloor = nextBest;
    } else if (preview.repeatPointsGain > 0) {
      this.save.ascensionBracketUsed = Math.min(
        ASCENSION_BRACKET_QUOTA,
        (this.save.ascensionBracketUsed ?? 0) + 1
      );
      this.save.ascensionBracketFloor = this.save.ascensionBracketFloor || nextBest;
    }
    this.save.ascensionCount = (this.save.ascensionCount ?? 0) + 1;
    this.save.ascensionPoints = (this.save.ascensionPoints ?? 0) + preview.pointsGain;
    // 重置爬塔层数 + 道行境界/修为/渡劫连败 + 装备与行囊（重发初始飞剑）
    this.save.floor = 1;
    this.save.maxFloor = 1;
    this.save.wave = 1;
    this.save.playerLevel = 1;
    this.save.qi = ZERO;
    this.save.tribulationStage = 0;
    this.save.breakthroughFailStreak = 0;
    this.save.autoBreakthrough = true;
    this.save.equipped = {
      weapon: createStarterWeapon(),
      armor: null,
      seal: null,
      jade: null,
      boots: null,
      artifact: null,
    };
    this.save.bag = [];
    this.save.autoAdvance = true;
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.ensureWorldState();
    this.invalidateBagEvalCache();
    this.resetRuntimeCombatState(false, true);
    this.recomputeStatsPreserveHp();

    // 融合保底起步层：上限为历史最高层 25% 取整十/整百，按当前战力二分查找安全起步层并同步传承道行
    const startFloor = calcAscensionStartFloor(this.save, this.stats);
    const leapCap = getAscensionLeapCap(
      this.save.ascensionBestFloor ?? 0,
      hasSectLaw(this.save, 'sect_leap_boost')
    );
    if (startFloor > 1) {
      this.save.floor = startFloor;
      this.save.maxFloor = startFloor;
      const inheritedLevel = Math.max(1, startFloor);
      const inheritedTrib = Math.min(
        Math.floor(CLASSIC_REALM_LEVEL_CAP / 100),
        Math.floor(inheritedLevel / 100)
      );
      this.save.playerLevel = inheritedLevel;
      this.save.tribulationStage = inheritedTrib;
      this.save.highestTribulationStage = Math.max(
        this.save.highestTribulationStage ?? 0,
        inheritedTrib
      );
      this.unlockEligibleSkills();
      this.recomputeStatsPreserveHp();
    }
    this.lastMilestoneFloor = Math.floor((this.save.maxFloor ?? 1) / 50) * 50;
    const fastStart = shouldStartFloorAtBoss(this.save, this.stats, this.save.floor);
    this.save.wave = fastStart ? 5 : 1;
    this.runtime.damageMeter = createEmptyDamageMeter(this.runtime.damageMeter?.mode ?? 'session');
    this.runtime.enemies = spawnWave(this.save.floor, this.save.wave === 5, this.save);
    syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    this.pushLog(
      startFloor > 1
        ? `第 ${this.save.ascensionCount} 次兵解飞升！获 +${preview.pointsGain} 道果，轮回乘区 ${formatMult(preview.nextAscensionMult)} · 轮回起步直达第 ${startFloor} 层（传承 Lv.${this.save.playerLevel}，单次最高跃 +${leapCap} 层）`
        : `第 ${this.save.ascensionCount} 次兵解飞升！获 +${preview.pointsGain} 道果，轮回乘区 ${formatMult(preview.nextAscensionMult)} · 轮回疾行单次最高跃 +${leapCap} 层`,
      'realm'
    );
    this.checkAchievements(false);
    this.runtime.playerHp = this.stats.maxHp;
    this.sound.playUiAscend();
    this.emitVisual({ type: 'breakthrough', label: `兵解飞升 +${preview.pointsGain}道果` });
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  brewPill(pillId: PillId, mode: BulkMode = '1'): boolean {
    if (!isPillUnlocked(this.save, pillId)) return false;
    const meta = PILLS[pillId];
    const eaten = this.save.pills[pillId] ?? 0;
    const plan = calcBulkPill(pillId, eaten, this.save.herbs, this.save.stones, mode);
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.herbs = decSub(this.save.herbs, plan.herbs);
    this.save.stones = decSub(this.save.stones, plan.stones);
    this.save.pills[pillId] = eaten + plan.count;
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`炼服【${meta.name}】×${plan.count} (${eaten + plan.count})`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  // ===== 六大养成模块：无上限一键平均升级（O(N log L) 大数二分跳阶 + 尾段精确求和，单次买数十万级 < 1ms） =====

  private sumCostRangeDec(
    startLv: number,
    count: number,
    costFn: (lv: number) => Decimal
  ): Decimal {
    const EXACT_TAIL = 12;
    if (count <= 0) return ZERO;
    if (count <= EXACT_TAIL) {
      let sum = ZERO;
      for (let i = 0; i < count; i += 1) {
        sum = sum.add(safeDec(costFn(startLv + i), 0));
      }
      return sum;
    }

    const tailStart = startLv + count - EXACT_TAIL;
    let tailSum = ZERO;
    for (let i = 0; i < EXACT_TAIL; i += 1) {
      tailSum = tailSum.add(safeDec(costFn(tailStart + i), 0));
    }

    const prefixCount = count - EXACT_TAIL;
    const cPrev = safeDec(costFn(tailStart - 1), 0);
    if (prefixCount === 1 || cPrev.lte(0)) {
      return decRound(tailSum.add(cPrev));
    }

    const cPrev2 = safeDec(costFn(tailStart - 2), 0);
    const ratio = cPrev2.gt(0) ? decRatio(cPrev, cPrev2, 100) : 1;
    let prefixSum: Decimal;
    if (ratio > 1.0001) {
      const invRatio = 1 / ratio;
      const decayPow = Math.pow(invRatio, Math.min(prefixCount, 100000));
      prefixSum = cPrev.mul((1 - decayPow) / (1 - invRatio));
    } else {
      const cFirst = safeDec(costFn(startLv), 0);
      prefixSum = cFirst.add(cPrev).mul(0.5 * prefixCount);
    }
    return decRound(tailSum.add(prefixSum));
  }

  private sumPillCostRangeDec(
    pillId: PillId,
    startLv: number,
    count: number
  ): { herbs: Decimal; stones: Decimal } {
    const EXACT_TAIL = 12;
    if (count <= 0) return { herbs: ZERO, stones: ZERO };
    if (count <= EXACT_TAIL) {
      let sumH = ZERO;
      let sumS = ZERO;
      for (let i = 0; i < count; i += 1) {
        const c = getPillCost(pillId, startLv + i);
        sumH = sumH.add(safeDec(c.herbs, 0));
        sumS = sumS.add(safeDec(c.stones, 0));
      }
      return { herbs: sumH, stones: sumS };
    }

    const tailStart = startLv + count - EXACT_TAIL;
    let tailH = ZERO;
    let tailS = ZERO;
    for (let i = 0; i < EXACT_TAIL; i += 1) {
      const c = getPillCost(pillId, tailStart + i);
      tailH = tailH.add(safeDec(c.herbs, 0));
      tailS = tailS.add(safeDec(c.stones, 0));
    }

    const prefixCount = count - EXACT_TAIL;
    const prev = getPillCost(pillId, tailStart - 1);
    const prevH = safeDec(prev.herbs, 0);
    const prevS = safeDec(prev.stones, 0);
    if (prefixCount === 1) {
      return { herbs: decRound(tailH.add(prevH)), stones: decRound(tailS.add(prevS)) };
    }

    const prev2 = getPillCost(pillId, tailStart - 2);
    const prev2H = safeDec(prev2.herbs, 0);
    const prev2S = safeDec(prev2.stones, 0);
    const ratioH = prev2H.gt(0) ? decRatio(prevH, prev2H, 100) : 1;
    const ratioS = prev2S.gt(0) ? decRatio(prevS, prev2S, 100) : 1;
    const estimatePrefix = (cPrev: Decimal, ratio: number, cFirst: Decimal): Decimal => {
      if (cPrev.lte(0)) return ZERO;
      if (ratio > 1.0001) {
        const invRatio = 1 / ratio;
        const decayPow = Math.pow(invRatio, Math.min(prefixCount, 100000));
        return cPrev.mul((1 - decayPow) / (1 - invRatio));
      }
      return cFirst.add(cPrev).mul(0.5 * prefixCount);
    };
    const first = getPillCost(pillId, startLv);
    return {
      herbs: decRound(tailH.add(estimatePrefix(prevH, ratioH, safeDec(first.herbs, 0)))),
      stones: decRound(tailS.add(estimatePrefix(prevS, ratioS, safeDec(first.stones, 0)))),
    };
  }

  private simulateStoneAverage<T extends string>(
    targets: T[],
    getLv: (id: T) => number,
    getMax: (id: T) => number,
    getCost: (id: T, lv: number) => Decimal,
    budgetOverride?: Decimal
  ): { totalSteps: number; totalCost: Decimal; nextBudget: Decimal | null; nextLevels: Map<T, number> } {
    const n = targets.length;
    const nextLevels = new Map<T, number>();
    if (n === 0) return { totalSteps: 0, totalCost: ZERO, nextBudget: null, nextLevels };

    const budget = budgetOverride !== undefined ? safeDec(budgetOverride, 0) : safeDec(this.save.stones, 0);
    const lvs = new Array<number>(n);
    const maxLvs = new Array<number>(n);
    const costs = new Array<Decimal | null>(n);
    let active: number[] = [];

    for (let i = 0; i < n; i += 1) {
      const id = targets[i];
      const lv = getLv(id);
      const maxLv = getMax(id);
      lvs[i] = lv;
      maxLvs[i] = maxLv;
      if (lv < maxLv) {
        costs[i] = safeDec(getCost(id, lv), 0);
        active.push(i);
      } else {
        costs[i] = null;
      }
    }

    let totalSteps = 0;
    let totalCost: Decimal = ZERO;
    let minRejectedBudget: Decimal | null = null;
    const recordRejected = (req: Decimal): void => {
      if (req.lte(budget)) return;
      if (minRejectedBudget === null || req.lt(minRejectedBudget)) {
        minRejectedBudget = req;
      }
    };

    const maxOuterRounds = n * n + 64;
    let outerRounds = 0;

    while (outerRounds < maxOuterRounds && active.length > 0) {
      outerRounds += 1;

      const nextActive: number[] = [];
      let minLv = Infinity;
      for (const i of active) {
        const c = costs[i];
        if (lvs[i] >= maxLvs[i] || c === null || c.lte(0)) continue;
        if (canAddWithinBudgetDec(totalCost, c, budget)) {
          nextActive.push(i);
          if (lvs[i] < minLv) minLv = lvs[i];
        } else {
          recordRejected(totalCost.add(c));
        }
      }
      active = nextActive;
      if (active.length === 0 || minLv === Infinity) break;

      let stepOneCost: Decimal = ZERO;
      const minGroup: number[] = [];
      for (const i of active) {
        if (lvs[i] === minLv) {
          const c = costs[i]!;
          stepOneCost = stepOneCost.add(c);
          minGroup.push(i);
        }
      }

      if (canAddWithinBudgetDec(totalCost, stepOneCost, budget)) {
        // O(log L) 倍增 + 二分定位所有活跃目标可统一提升的最高均升水位 lo
        let maxCap = minLv + 1;
        for (const i of active) {
          if (maxLvs[i] > maxCap) maxCap = maxLvs[i];
        }

        const evalTargetLevel = (
          targetLv: number
        ): { affordable: boolean; deltaCost: Decimal; deltaSteps: number } => {
          let dc: Decimal = ZERO;
          let ds = 0;
          for (const i of active) {
            const cur = lvs[i];
            const cap = maxLvs[i];
            const goal = targetLv < cap ? targetLv : cap;
            if (goal <= cur) continue;
            const steps = goal - cur;
            // O(1) 末级预检：单级已超剩余预算则直接剪枝
            if (steps > 1) {
              const lastCost = safeDec(getCost(targets[i], goal - 1), 0);
              if (!canAddWithinBudgetDec(totalCost, dc.add(lastCost), budget)) {
                return { affordable: false, deltaCost: ZERO, deltaSteps: 0 };
              }
            }
            const segCost =
              steps === 1
                ? costs[i]!
                : this.sumCostRangeDec(cur, steps, (lv) => getCost(targets[i], lv));
            dc = dc.add(segCost);
            ds += steps;
            if (!canAddWithinBudgetDec(totalCost, dc, budget)) {
              return { affordable: false, deltaCost: ZERO, deltaSteps: 0 };
            }
          }
          return { affordable: true, deltaCost: dc, deltaSteps: ds };
        };

        let lo = minLv + 1;
        let loRes = {
          affordable: true,
          deltaCost: stepOneCost,
          deltaSteps: minGroup.length,
        };
        let step = 1;
        let hi = lo;
        while (lo + step < maxCap) {
          const probe = Math.min(maxCap, lo + step);
          const res = evalTargetLevel(probe);
          if (res.affordable) {
            lo = probe;
            loRes = res;
            step *= 2;
          } else {
            hi = probe;
            break;
          }
        }
        if (hi === lo && lo < maxCap) {
          const capRes = evalTargetLevel(maxCap);
          if (capRes.affordable) {
            lo = maxCap;
            loRes = capRes;
            hi = maxCap;
          } else {
            hi = maxCap;
          }
        }
        let left = lo + 1;
        let right = hi - 1;
        while (left <= right) {
          const mid = left + Math.floor((right - left) / 2);
          const res = evalTargetLevel(mid);
          if (res.affordable) {
            lo = mid;
            loRes = res;
            left = mid + 1;
          } else {
            right = mid - 1;
          }
        }

        totalCost = totalCost.add(loRes.deltaCost);
        totalSteps += loRes.deltaSteps;
        for (const i of active) {
          const goal = lo < maxLvs[i] ? lo : maxLvs[i];
          if (goal > lvs[i]) {
            lvs[i] = goal;
            costs[i] = goal < maxLvs[i] ? safeDec(getCost(targets[i], goal), 0) : null;
          }
        }
        continue;
      }

      recordRejected(totalCost.add(stepOneCost));
      let bestIdx = -1;
      let bestCost: Decimal | null = null;
      for (const i of minGroup) {
        const c = costs[i]!;
        if ((bestCost === null || c.lt(bestCost)) && canAddWithinBudgetDec(totalCost, c, budget)) {
          bestCost = c;
          bestIdx = i;
        }
      }
      if (bestIdx < 0 || bestCost === null) break;
      totalCost = totalCost.add(bestCost);
      totalSteps += 1;
      const nl = lvs[bestIdx] + 1;
      lvs[bestIdx] = nl;
      costs[bestIdx] = nl < maxLvs[bestIdx] ? safeDec(getCost(targets[bestIdx], nl), 0) : null;
    }

    for (let i = 0; i < n; i += 1) {
      nextLevels.set(targets[i], lvs[i]);
    }
    return {
      totalSteps,
      totalCost: decMin(budget, totalCost),
      nextBudget: minRejectedBudget,
      nextLevels,
    };
  }

  private getCachedStoneAvgPreview(
    key: string,
    stateSig: string,
    compute: () => { totalSteps: number; totalCost: Decimal; nextBudget: Decimal | null }
  ): number {
    const budget = safeDec(this.save.stones, 0);
    const hit = this.stoneAvgCache.get(key);
    if (
      hit &&
      hit.stateSig === stateSig &&
      budget.gte(hit.minBudget) &&
      (hit.nextBudget === null || budget.lt(hit.nextBudget))
    ) {
      return hit.val;
    }
    const sim = compute();
    this.stoneAvgCache.set(key, {
      stateSig,
      val: sim.totalSteps,
      minBudget: sim.totalCost,
      nextBudget: sim.nextBudget,
    });
    return sim.totalSteps;
  }

  previewAverageEquippedSkills(): number {
    const targets = this.save.equippedSkills.filter((id) => isSkillUnlocked(this.save, id));
    const stateSig = targets.map((id) => `${id}:${this.save.skills[id] ?? 0}`).join(',');
    return this.getCachedStoneAvgPreview('eqSk', stateSig, () =>
      this.simulateStoneAverage(
        targets,
        (id) => this.save.skills[id] ?? 0,
        (id) => SKILLS[id].maxLevel,
        (id, lv) => getSkillUpgradeCost(id, lv)
      )
    );
  }

  upgradeEquippedSkillsAverage(): number {
    const targets = this.save.equippedSkills.filter((id) => isSkillUnlocked(this.save, id));
    const sim = this.simulateStoneAverage(
      targets,
      (id) => this.save.skills[id] ?? 0,
      (id) => SKILLS[id].maxLevel,
      (id, lv) => getSkillUpgradeCost(id, lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones = decSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.skills[id] = lv;
    }
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`装配神通一键均升 +${sim.totalSteps} 级`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  previewAveragePassives(): number {
    const targets = PASSIVE_SKILL_ORDER.filter((id) => isSkillUnlocked(this.save, id));
    const stateSig = targets.map((id) => `${id}:${this.save.skills[id] ?? 0}`).join(',');
    return this.getCachedStoneAvgPreview('pass', stateSig, () =>
      this.simulateStoneAverage(
        targets,
        (id) => this.save.skills[id] ?? 0,
        (id) => SKILLS[id].maxLevel,
        (id, lv) => getSkillUpgradeCost(id, lv)
      )
    );
  }

  upgradePassivesAverage(): number {
    const targets = PASSIVE_SKILL_ORDER.filter((id) => isSkillUnlocked(this.save, id));
    const sim = this.simulateStoneAverage(
      targets,
      (id) => this.save.skills[id] ?? 0,
      (id) => SKILLS[id].maxLevel,
      (id, lv) => getSkillUpgradeCost(id, lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones = decSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.skills[id] = lv;
    }
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`被动心法一键均升 +${sim.totalSteps} 级`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  previewAverageActivePets(): number {
    const targets = this.save.activePets.filter((id) => (this.save.pets[id] ?? 0) > 0);
    const stateSig = targets.map((id) => `${id}:${this.save.pets[id] ?? 0}`).join(',');
    return this.getCachedStoneAvgPreview('pet', stateSig, () =>
      this.simulateStoneAverage(
        targets,
        (id) => this.save.pets[id] ?? 0,
        () => INFINITE_UPGRADE_CAP,
        (id, lv) => getPetUpgradeCost(id, lv)
      )
    );
  }

  upgradeActivePetsAverage(): number {
    const targets = this.save.activePets.filter((id) => (this.save.pets[id] ?? 0) > 0);
    const sim = this.simulateStoneAverage(
      targets,
      (id) => this.save.pets[id] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (id, lv) => getPetUpgradeCost(id, lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones = decSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.pets[id] = lv;
    }
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`上阵灵兽一键均升 +${sim.totalSteps} 阶`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  previewAverageAllPets(): number {
    const targets = PET_ORDER.filter((id) => isPetUnlocked(this.save, id));
    const stateSig = targets.map((id) => `${id}:${this.save.pets[id] ?? 0}`).join(',');
    return this.getCachedStoneAvgPreview('allPet', stateSig, () =>
      this.simulateStoneAverage(
        targets,
        (id) => this.save.pets[id] ?? 0,
        () => INFINITE_UPGRADE_CAP,
        (id, lv) => getPetUpgradeCost(id, lv)
      )
    );
  }

  upgradeAllPetsAverage(): number {
    const targets = PET_ORDER.filter((id) => isPetUnlocked(this.save, id));
    const sim = this.simulateStoneAverage(
      targets,
      (id) => this.save.pets[id] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (id, lv) => getPetUpgradeCost(id, lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones = decSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      const prevLv = this.save.pets[id] ?? 0;
      this.save.pets[id] = lv;
      if (
        prevLv === 0 &&
        lv > 0 &&
        this.save.activePets.length < this.stats.maxActivePets &&
        !this.save.activePets.includes(id)
      ) {
        this.save.activePets.push(id);
        this.save.activePet = this.save.activePets[0] ?? null;
      }
    }
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`全灵兽一键均升 +${sim.totalSteps} 阶`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  previewAverageRoots(): number {
    const stateSig = ELEMENT_ROOT_ORDER.map((id) => this.save.roots[id] ?? 0).join(',');
    return this.getCachedStoneAvgPreview('root', stateSig, () =>
      this.simulateStoneAverage(
        ELEMENT_ROOT_ORDER,
        (id) => this.save.roots[id] ?? 0,
        () => INFINITE_UPGRADE_CAP,
        (_id, lv) => getRootUpgradeCost(lv)
      )
    );
  }

  upgradeRootsAverage(): number {
    const sim = this.simulateStoneAverage(
      ELEMENT_ROOT_ORDER,
      (id) => this.save.roots[id] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (_id, lv) => getRootUpgradeCost(lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones = decSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.roots[id] = lv;
    }
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`五行灵根一键均温养 +${sim.totalSteps} 重`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  private simulatePillAverage(): {
    totalSteps: number;
    totalHerbs: Decimal;
    totalStones: Decimal;
    nextReqs: Array<[Decimal, Decimal]>;
    nextCounts: Map<PillId, number>;
  } {
    const unlocked = PILL_ORDER.filter((id) => isPillUnlocked(this.save, id));
    const n = unlocked.length;
    const nextCounts = new Map<PillId, number>();
    for (const id of PILL_ORDER) nextCounts.set(id, this.save.pills[id] ?? 0);
    if (n === 0) {
      return { totalSteps: 0, totalHerbs: ZERO, totalStones: ZERO, nextReqs: [], nextCounts };
    }

    const budgetH = safeDec(this.save.herbs, 0);
    const budgetS = safeDec(this.save.stones, 0);
    const cnts = new Array<number>(n);
    const maxCnts = new Array<number>(n);
    const herbCosts = new Array<Decimal | null>(n);
    const stoneCosts = new Array<Decimal | null>(n);
    let active: number[] = [];

    for (let i = 0; i < n; i += 1) {
      const id = unlocked[i];
      const cur = this.save.pills[id] ?? 0;
      const mx = PILLS[id].maxCount;
      cnts[i] = cur;
      maxCnts[i] = mx;
      if (cur < mx) {
        const c = getPillCost(id, cur);
        herbCosts[i] = safeDec(c.herbs, 0);
        stoneCosts[i] = safeDec(c.stones, 0);
        active.push(i);
      } else {
        herbCosts[i] = null;
        stoneCosts[i] = null;
      }
    }

    let totalSteps = 0;
    let totalHerbs: Decimal = ZERO;
    let totalStones: Decimal = ZERO;
    const nextReqs: Array<[Decimal, Decimal]> = [];
    const recordRejected = (rh: Decimal, rs: Decimal): void => {
      if (rh.lte(budgetH) && rs.lte(budgetS)) return;
      for (let k = nextReqs.length - 1; k >= 0; k -= 1) {
        const [eh, es] = nextReqs[k];
        if (eh.lte(rh) && es.lte(rs)) return;
        if (rh.lte(eh) && rs.lte(es)) nextReqs.splice(k, 1);
      }
      nextReqs.push([rh, rs]);
    };

    const maxOuterRounds = n * n + 64;
    let outerRounds = 0;

    while (outerRounds < maxOuterRounds && active.length > 0) {
      outerRounds += 1;

      const nextActive: number[] = [];
      let minCnt = Infinity;
      for (const i of active) {
        const hc = herbCosts[i];
        const sc = stoneCosts[i];
        if (cnts[i] >= maxCnts[i] || hc === null || sc === null || hc.lte(0) || sc.lte(0)) {
          continue;
        }
        if (
          canAddWithinBudgetDec(totalHerbs, hc, budgetH) &&
          canAddWithinBudgetDec(totalStones, sc, budgetS)
        ) {
          nextActive.push(i);
          if (cnts[i] < minCnt) minCnt = cnts[i];
        } else {
          recordRejected(totalHerbs.add(hc), totalStones.add(sc));
        }
      }
      active = nextActive;
      if (active.length === 0 || minCnt === Infinity) break;

      let roundH: Decimal = ZERO;
      let roundS: Decimal = ZERO;
      const minGroup: number[] = [];
      for (const i of active) {
        if (cnts[i] === minCnt) {
          roundH = roundH.add(herbCosts[i]!);
          roundS = roundS.add(stoneCosts[i]!);
          minGroup.push(i);
        }
      }

      if (
        canAddWithinBudgetDec(totalHerbs, roundH, budgetH) &&
        canAddWithinBudgetDec(totalStones, roundS, budgetS)
      ) {
        let maxCap = minCnt + 1;
        for (const i of active) {
          if (maxCnts[i] > maxCap) maxCap = maxCnts[i];
        }

        const evalTargetLevel = (
          targetLv: number
        ): { affordable: boolean; deltaH: Decimal; deltaS: Decimal; deltaSteps: number } => {
          let dh: Decimal = ZERO;
          let ds: Decimal = ZERO;
          let stepsSum = 0;
          for (const i of active) {
            const cur = cnts[i];
            const cap = maxCnts[i];
            const goal = targetLv < cap ? targetLv : cap;
            if (goal <= cur) continue;
            const steps = goal - cur;
            if (steps > 1) {
              const lastC = getPillCost(unlocked[i], goal - 1);
              if (
                !canAddWithinBudgetDec(totalHerbs, dh.add(safeDec(lastC.herbs, 0)), budgetH) ||
                !canAddWithinBudgetDec(totalStones, ds.add(safeDec(lastC.stones, 0)), budgetS)
              ) {
                return { affordable: false, deltaH: ZERO, deltaS: ZERO, deltaSteps: 0 };
              }
            }
            const seg =
              steps === 1
                ? { herbs: herbCosts[i]!, stones: stoneCosts[i]! }
                : this.sumPillCostRangeDec(unlocked[i], cur, steps);
            dh = dh.add(seg.herbs);
            ds = ds.add(seg.stones);
            stepsSum += steps;
            if (
              !canAddWithinBudgetDec(totalHerbs, dh, budgetH) ||
              !canAddWithinBudgetDec(totalStones, ds, budgetS)
            ) {
              return { affordable: false, deltaH: ZERO, deltaS: ZERO, deltaSteps: 0 };
            }
          }
          return { affordable: true, deltaH: dh, deltaS: ds, deltaSteps: stepsSum };
        };

        let lo = minCnt + 1;
        let loRes = {
          affordable: true,
          deltaH: roundH,
          deltaS: roundS,
          deltaSteps: minGroup.length,
        };
        let step = 1;
        let hi = lo;
        while (lo + step < maxCap) {
          const probe = Math.min(maxCap, lo + step);
          const res = evalTargetLevel(probe);
          if (res.affordable) {
            lo = probe;
            loRes = res;
            step *= 2;
          } else {
            hi = probe;
            break;
          }
        }
        if (hi === lo && lo < maxCap) {
          const capRes = evalTargetLevel(maxCap);
          if (capRes.affordable) {
            lo = maxCap;
            loRes = capRes;
            hi = maxCap;
          } else {
            hi = maxCap;
          }
        }
        let left = lo + 1;
        let right = hi - 1;
        while (left <= right) {
          const mid = left + Math.floor((right - left) / 2);
          const res = evalTargetLevel(mid);
          if (res.affordable) {
            lo = mid;
            loRes = res;
            left = mid + 1;
          } else {
            right = mid - 1;
          }
        }

        totalHerbs = totalHerbs.add(loRes.deltaH);
        totalStones = totalStones.add(loRes.deltaS);
        totalSteps += loRes.deltaSteps;
        for (const i of active) {
          const goal = lo < maxCnts[i] ? lo : maxCnts[i];
          if (goal > cnts[i]) {
            cnts[i] = goal;
            if (goal < maxCnts[i]) {
              const c = getPillCost(unlocked[i], goal);
              herbCosts[i] = safeDec(c.herbs, 0);
              stoneCosts[i] = safeDec(c.stones, 0);
            } else {
              herbCosts[i] = null;
              stoneCosts[i] = null;
            }
          }
        }
        continue;
      }

      recordRejected(totalHerbs.add(roundH), totalStones.add(roundS));
      let bestIdx = -1;
      let bestStoneCost: Decimal | null = null;
      for (const i of minGroup) {
        const hc = herbCosts[i]!;
        const sc = stoneCosts[i]!;
        if (
          (bestStoneCost === null || sc.lt(bestStoneCost)) &&
          canAddWithinBudgetDec(totalHerbs, hc, budgetH) &&
          canAddWithinBudgetDec(totalStones, sc, budgetS)
        ) {
          bestStoneCost = sc;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      totalHerbs = totalHerbs.add(herbCosts[bestIdx]!);
      totalStones = totalStones.add(stoneCosts[bestIdx]!);
      totalSteps += 1;
      const nc = cnts[bestIdx] + 1;
      cnts[bestIdx] = nc;
      if (nc < maxCnts[bestIdx]) {
        const c = getPillCost(unlocked[bestIdx], nc);
        herbCosts[bestIdx] = safeDec(c.herbs, 0);
        stoneCosts[bestIdx] = safeDec(c.stones, 0);
      } else {
        herbCosts[bestIdx] = null;
        stoneCosts[bestIdx] = null;
      }
    }

    for (let i = 0; i < n; i += 1) {
      nextCounts.set(unlocked[i], cnts[i]);
    }
    return {
      totalSteps,
      totalHerbs: decMin(budgetH, totalHerbs),
      totalStones: decMin(budgetS, totalStones),
      nextReqs,
      nextCounts,
    };
  }

  previewAveragePills(): number {
    const herbs = safeDec(this.save.herbs, 0);
    const stones = safeDec(this.save.stones, 0);
    const unlocked = PILL_ORDER.filter((id) => isPillUnlocked(this.save, id));
    const stateSig = unlocked.map((id) => `${id}:${this.save.pills[id] ?? 0}`).join(',');
    const hit = this.pillAvgCache;
    if (
      hit &&
      hit.stateSig === stateSig &&
      herbs.gte(hit.minHerbs) &&
      stones.gte(hit.minStones) &&
      hit.nextReqs.every(([rh, rs]) => herbs.lt(rh) || stones.lt(rs))
    ) {
      return hit.val;
    }
    const sim = this.simulatePillAverage();
    this.pillAvgCache = {
      stateSig,
      val: sim.totalSteps,
      minHerbs: sim.totalHerbs,
      minStones: sim.totalStones,
      nextReqs: sim.nextReqs,
    };
    return sim.totalSteps;
  }

  brewPillsAverage(): number {
    const sim = this.simulatePillAverage();
    if (sim.totalSteps <= 0) return 0;
    this.save.herbs = decSub(this.save.herbs, sim.totalHerbs);
    this.save.stones = decSub(this.save.stones, sim.totalStones);
    for (const [id, cnt] of sim.nextCounts) {
      this.save.pills[id] = cnt;
    }
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(`洞府丹药一键均炼 +${sim.totalSteps} 颗`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  previewAverageEnhance(): number {
    const stateSig = SLOT_ORDER.map((s) => this.save.slotEnhance[s] ?? 0).join(',');
    return this.getCachedStoneAvgPreview('enh', stateSig, () =>
      this.simulateStoneAverage(
        SLOT_ORDER,
        (slot) => this.save.slotEnhance[slot] ?? 0,
        () => INFINITE_UPGRADE_CAP,
        (_slot, lv) => getSlotEnhanceCost(lv)
      )
    );
  }

  enhanceSlotsAverage(): number {
    const sim = this.simulateStoneAverage(
      SLOT_ORDER,
      (slot) => this.save.slotEnhance[slot] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (_slot, lv) => getSlotEnhanceCost(lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones = decSub(this.save.stones, sim.totalCost);
    for (const [slot, lv] of sim.nextLevels) {
      this.save.slotEnhance[slot] = lv;
    }
    this.progressBounty('spend_upgrade', 1);
    this.invalidateBagEvalCache();
    this.recomputeStatsPreserveHp();
    this.pushLog(`六槽位一键均淬炼 +${sim.totalSteps} 级`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  toggleAutoAdvance(): void {
    this.save.autoAdvance = !this.save.autoAdvance;
    this.scheduleSave();
    this.emitState();
  }

  toggleBossRush(): void {
    const next = !this.save.bossRush;
    this.save.bossRush = next;
    if (next) {
      if (
        this.runtime.activeChallenge === null &&
        this.runtime.activeTowerStage === null &&
        this.runtime.recoveringTimer <= 0 &&
        this.save.wave < 5
      ) {
        this.save.wave = 5;
        this.runtime.floorTransitionTimer = 0;
        this.runtime.floorTransitionMode = undefined;
        this.runtime.lastLeapDelta = undefined;
        this.runtime.waveGeneration = (this.runtime.waveGeneration ?? 0) + 1;
        this.runtime.enemies = spawnWave(this.save.floor, true, this.save);
        syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
        this.runtime.bossTimer = BOSS_TIME_LIMIT;
        this.runtime.playerHp = this.stats.maxHp;
        const boss = this.runtime.enemies[0];
        this.pushLog(`开启【直挑妖王】，跳过小怪波次直面【${boss?.name ?? '妖王'}】`, 'boss');
      } else {
        this.pushLog('开启【直挑妖王】：后续每层自动跳过小怪波次，直战妖王', 'system');
      }
    } else {
      this.pushLog('关闭【直挑妖王】：恢复正常小怪波次与妖王推进', 'system');
    }
    this.scheduleSave();
    this.emitState();
  }

  challengeFloorBossNow(): boolean {
    if (
      this.runtime.activeChallenge !== null ||
      this.runtime.activeTowerStage !== null ||
      this.runtime.recoveringTimer > 0 ||
      this.save.wave >= 5
    ) {
      return false;
    }
    this.save.wave = 5;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.floorTransitionMode = undefined;
    this.runtime.lastLeapDelta = undefined;
    this.runtime.waveGeneration = (this.runtime.waveGeneration ?? 0) + 1;
    this.runtime.enemies = spawnWave(this.save.floor, true, this.save);
    syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    const boss = this.runtime.enemies[0];
    this.pushLog(`直挑第 ${this.save.floor} 层妖王【${boss?.name ?? '妖王'}】`, 'boss');
    this.emitState();
    return true;
  }

  challengeBossNow(): void {
    this.challengeFloorBossNow();
  }

  getTrialMode(): TrialRunMode {
    if (
      this.save.trialMode === 'auto_next' ||
      this.save.trialMode === 'auto_repeat' ||
      this.save.trialMode === 'single'
    ) {
      return this.save.trialMode;
    }
    return this.save.trialAutoRepeat === false ? 'single' : 'auto_next';
  }

  cycleTrialMode(): TrialRunMode {
    const cur = this.getTrialMode();
    const next: TrialRunMode =
      cur === 'auto_next' ? 'auto_repeat' : cur === 'auto_repeat' ? 'single' : 'auto_next';
    this.save.trialMode = next;
    this.save.trialAutoRepeat = next === 'auto_repeat';
    if (this.runtime.activeChallenge) {
      const ch = this.runtime.activeChallenge;
      const isCleared =
        ch.mode === 'tower'
          ? ch.stage <= (this.save.towerCleared ?? 0)
          : ch.mode === 'herb'
            ? ch.stage <= (this.save.herbCleared ?? 0)
            : ch.mode === 'sword'
              ? ch.stage <= (this.save.swordCleared ?? 0)
              : ch.stage <= (this.save.huntCleared ?? 0);
      ch.autoNext = next === 'auto_next';
      ch.autoRepeat = next === 'auto_repeat' && isCleared;
    }
    this.scheduleSave();
    this.emitState();
    return next;
  }

  toggleTrialAutoRepeat(): void {
    this.cycleTrialMode();
  }

  /** 通用四大历练试炼入口（镇妖塔 / 灵药秘境 / 古剑试炼 / 洪荒猎场，支持自动推关 / 自动重刷 / 单次挑战） */
  challengeTrial(mode: ChallengeMode, stage: number): boolean {
    const s = Math.max(1, Math.floor(stage));
    const trialMode = this.getTrialMode();
    const wantNext = trialMode === 'auto_next';
    const wantRepeat = trialMode === 'auto_repeat';
    if (mode === 'tower') {
      if (s > (this.save.towerCleared ?? 0) + 1) return false;
      this.resetRuntimeCombatState();
      const cfg = getTowerStageConfig(s);
      const autoRepeat = wantRepeat && s <= (this.save.towerCleared ?? 0);
      this.runtime.activeTowerStage = s;
      this.runtime.activeChallenge = {
        mode: 'tower',
        stage: s,
        wave: 1,
        totalWaves: 1,
        autoRepeat,
        autoNext: wantNext,
        respawnTimer: 0,
        repeatCount: 0,
      };
      this.runtime.enemies = spawnTowerWave(s);
      syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
      this.runtime.bossTimer = TOWER_TIME_LIMIT;
      this.runtime.playerHp = this.stats.maxHp;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（通关后 1s 自动进入下一重）`
          : autoRepeat
            ? `开启自动重刷【${cfg.title} · ${cfg.name}】（Boss 复活 1s，点「停止重刷」退出）`
            : `开启试炼【${cfg.title} · ${cfg.name}】`,
        'boss'
      );
      this.emitState();
      return true;
    }
    if (mode === 'herb') {
      if (s > (this.save.herbCleared ?? 0) + 1) return false;
      this.resetRuntimeCombatState();
      const cfg = getHerbTrialConfig(s);
      const isFarmRepeat = wantRepeat && s <= (this.save.herbCleared ?? 0);
      this.runtime.activeTowerStage = null;
      this.runtime.activeChallenge = {
        mode: 'herb',
        stage: s,
        wave: 1,
        totalWaves: cfg.waves,
        autoRepeat: isFarmRepeat,
        autoNext: wantNext,
        respawnTimer: 0,
        repeatCount: 0,
      };
      this.runtime.enemies = spawnHerbTrialWave(s, 1);
      syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
      this.runtime.bossTimer = 75;
      this.runtime.playerHp = this.stats.maxHp;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（通关后 1s 自动进入下一阶）`
          : isFarmRepeat
            ? `开启持续刷灵草【${cfg.title} · ${cfg.name}】（每轮结束 1s 后自动刷新，点「停止重刷」退出）`
            : `踏入【${cfg.title} · ${cfg.name}】（${cfg.waves} 波妖潮连战）`,
        'boss'
      );
      this.emitState();
      return true;
    }
    if (mode === 'sword') {
      if (s > (this.save.swordCleared ?? 0) + 1) return false;
      this.resetRuntimeCombatState();
      const cfg = getSwordTrialConfig(s);
      const autoRepeat = wantRepeat && s <= (this.save.swordCleared ?? 0);
      this.runtime.activeTowerStage = null;
      this.runtime.activeChallenge = {
        mode: 'sword',
        stage: s,
        wave: 1,
        totalWaves: 1,
        autoRepeat,
        autoNext: wantNext,
        respawnTimer: 0,
        repeatCount: 0,
      };
      this.runtime.enemies = spawnSwordTrialWave(s);
      syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
      this.runtime.bossTimer = cfg.timeLimitSec;
      this.runtime.playerHp = this.stats.maxHp;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（斩破后 1s 自动迎战下一碑）`
          : autoRepeat
            ? `开启自动重刷【${cfg.title} · ${cfg.name}】（1s 重铸剑碑）`
            : `开启【${cfg.title} · ${cfg.name}】（限时 ${cfg.timeLimitSec}s 极速输出）`,
        'boss'
      );
      this.emitState();
      return true;
    }
    if (mode === 'hunt') {
      if (s > (this.save.huntCleared ?? 0) + 1) return false;
      this.resetRuntimeCombatState();
      const cfg = getHuntTrialConfig(s);
      const autoRepeat = wantRepeat && s <= (this.save.huntCleared ?? 0);
      this.runtime.activeTowerStage = null;
      this.runtime.activeChallenge = {
        mode: 'hunt',
        stage: s,
        wave: 1,
        totalWaves: 1,
        autoRepeat,
        autoNext: wantNext,
        respawnTimer: 0,
        repeatCount: 0,
      };
      this.runtime.enemies = spawnHuntTrialWave(s);
      syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
      this.runtime.bossTimer = 60;
      this.runtime.playerHp = this.stats.maxHp;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（通关后 1s 自动迎战下一阶双王）`
          : autoRepeat
            ? `开启自动重刷【${cfg.title} · ${cfg.name}】（双王复活 1s，持续刷高品法宝）`
            : `开启【${cfg.title} · ${cfg.name}】（双王夹击）`,
        'boss'
      );
      this.emitState();
      return true;
    }
    return false;
  }

  challengeTowerStage(stage: number): boolean {
    return this.challengeTrial('tower', stage);
  }

  /** 主动退出当前任意历练试炼，无损返回当前挂机层 */
  exitChallenge(): void {
    if (this.runtime.activeChallenge === null && this.runtime.activeTowerStage === null) return;
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.resetRuntimeCombatState();
    const startAtBoss = shouldStartFloorAtBoss(this.save, this.stats, this.save.floor);
    this.save.wave = startAtBoss ? 5 : 1;
    this.runtime.enemies = spawnWave(this.save.floor, startAtBoss, this.save);
    syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    this.pushLog(`退出试炼，返回第 ${this.save.floor} 层`, 'system');
    this.emitState();
  }

  exitTowerChallenge(): void {
    this.exitChallenge();
  }

  changeFloor(delta: number): void {
    const target = Math.max(1, Math.min(this.save.maxFloor, this.save.floor + delta));
    if (
      target === this.save.floor &&
      this.runtime.activeTowerStage === null &&
      this.runtime.activeChallenge === null
    ) {
      return;
    }
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.save.floor = target;
    this.recomputeStatsPreserveHp();
    this.resetRuntimeCombatState(true, false);
    const startAtBoss = shouldStartFloorAtBoss(this.save, this.stats, target);
    this.save.wave = startAtBoss ? 5 : 1;
    this.runtime.enemies = spawnWave(target, startAtBoss, this.save);
    syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    this.scheduleSave();
    this.emitState();
  }

  jumpToFloor(targetFloor: number): boolean {
    if (!Number.isFinite(targetFloor)) return false;
    const target = Math.max(1, Math.min(this.save.maxFloor, Math.floor(targetFloor)));
    if (
      target === this.save.floor &&
      this.runtime.activeTowerStage === null &&
      this.runtime.activeChallenge === null
    ) {
      return false;
    }
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.save.floor = target;
    this.recomputeStatsPreserveHp();
    this.resetRuntimeCombatState(true, false);
    const startAtBoss = shouldStartFloorAtBoss(this.save, this.stats, target);
    this.save.wave = startAtBoss ? 5 : 1;
    this.runtime.enemies = spawnWave(target, startAtBoss, this.save);
    syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    this.pushLog(
      startAtBoss
        ? `移步至第 ${target} 层 · ${getSecretRealmTheme(target).name}（直面妖王）`
        : `移步至第 ${target} 层 · ${getSecretRealmTheme(target).name}`,
      'system'
    );
    this.scheduleSave();
    this.emitState();
    return true;
  }

  // ===== V0.8 本命法宝、秘境奇遇、洞府丹房与天道誓约 =====

  selectNatalArtifact(id: NatalArtifactId): void {
    if (!isValidNatalArtifactId(id)) return;
    this.ensureWorldState();
    const prevMain = this.save.natalArtifact!.id;
    if (prevMain === id) return;
    this.save.natalArtifact!.id = id;
    if (this.save.sect?.subArtifactId === id) {
      this.save.sect.subArtifactId = hasSectLaw(this.save, 'dual_artifact') ? prevMain : null;
    }
    this.runtime.artifactBurstTimer = 7.5;
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.pushLog(`本命法宝切换 → 【${NATAL_ARTIFACTS[id].name}】`, 'realm');
    this.sound.playUiUpgrade();
    this.scheduleSave();
    this.emitState();
  }

  upgradeNatalArtifact(mode: WorldBulkMode): void {
    this.ensureWorldState();
    const natal = this.save.natalArtifact!;
    const essence = safeDec(this.save.artifactEssence, 0);
    const plan = calcBulkArtifactUpgrade(natal.level, essence, mode);
    if (!plan.canAfford || plan.count <= 0) return;
    this.save.artifactEssence = decSub(essence, plan.cost);
    natal.level += plan.count;
    this.recomputeStatsPreserveHp();
    const tier = getArtifactRealmTier(natal.level);
    this.pushLog(
      `温养【${NATAL_ARTIFACTS[natal.id].name}】→ Lv.${natal.level}（${tier.name} · ×${formatNum(this.stats.artifactMult)}）`,
      'realm'
    );
    this.sound.playUiForge();
    this.scheduleSave();
    this.emitState();
  }

  toggleArtifactInscription(id: ArtifactInscriptionId): void {
    if (!isValidInscriptionId(id)) return;
    this.ensureWorldState();
    const natal = this.save.natalArtifact!;
    const def = ARTIFACT_INSCRIPTIONS[id];
    const unlocked = natal.unlockedInscriptions;
    const equipped = natal.inscriptions;

    if (!unlocked.includes(id)) {
      const essence = safeDec(this.save.artifactEssence, 0);
      if (essence.lt(def.costEssence)) return;
      this.save.artifactEssence = decSub(essence, def.costEssence);
      unlocked.push(id);
      if (equipped.length < this.stats.maxArtifactInscriptions && !equipped.includes(id)) {
        equipped.push(id);
      }
      this.syncActiveBuildSlot();
      this.recomputeStatsPreserveHp();
      this.pushLog(`参悟法宝真言【${def.name}】！`, 'realm');
      this.sound.playUiUpgrade();
      this.scheduleSave();
      this.emitState();
      return;
    }

    const eqIdx = equipped.indexOf(id);
    if (eqIdx >= 0) {
      equipped.splice(eqIdx, 1);
      this.pushLog(`卸下法宝真言【${def.name}】`, 'normal');
    } else {
      const maxSlots = this.stats.maxArtifactInscriptions;
      while (equipped.length >= maxSlots && equipped.length > 0) {
        equipped.shift();
      }
      if (maxSlots > 0) {
        equipped.push(id);
      }
      this.pushLog(`铭刻法宝真言【${def.name}】`, 'realm');
    }
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.sound.playUiUpgrade();
    this.scheduleSave();
    this.emitState();
  }

  openNextEncounter(): EncounterDef | null {
    this.ensureWorldState();
    if (this.save.activeEncounterId && ENCOUNTER_BY_ID[this.save.activeEncounterId]) {
      return ENCOUNTER_BY_ID[this.save.activeEncounterId];
    }
    if ((this.save.encounterSlips ?? 0) <= 0) return null;
    const enc = pickRandomEncounter(this.save);
    this.save.activeEncounterId = enc.id;
    this.scheduleSave();
    this.emitState();
    return enc;
  }

  chooseEncounterOption(
    choiceIndex: number
  ): { title: string; logText: string; rewards: string[] } | null {
    this.ensureWorldState();
    const encId = this.save.activeEncounterId;
    if (!encId || !ENCOUNTER_BY_ID[encId]) return null;
    const enc = ENCOUNTER_BY_ID[encId];
    const choice = enc.choices[choiceIndex];
    if (!choice) return null;

    const outcome = choice.resolve(this.save);
    const vowEncMult = hasCompletedVow(this.save, 'mirror_gauntlet') ? 1.5 : 1.0;
    const floor = Math.max(1, this.save.maxFloor || this.save.floor || 1);
    const econ = floorEconScale(floor);
    const rewards: string[] = [];

    if (outcome.essenceMult && outcome.essenceMult > 0) {
      const essGain = decMax(
        5,
        decRound(this.calcWorldEssenceBase(floor).mul(outcome.essenceMult * vowEncMult))
      );
      this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), essGain);
      rewards.push(`法宝灵韵 +${formatNum(essGain)}`);
    }
    if (outcome.stonesMult && outcome.stonesMult > 0) {
      const stoneGain = decMax(
        20,
        decRound(decMul(econ, 85 * outcome.stonesMult * vowEncMult * this.stats.stoneGainMult))
      );
      this.save.stones = decAdd(this.save.stones, stoneGain);
      rewards.push(`灵石 +${formatNum(stoneGain)}`);
    }
    if (outcome.herbsMult && outcome.herbsMult > 0) {
      const herbGain = decMax(
        4,
        decRound(decMul(getFieldMobHerb(floor), 12 * outcome.herbsMult * vowEncMult))
      );
      this.save.herbs = decAdd(this.save.herbs, herbGain);
      rewards.push(`灵草 +${formatNum(herbGain)}`);
    }
    if (outcome.talentPts && outcome.talentPts > 0) {
      const pts = Math.max(1, Math.round(outcome.talentPts * vowEncMult));
      this.save.ascensionPoints = (this.save.ascensionPoints ?? 0) + pts;
      rewards.push(`星图道果 +${pts}`);
    }
    if (outcome.elixir) {
      const cnt = Math.max(1, Math.round(outcome.elixir.count * vowEncMult));
      const eid = outcome.elixir.id;
      this.save.cave!.elixirs[eid] = (this.save.cave!.elixirs[eid] ?? 0) + cnt;
      rewards.push(`${TACTICAL_ELIXIRS[eid].name} ×${cnt}`);
    }
    if (outcome.buff) {
      const buff: TempBuffState = {
        ...outcome.buff,
        remainingSec: Math.round(outcome.buff.remainingSec * vowEncMult),
      };
      this.upsertTempBuff(buff);
      rewards.push(`加持【${buff.label}】(${Math.max(1, Math.round(buff.remainingSec / 60))}分钟)`);
    }
    if (outcome.setKarma && !this.save.encounterHistory!.includes(outcome.setKarma)) {
      this.save.encounterHistory!.push(outcome.setKarma);
    }
    if (outcome.karmaBonusNote) {
      rewards.push(outcome.karmaBonusNote);
    }

    this.save.encounterSlips = Math.max(0, (this.save.encounterSlips ?? 1) - 1);
    this.save.activeEncounterId = null;
    this.save.totalEncounters = (this.save.totalEncounters ?? 0) + 1;
    this.progressBounty('encounter_once', 1);
    this.recomputeStatsPreserveHp();
    this.checkAchievements(false);
    this.pushLog(
      `奇遇【${enc.title} · ${outcome.resultTitle}】：${rewards.join(' · ') || outcome.logText}`,
      'realm'
    );
    this.sound.playLoot(4);
    this.scheduleSave(true);
    this.emitState();
    return {
      title: outcome.resultTitle,
      logText: outcome.logText,
      rewards,
    };
  }

  setCaveArray(focus: CaveArrayFocus): void {
    if (!isValidCaveArrayFocus(focus)) return;
    this.ensureWorldState();
    if (this.save.cave!.arrayFocus === focus) return;
    this.save.cave!.arrayFocus = focus;
    this.syncActiveBuildSlot();
    this.recomputeStatsPreserveHp();
    this.pushLog(`洞府护阵切换 → 【${CAVE_ARRAYS[focus].name}】`, 'realm');
    this.sound.playUiUpgrade();
    this.scheduleSave();
    this.emitState();
  }

  upgradeCaveVein(mode: WorldBulkMode): void {
    this.ensureWorldState();
    const cave = this.save.cave!;
    const plan = calcBulkCaveVeinUpgrade(cave.veinLevel, this.save.stones, mode);
    if (!plan.canAfford || plan.count <= 0) return;
    this.save.stones = decSub(this.save.stones, plan.cost);
    cave.veinLevel += plan.count;
    this.progressBounty('spend_upgrade', 1);
    this.recomputeStatsPreserveHp();
    this.pushLog(
      `洞府灵脉温养 → Lv.${cave.veinLevel}（攻血 ×${formatNum(this.stats.caveMult)}）`,
      'realm'
    );
    this.sound.playUiUpgrade();
    this.scheduleSave();
    this.emitState();
  }

  dispatchExpedition(zoneId: ExpeditionZoneId, petId: PetId): boolean {
    if (!isValidExpeditionZoneId(zoneId)) return false;
    if ((this.save.pets[petId] ?? 0) <= 0) return false;
    this.ensureWorldState();
    const cave = this.save.cave!;
    if (cave.expeditions.length >= this.stats.maxExpeditionSlots) return false;
    if (this.save.activePets.includes(petId)) return false;
    if (cave.expeditions.some((ex) => ex.petId === petId)) return false;

    const zone = EXPEDITION_ZONES[zoneId];
    const speedBonus = this.save.sect?.founded
      ? (SECT_DOCTRINES[this.save.sect.doctrine]?.expeditionSpeedBonus ?? 0)
      : 0;
    const durationSec = Math.max(60, Math.round(zone.durationSec / (1 + speedBonus)));
    cave.expeditions.push({
      zoneId,
      petId,
      startedAt: Date.now(),
      durationSec,
    });
    this.pushLog(
      `派遣【${PETS[petId].name}】巡游【${zone.name}】(${formatDuration(durationSec)})`,
      'realm'
    );
    this.sound.playUiUpgrade();
    this.scheduleSave();
    this.emitState();
    return true;
  }

  private claimReadyExpeditions(silent: boolean): { claimed: number; summary: string } {
    this.ensureWorldState();
    const cave = this.save.cave!;
    const now = Date.now();
    const ready = cave.expeditions.filter((ex) => now - ex.startedAt >= ex.durationSec * 1000);
    if (ready.length === 0) {
      return { claimed: 0, summary: '暂无已完成的灵兽巡山' };
    }
    const remaining = cave.expeditions.filter((ex) => now - ex.startedAt < ex.durationSec * 1000);
    const floor = Math.max(1, this.save.maxFloor || this.save.floor || 1);
    const econ = floorEconScale(floor);
    const maxSlips = this.stats.maxEncounterSlips;
    const sectExpMult = 1 + getSectDiscipleBonuses(this.save.sect).beastExpeditionBonus;

    let totalHerbs: Decimal = ZERO;
    let totalStones: Decimal = ZERO;
    let totalEssence: Decimal = ZERO;
    let totalElixirs = 0;
    let slipsGained = 0;

    for (const ex of ready) {
      const zone = EXPEDITION_ZONES[ex.zoneId];
      const petLv = Math.max(1, this.save.pets[ex.petId] ?? 1);
      const petBonus = 1 + Math.min(2.5, Math.log1p(petLv) * 0.25);

      totalHerbs = decAdd(
        totalHerbs,
        decMax(2, decRound(decMul(getFieldMobHerb(floor), 10 * zone.herbMult * petBonus * sectExpMult)))
      );
      totalStones = decAdd(
        totalStones,
        decMax(
          15,
          decRound(
            decMul(econ, 65 * zone.stoneMult * petBonus * sectExpMult * this.stats.stoneGainMult)
          )
        )
      );
      totalEssence = decAdd(
        totalEssence,
        decMax(
          5,
          decRound(
            this.calcWorldEssenceBase(floor).mul(0.85 * zone.essenceMult * petBonus * sectExpMult)
          )
        )
      );

      if (Math.random() < zone.elixirChance) {
        const eid =
          TACTICAL_ELIXIR_ORDER[Math.floor(Math.random() * TACTICAL_ELIXIR_ORDER.length)];
        cave.elixirs[eid] = (cave.elixirs[eid] ?? 0) + 1;
        totalElixirs += 1;
      }
      if (Math.random() < zone.slipChance && (this.save.encounterSlips ?? 0) < maxSlips) {
        this.save.encounterSlips = (this.save.encounterSlips ?? 0) + 1;
        slipsGained += 1;
      }
    }

    cave.expeditions = remaining;
    this.save.herbs = decAdd(this.save.herbs, totalHerbs);
    this.save.stones = decAdd(this.save.stones, totalStones);
    this.save.artifactEssence = decAdd(safeDec(this.save.artifactEssence, 0), totalEssence);

    const parts: string[] = [
      `灵草 +${formatNum(totalHerbs)}`,
      `灵石 +${formatNum(totalStones)}`,
      `灵韵 +${formatNum(totalEssence)}`,
    ];
    if (totalElixirs > 0) parts.push(`战术灵丹 ×${totalElixirs}`);
    if (slipsGained > 0) parts.push(`奇遇玉简 +${slipsGained}`);
    const summary = parts.join(' · ');

    if (!silent) {
      this.pushLog(`灵兽巡山归来（${ready.length} 队）：${summary}`, 'loot');
      this.sound.playLoot(3);
      this.scheduleSave(true);
      this.emitState();
    }
    return { claimed: ready.length, summary };
  }

  claimAllExpeditions(): { claimed: number; summary: string } {
    return this.claimReadyExpeditions(false);
  }

  brewTacticalElixir(id: TacticalElixirId, count = 1): boolean {
    if (!isValidTacticalElixirId(id)) return false;
    this.ensureWorldState();
    const n = Math.max(1, Math.min(100, Math.floor(count)));
    const floor = Math.max(1, this.save.maxFloor || this.save.floor || 1);
    const unitCost = getElixirBrewCost(id, floor);
    const totalHerbs = unitCost.herbs.mul(n);
    const totalStones = unitCost.stones.mul(n);
    if (this.save.herbs.lt(totalHerbs) || this.save.stones.lt(totalStones)) return false;

    this.save.herbs = decSub(this.save.herbs, totalHerbs);
    this.save.stones = decSub(this.save.stones, totalStones);
    this.save.cave!.elixirs[id] = (this.save.cave!.elixirs[id] ?? 0) + n;
    this.pushLog(`洞府炼丹炉炼成【${TACTICAL_ELIXIRS[id].name}】×${n}`, 'realm');
    this.sound.playUiForge();
    this.scheduleSave();
    this.emitState();
    return true;
  }

  useTacticalElixir(id: TacticalElixirId): boolean {
    if (!isValidTacticalElixirId(id)) return false;
    this.ensureWorldState();
    const cave = this.save.cave!;
    if ((cave.elixirs[id] ?? 0) <= 0) return false;
    cave.elixirs[id] -= 1;
    const def = TACTICAL_ELIXIRS[id];
    const buff = def.createBuff();
    buff.remainingSec = Math.round(buff.remainingSec * this.getElixirDurationMult());
    this.upsertTempBuff(buff);
    this.recomputeStatsPreserveHp();
    this.pushLog(
      `服用【${def.name}】！获得【${buff.label}】(${Math.max(1, Math.round(buff.remainingSec / 60))}分钟)`,
      'realm'
    );
    this.sound.playHeal();
    this.scheduleSave();
    this.emitState();
    return true;
  }

  toggleAutoElixir(id: TacticalElixirId): void {
    if (!isValidTacticalElixirId(id)) return;
    this.ensureWorldState();
    this.save.cave!.autoElixirs[id] = !this.save.cave!.autoElixirs[id];
    this.scheduleSave();
    this.emitState();
  }

  startHeavenlyVow(id: HeavenlyVowId): boolean {
    if (!isValidHeavenlyVowId(id)) return false;
    this.ensureWorldState();
    if (this.save.activeVow) return false;

    const def = HEAVENLY_VOWS[id];
    const startFloor = calcVowStartFloor(id, this.save);
    const targetFloor = calcVowTargetFloor(id, this.save);
    this.save.activeVow = { id, targetFloor, startedAt: Date.now() };
    this.save.floor = startFloor;
    this.save.autoAdvance = true;
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.recomputeStatsPreserveHp();
    this.resetRuntimeCombatState(false, false);
    const startAtBoss = shouldStartFloorAtBoss(this.save, this.stats, startFloor);
    this.save.wave = startAtBoss ? 5 : 1;
    this.runtime.enemies = spawnWave(startFloor, startAtBoss, this.save);
    syncBossDamageMeterOnSpawn(this.runtime, this.runtime.enemies);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    this.pushLog(
      `立下天道誓约【${def.name}】！从第 ${startFloor} 层冲刺至第 ${targetFloor} 层（${def.restrictionText}）`,
      'boss'
    );
    this.sound.playBossAppear();
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  abandonHeavenlyVow(): void {
    this.ensureWorldState();
    if (!this.save.activeVow) return;
    const oldName = HEAVENLY_VOWS[this.save.activeVow.id].name;
    this.save.activeVow = null;
    this.recomputeStatsPreserveHp();
    this.pushLog(`已无损放弃天道誓约【${oldName}】，恢复正常修行`, 'system');
    this.scheduleSave(true);
    this.emitState();
  }

  // ===== V1.0 开宗立派（宗门创立、宗旨切换、内门弟子与自动化法则） =====

  foundSect(rawName?: string, doctrine?: SectDoctrineId): boolean {
    this.ensureWorldState();
    const sect = this.save.sect!;
    if (!isSectUnlocked(this.save) || sect.founded) return false;
    const trimmed = typeof rawName === 'string' ? rawName.trim().slice(0, 10) : '';
    const name = trimmed.length > 0 ? trimmed : DEFAULT_SECT_NAME;
    const nextDoctrine: SectDoctrineId = isValidSectDoctrineId(doctrine)
      ? doctrine
      : sect.doctrine;
    sect.founded = true;
    sect.name = name;
    sect.doctrine = nextDoctrine;
    sect.daoYun = decAdd(safeDec(sect.daoYun, 0), SECT_FOUND_WELCOME_DAOYUN);
    this.recomputeStatsPreserveHp();
    this.checkAchievements(false);
    this.sound.playBreakthrough();
    this.pushLog(`开宗立派！【${name}】创立，获赐 ${SECT_FOUND_WELCOME_DAOYUN} 宗门道韵！`, 'realm');
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  renameSect(rawName: string): boolean {
    this.ensureWorldState();
    const name = typeof rawName === 'string' ? rawName.trim().slice(0, 10) : '';
    if (!name) return false;
    this.save.sect!.name = name;
    this.pushLog(`宗门更名为【${name}】`, 'realm');
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  setSectDoctrine(id: SectDoctrineId): void {
    this.ensureWorldState();
    const sect = this.save.sect!;
    if (!sect.founded || !isValidSectDoctrineId(id) || sect.doctrine === id) return;
    sect.doctrine = id;
    this.sound.playUiUpgrade();
    this.recomputeStatsPreserveHp();
    this.pushLog(`宗门宗旨切换 → 【${SECT_DOCTRINES[id].name}】`, 'realm');
    this.scheduleSave();
    this.emitState();
  }

  upgradeSectDisciple(id: SectDiscipleId, mode: WorldBulkMode = '1'): boolean {
    this.ensureWorldState();
    const sect = this.save.sect!;
    if (!sect.founded || !isValidSectDiscipleId(id)) return false;
    const lv = sect.disciples[id] ?? 0;
    const budget = safeDec(sect.daoYun, 0);
    const plan = calcBulkDiscipleUpgrade(lv, budget, mode);
    if (!plan.canAfford || plan.count <= 0) return false;
    sect.daoYun = decSub(budget, plan.cost);
    sect.disciples[id] = lv + plan.count;
    this.sound.playUiUpgrade();
    this.recomputeStatsPreserveHp();
    this.pushLog(`弟子【${SECT_DISCIPLES[id].name}】修为精进 → ${lv + plan.count} 重`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  upgradeSectDisciplesAverage(): number {
    this.ensureWorldState();
    const sect = this.save.sect!;
    if (!sect.founded) return 0;
    const budget = safeDec(sect.daoYun, 0);
    const sim = this.simulateStoneAverage(
      SECT_DISCIPLE_ORDER,
      (id) => sect.disciples[id] ?? 0,
      () => 1_000_000,
      (_id, lv) => getDiscipleUpgradeCost(lv),
      budget
    );
    if (sim.totalSteps <= 0) return 0;
    sect.daoYun = decSub(budget, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      sect.disciples[id] = lv;
    }
    this.sound.playUiUpgrade();
    this.recomputeStatsPreserveHp();
    this.pushLog(`内门弟子一键均升 +${sim.totalSteps} 重`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  unlockSectLaw(id: SectLawId): boolean {
    this.ensureWorldState();
    const sect = this.save.sect!;
    if (!sect.founded || !isValidSectLawId(id)) return false;
    if (sect.laws.includes(id)) return false;
    const law = SECT_LAWS[id];
    const budget = safeDec(sect.daoYun, 0);
    if (budget.lt(law.costDaoYun)) return false;
    sect.daoYun = decSub(budget, law.costDaoYun);
    sect.laws.push(id);
    this.recomputeStatsPreserveHp();
    this.checkAchievements(false);
    this.sound.playBreakthrough();
    this.pushLog(`参悟宗门法则【${law.name}】！`, 'realm');
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  setSubArtifact(id: NatalArtifactId | null): boolean {
    this.ensureWorldState();
    if (!hasSectLaw(this.save, 'dual_artifact')) return false;
    const sect = this.save.sect!;
    if (id === null) {
      if (!sect.subArtifactId) return true;
      sect.subArtifactId = null;
      this.recomputeStatsPreserveHp();
      this.sound.playUiUpgrade();
      this.pushLog('已卸下副至宝', 'normal');
      this.scheduleSave();
      this.emitState();
      return true;
    }
    if (!isValidNatalArtifactId(id) || id === this.save.natalArtifact!.id) return false;
    if (sect.subArtifactId === id) return true;
    sect.subArtifactId = id;
    this.recomputeStatsPreserveHp();
    this.sound.playUiUpgrade();
    this.pushLog(`副至宝共鸣切换 → 【${NATAL_ARTIFACTS[id].name}】`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  /** V1.1 宗门演武（30s 冷却：切磋得道韵，20% 概率触发「剑意大悟」双倍道韵 + 30s 全伤 +20%） */
  triggerSectSpar(): { ok: boolean; msg?: string; crit?: boolean; daoYun?: Decimal } {
    this.ensureWorldState();
    const sect = this.save.sect;
    if (!sect?.founded || (this.runtime.sectSparCd ?? 0) > 0) {
      return { ok: false };
    }
    this.runtime.sectSparCd = 30;
    const dyPerMin = getSectDaoYunPerMin(
      sect,
      Math.max(this.save.maxFloor ?? 1, this.save.ascensionBestFloor ?? 0)
    );
    const baseDaoYun = decMax(D(12), decRound(decMul(dyPerMin, 0.65)));
    const crit = Math.random() < 0.2;
    const daoYun = crit ? decMul(baseDaoYun, 2) : baseDaoYun;

    sect.daoYun = decAdd(safeDec(sect.daoYun, 0), daoYun);

    if (crit) {
      this.upsertTempBuff({
        id: 'sect_spar_buff',
        label: '宗门演武·剑意大悟',
        color: '#ffd65c',
        remainingSec: 30,
        dmgPct: 0.2,
      });
      this.recomputeStatsPreserveHp();
    }

    const normalReports = [
      `演武坪剑光纵横，众弟子观摩切磋后道心通明，凝得 +${formatNum(daoYun)} 道韵！`,
      `与内门剑修拆解三百招，气机相荡间收获 +${formatNum(daoYun)} 宗门道韵！`,
      `演武结束，全宗士气大振，护宗灵阵反哺 +${formatNum(daoYun)} 道韵！`,
      `一记带薪飞剑惊艳全场，弟子纷纷鼓掌献上 +${formatNum(daoYun)} 道韵！`,
    ];
    const critReports = [
      `剑意大悟！演武一剑裂云，双倍收获 +${formatNum(daoYun)} 道韵并获 30s 全伤 +20%！`,
      `顿悟绝招！漫天剑鸣引动宗门灵脉，双倍凝得 +${formatNum(daoYun)} 道韵（全伤 +20%）！`,
    ];
    const pool = crit ? critReports : normalReports;
    const msg = pool[Math.floor(Math.random() * pool.length)];
    this.runtime.lastSectSparMsg = msg;

    this.pushLog(`宗门演武：${msg}`, crit ? 'realm' : 'normal');
    this.sound.playSword(true);
    this.sound.playLoot(crit ? 5 : 4);
    this.invalidateNavBadgesCache();
    this.scheduleSave();
    this.emitState();
    return { ok: true, msg, crit, daoYun };
  }

  // ===== 实时伤害统计仪 & 三槽位一键换流派 =====

  resetDamageMeter(): void {
    const mode = this.runtime.damageMeter?.mode ?? 'session';
    const currentBoss =
      mode === 'boss' ? this.runtime.enemies.find((e) => e.isBoss && e.hp.gt(0)) : undefined;
    this.runtime.damageMeter = createEmptyDamageMeter(
      mode,
      currentBoss?.name ?? (mode === 'boss' ? this.runtime.damageMeter?.bossName : undefined)
    );
    this.emitState();
  }

  setDamageMeterMode(mode: DamageMeterMode): void {
    if (mode !== 'session' && mode !== 'boss') return;
    const currentBoss =
      mode === 'boss' ? this.runtime.enemies.find((e) => e.isBoss && e.hp.gt(0)) : undefined;
    this.runtime.damageMeter = createEmptyDamageMeter(mode, currentBoss?.name);
    this.emitState();
  }

  saveBuildLoadout(slotIndex: number, customName?: string): boolean {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 2) return false;
    this.ensureWorldState();
    const prev = this.save.buildLoadouts![slotIndex];
    const trimmedCustom = typeof customName === 'string' ? customName.trim().slice(0, 12) : '';
    const name = trimmedCustom || prev?.name?.trim().slice(0, 12) || DEFAULT_BUILD_SLOT_NAMES[slotIndex];
    const slot: BuildLoadoutSlot = {
      name,
      daoHeart: isValidDaoHeart(this.save.daoHeart) ? this.save.daoHeart : 'none',
      equippedSkills: [...this.save.equippedSkills],
      activePets: [...this.save.activePets],
      mainRoot: ELEMENT_ROOT_ORDER.includes(this.save.mainRoot ?? 'metal')
        ? (this.save.mainRoot ?? 'metal')
        : 'metal',
      loadoutPreset: isValidLoadoutPreset(this.save.loadoutPreset)
        ? this.save.loadoutPreset
        : 'balanced',
      natalArtifactId: this.save.natalArtifact!.id,
      inscriptions: [...this.save.natalArtifact!.inscriptions],
      caveArrayFocus: this.save.cave!.arrayFocus,
      savedAt: Date.now(),
    };
    this.save.buildLoadouts![slotIndex] = slot;
    this.save.activeBuildSlot = slotIndex;
    this.sound.playUiUpgrade();
    this.pushLog(`保存流派方案【${slot.name}】（槽位 ${slotIndex + 1}）`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  applyBuildLoadout(slotIndex: number): { ok: boolean; notes: string[] } {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 2) {
      return { ok: false, notes: [] };
    }
    this.ensureWorldState();
    const slot = this.save.buildLoadouts![slotIndex];
    if (!slot) return { ok: false, notes: [] };

    const notes: string[] = [];

    // 1. 本命道心
    const nextHeart: DaoHeartId = isValidDaoHeart(slot.daoHeart) ? slot.daoHeart : 'none';
    this.save.daoHeart = nextHeart;
    if (nextHeart === 'blood_demon') {
      this.runtime.playerShield = ZERO;
    } else {
      this.runtime.bloodFuryStacks = 0;
      this.runtime.bloodFuryTimer = 0;
    }
    if (nextHeart === 'lone_sword') {
      this.runtime.petAtkTimers = {};
    }
    const intentCap = nextHeart === 'lone_sword' ? 20 : 10;
    this.runtime.swordIntentStacks = Math.min(this.runtime.swordIntentStacks ?? 0, intentCap);

    // 2. 五行主脉
    const nextRoot: ElementRootId = ELEMENT_ROOT_ORDER.includes(slot.mainRoot)
      ? slot.mainRoot
      : 'metal';
    if (this.save.mainRoot !== nextRoot) {
      this.save.mainRoot = nextRoot;
      this.runtime.waterSpringBuff = false;
    }

    // 3. 一键换装偏好
    this.save.loadoutPreset = isValidLoadoutPreset(slot.loadoutPreset)
      ? slot.loadoutPreset
      : 'balanced';

    // 4. 洞府护阵
    if (isValidCaveArrayFocus(slot.caveArrayFocus)) {
      this.save.cave!.arrayFocus = slot.caveArrayFocus;
    }

    // 5. 本命法宝 + 器灵真言（过滤为已解锁且受当前铭刻槽位上限约束）
    const natal = this.save.natalArtifact!;
    const prevMainArt = natal.id;
    if (isValidNatalArtifactId(slot.natalArtifactId) && natal.id !== slot.natalArtifactId) {
      natal.id = slot.natalArtifactId;
      if (this.save.sect?.subArtifactId === natal.id) {
        this.save.sect.subArtifactId = hasSectLaw(this.save, 'dual_artifact') ? prevMainArt : null;
      }
      this.runtime.artifactBurstTimer = 7.5;
    }
    const unlockedInscSet = new Set<ArtifactInscriptionId>(natal.unlockedInscriptions);
    const maxInsc = this.stats.maxArtifactInscriptions;
    const validInsc: ArtifactInscriptionId[] = [];
    let skippedInsc = 0;
    for (const iid of slot.inscriptions) {
      if (!isValidInscriptionId(iid) || validInsc.includes(iid)) continue;
      if (!unlockedInscSet.has(iid) || validInsc.length >= maxInsc) {
        skippedInsc += 1;
        continue;
      }
      validInsc.push(iid);
    }
    natal.inscriptions = validInsc;
    if (skippedInsc > 0) {
      notes.push(`${skippedInsc} 条法宝真言未解锁或超出槽位已跳过`);
    }

    // 6. 主动神通槽位（过滤为已领悟、受当前神通槽位上限约束，至少保底 1 门神通）
    const maxSkills = this.stats.maxEquippedSkills;
    const validSkills: ActiveSkillId[] = [];
    let skippedSkills = 0;
    for (const skId of slot.equippedSkills) {
      if (!ACTIVE_SKILL_ORDER.includes(skId) || validSkills.includes(skId)) continue;
      if ((this.save.skills[skId] ?? 0) <= 0 || validSkills.length >= maxSkills) {
        skippedSkills += 1;
        continue;
      }
      validSkills.push(skId);
    }
    if (validSkills.length === 0) {
      const fallback =
        this.save.equippedSkills.find((id) => (this.save.skills[id] ?? 0) > 0) ??
        ACTIVE_SKILL_ORDER.find((id) => (this.save.skills[id] ?? 0) > 0) ??
        'sword_slash';
      validSkills.push(fallback);
    }
    this.save.equippedSkills = validSkills;
    if (skippedSkills > 0) {
      notes.push(`${skippedSkills} 门主动神通未领悟或超出槽位已跳过`);
    }

    // 7. 出战灵兽（过滤为已拥有且未在洞府巡山，受当前灵兽出战上限约束）
    const maxPets = this.stats.maxActivePets;
    const expeditionPetIds = new Set<PetId>(
      (this.save.cave?.expeditions ?? []).map((ex) => ex.petId)
    );
    const validPets: PetId[] = [];
    const expeditionBusyNames: string[] = [];
    let skippedPets = 0;
    for (const pid of slot.activePets) {
      if (!PET_ORDER.includes(pid) || validPets.includes(pid)) continue;
      if ((this.save.pets[pid] ?? 0) <= 0) {
        skippedPets += 1;
        continue;
      }
      if (expeditionPetIds.has(pid)) {
        expeditionBusyNames.push(PETS[pid].name);
        continue;
      }
      if (validPets.length >= maxPets) {
        skippedPets += 1;
        continue;
      }
      validPets.push(pid);
    }
    this.save.activePets = validPets;
    this.save.activePet = validPets[0] ?? null;
    this.runtime.petAtkTimer = 0.8;
    if (expeditionBusyNames.length > 0) {
      notes.push(`${expeditionBusyNames.join('、')} 正在洞府巡山，暂未上阵`);
    }
    if (skippedPets > 0) {
      notes.push(`${skippedPets} 只灵兽未解锁或超出出战上限已跳过`);
    }

    // 8. 应用收尾
    this.save.activeBuildSlot = slotIndex;
    this.recomputeStatsPreserveHp();
    if (this.save.daoHeart === 'blood_demon') {
      this.runtime.playerShield = ZERO;
    }
    this.sound.playUiUpgrade();
    this.pushLog(
      notes.length > 0
        ? `切换流派方案【${slot.name}】（${notes.join('；')}）`
        : `切换流派方案【${slot.name}】`,
      'realm'
    );
    this.scheduleSave();
    this.emitState();
    return { ok: true, notes };
  }

  renameBuildLoadout(slotIndex: number, name: string): boolean {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 2) return false;
    this.ensureWorldState();
    const slot = this.save.buildLoadouts![slotIndex];
    if (!slot) return false;
    const trimmed = typeof name === 'string' ? name.trim().slice(0, 12) : '';
    if (!trimmed) return false;
    slot.name = trimmed;
    this.scheduleSave();
    this.emitState();
    return true;
  }

  clearBuildLoadout(slotIndex: number): boolean {
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex > 2) return false;
    this.ensureWorldState();
    const prev = this.save.buildLoadouts![slotIndex];
    if (!prev) return false;
    this.save.buildLoadouts![slotIndex] = null;
    if (this.save.activeBuildSlot === slotIndex) {
      this.save.activeBuildSlot = null;
    }
    this.pushLog(`清空流派方案槽位 ${slotIndex + 1}（原【${prev.name}】）`, 'system');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  exportSave(): string {
    if (this.saveDirty) {
      this.scheduleSave(true);
    }
    return exportSaveCode(this.save);
  }

  importSave(code: string): boolean {
    const parsed = importSaveCode(code);
    if (!parsed) return false;
    const refundedStarPts = consumeLastStarRefundNotice();
    this.save = parsed;
    this.ensureWorldState();
    this.lastMilestoneFloor = Math.floor((this.save.maxFloor ?? 1) / 50) * 50;
    this.autoExpeditionTimer = 0;
    this.sectTributeTimer = 0;
    this.sectLeapDaoYunTimer = 0;
    this.stoneAvgCache.clear();
    this.pillAvgCache = null;
    this.powerDeltaEvaluator = null;
    this.invalidateBagEvalCache();
    this.unseenAchievements = 0;
    this.achievementCheckTimer = 0;
    setNumberFormatMode(this.save.numberFormat);
    this.syncAudioSettings();
    this.checkAchievements(true);
    this.stats = computePlayerStats(this.save);
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.resetRuntimeCombatState(false, true);
    this.runtime.damageMeter = createEmptyDamageMeter('session');
    this.runtime.playerHp = this.stats.maxHp;
    this.runtime.enemies = spawnWave(this.save.floor, this.save.wave === 5, this.save);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.pendingOfflineReport = null;
    if (refundedStarPts > 0) {
      this.pushLog(
        `旧存档星图已全额返还 ${refundedStarPts} 点道果，请前往「星图」重新规划`,
        'realm'
      );
    }
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  resetSave(): void {
    clearSave();
    this.save = createInitialSave();
    this.ensureWorldState();
    this.lastMilestoneFloor = 0;
    this.autoExpeditionTimer = 0;
    this.sectTributeTimer = 0;
    this.sectLeapDaoYunTimer = 0;
    this.stoneAvgCache.clear();
    this.pillAvgCache = null;
    this.powerDeltaEvaluator = null;
    this.invalidateBagEvalCache();
    this.unseenAchievements = 0;
    this.achievementCheckTimer = 0;
    setNumberFormatMode(this.save.numberFormat);
    this.syncAudioSettings();
    this.stats = computePlayerStats(this.save);
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.resetRuntimeCombatState(false, true);
    this.runtime.damageMeter = createEmptyDamageMeter('session');
    this.runtime.playerHp = this.stats.maxHp;
    this.runtime.enemies = spawnWave(1, false, this.save);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.logs = [];
    this.runtime.pendingOfflineReport = null;
    this.scheduleSave(true);
    this.emitState();
  }
}
