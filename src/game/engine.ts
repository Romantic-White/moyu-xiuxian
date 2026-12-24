import { formatDuration, formatNum, setNumberFormatMode } from '../ui/format';
import { SoundSynth } from './audio';
import {
  addItemToBagOrSalvage,
  BOSS_TIME_LIMIT,
  computeAndApplyOfflineProgress,
  shouldAutoSalvageItem,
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
  ELEMENT_ROOT_ORDER,
  ELEMENT_ROOTS,
  ELEMENT_SYNERGY_MAP,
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
  getSkillUpgradeCost,
  getSlotEnhanceCost,
  getSwordTrialConfig,
  getTowerStageConfig,
  INFINITE_UPGRADE_CAP,
  isAtTribulationCap,
  isPetUnlocked,
  isPillUnlocked,
  isSkillUnlocked,
  MAX_BAG_CAPACITY,
  PASSIVE_SKILL_ORDER,
  PETS,
  PILL_ORDER,
  PILLS,
  RARITIES,
  SKILL_ORDER,
  SKILLS,
  SLOT_ORDER,
  SLOTS,
  type BulkMode,
} from './data';
import { createStarterWeapon, generateEquipment, getSalvageValue } from './loot';
import { clearSave, createInitialSave, exportSaveCode, importSaveCode, loadSave, writeSave } from './save';
import { canEquipItem, computePlayerStats, createPowerDeltaEvaluator } from './stats';
import {
  calcAscensionPreview,
  canRefundTalentNode,
  findShortestPathToNode,
  getAvailableTalentPoints,
  getPathTalentCost,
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
  NumberFormatMode,
  PetId,
  PillId,
  RuntimeState,
  SaveData,
  SkillId,
  TrialRunMode,
  VisualEvent,
} from './types';

