import { formatDuration, formatNum, setNumberFormatMode } from '../ui/format';
import { evaluateAchievementsAndSkins, getPlayerSkin, PLAYER_SKINS } from './achievements';
import { SoundSynth } from './audio';
import {
  addItemToBagOrSalvage,
  BOSS_TIME_LIMIT,
  calcAscensionStartFloor,
  computeAndApplyOfflineProgress,
  getAscensionLeapCap,
  previewAutoSalvage,
  shouldStartFloorAtBoss,
  spawnHerbTrialWave,
  spawnHuntTrialWave,
  spawnSwordTrialWave,
  spawnTowerWave,
  spawnWave,
  stepCombat,
  TOWER_TIME_LIMIT,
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
  GEAR_SETS,
  getBagExpandCost,
  getBreakthroughConfig,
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
import { createStarterWeapon, generateEquipment, getSalvageValue } from './loot';
import {
  canAddWithinBudget,
  SAFE_RESOURCE_CAP,
  safeAdd,
  safeMul,
  safeNum,
  safeSub,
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
  AutoSalvageConfig,
  ChallengeMode,
  CombatLogEntry,
  ComputedStats,
  ElementRootId,
  EquipSlot,
  EquipmentItem,
  GearSetId,
  NumberFormatMode,
  PetId,
  PillId,
  PlayerSkinId,
  RuntimeState,
  SaveData,
  SkillId,
  TrialRunMode,
  VisualEvent,
} from './types';

type StateListener = () => void;
type VisualListener = (ev: VisualEvent) => void;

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
  private stoneAvgCache = new Map<
    string,
    { stateSig: string; val: number; minBudget: number; nextBudget: number }
  >();
  private pillAvgCache: {
    stateSig: string;
    val: number;
    minHerbs: number;
    minStones: number;
    nextReqs: Array<[number, number]>;
  } | null = null;
  private bagUpgradesCache: { sig: string; count: number } | null = null;

  constructor() {
    this.save = loadSave();
    const refundedStarPts = consumeLastStarRefundNotice();
    setNumberFormatMode(this.save.numberFormat);
    this.sound.setEnabled(this.save.soundEnabled);
    this.stats = computePlayerStats(this.save);
    const offlineReport = computeAndApplyOfflineProgress(this.save);
    this.stats = computePlayerStats(this.save);

    this.runtime = {
      playerHp: this.stats.maxHp,
      playerShield: 0,
      playerAtkTimer: 0.4,
      petAtkTimer: 1.5,
      skillCooldowns: Object.fromEntries(SKILL_ORDER.map((id) => [id, 0])) as Record<
        SkillId,
        number
      >,
      enemies: spawnWave(this.save.floor, this.save.wave === 5),
      activeTowerStage: null,
      activeChallenge: null,
      recoveringTimer: 0,
      floorTransitionTimer: 0,
      waveGeneration: 1,
      bossTimer: BOSS_TIME_LIMIT,
      dpsWindowDamage: 0,
      dpsSample: 0,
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

  private scheduleSave(immediate = false): void {
    if (immediate) {
      if (this.saveDebounceId !== null) {
        window.clearTimeout(this.saveDebounceId);
        this.saveDebounceId = null;
      }
      this.saveDirty = false;
      writeSave(this.save);
      return;
    }
    this.saveDirty = true;
    if (this.saveDebounceId === null) {
      this.saveDebounceId = window.setTimeout(() => {
        this.saveDebounceId = null;
        if (this.saveDirty) {
          this.saveDirty = false;
          writeSave(this.save);
        }
      }, 800);
    }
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
    }, 100);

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
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = Math.min(this.stats.maxHp, Math.max(this.runtime.playerHp, Math.round(this.stats.maxHp * 0.85)));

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
        qiGained: safeAdd(prev.qiGained, report.qiGained, SAFE_RESOURCE_CAP),
        stonesGained: safeAdd(prev.stonesGained, report.stonesGained, SAFE_RESOURCE_CAP),
        herbsGained: safeAdd(prev.herbsGained, report.herbsGained, SAFE_RESOURCE_CAP),
        itemsKept: mergedItems,
        itemsSalvaged: prev.itemsSalvaged + report.itemsSalvaged,
        overflowDropsSalvaged:
          (prev.overflowDropsSalvaged ?? 0) + (report.overflowDropsSalvaged ?? 0),
        salvageStones: safeAdd(prev.salvageStones, report.salvageStones, SAFE_RESOURCE_CAP),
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
    } else if (
      ev.type === 'skill_thunder' ||
      ev.type === 'skill_star' ||
      ev.type === 'skill_flame' ||
      ev.type === 'skill_frost'
    ) {
      this.sound.playThunder();
    } else if (ev.type === 'loot_drop') {
      this.sound.playLoot(ev.rarity ?? 0);
    } else if (ev.type === 'breakthrough') {
      this.sound.playBreakthrough();
    } else if (ev.type === 'breakthrough_fail') {
      this.sound.playThunder();
    }

    if (this.disguised) return;
    for (const fn of this.visualListeners) fn(ev);
  }

  setDisguised(disguised: boolean): void {
    this.disguised = disguised;
    this.sound.setSuppressed(disguised);
    if (!disguised) {
      this.emitState();
    }
  }

  isDisguised(): boolean {
    return this.disguised;
  }

  toggleSound(): void {
    this.save.soundEnabled = !this.save.soundEnabled;
    this.sound.setEnabled(this.save.soundEnabled);
    this.scheduleSave();
    this.emitState();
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
  private processAutoLevelUps(emitLogs = true): void {
    let leveled = false;
    let guard = 0;
    while (guard < 200 && !isAtTribulationCap(this.save.playerLevel, this.save.tribulationStage)) {
      const req = getQiRequired(this.save.playerLevel, this.save.tribulationStage);
      if (this.save.qi < req) break;
      this.save.qi = safeSub(this.save.qi, req);
      this.save.playerLevel += 1;
      leveled = true;
      guard += 1;
    }
    if (leveled) {
      this.unlockEligibleSkills();
      this.stats = computePlayerStats(this.save);
      if (this.runtime) {
        this.runtime.playerHp = Math.min(this.stats.maxHp, this.runtime.playerHp + Math.round(this.stats.maxHp * 0.2));
      }
      if (emitLogs) {
        this.pushLog(`晋升 ${getRealmDisplay(this.save.playerLevel)}`, 'realm');
      }
    }
  }

  private tick(dt: number): void {
    let statsDirty = false;
    stepCombat(dt, this.save, this.runtime, this.stats, {
      onVisual: (ev) => this.emitVisual(ev),
      onLog: (text, tone) => this.pushLog(text, tone),
      onItemDrop: (item, salvaged, stones) => {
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
    });
    if (statsDirty) {
      this.recomputeStatsPreserveHp();
      this.achievementCheckTimer = 0;
      this.checkAchievements(false);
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
      const instant = this.runtime.dpsWindowDamage / this.dpsTimer;
      this.runtime.dpsSample =
        this.runtime.dpsSample === 0 ? instant : this.runtime.dpsSample * 0.65 + instant * 0.35;
      this.runtime.dpsWindowDamage = 0;
      this.dpsTimer = 0;
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 5.0) {
      if (this.saveDirty || this.saveTimer >= 5.0) {
        this.scheduleSave(true);
      }
      this.saveTimer = 0;
    }

    this.uiNotifyTimer += dt;
    if (!this.disguised && this.uiNotifyTimer >= 0.16) {
      this.uiNotifyTimer = 0;
      this.emitState();
    }
  }

  private recomputeStatsPreserveHp(): void {
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = Math.min(this.runtime.playerHp, this.stats.maxHp);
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
    const stones = this.save.stones;
    const herbs = this.save.herbs;

    let bagUpgrades = 0;
    if (this.save.bag.length > 0) {
      const bagSig = `${this.save.playerLevel}|${this.stats.combatPower}|${SLOT_ORDER.map((s) => this.save.equipped[s]?.id ?? '').join(',')}|${this.save.bag.map((it) => it.id).join(',')}`;
      if (this.bagUpgradesCache && this.bagUpgradesCache.sig === bagSig) {
        bagUpgrades = this.bagUpgradesCache.count;
      } else {
        const wearable = this.save.bag.filter((it) => canEquipItem(this.save, it));
        if (wearable.length > 0) {
          const evalDelta = createPowerDeltaEvaluator(this.save);
          for (const it of wearable) {
            if (evalDelta(it) > 0) bagUpgrades += 1;
          }
        }
        this.bagUpgradesCache = { sig: bagSig, count: bagUpgrades };
      }
    } else {
      this.bagUpgradesCache = null;
    }

    let activeReady = false;
    for (const id of ACTIVE_SKILL_ORDER) {
      if (!isSkillUnlocked(this.save, id)) continue;
      const lv = this.save.skills[id] ?? 0;
      if (lv < SKILLS[id].maxLevel && stones >= getSkillUpgradeCost(id, lv)) {
        activeReady = true;
        break;
      }
    }

    let passiveReady = false;
    for (const id of PASSIVE_SKILL_ORDER) {
      if (!isSkillUnlocked(this.save, id)) continue;
      const lv = this.save.skills[id] ?? 0;
      if (lv < SKILLS[id].maxLevel && stones >= getSkillUpgradeCost(id, lv)) {
        passiveReady = true;
        break;
      }
    }

    let petsReady = false;
    for (const id of PET_ORDER) {
      if (!isPetUnlocked(this.save, id)) continue;
      const lv = this.save.pets[id] ?? 0;
      if (lv < INFINITE_UPGRADE_CAP && stones >= getPetUpgradeCost(id, lv)) {
        petsReady = true;
        break;
      }
    }
    const skillsReady = activeReady || passiveReady || petsReady;

    let rootsReady = false;
    for (const id of ELEMENT_ROOT_ORDER) {
      const lv = this.save.roots[id] ?? 0;
      if (lv < INFINITE_UPGRADE_CAP && stones >= getRootUpgradeCost(lv)) {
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
      if (herbs >= cost.herbs && stones >= cost.stones) {
        pillsReady = true;
        break;
      }
    }
    const cultivateReady = rootsReady || pillsReady;

    let enhanceReady = false;
    for (const slot of SLOT_ORDER) {
      const lv = this.save.slotEnhance[slot] ?? 0;
      if (lv < INFINITE_UPGRADE_CAP && stones >= getSlotEnhanceCost(lv)) {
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
      (nextTower <= TOWER_STAGES.length && cp >= getTrialRecommendedPower('tower', nextTower) * 0.95) ||
      (nextHerb <= HERB_TRIALS.length && cp >= getTrialRecommendedPower('herb', nextHerb) * 0.95) ||
      (nextSword <= SWORD_TRIALS.length && cp >= getTrialRecommendedPower('sword', nextSword) * 0.95) ||
      (nextHunt <= HUNT_TRIALS.length && cp >= getTrialRecommendedPower('hunt', nextHunt) * 0.95);

    const pv = calcAscensionPreview(this.save);
    const ascensionReady = pv.canAscend && pv.pointsGain > 0;

    return {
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
    };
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
      this.save.stones = safeAdd(this.save.stones, def.stones, SAFE_RESOURCE_CAP);
      rewards.push(`灵石 +${formatNum(def.stones)}`);
    }
    if (def.herbs && def.herbs > 0) {
      this.save.herbs = safeAdd(this.save.herbs, def.herbs, SAFE_RESOURCE_CAP);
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
    let totalStones = 0;
    let totalHerbs = 0;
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
        this.save.stones = safeAdd(this.save.stones, def.stones, SAFE_RESOURCE_CAP);
        totalStones = safeAdd(totalStones, def.stones, SAFE_RESOURCE_CAP);
      }
      if (def.herbs && def.herbs > 0) {
        this.save.herbs = safeAdd(this.save.herbs, def.herbs, SAFE_RESOURCE_CAP);
        totalHerbs = safeAdd(totalHerbs, def.herbs, SAFE_RESOURCE_CAP);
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
    if (totalStones > 0) rewardParts.push(`灵石 +${formatNum(totalStones)}`);
    if (totalHerbs > 0) rewardParts.push(`灵草 +${formatNum(totalHerbs)}`);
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
    return this.save.qi >= getQiRequired(this.save.playerLevel, this.save.tribulationStage);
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
    const cost = getQiRequired(this.save.playerLevel, this.save.tribulationStage);
    const isAlreadyCleared = this.save.tribulationStage < (this.save.highestTribulationStage ?? 0);
    const streak = this.save.breakthroughFailStreak ?? 0;
    const cfg = getBreakthroughConfig(this.save.playerLevel, streak);
    const successRate = isAlreadyCleared ? 1 : cfg.successRate;

    if (Math.random() >= successRate) {
      const loss = Math.max(1, Math.round(cost * cfg.failLossRatio));
      this.save.qi = safeSub(this.save.qi, loss);
      this.save.breakthroughFailStreak = streak + 1;
      const nextRatePct = Math.round(
        getBreakthroughConfig(this.save.playerLevel, this.save.breakthroughFailStreak).successRate * 100
      );
      const pct = Math.round(cfg.failLossRatio * 100);
      this.pushLog(`渡劫失败，损耗 ${pct}% 修为（下次概率升至 ${nextRatePct}%）`, 'system');
      this.emitVisual({ type: 'breakthrough_fail', label: `渡劫失败 -${pct}%` });
      this.scheduleSave();
      this.emitState();
      return false;
    }

    const prevLevel = this.save.playerLevel;
    this.save.qi = safeSub(this.save.qi, cost);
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

    this.processAutoLevelUps(false);
    this.unlockEligibleSkills();
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = this.stats.maxHp;

    const realmDisplay = getRealmDisplay(this.save.playerLevel);
    this.pushLog(`渡劫 → ${realmDisplay}`, 'realm');
    this.checkAchievements(false);
    this.runtime.playerHp = this.stats.maxHp;
    this.emitVisual({ type: 'breakthrough', label: `渡劫 · ${realmDisplay}` });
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
    });
    if (statsDirty) {
      this.recomputeStatsPreserveHp();
      this.achievementCheckTimer = 0;
      this.checkAchievements(false);
    }
    this.processAutoLevelUps(true);
    if (ok) this.emitState();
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
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  /** 统一清理战斗运行态（杜绝兵解/导入/重置/切试炼/换层时冷却、剑意、水生木、熔岩冷却、秒伤残留） */
  private resetRuntimeCombatState(): void {
    for (const key of SKILL_ORDER) {
      this.runtime.skillCooldowns[key] = 0;
    }
    this.runtime.playerAtkTimer = 0.4;
    this.runtime.petAtkTimer = 1.2;
    this.runtime.skillAutoCastTimer = 0;
    this.runtime.playerShield = 0;
    this.runtime.recoveringTimer = 0;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.floorTransitionMode = undefined;
    this.runtime.lastLeapDelta = undefined;
    this.runtime.swordIntentStacks = 0;
    this.runtime.waterSpringBuff = false;
    this.runtime.fireShieldCd = 0;
    this.runtime.dpsWindowDamage = 0;
    this.runtime.dpsSample = 0;
    this.runtime.waveGeneration = (this.runtime.waveGeneration ?? 0) + 1;
  }

  equipBestAll(): number {
    const solved = findBestLoadout(this.save);
    const swapped = solved.changedSlots.length;
    if (swapped === 0 || solved.powerDelta <= 0) {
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

    this.recomputeStatsPreserveHp();
    let autoSalvaged = 0;
    let salvagedStones = 0;
    if (this.save.autoSalvage.salvageReplacedOnEquip !== false) {
      const cleanupEvalDelta = createPowerDeltaEvaluator(this.save);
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
          delta <= 0 &&
          !(
            keepSets &&
            !(this.save.autoSalvage.enabled && this.save.autoSalvage.salvageLowerPower) &&
            Boolean(it.setId) &&
            it.itemLevel >= Math.max(1, this.save.floor - 40)
          )
        ) {
          const val = getSalvageValue(it);
          this.save.stones = safeAdd(this.save.stones, val, SAFE_RESOURCE_CAP);
          salvagedStones = safeAdd(salvagedStones, val, SAFE_RESOURCE_CAP);
          autoSalvaged += 1;
          this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + 1;
        } else {
          kept.push(it);
        }
      }
      this.save.bag = kept;
    }
    this.pushLog(
      autoSalvaged > 0
        ? `智能换装 ${swapped} 件（战力 +${formatNum(solved.powerDelta)}），顺手炼化低战 ${autoSalvaged} 件 +${formatNum(salvagedStones)}灵石`
        : `智能换装 ${swapped} 件（战力 +${formatNum(solved.powerDelta)}）`,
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
    if (this.save.stones < cost) return false;
    this.save.stones = safeSub(this.save.stones, cost);
    this.save.bagCapacity = Math.min(MAX_BAG_CAPACITY, this.save.bagCapacity + BAG_EXPAND_STEP);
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
    this.save.stones = safeAdd(this.save.stones, stones, SAFE_RESOURCE_CAP);
    this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + 1;
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
  }

  salvageWeakerAll(): { count: number; stones: number } {
    let count = 0;
    let stones = 0;
    const evalDelta = createPowerDeltaEvaluator(this.save);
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
      if (delta <= 0) {
        count += 1;
        stones = safeAdd(stones, getSalvageValue(item), SAFE_RESOURCE_CAP);
      } else {
        kept.push(item);
      }
    }
    if (count > 0) {
      this.save.bag = kept;
      this.save.stones = safeAdd(this.save.stones, stones, SAFE_RESOURCE_CAP);
      this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + count;
      this.pushLog(`炼化 ${count} 件 +${formatNum(stones)}灵石`, 'normal');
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
    const solved = findBestLoadout(this.save);
    if (solved.changedSlots.length > 0 && solved.powerDelta > 0) {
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
    stones: number;
  } {
    let count = 0;
    let upgradeCount = 0;
    let protectedUpgradeCount = 0;
    let setCount = 0;
    let stones = 0;
    let hasUnlocked = false;
    for (const it of this.save.bag) {
      if (!it.locked) {
        hasUnlocked = true;
        break;
      }
    }
    if (!hasUnlocked) {
      return { count: 0, upgradeCount: 0, protectedUpgradeCount: 0, setCount: 0, stones: 0 };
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
      return { count: 0, upgradeCount: 0, protectedUpgradeCount, setCount: 0, stones: 0 };
    }
    const evalDelta = createPowerDeltaEvaluator(this.save);
    for (const it of toSalvage) {
      count += 1;
      if (evalDelta(it) > 0) upgradeCount += 1;
      if (it.setId) setCount += 1;
      stones = safeAdd(stones, getSalvageValue(it), SAFE_RESOURCE_CAP);
    }
    return { count, upgradeCount, protectedUpgradeCount, setCount, stones };
  }

  /** 炼化行囊内全部未锁定且非「一键换装」候选的装备（严格保留所有已锁定与可一键换装的装备） */
  salvageAllUnlocked(): { count: number; stones: number; protectedUpgradeCount: number } {
    let count = 0;
    let stones = 0;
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
        stones = safeAdd(stones, getSalvageValue(item), SAFE_RESOURCE_CAP);
      }
    }
    if (count > 0) {
      this.save.bag = kept;
      this.save.stones = safeAdd(this.save.stones, stones, SAFE_RESOURCE_CAP);
      this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + count;
      this.pushLog(
        protectedUpgradeCount > 0
          ? `全炼化 ${count} 件 +${formatNum(stones)}灵石（已自动保留 ${protectedUpgradeCount} 件可一键换装装备）`
          : `全炼化 ${count} 件（保留锁定） +${formatNum(stones)}灵石`,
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

  previewAutoSalvageBag(): { count: number; stones: number } {
    const res = previewAutoSalvage(this.save);
    return { count: res.count, stones: res.stones };
  }

  applyAutoSalvageToBag(): { count: number; stones: number } {
    const res = previewAutoSalvage(this.save);
    if (res.count <= 0) return { count: 0, stones: 0 };
    this.save.bag = this.save.bag.filter((item) => !res.matchedIds.has(item.id));
    this.save.stones = safeAdd(this.save.stones, res.stones, SAFE_RESOURCE_CAP);
    this.save.totalSalvaged = (this.save.totalSalvaged ?? 0) + res.count;
    this.pushLog(`按自动炼化规则清理 ${res.count} 件 +${formatNum(res.stones)}灵石`, 'normal');
    this.checkAchievements(false);
    this.scheduleSave();
    this.emitState();
    return { count: res.count, stones: res.stones };
  }

  enhanceSlot(slot: EquipSlot, mode: BulkMode = '1'): boolean {
    const lv = this.save.slotEnhance[slot] ?? 0;
    const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, this.save.stones, mode, getSlotEnhanceCost);
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones = safeSub(this.save.stones, plan.cost);
    this.save.slotEnhance[slot] = lv + plan.count;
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

  getForgeBatchCost(count = 1): number {
    const safeCount = Math.max(1, Math.min(50, Math.floor(count)));
    const rawForgeFloor = Math.max(this.save.floor, this.save.maxFloor);
    return safeMul(getForgeCost(rawForgeFloor), safeCount, SAFE_RESOURCE_CAP);
  }

  forgeEquipment(count = 1): number {
    const safeCount = Math.max(1, Math.min(50, Math.floor(count)));
    const rawForgeFloor = Math.max(this.save.floor, this.save.maxFloor);
    const singleCost = getForgeCost(rawForgeFloor);
    const forgeLevel = Math.max(1, Math.min(rawForgeFloor, this.save.playerLevel));

    let forgedCount = 0;
    let keptCount = 0;
    let salvagedCount = 0;
    let salvagedStones = 0;
    let bestItem: EquipmentItem | null = null;

    for (let i = 0; i < safeCount; i += 1) {
      if (this.save.stones < singleCost) break;
      this.save.stones = safeSub(this.save.stones, singleCost);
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
      const res = addItemToBagOrSalvage(this.save, item);
      forgedCount += 1;
      if (res.salvaged) {
        salvagedCount += 1;
        salvagedStones = safeAdd(salvagedStones, res.stones, SAFE_RESOURCE_CAP);
      } else {
        keptCount += 1;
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

    this.emitVisual({
      type: 'loot_drop',
      targetSlot: 0,
      rarity: bestItem.rarity,
      label: forgedCount > 1 ? `炼宝×${forgedCount}` : bestItem.name,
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
    this.save.stones = safeSub(this.save.stones, plan.cost);
    this.save.skills[skillId] = lv + plan.count;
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
    this.save.stones = safeSub(this.save.stones, plan.cost);
    this.save.roots[rootId] = lv + plan.count;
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
    this.save.stones = safeSub(this.save.stones, plan.cost);
    this.save.pets[petId] = lv + plan.count;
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
      `混沌道果注入 +${plan.levels} 阶（共 ${this.save.chaosInfusion} 阶，独立攻血 ×${this.stats.chaosInfusionMult.toFixed(2)}）`,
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
    this.save.qi = 0;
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
    this.resetRuntimeCombatState();
    this.recomputeStatsPreserveHp();

    // 融合保底起步层：上限为历史最高层 25% 取整十/整百，按当前战力二分查找安全起步层并同步传承道行
    const startFloor = calcAscensionStartFloor(this.save, this.stats);
    const leapCap = getAscensionLeapCap(this.save.ascensionBestFloor ?? 0);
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
    const fastStart = shouldStartFloorAtBoss(this.save, this.stats, this.save.floor);
    this.save.wave = fastStart ? 5 : 1;
    this.runtime.enemies = spawnWave(this.save.floor, this.save.wave === 5);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    this.pushLog(
      startFloor > 1
        ? `第 ${this.save.ascensionCount} 次兵解飞升！获 +${preview.pointsGain} 道果，轮回乘区 ×${preview.nextAscensionMult.toFixed(2)} · 轮回起步直达第 ${startFloor} 层（传承 Lv.${this.save.playerLevel}，单次最高跃 +${leapCap} 层）`
        : `第 ${this.save.ascensionCount} 次兵解飞升！获 +${preview.pointsGain} 道果，轮回乘区 ×${preview.nextAscensionMult.toFixed(2)} · 轮回疾行单次最高跃 +${leapCap} 层`,
      'realm'
    );
    this.checkAchievements(false);
    this.runtime.playerHp = this.stats.maxHp;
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
    this.save.herbs = safeSub(this.save.herbs, plan.herbs);
    this.save.stones = safeSub(this.save.stones, plan.stones);
    this.save.pills[pillId] = eaten + plan.count;
    this.recomputeStatsPreserveHp();
    this.pushLog(`炼服【${meta.name}】×${plan.count} (${eaten + plan.count})`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  // ===== 六大养成模块：无上限一键平均升级（单一累加器严格防大数浮点漂移扣负 + 步数护栏防低端浏览器卡顿） =====

  private simulateStoneAverage<T extends string>(
    targets: T[],
    getLv: (id: T) => number,
    getMax: (id: T) => number,
    getCost: (id: T, lv: number) => number
  ): { totalSteps: number; totalCost: number; nextBudget: number; nextLevels: Map<T, number> } {
    const n = targets.length;
    const nextLevels = new Map<T, number>();
    if (n === 0) return { totalSteps: 0, totalCost: 0, nextBudget: Infinity, nextLevels };

    const budget = safeNum(this.save.stones, 0, SAFE_RESOURCE_CAP);
    const lvs = new Array<number>(n);
    const maxLvs = new Array<number>(n);
    const costs = new Array<number>(n);
    for (let i = 0; i < n; i += 1) {
      const id = targets[i];
      const lv = getLv(id);
      const maxLv = getMax(id);
      lvs[i] = lv;
      maxLvs[i] = maxLv;
      costs[i] = lv < maxLv ? getCost(id, lv) : Infinity;
    }

    let totalSteps = 0;
    let totalCost = 0;
    let minRejectedBudget = Infinity;
    const MAX_ROUNDS = 40000;
    let rounds = 0;

    // 仅维护单一累加器 totalCost（绝不维护双变量 stonesLeft -= c 产生 53-bit ULP 漂移负余额）
    while (rounds < MAX_ROUNDS) {
      rounds += 1;
      let minLv = Infinity;
      for (let i = 0; i < n; i += 1) {
        const c = costs[i];
        if (lvs[i] < maxLvs[i] && Number.isFinite(c) && c > 0) {
          if (canAddWithinBudget(totalCost, c, budget)) {
            if (lvs[i] < minLv) minLv = lvs[i];
          } else {
            const req = totalCost + c;
            if (req < minRejectedBudget) minRejectedBudget = req;
          }
        }
      }
      if (minLv === Infinity) break;

      let roundCost = 0;
      const roundIdx: number[] = [];
      for (let i = 0; i < n; i += 1) {
        if (lvs[i] === minLv && lvs[i] < maxLvs[i]) {
          const c = costs[i];
          if (canAddWithinBudget(totalCost, c, budget)) {
            roundCost += c;
            roundIdx.push(i);
          }
        }
      }

      if (roundIdx.length > 1) {
        if (canAddWithinBudget(totalCost, roundCost, budget)) {
          totalCost += roundCost;
          totalSteps += roundIdx.length;
          for (const i of roundIdx) {
            const nl = lvs[i] + 1;
            lvs[i] = nl;
            costs[i] = nl < maxLvs[i] ? getCost(targets[i], nl) : Infinity;
          }
          continue;
        }
        if (Number.isFinite(roundCost) && roundCost > 0) {
          const req = totalCost + roundCost;
          if (req < minRejectedBudget) minRejectedBudget = req;
        }
      }

      let bestIdx = -1;
      let bestCost = Infinity;
      for (const i of roundIdx) {
        if (costs[i] < bestCost && canAddWithinBudget(totalCost, costs[i], budget)) {
          bestCost = costs[i];
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      totalCost += bestCost;
      totalSteps += 1;
      const nl = lvs[bestIdx] + 1;
      lvs[bestIdx] = nl;
      costs[bestIdx] = nl < maxLvs[bestIdx] ? getCost(targets[bestIdx], nl) : Infinity;
    }

    const nextBudget = rounds < MAX_ROUNDS ? minRejectedBudget : Infinity;

    for (let i = 0; i < n; i += 1) {
      nextLevels.set(targets[i], lvs[i]);
    }
    return { totalSteps, totalCost: Math.min(budget, totalCost), nextBudget, nextLevels };
  }

  private getCachedStoneAvgPreview(
    key: string,
    stateSig: string,
    compute: () => { totalSteps: number; totalCost: number; nextBudget: number }
  ): number {
    const budget = safeNum(this.save.stones, 0, SAFE_RESOURCE_CAP);
    const hit = this.stoneAvgCache.get(key);
    if (hit && hit.stateSig === stateSig && budget >= hit.minBudget && budget < hit.nextBudget) {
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
    this.save.stones = safeSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.skills[id] = lv;
    }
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
    this.save.stones = safeSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.skills[id] = lv;
    }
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
    this.save.stones = safeSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.pets[id] = lv;
    }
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
    this.save.stones = safeSub(this.save.stones, sim.totalCost);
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
    this.save.stones = safeSub(this.save.stones, sim.totalCost);
    for (const [id, lv] of sim.nextLevels) {
      this.save.roots[id] = lv;
    }
    this.recomputeStatsPreserveHp();
    this.pushLog(`五行灵根一键均温养 +${sim.totalSteps} 重`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  private simulatePillAverage(): {
    totalSteps: number;
    totalHerbs: number;
    totalStones: number;
    nextReqs: Array<[number, number]>;
    nextCounts: Map<PillId, number>;
  } {
    const unlocked = PILL_ORDER.filter((id) => isPillUnlocked(this.save, id));
    const n = unlocked.length;
    const nextCounts = new Map<PillId, number>();
    for (const id of PILL_ORDER) nextCounts.set(id, this.save.pills[id] ?? 0);
    if (n === 0) return { totalSteps: 0, totalHerbs: 0, totalStones: 0, nextReqs: [], nextCounts };

    const budgetH = safeNum(this.save.herbs, 0, SAFE_RESOURCE_CAP);
    const budgetS = safeNum(this.save.stones, 0, SAFE_RESOURCE_CAP);
    const cnts = new Array<number>(n);
    const maxCnts = new Array<number>(n);
    const herbCosts = new Array<number>(n);
    const stoneCosts = new Array<number>(n);
    for (let i = 0; i < n; i += 1) {
      const id = unlocked[i];
      const cur = this.save.pills[id] ?? 0;
      const mx = PILLS[id].maxCount;
      cnts[i] = cur;
      maxCnts[i] = mx;
      if (cur < mx) {
        const c = getPillCost(id, cur);
        herbCosts[i] = c.herbs;
        stoneCosts[i] = c.stones;
      } else {
        herbCosts[i] = Infinity;
        stoneCosts[i] = Infinity;
      }
    }

    let totalSteps = 0;
    let totalHerbs = 0;
    let totalStones = 0;
    const nextReqs: Array<[number, number]> = [];
    const recordRejected = (rh: number, rs: number): void => {
      if (!Number.isFinite(rh) || !Number.isFinite(rs)) return;
      for (let k = nextReqs.length - 1; k >= 0; k -= 1) {
        const [eh, es] = nextReqs[k];
        if (eh <= rh && es <= rs) return;
        if (rh <= eh && rs <= es) nextReqs.splice(k, 1);
      }
      nextReqs.push([rh, rs]);
    };
    const MAX_ROUNDS = 40000;
    let rounds = 0;

    while (rounds < MAX_ROUNDS) {
      rounds += 1;
      let minCnt = Infinity;
      for (let i = 0; i < n; i += 1) {
        const hc = herbCosts[i];
        const sc = stoneCosts[i];
        if (cnts[i] < maxCnts[i] && Number.isFinite(hc) && Number.isFinite(sc) && hc > 0 && sc > 0) {
          if (
            canAddWithinBudget(totalHerbs, hc, budgetH) &&
            canAddWithinBudget(totalStones, sc, budgetS)
          ) {
            if (cnts[i] < minCnt) minCnt = cnts[i];
          } else {
            recordRejected(totalHerbs + hc, totalStones + sc);
          }
        }
      }
      if (minCnt === Infinity) break;

      let roundH = 0;
      let roundS = 0;
      const roundIdx: number[] = [];
      for (let i = 0; i < n; i += 1) {
        if (cnts[i] === minCnt && cnts[i] < maxCnts[i]) {
          const hc = herbCosts[i];
          const sc = stoneCosts[i];
          if (
            canAddWithinBudget(totalHerbs, hc, budgetH) &&
            canAddWithinBudget(totalStones, sc, budgetS)
          ) {
            roundH += hc;
            roundS += sc;
            roundIdx.push(i);
          }
        }
      }

      if (roundIdx.length > 1) {
        if (
          canAddWithinBudget(totalHerbs, roundH, budgetH) &&
          canAddWithinBudget(totalStones, roundS, budgetS)
        ) {
          totalHerbs += roundH;
          totalStones += roundS;
          totalSteps += roundIdx.length;
          for (const i of roundIdx) {
            const nc = cnts[i] + 1;
            cnts[i] = nc;
            if (nc < maxCnts[i]) {
              const c = getPillCost(unlocked[i], nc);
              herbCosts[i] = c.herbs;
              stoneCosts[i] = c.stones;
            } else {
              herbCosts[i] = Infinity;
              stoneCosts[i] = Infinity;
            }
          }
          continue;
        }
        if (Number.isFinite(roundH) && Number.isFinite(roundS) && roundH > 0 && roundS > 0) {
          recordRejected(totalHerbs + roundH, totalStones + roundS);
        }
      }

      let bestIdx = -1;
      let bestStoneCost = Infinity;
      for (const i of roundIdx) {
        if (
          stoneCosts[i] < bestStoneCost &&
          canAddWithinBudget(totalHerbs, herbCosts[i], budgetH) &&
          canAddWithinBudget(totalStones, stoneCosts[i], budgetS)
        ) {
          bestStoneCost = stoneCosts[i];
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      totalHerbs += herbCosts[bestIdx];
      totalStones += stoneCosts[bestIdx];
      totalSteps += 1;
      const nc = cnts[bestIdx] + 1;
      cnts[bestIdx] = nc;
      if (nc < maxCnts[bestIdx]) {
        const c = getPillCost(unlocked[bestIdx], nc);
        herbCosts[bestIdx] = c.herbs;
        stoneCosts[bestIdx] = c.stones;
      } else {
        herbCosts[bestIdx] = Infinity;
        stoneCosts[bestIdx] = Infinity;
      }
    }

    for (let i = 0; i < n; i += 1) {
      nextCounts.set(unlocked[i], cnts[i]);
    }
    return {
      totalSteps,
      totalHerbs: Math.min(budgetH, totalHerbs),
      totalStones: Math.min(budgetS, totalStones),
      nextReqs: rounds < MAX_ROUNDS ? nextReqs : [],
      nextCounts,
    };
  }

  previewAveragePills(): number {
    const herbs = safeNum(this.save.herbs, 0, SAFE_RESOURCE_CAP);
    const stones = safeNum(this.save.stones, 0, SAFE_RESOURCE_CAP);
    const unlocked = PILL_ORDER.filter((id) => isPillUnlocked(this.save, id));
    const stateSig = unlocked.map((id) => `${id}:${this.save.pills[id] ?? 0}`).join(',');
    const hit = this.pillAvgCache;
    if (
      hit &&
      hit.stateSig === stateSig &&
      herbs >= hit.minHerbs &&
      stones >= hit.minStones &&
      hit.nextReqs.every(([rh, rs]) => herbs < rh || stones < rs)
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
    this.save.herbs = safeSub(this.save.herbs, sim.totalHerbs);
    this.save.stones = safeSub(this.save.stones, sim.totalStones);
    for (const [id, cnt] of sim.nextCounts) {
      this.save.pills[id] = cnt;
    }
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
    this.save.stones = safeSub(this.save.stones, sim.totalCost);
    for (const [slot, lv] of sim.nextLevels) {
      this.save.slotEnhance[slot] = lv;
    }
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
        this.runtime.enemies = spawnWave(this.save.floor, true);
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
    this.runtime.enemies = spawnWave(this.save.floor, true);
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
    this.runtime.enemies = spawnWave(this.save.floor, startAtBoss);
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
    this.resetRuntimeCombatState();
    const startAtBoss = shouldStartFloorAtBoss(this.save, this.stats, target);
    this.save.wave = startAtBoss ? 5 : 1;
    this.runtime.enemies = spawnWave(target, startAtBoss);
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
    this.resetRuntimeCombatState();
    const startAtBoss = shouldStartFloorAtBoss(this.save, this.stats, target);
    this.save.wave = startAtBoss ? 5 : 1;
    this.runtime.enemies = spawnWave(target, startAtBoss);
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
    this.stoneAvgCache.clear();
    this.pillAvgCache = null;
    this.bagUpgradesCache = null;
    this.unseenAchievements = 0;
    this.achievementCheckTimer = 0;
    setNumberFormatMode(this.save.numberFormat);
    this.sound.setEnabled(this.save.soundEnabled);
    this.checkAchievements(true);
    this.stats = computePlayerStats(this.save);
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.resetRuntimeCombatState();
    this.runtime.playerHp = this.stats.maxHp;
    this.runtime.enemies = spawnWave(this.save.floor, this.save.wave === 5);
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
    this.stoneAvgCache.clear();
    this.pillAvgCache = null;
    this.bagUpgradesCache = null;
    this.unseenAchievements = 0;
    this.achievementCheckTimer = 0;
    setNumberFormatMode(this.save.numberFormat);
    this.sound.setEnabled(false);
    this.stats = computePlayerStats(this.save);
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.resetRuntimeCombatState();
    this.runtime.playerHp = this.stats.maxHp;
    this.runtime.enemies = spawnWave(1, false);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.logs = [];
    this.runtime.pendingOfflineReport = null;
    this.scheduleSave(true);
    this.emitState();
  }
}