type StateListener = () => void;
type VisualListener = (ev: VisualEvent) => void;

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
  private lastTickAt = 0;
  private lastWallClockAt = Date.now();
  private hiddenAt: number | null = null;
  private intervalId: number | null = null;
  private disguised = false;

  constructor() {
    this.save = loadSave();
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
      bossTimer: BOSS_TIME_LIMIT,
      dpsWindowDamage: 0,
      dpsSample: 0,
      logs: [],
      pendingOfflineReport: offlineReport,
    };

    this.unlockEligibleSkills();
    this.processAutoLevelUps(false);
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = this.stats.maxHp;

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
      const wallJumpSec = (nowWall - this.lastWallClockAt) / 1000;
      this.lastWallClockAt = nowWall;

      // 电脑锁屏/休眠唤醒或长时间节流恢复时，自动结算离线收益并弹窗
      if (wallJumpSec >= 30) {
        this.lastTickAt = performance.now();
        this.applyAwayOfflineProgress(Math.floor(wallJumpSec));
        return;
      }

      const now = performance.now();
      const rawDt = (now - this.lastTickAt) / 1000;
      this.lastTickAt = now;
      const dt = Math.min(rawDt, 2.0);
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
      this.scheduleSave(true);
      return;
    }
    // 从后台标签页切回前台
    const nowWall = Date.now();
    const awayStart = this.hiddenAt ?? this.lastWallClockAt;
    this.hiddenAt = null;
    this.lastWallClockAt = nowWall;
    this.lastTickAt = performance.now();

    const awaySec = Math.floor((nowWall - awayStart) / 1000);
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
    report.levelAfter = this.save.playerLevel;
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = Math.min(this.stats.maxHp, Math.max(this.runtime.playerHp, Math.round(this.stats.maxHp * 0.85)));

    const prev = this.runtime.pendingOfflineReport;
    if (prev) {
      const maxOfflineSec = (24 + this.stats.extraOfflineHours) * 3600;
      const mergedItems = [...prev.itemsKept, ...report.itemsKept].sort((a, b) =>
        b.rarity !== a.rarity ? b.rarity - a.rarity : b.power - a.power
      );
      this.runtime.pendingOfflineReport = {
        id: report.id,
        rawElapsedSec: prev.rawElapsedSec + report.rawElapsedSec,
        elapsedSec: Math.min(maxOfflineSec, prev.elapsedSec + report.elapsedSec),
        capped: prev.capped || report.capped || prev.elapsedSec + report.elapsedSec > maxOfflineSec,
        floor: report.floor,
        levelBefore: prev.levelBefore,
        levelAfter: report.levelAfter,
        kills: prev.kills + report.kills,
        qiGained: prev.qiGained + report.qiGained,
        stonesGained: prev.stonesGained + report.stonesGained,
        herbsGained: prev.herbsGained + report.herbsGained,
        itemsKept: mergedItems,
        itemsSalvaged: prev.itemsSalvaged + report.itemsSalvaged,
        salvageStones: prev.salvageStones + report.salvageStones,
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

  /** 非渡劫瓶颈期自动消耗修为晋升道行等级；到达每 10 级渡劫节点停下等待手动渡劫 */
  private processAutoLevelUps(emitLogs = true): void {
    let leveled = false;
    let guard = 0;
    while (guard < 200 && !isAtTribulationCap(this.save.playerLevel, this.save.tribulationStage)) {
      const req = getQiRequired(this.save.playerLevel, this.save.tribulationStage);
      if (this.save.qi < req) break;
      this.save.qi -= req;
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
    }

    this.processAutoLevelUps(true);

    // 炼气二重（Lv.100）或已完成兵解飞升起支持自动渡劫，沿用相同成功率与连败保底机制
    if (
      (this.save.playerLevel >= AUTO_BREAKTHROUGH_UNLOCK_LEVEL || (this.save.ascensionCount ?? 0) > 0) &&
      this.save.autoBreakthrough &&
      this.canBreakthrough()
    ) {
      this.autoBreakTimer += dt;
      if (this.autoBreakTimer >= 1.5) {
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
    const streak = this.save.breakthroughFailStreak ?? 0;
    const cfg = getBreakthroughConfig(this.save.playerLevel, streak);

    if (Math.random() >= cfg.successRate) {
      const loss = Math.max(1, Math.round(cost * cfg.failLossRatio));
      this.save.qi = Math.max(0, this.save.qi - loss);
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
    this.save.qi -= cost;
    this.save.breakthroughFailStreak = 0;
    this.save.tribulationStage += 1;
    this.save.playerLevel += 1;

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
    this.emitVisual({ type: 'breakthrough', label: `渡劫 · ${realmDisplay}` });
    this.scheduleSave();
    this.emitState();
    return true;
  }

  castSkillManual(skillId: ActiveSkillId): void {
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
    });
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
      if (this.save.equippedSkills.length >= maxSlots) return;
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
    this.save.equipped[slot] = null;
    this.save.bag.unshift(current);
    this.recomputeStatsPreserveHp();
    this.scheduleSave();
    this.emitState();
  }

  equipBestAll(): number {
    let swapped = 0;
    let evalDelta = createPowerDeltaEvaluator(this.save);
    for (let pass = 0; pass < 6; pass += 1) {
      let passSwapped = 0;
      for (const slot of SLOT_ORDER) {
        let bestIdx = -1;
        let bestDelta = 0;
        for (let i = 0; i < this.save.bag.length; i += 1) {
          const it = this.save.bag[i];
          if (it.slot !== slot || !canEquipItem(this.save, it)) continue;
          const delta = evalDelta(it);
          if (delta > bestDelta) {
            bestDelta = delta;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          const chosen = this.save.bag.splice(bestIdx, 1)[0];
          const prev = this.save.equipped[slot];
          this.save.equipped[slot] = chosen;
          if (prev) {
            this.save.bag.push(prev);
          }
          swapped += 1;
          passSwapped += 1;
          evalDelta = createPowerDeltaEvaluator(this.save);
        }
      }
      if (passSwapped === 0) break;
    }

    if (swapped > 0) {
      this.recomputeStatsPreserveHp();
      let autoSalvaged = 0;
      let salvagedStones = 0;
      if (this.save.autoSalvage.salvageReplacedOnEquip !== false) {
        const cleanupEvalDelta = createPowerDeltaEvaluator(this.save);
        const kept: EquipmentItem[] = [];
        for (const it of this.save.bag) {
          if (!it.locked && cleanupEvalDelta(it) <= 0) {
            const val = getSalvageValue(it);
            this.save.stones += val;
            salvagedStones += val;
            autoSalvaged += 1;
          } else {
            kept.push(it);
          }
        }
        this.save.bag = kept;
      }
      this.pushLog(
        autoSalvaged > 0
          ? `换装 ${swapped} 件，顺手炼化低战 ${autoSalvaged} 件 +${formatNum(salvagedStones)}灵石`
          : `换装 ${swapped} 件`,
        'loot'
      );
      this.scheduleSave();
      this.emitState();
    }
    return swapped;
  }

  toggleItemLock(itemId: string): void {
    const item = this.save.bag.find((it) => it.id === itemId);
    if (!item) return;
    item.locked = !item.locked;
    this.scheduleSave();
    this.emitState();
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
      this.scheduleSave();
      this.emitState();
    }
    return unlocked;
  }

  expandBag(): boolean {
    if (this.save.bagCapacity >= MAX_BAG_CAPACITY) return false;
    const cost = getBagExpandCost(this.save.bagCapacity);
    if (this.save.stones < cost) return false;
    this.save.stones -= cost;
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
    this.save.stones += stones;
    this.scheduleSave();
    this.emitState();
  }

  salvageWeakerAll(): { count: number; stones: number } {
    let count = 0;
    let stones = 0;
    const evalDelta = createPowerDeltaEvaluator(this.save);
    const kept: EquipmentItem[] = [];
    for (const item of this.save.bag) {
      if (item.locked) {
        kept.push(item);
        continue;
      }
      const delta = evalDelta(item);
      if (delta <= 0) {
        count += 1;
        stones += getSalvageValue(item);
      } else {
        kept.push(item);
      }
    }
    if (count > 0) {
      this.save.bag = kept;
      this.save.stones += stones;
      this.pushLog(`炼化 ${count} 件 +${formatNum(stones)}灵石`, 'normal');
      this.scheduleSave();
      this.emitState();
    }
    return { count, stones };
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

  countAutoSalvageMatchesInBag(): number {
    const cfg = this.save.autoSalvage;
    if (!cfg || !cfg.enabled) return 0;
    const needDelta = cfg.keepHigherPower || cfg.salvageLowerPower;
    const evalDelta = needDelta ? createPowerDeltaEvaluator(this.save) : null;
    let count = 0;
    for (const item of this.save.bag) {
      if (item.locked) continue;
      const delta = evalDelta ? evalDelta(item) : undefined;
      if (shouldAutoSalvageItem(this.save, item, delta)) count += 1;
    }
    return count;
  }

  applyAutoSalvageToBag(): { count: number; stones: number } {
    const cfg = this.save.autoSalvage;
    if (!cfg || !cfg.enabled) return { count: 0, stones: 0 };
    const needDelta = cfg.keepHigherPower || cfg.salvageLowerPower;
    const evalDelta = needDelta ? createPowerDeltaEvaluator(this.save) : null;
    let count = 0;
    let stones = 0;
    const kept: EquipmentItem[] = [];
    for (const item of this.save.bag) {
      const delta = !item.locked && evalDelta ? evalDelta(item) : undefined;
      if (shouldAutoSalvageItem(this.save, item, delta)) {
        count += 1;
        stones += getSalvageValue(item);
      } else {
        kept.push(item);
      }
    }
    if (count > 0) {
      this.save.bag = kept;
      this.save.stones += stones;
      this.pushLog(`按自动炼化规则清理 ${count} 件 +${formatNum(stones)}灵石`, 'normal');
      this.scheduleSave();
      this.emitState();
    }
    return { count, stones };
  }

  enhanceSlot(slot: EquipSlot, mode: BulkMode = '1'): boolean {
    const lv = this.save.slotEnhance[slot] ?? 0;
    const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, this.save.stones, mode, getSlotEnhanceCost);
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones -= plan.cost;
    this.save.slotEnhance[slot] = lv + plan.count;
    this.recomputeStatsPreserveHp();
    this.pushLog(`${SLOTS[slot].name}淬炼 +${lv + plan.count}`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  forgeEquipment(): EquipmentItem | null {
    const cost = getForgeCost(this.save.floor);
    if (this.save.stones < cost) return null;
    this.save.stones -= cost;
    const item = generateEquipment(
      this.save,
      Math.max(this.save.floor, this.save.maxFloor),
      this.stats.dropLuck + 0.25,
      {
        minRarity: 1,
        isBossOrForge: true,
      }
    );
    const res = addItemToBagOrSalvage(this.save, item);
    this.emitVisual({ type: 'loot_drop', targetSlot: 0, rarity: item.rarity, label: item.name });
    if (res.salvaged) {
      this.pushLog(`炼宝自动炼化 +${formatNum(res.stones)}灵石`, 'normal');
    } else {
      this.pushLog(`炼出 ${RARITIES[item.rarity].name} Lv.${item.itemLevel}【${item.name}】`, 'loot');
    }
    this.scheduleSave();
    this.emitState();
    return item;
  }

  upgradeSkill(skillId: SkillId, mode: BulkMode = '1'): boolean {
    const def = SKILLS[skillId];
    const lv = this.save.skills[skillId] ?? 0;
    if (!isSkillUnlocked(this.save, skillId)) return false;
    if (lv >= def.maxLevel) return false;
    // 未领悟时先单次领悟，已领悟后按档位批量升级
    const effMode: BulkMode = lv === 0 ? '1' : mode;
    const plan = calcBulkUpgrade(lv, def.maxLevel, this.save.stones, effMode, (l) =>
      getSkillUpgradeCost(skillId, l)
    );
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones -= plan.cost;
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
    this.save.stones -= plan.cost;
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
    const effMode: BulkMode = lv === 0 ? '1' : mode;
    const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, this.save.stones, effMode, (l) =>
      getPetUpgradeCost(petId, l)
    );
    if (!plan.canAfford || plan.count <= 0) return false;
    this.save.stones -= plan.cost;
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
      lv === 0 ? `唤灵【${PETS[petId].name}】` : `【${PETS[petId].name}】→ ${lv + plan.count}阶`,
      'realm'
    );
    this.scheduleSave();
    this.emitState();
    return true;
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

  /** 道果星图：一键洗点重置 */
  resetTalentTree(): void {
    if ((this.save.talentNodes?.length ?? 1) <= 1) return;
    this.save.talentNodes = ['origin'];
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

  /** 兵解飞升（V0.4 轮回闭环）：重置层数、道行等级/修为、身上装备与行囊；永久保留灵根/丹药/淬炼/功法/灵兽/灵石灵草/图鉴/历练与星图，叠加 1.45^N 指数轮回乘区 */
  performAscension(): boolean {
    const preview = calcAscensionPreview(this.save);
    if (!preview.canAscend) return false;
    this.save.ascensionBestFloor = Math.max(this.save.ascensionBestFloor ?? 0, this.save.maxFloor);
    this.save.ascensionCount = (this.save.ascensionCount ?? 0) + 1;
    this.save.ascensionPoints = (this.save.ascensionPoints ?? 0) + preview.pointsGain;
    // 重置爬塔层数 + 道行境界/修为 + 装备与行囊（重发初始飞剑）
    this.save.floor = 1;
    this.save.maxFloor = 1;
    this.save.wave = 1;
    this.save.playerLevel = 1;
    this.save.qi = 0;
    this.save.tribulationStage = 0;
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
    this.runtime.recoveringTimer = 0;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.playerShield = 0;
    this.runtime.enemies = spawnWave(1, false);
    this.recomputeStatsPreserveHp();
    this.runtime.playerHp = this.stats.maxHp;
    this.pushLog(
      `第 ${this.save.ascensionCount} 次兵解飞升！获 +${preview.pointsGain} 道果，轮回乘区 ×${preview.nextAscensionMult.toFixed(2)}`,
      'realm'
    );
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
    this.save.herbs -= plan.herbs;
    this.save.stones -= plan.stones;
    this.save.pills[pillId] = eaten + plan.count;
    this.recomputeStatsPreserveHp();
    this.pushLog(`炼服【${meta.name}】×${plan.count} (${eaten + plan.count})`, 'realm');
    this.scheduleSave();
    this.emitState();
    return true;
  }

  // ===== 六大养成模块：无上限一键平均升级（总是优先抬升最低等级目标，直达当前资源可负担的真实最高级） =====

  private simulateStoneAverage<T extends string>(
    targets: T[],
    getLv: (id: T) => number,
    getMax: (id: T) => number,
    getCost: (id: T, lv: number) => number
  ): { totalSteps: number; totalCost: number; nextLevels: Map<T, number> } {
    const n = targets.length;
    const nextLevels = new Map<T, number>();
    if (n === 0) return { totalSteps: 0, totalCost: 0, nextLevels };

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

    let stonesLeft = this.save.stones;
    let totalSteps = 0;
    let totalCost = 0;

    // 每次仅重算被升级的那 1 项费用，并按同最低等级整轮推进，兼顾零步数上限与毫秒级性能
    while (true) {
      let minLv = Infinity;
      for (let i = 0; i < n; i += 1) {
        const c = costs[i];
        if (lvs[i] < maxLvs[i] && Number.isFinite(c) && c > 0 && c <= stonesLeft) {
          if (lvs[i] < minLv) minLv = lvs[i];
        }
      }
      if (minLv === Infinity) break;

      // 优先检查能否将当前全部处于 minLv 且可负担的目标整轮各升 1 级
      let roundCost = 0;
      const roundIdx: number[] = [];
      for (let i = 0; i < n; i += 1) {
        if (lvs[i] === minLv && lvs[i] < maxLvs[i]) {
          const c = costs[i];
          if (Number.isFinite(c) && c > 0 && c <= stonesLeft) {
            roundCost += c;
            roundIdx.push(i);
          }
        }
      }

      if (roundIdx.length > 1 && Number.isFinite(roundCost) && roundCost <= stonesLeft) {
        stonesLeft -= roundCost;
        totalCost += roundCost;
        totalSteps += roundIdx.length;
        for (const i of roundIdx) {
          const nl = lvs[i] + 1;
          lvs[i] = nl;
          costs[i] = nl < maxLvs[i] ? getCost(targets[i], nl) : Infinity;
        }
        continue;
      }

      // 余额不足以整轮升时，选出同最低等级里最便宜的 1 项升级
      let bestIdx = -1;
      let bestCost = Infinity;
      for (const i of roundIdx) {
        if (costs[i] < bestCost) {
          bestCost = costs[i];
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      stonesLeft -= bestCost;
      totalCost += bestCost;
      totalSteps += 1;
      const nl = lvs[bestIdx] + 1;
      lvs[bestIdx] = nl;
      costs[bestIdx] = nl < maxLvs[bestIdx] ? getCost(targets[bestIdx], nl) : Infinity;
    }

    for (let i = 0; i < n; i += 1) {
      nextLevels.set(targets[i], lvs[i]);
    }
    return { totalSteps, totalCost, nextLevels };
  }

  previewAverageEquippedSkills(): number {
    const targets = this.save.equippedSkills.filter((id) => isSkillUnlocked(this.save, id));
    return this.simulateStoneAverage(
      targets,
      (id) => this.save.skills[id] ?? 0,
      (id) => SKILLS[id].maxLevel,
      (id, lv) => getSkillUpgradeCost(id, lv)
    ).totalSteps;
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
    this.save.stones -= sim.totalCost;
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
    return this.simulateStoneAverage(
      targets,
      (id) => this.save.skills[id] ?? 0,
      (id) => SKILLS[id].maxLevel,
      (id, lv) => getSkillUpgradeCost(id, lv)
    ).totalSteps;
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
    this.save.stones -= sim.totalCost;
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
    return this.simulateStoneAverage(
      targets,
      (id) => this.save.pets[id] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (id, lv) => getPetUpgradeCost(id, lv)
    ).totalSteps;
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
    this.save.stones -= sim.totalCost;
    for (const [id, lv] of sim.nextLevels) {
      this.save.pets[id] = lv;
    }
    this.recomputeStatsPreserveHp();
    this.pushLog(`上阵灵兽一键均升 +${sim.totalSteps} 阶`, 'realm');
    this.scheduleSave();
    this.emitState();
    return sim.totalSteps;
  }

  previewAverageRoots(): number {
    return this.simulateStoneAverage(
      ELEMENT_ROOT_ORDER,
      (id) => this.save.roots[id] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (_id, lv) => getRootUpgradeCost(lv)
    ).totalSteps;
  }

  upgradeRootsAverage(): number {
    const sim = this.simulateStoneAverage(
      ELEMENT_ROOT_ORDER,
      (id) => this.save.roots[id] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (_id, lv) => getRootUpgradeCost(lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones -= sim.totalCost;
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
    nextCounts: Map<PillId, number>;
  } {
    const unlocked = PILL_ORDER.filter((id) => isPillUnlocked(this.save, id));
    const n = unlocked.length;
    const nextCounts = new Map<PillId, number>();
    for (const id of PILL_ORDER) nextCounts.set(id, this.save.pills[id] ?? 0);
    if (n === 0) return { totalSteps: 0, totalHerbs: 0, totalStones: 0, nextCounts };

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

    let herbsLeft = this.save.herbs;
    let stonesLeft = this.save.stones;
    let totalSteps = 0;
    let totalHerbs = 0;
    let totalStones = 0;

    while (true) {
      let minCnt = Infinity;
      for (let i = 0; i < n; i += 1) {
        const hc = herbCosts[i];
        const sc = stoneCosts[i];
        if (
          cnts[i] < maxCnts[i] &&
          Number.isFinite(hc) &&
          Number.isFinite(sc) &&
          (hc > 0 || sc > 0) &&
          hc <= herbsLeft &&
          sc <= stonesLeft
        ) {
          if (cnts[i] < minCnt) minCnt = cnts[i];
        }
      }
      if (minCnt === Infinity) break;

      let roundH = 0;
      let roundS = 0;
      let roundCount = 0;
      const roundIdx: number[] = [];
      for (let i = 0; i < n; i += 1) {
        if (cnts[i] === minCnt && cnts[i] < maxCnts[i]) {
          const hc = herbCosts[i];
          const sc = stoneCosts[i];
          if (
            Number.isFinite(hc) &&
            Number.isFinite(sc) &&
            (hc > 0 || sc > 0) &&
            hc <= herbsLeft &&
            sc <= stonesLeft
          ) {
            roundH += hc;
            roundS += sc;
            roundCount += 1;
            roundIdx.push(i);
          }
        }
      }

      if (
        roundCount > 1 &&
        Number.isFinite(roundH) &&
        Number.isFinite(roundS) &&
        roundH <= herbsLeft &&
        roundS <= stonesLeft
      ) {
        herbsLeft -= roundH;
        stonesLeft -= roundS;
        totalHerbs += roundH;
        totalStones += roundS;
        totalSteps += roundCount;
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

      let bestIdx = -1;
      let bestStoneCost = Infinity;
      for (const i of roundIdx) {
        if (stoneCosts[i] < bestStoneCost) {
          bestStoneCost = stoneCosts[i];
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      herbsLeft -= herbCosts[bestIdx];
      stonesLeft -= stoneCosts[bestIdx];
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
    return { totalSteps, totalHerbs, totalStones, nextCounts };
  }

  previewAveragePills(): number {
    return this.simulatePillAverage().totalSteps;
  }

  brewPillsAverage(): number {
    const sim = this.simulatePillAverage();
    if (sim.totalSteps <= 0) return 0;
    this.save.herbs -= sim.totalHerbs;
    this.save.stones -= sim.totalStones;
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
    return this.simulateStoneAverage(
      SLOT_ORDER,
      (slot) => this.save.slotEnhance[slot] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (_slot, lv) => getSlotEnhanceCost(lv)
    ).totalSteps;
  }

  enhanceSlotsAverage(): number {
    const sim = this.simulateStoneAverage(
      SLOT_ORDER,
      (slot) => this.save.slotEnhance[slot] ?? 0,
      () => INFINITE_UPGRADE_CAP,
      (_slot, lv) => getSlotEnhanceCost(lv)
    );
    if (sim.totalSteps <= 0) return 0;
    this.save.stones -= sim.totalCost;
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

  challengeBossNow(): void {
    if (
      this.runtime.activeChallenge !== null ||
      this.runtime.activeTowerStage !== null ||
      this.runtime.enemies.some((e) => e.isBoss && e.hp > 0) ||
      this.runtime.recoveringTimer > 0
    ) {
      return;
    }
    this.save.wave = 5;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.enemies = spawnWave(this.save.floor, true);
    this.runtime.bossTimer = BOSS_TIME_LIMIT;
    this.runtime.playerHp = this.stats.maxHp;
    const boss = this.runtime.enemies[0];
    this.pushLog(`邀战【${boss?.name ?? '妖王'}】`, 'boss');
    this.emitState();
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
      this.runtime.floorTransitionTimer = 0;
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
      this.runtime.recoveringTimer = 0;
      this.runtime.enemies = spawnTowerWave(s);
      this.runtime.bossTimer = TOWER_TIME_LIMIT;
      this.runtime.playerHp = this.stats.maxHp;
      this.runtime.playerShield = 0;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（通关后 2s 自动进入下一重）`
          : autoRepeat
            ? `开启自动重刷【${cfg.title} · ${cfg.name}】（Boss 复活 2s，点「停止重刷」退出）`
            : `开启试炼【${cfg.title} · ${cfg.name}】`,
        'boss'
      );
      this.emitState();
      return true;
    }
    if (mode === 'herb') {
      if (s > (this.save.herbCleared ?? 0) + 1) return false;
      this.runtime.floorTransitionTimer = 0;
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
      this.runtime.recoveringTimer = 0;
      this.runtime.enemies = spawnHerbTrialWave(s, 1);
      this.runtime.bossTimer = 75;
      this.runtime.playerHp = this.stats.maxHp;
      this.runtime.playerShield = 0;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（通关后 2s 自动进入下一阶）`
          : isFarmRepeat
            ? `开启持续刷灵草【${cfg.title} · ${cfg.name}】（每轮结束 2s 后自动刷新，点「停止重刷」退出）`
            : `踏入【${cfg.title} · ${cfg.name}】（${cfg.waves} 波妖潮连战）`,
        'boss'
      );
      this.emitState();
      return true;
    }
    if (mode === 'sword') {
      if (s > (this.save.swordCleared ?? 0) + 1) return false;
      this.runtime.floorTransitionTimer = 0;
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
      this.runtime.recoveringTimer = 0;
      this.runtime.enemies = spawnSwordTrialWave(s);
      this.runtime.bossTimer = cfg.timeLimitSec;
      this.runtime.playerHp = this.stats.maxHp;
      this.runtime.playerShield = 0;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（斩破后 2s 自动迎战下一碑）`
          : autoRepeat
            ? `开启自动重刷【${cfg.title} · ${cfg.name}】（2s 重铸剑碑）`
            : `开启【${cfg.title} · ${cfg.name}】（限时 ${cfg.timeLimitSec}s 极速输出）`,
        'boss'
      );
      this.emitState();
      return true;
    }
    if (mode === 'hunt') {
      if (s > (this.save.huntCleared ?? 0) + 1) return false;
      this.runtime.floorTransitionTimer = 0;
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
      this.runtime.recoveringTimer = 0;
      this.runtime.enemies = spawnHuntTrialWave(s);
      this.runtime.bossTimer = 60;
      this.runtime.playerHp = this.stats.maxHp;
      this.runtime.playerShield = 0;
      this.pushLog(
        wantNext
          ? `开启自动推关【${cfg.title} · ${cfg.name}】（通关后 2s 自动迎战下一阶双王）`
          : autoRepeat
            ? `开启自动重刷【${cfg.title} · ${cfg.name}】（双王复活 2s，持续刷高品法宝）`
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
    this.runtime.recoveringTimer = 0;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.enemies = spawnWave(this.save.floor, false);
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
    this.save.wave = 1;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.enemies = spawnWave(target, false);
    this.runtime.recoveringTimer = 0;
    this.runtime.playerHp = this.stats.maxHp;
    this.scheduleSave();
    this.emitState();
  }

  exportSave(): string {
    this.scheduleSave(true);
    return exportSaveCode(this.save);
  }

  importSave(code: string): boolean {
    const parsed = importSaveCode(code);
    if (!parsed) return false;
    this.save = parsed;
    setNumberFormatMode(this.save.numberFormat);
    this.sound.setEnabled(this.save.soundEnabled);
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = this.stats.maxHp;
    this.runtime.playerShield = 0;
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.runtime.recoveringTimer = 0;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.enemies = spawnWave(this.save.floor, false);
    this.runtime.pendingOfflineReport = null;
    this.scheduleSave(true);
    this.emitState();
    return true;
  }

  resetSave(): void {
    clearSave();
    this.save = createInitialSave();
    setNumberFormatMode(this.save.numberFormat);
    this.sound.setEnabled(false);
    this.stats = computePlayerStats(this.save);
    this.runtime.playerHp = this.stats.maxHp;
    this.runtime.playerShield = 0;
    this.runtime.activeTowerStage = null;
    this.runtime.activeChallenge = null;
    this.runtime.recoveringTimer = 0;
    this.runtime.floorTransitionTimer = 0;
    this.runtime.enemies = spawnWave(1, false);
    this.runtime.logs = [];
    this.runtime.pendingOfflineReport = null;
    this.scheduleSave(true);
    this.emitState();
  }
}
