import { getSkinCollectionBonus } from '../game/achievements';
import {
  BOSS_TRAIT_META,
  DAO_HEART_ORDER,
  DAO_HEARTS,
  doesElementCounter,
  GEAR_SET_MECHANIC_TEXT,
  getActivePetBonds,
  getActiveSkillCombos,
  getCounterRootFor,
  getRealmEcology,
  getSkillAwakening,
  isValidDaoHeart,
  isValidLoadoutPreset,
  LOADOUT_PRESET_ORDER,
  LOADOUT_PRESETS,
  PET_BOND_ORDER,
  PET_BONDS,
  PET_ROLE_META,
  SKILL_COMBO_ORDER,
  SKILL_COMBOS,
  SKILL_SCHOOL_MAP,
  SKILL_SCHOOL_META,
} from '../game/builds';
import { getAliveEnemies, getPrimaryEnemy, isAscensionFastClimbFloor } from '../game/combat';
import {
  ACTIVE_SKILL_ORDER,
  AUTO_BREAKTHROUGH_UNLOCK_LEVEL,
  BAG_EXPAND_STEP,
  calcBulkPill,
  calcBulkUpgrade,
  ELEMENT_ROOT_ORDER,
  ELEMENT_ROOTS,
  ELEMENT_SYNERGY_MAP,
  GEAR_SET_ORDER,
  GEAR_SETS,
  getBagExpandCost,
  getBreakthroughConfig,
  getCultivationStaircaseInfo,
  getHerbTrialConfig,
  getHuntTrialConfig,
  getPetUnlockText,
  getPetUpgradeCost,
  getPillUnlockText,
  getQiRequired,
  getRealmDisplay,
  getRootUpgradeCost,
  getSecretRealmTheme,
  getSkillUnlockText,
  getSkillUpgradeCost,
  getSlotEnhanceCost,
  getSlotEnhanceInfo,
  getSwordTrialConfig,
  getTowerStageConfig,
  HERB_TRIALS,
  HUNT_TRIALS,
  INFINITE_UPGRADE_CAP,
  isAtTribulationCap,
  isPetUnlocked,
  isPillUnlocked,
  isSkillUnlocked,
  MAX_BAG_CAPACITY,
  MONSTER_RARITIES,
  PASSIVE_SKILL_ORDER,
  PET_ORDER,
  PETS,
  PILL_ORDER,
  PILLS,
  RARITIES,
  RARITY_ORDER,
  SKILLS,
  SLOT_ORDER,
  SLOTS,
  softActionScale,
  SWORD_TRIALS,
  TOWER_STAGES,
  type BulkMode,
} from '../game/data';
import type { GameEngine } from '../game/engine';
import {
  getAffixQualityTier,
  getReforgeAffixCost,
  getSalvageValue,
  type AffixQualityTier,
} from '../game/loot';
import { type Decimal, decRatio, safeDec, ZERO } from '../game/mathSafe';
import {
  ARTIFACT_INSCRIPTIONS,
  CAVE_ARRAYS,
  ENCOUNTER_INTERVAL_SEC,
  getArtifactUpgradeCost,
  getBountyRewardPreview,
  getMaxEncounterSlips,
  HEAVENLY_VOWS,
  NATAL_ARTIFACTS,
} from '../game/worldSystems';
import { canEquipItem } from '../game/stats';
import { getAvailableTalentPoints } from '../game/talents';
import type {
  ActiveSkillId,
  AutoSalvageConfig,
  BuildLoadoutSlot,
  DamageMeterMode,
  DamageSourceCategory,
  DaoHeartId,
  ElementRootId,
  EquipSlot,
  EquipmentItem,
  GearSetId,
  LoadoutPreset,
  NumberFormatMode,
  PetId,
  PillId,
  RarityId,
  SkillId,
  VisualEvent,
} from '../game/types';
import { BattleCanvas } from '../render/battleCanvas';
import { AchievementModal } from './achievementModal';
import { BestiaryModal } from './bestiaryModal';
import { CaveModal, type CaveModalTab } from './caveModal';
import { dismissConfirmModal, showConfirmModal } from './confirmModal';
import { EncounterModal } from './encounterModal';
import { FloorJumpModal } from './floorJumpModal';
import { formatDuration, formatModifier, formatMult, formatNum, formatPct } from './format';
import { copyDaoShareCard, downloadDaoShareCard } from './shareCard';
import { getSkillVisualMeta } from './skillIcons';
import { TalentTreeModal } from './talentTreeModal';
import { setElementTooltip } from './tooltip';
import { TowerModal } from './towerModal';

type SideTab = 'bag' | 'skills' | 'cultivate' | 'refine';
type MobilePane = 'battle' | SideTab;
type SkillSubTab = 'active' | 'passive' | 'pets';
type CultivateSubTab = 'roots' | 'pills';

const DAMAGE_METER_CATEGORIES: ReadonlyArray<{
  id: DamageSourceCategory;
  label: string;
  short: string;
  color: string;
}> = [
  { id: 'basic', label: '普攻', short: '普攻', color: '#68d9bb' },
  { id: 'skill', label: '神通', short: '神通', color: '#f2c15a' },
  { id: 'combo', label: '连携', short: '连携', color: '#7ef2c8' },
  { id: 'pet', label: '灵兽', short: '灵兽', color: '#ff9c6e' },
  { id: 'artifact', label: '至宝', short: '至宝', color: '#c99dff' },
  { id: 'set_reflect', label: '套装/反震', short: '套装', color: '#7ad8ff' },
];

const DAMAGE_METER_CATEGORY_MAP: Record<
  DamageSourceCategory,
  { id: DamageSourceCategory; label: string; short: string; color: string }
> = {
  basic: DAMAGE_METER_CATEGORIES[0],
  skill: DAMAGE_METER_CATEGORIES[1],
  combo: DAMAGE_METER_CATEGORIES[2],
  pet: DAMAGE_METER_CATEGORIES[3],
  artifact: DAMAGE_METER_CATEGORIES[4],
  set_reflect: DAMAGE_METER_CATEGORIES[5],
};

export class AppView {
  private root: HTMLElement;
  private engine: GameEngine;
  private onToggleBossKey: () => void;
  private battleCanvas: BattleCanvas | null = null;
  private activeTab: SideTab = 'bag';
  private mobilePane: MobilePane = 'battle';
  private skillSubTab: SkillSubTab = 'active';
  private cultivateSubTab: CultivateSubTab = 'roots';
  private bulkMode: BulkMode = '1';
  private bagPage = 0;
  private bagPageSize = 6;
  private saveModalOpen = false;
  private bestiaryModalOpen = false;
  private talentModalOpen = false;
  private towerModalOpen = false;
  private floorJumpModalOpen = false;
  private achievementModalOpen = false;
  private caveModalOpen = false;
  private caveInitialTab: CaveModalTab | undefined = undefined;
  private encounterModalOpen = false;
  private salvagePopoverOpen = false;
  private salvagePopoverTriggerRect: DOMRect | null = null;
  private wishPopoverOpen = false;
  private wishPopoverTriggerRect: DOMRect | null = null;
  private inspectedEquipSlot: EquipSlot | null = null;
  private setsExpanded = false;
  private logExpanded = false;
  private meterOpen = false;
  private lastMeterRenderAt = 0;
  private lastQuickBuildSig = '';
  private editingBuildSlot: number | null = null;
  private bestiaryModal = new BestiaryModal();
  private talentModal = new TalentTreeModal();
  private towerModal = new TowerModal();
  private floorJumpModal = new FloorJumpModal();
  private achievementModal = new AchievementModal();
  private caveModal = new CaveModal();
  private encounterModal = new EncounterModal();
  private saveToast = '';
  private redeemFeedback: { ok: boolean; text: string } | null = null;
  private lastPanelSig = '';
  private lastLogSig = '';
  private lastModalSig = '';
  private lastSkillBarLayoutSig = '';
  private skillSlotRefs: Array<{
    id: ActiveSkillId;
    btn: HTMLButtonElement;
    maskEl: HTMLElement | null;
    metaEl: HTMLElement | null;
    lastCdStr: string;
    lastRatio: number;
    lastReady: boolean;
  }> = [];
  private prevSkillCooling = new Map<string, boolean>();
  private skillReadyTimers = new Map<string, number>();
  private lastPlayerHpRatio = -1;
  private lastEnemyHpRatio = -1;
  private lastPrimaryEnemyId: number | null = null;
  private lastRealmEcoSig = '';
  private lastBossTraitsSig = '';
  private lastStatusStripSig = '';
  private lastGuideSig = '';
  private lastBountySig = '';
  private lastIsFever = false;
  private lastFastClimbSig = '';
  private lastFastClimbActive = false;
  private lastCaveEncTipAt = 0;
  private lastCaveEncStateSig = '';
  private lastTalentTip = '';
  private lastWaveTip = '';
  private lastAutoAdvTip = '';
  private lastEnemyNameColor = '';
  private barRatioCache = new WeakMap<HTMLElement, number>();
  private ghostBarRafIds = new Map<HTMLElement, number>();
  private cachedBulkAffordKey = '';
  private cachedBulkAffordSig = '';
  private cachedBulkAffordAt = 0;
  private cachedRefinePowerSig = '';
  private cachedRefinePowerAt = 0;
  private lastJustRolledJi: { slot: EquipSlot; idx: number; until: number } | null = null;
  private jiFlashTimerId: number | null = null;
  private highlightedBagItemId: string | null = null;
  private highlightedBagTimerId: number | null = null;
  private unsubVisual: (() => void) | null = null;
  private mythicToastTimers = new Set<number>();
  private pendingQuickBuildRafId: number | null = null;
  private lastPopoverBagSig = '';
  private lastSubScrollKey = '';
  private bagFitLastAvailH = 0;
  private bagFitLastPage = -1;
  private bagFitShrankForState = false;
  private bagFitPassCount = 0;
  private disguised = false;
  private wasModalOpen = false;
  private sidePointerDown = false;
  private sideRenderDeferred = false;
  private inSideClickAction = false;
  private sideReleaseTimerId: number | null = null;
  private lastSideAutoRenderAt = 0;
  private sideResizeObserver: ResizeObserver | null = null;
  private adjustRafId: number | null = null;

  private headerRealmEl!: HTMLElement;
  private headerStonesEl!: HTMLElement;
  private headerHerbsEl!: HTMLElement;
  private headerPowerEl!: HTMLElement;
  private talentBtnEl!: HTMLButtonElement;
  private talentPtsDotEl!: HTMLElement;
  private talentAscTagEl!: HTMLElement;
  private towerBtnEl!: HTMLButtonElement;
  private towerProgTagEl!: HTMLElement;
  private towerReadyDotEl!: HTMLElement;
  private achDotEl!: HTMLElement;
  private caveBtnEl!: HTMLButtonElement;
  private caveReadyDotEl!: HTMLElement;
  private encounterBtnEl!: HTMLButtonElement;
  private encSlipBadgeEl!: HTMLElement;
  private soundBtnEl!: HTMLButtonElement;

  private sideBagBadgeEl!: HTMLElement;
  private sideSkillsDotEl!: HTMLElement;
  private sideCultivateDotEl!: HTMLElement;
  private sideRefineDotEl!: HTMLElement;
  private mobileBagBadgeEl!: HTMLElement;
  private mobileSkillsDotEl!: HTMLElement;
  private mobileCultivateDotEl!: HTMLElement;
  private mobileRefineDotEl!: HTMLElement;

  private realmTitleEl!: HTMLElement;
  private realmEcoPillEl!: HTMLElement;
  private floorTextEl!: HTMLElement;
  private waveBadgeEl!: HTMLButtonElement;
  private floorPrevBtn!: HTMLButtonElement;
  private floorNextBtn!: HTMLButtonElement;
  private stageControlsEl!: HTMLElement;
  private autoAdvBtn!: HTMLButtonElement;
  private bossRushBtnEl!: HTMLButtonElement;
  private bossChallengeBtn!: HTMLButtonElement;
  private stageStatusStripEl!: HTMLElement;
  private guideStripEl!: HTMLElement;

  private playerHpTextEl!: HTMLElement;
  private playerHpGhostEl!: HTMLElement;
  private playerHpFillEl!: HTMLElement;
  private playerShieldFillEl!: HTMLElement;
  private qiTrackEl!: HTMLElement;
  private qiTextEl!: HTMLElement;
  private qiFillEl!: HTMLElement;
  private breakthroughBtn!: HTMLButtonElement;
  private autoBreakBtn!: HTMLButtonElement;

  private enemyNameEl!: HTMLElement;
  private enemySubEl!: HTMLElement;
  private bossTraitsRowEl!: HTMLElement;
  private enemyHpTextEl!: HTMLElement;
  private enemyHpGhostEl!: HTMLElement;
  private enemyHpFillEl!: HTMLElement;
  private enemyShieldFillEl!: HTMLElement;
  private dpsTextEl!: HTMLElement;

  private canvasWrapEl: HTMLElement | null = null;
  private bountyStripEl!: HTMLElement;
  private mythicToastStackEl!: HTMLElement;
  private skillBarEl!: HTMLElement;
  private logPanelEl!: HTMLElement;
  private logTitleEl!: HTMLElement;
  private logToggleBtn!: HTMLButtonElement;
  private meterToggleBtn!: HTMLButtonElement;
  private logListEl!: HTMLElement;
  private damageMeterEl!: HTMLElement;
  private quickBuildStripEl!: HTMLElement;
  private sideTabsEl!: HTMLElement;
  private sideBodyEl!: HTMLElement;
  private modalHostEl!: HTMLElement;
  private popoverHostEl!: HTMLElement;
  private shellEl!: HTMLElement;
  private mobileNavEl!: HTMLElement;
  private miniFloorBtn!: HTMLButtonElement;
  private miniHpFillEl!: HTMLElement;
  private miniQiFillEl!: HTMLElement;
  private miniBreakBtn!: HTMLButtonElement;

  constructor(root: HTMLElement, engine: GameEngine, onToggleBossKey: () => void) {
    this.root = root;
    this.engine = engine;
    this.onToggleBossKey = onToggleBossKey;
    this.buildShell();
    this.bindStaticEvents();
    this.unsubVisual = this.engine.onVisualEvent((ev) => this.handleVisualEvent(ev));

    this.sideResizeObserver = new ResizeObserver(() => {
      if (this.activeTab === 'bag') {
        this.scheduleBagFitCheck();
      }
    });
    this.sideResizeObserver.observe(this.sideBodyEl);

    this.syncAll(true);
    this.scheduleBagFitCheck();
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="game-shell" data-ref="game-shell" data-mobile-pane="${this.mobilePane}">
        <header class="topbar">
          <div class="brand">
            <span class="brand-seal">道</span>
            <div class="brand-copy">
              <h1>摸鱼问道</h1>
            </div>
          </div>

          <div class="top-metrics">
            <div class="metric-chip">
              <span class="metric-k">境界</span>
              <strong class="metric-v serif" data-ref="header-realm"></strong>
            </div>
            <div class="metric-chip">
              <span class="metric-k">战力</span>
              <strong class="metric-v mono accent-jade" data-ref="header-power"></strong>
            </div>
            <div class="metric-chip">
              <span class="metric-k">灵石</span>
              <strong class="metric-v mono accent-gold" data-ref="header-stones"></strong>
            </div>
            <div class="metric-chip">
              <span class="metric-k">灵草</span>
              <strong class="metric-v mono accent-herb" data-ref="header-herbs"></strong>
            </div>
          </div>

          <div class="top-controls">
            <button class="icon-btn feature-btn tower-btn" type="button" data-action="open-tower" data-ref="tower-btn">
              历练 <span class="tower-prog-tag mono" data-ref="tower-prog-tag"></span><span class="nav-dot trial-ready-dot" data-ref="tower-ready-dot" aria-hidden="true"></span>
            </button>
            <button class="icon-btn feature-btn" type="button" data-action="open-bestiary">图鉴</button>
            <button class="icon-btn feature-btn talent-btn" type="button" data-action="open-talent" data-ref="talent-btn">
              星图 <span class="talent-dot mono" data-ref="talent-pts-dot"></span><span class="talent-asc-tag mono" data-ref="talent-asc-tag"></span>
            </button>
            <button class="icon-btn feature-btn ach-btn" type="button" data-action="open-achievement">
              仙途 <span class="ach-dot mono" data-ref="ach-dot"></span>
            </button>
            <button class="icon-btn feature-btn cave-btn" type="button" data-action="open-cave" data-ref="cave-btn">
              洞府 <span class="nav-dot cave-ready-dot" data-ref="cave-ready-dot" aria-hidden="true"></span>
            </button>
            <button class="icon-btn feature-btn encounter-btn" type="button" data-action="open-encounter" data-ref="encounter-btn">
              奇遇 <span class="enc-slip-badge mono" data-ref="enc-slip-badge"></span>
            </button>
            <button class="icon-btn" type="button" data-action="toggle-sound">已静音</button>
            <button class="icon-btn" type="button" data-action="open-save">设置</button>
            <button class="boss-trigger-btn" type="button" data-action="boss-key">
              <span class="kbd">Esc</span> 老板键
            </button>
          </div>
        </header>

        <div class="mobile-mini-strip" data-ref="mobile-mini-strip">
          <button class="mini-floor-btn mono" type="button" data-ref="mini-floor-btn" data-action="open-floor-jump" title="点击跳层或直达秘境"></button>
          <div class="mini-bars">
            <div class="mini-bar-track"><div class="bar-fill hp-fill" data-ref="mini-hp-fill"></div></div>
            <div class="mini-bar-track"><div class="bar-fill qi-fill" data-ref="mini-qi-fill"></div></div>
          </div>
          <button class="break-btn mini-break-btn" type="button" data-ref="mini-break-btn">突破</button>
        </div>

        <main class="workspace">
          <section class="stage-column">
            <div class="stage-card">
              <div class="stage-topbar">
                <div class="realm-loc">
                  <span class="realm-name serif" data-ref="realm-title"></span>
                  <span class="realm-eco-pill hidden" data-ref="realm-eco-pill"></span>
                  <div class="floor-stepper">
                    <button class="step-btn" type="button" data-action="floor-prev">◀</button>
                    <button class="floor-num floor-jump-btn mono" type="button" data-ref="floor-text" data-action="open-floor-jump" title="点击快速跳层或直达28大秘境"></button>
                    <button class="step-btn" type="button" data-action="floor-next">▶</button>
                  </div>
                  <button class="wave-badge mono" type="button" data-ref="wave-badge"></button>
                </div>
                <div class="stage-controls" data-ref="stage-controls">
                  <button class="pill-toggle" type="button" data-action="toggle-auto">自动冲层</button>
                  <button class="pill-toggle pill-boss-rush" type="button" data-action="boss-rush" title="开启后跳过小怪波次直接挑战每层妖王；配合「自动冲层」极速连挑妖王冲层，关闭「自动冲层」则原地连刷当前层妖王">直挑妖王</button>
                  <button class="pill-boss hidden" type="button" data-action="challenge-boss">退出试炼</button>
                </div>
              </div>

              <div class="stage-status-strip hidden" data-ref="stage-status-strip"></div>
              <div class="guide-strip hidden" data-ref="guide-strip"></div>

              <div class="canvas-wrap">
                <canvas id="battle-canvas"></canvas>
              </div>

              <div class="stage-hud">
                <div class="hud-side">
                  <div class="bar-row">
                    <span class="bar-label">气血</span>
                    <span class="bar-val mono" data-ref="player-hp-text"></span>
                  </div>
                  <div class="bar-track hp-track">
                    <div class="bar-ghost" data-ref="player-hp-ghost"></div>
                    <div class="bar-fill hp-fill" data-ref="player-hp-fill"></div>
                    <div class="bar-fill shield-fill" data-ref="player-shield-fill"></div>
                  </div>

                  <div class="qi-row">
                    <div class="qi-bar-col">
                      <div class="bar-row">
                        <span class="bar-label">修为</span>
                        <span class="bar-val mono" data-ref="qi-text"></span>
                      </div>
                      <div class="bar-track qi-track" data-ref="qi-track">
                        <div class="bar-fill qi-fill" data-ref="qi-fill"></div>
                      </div>
                    </div>
                    <button class="break-btn" type="button" data-ref="breakthrough-btn" data-action="breakthrough">突破</button>
                    <button class="auto-break-btn hidden" type="button" data-action="toggle-auto-break">自动</button>
                  </div>
                </div>

                <div class="hud-divider"></div>

                <div class="hud-side">
                  <div class="bar-row">
                    <span class="enemy-name serif" data-ref="enemy-name"></span>
                    <span class="enemy-sub mono" data-ref="enemy-sub"></span>
                  </div>
                  <div class="boss-traits-row hidden" data-ref="boss-traits-row"></div>
                  <div class="bar-track enemy-track">
                    <div class="bar-ghost" data-ref="enemy-hp-ghost"></div>
                    <div class="bar-fill enemy-fill" data-ref="enemy-hp-fill"></div>
                    <div class="bar-fill enemy-shield-fill" data-ref="enemy-shield-fill"></div>
                  </div>
                  <div class="bar-row enemy-meta">
                    <span class="bar-val mono" data-ref="enemy-hp-text"></span>
                    <span class="dps-val mono" data-ref="dps-text"></span>
                  </div>
                </div>
              </div>
            </div>

            <section class="bounty-strip" data-role="bounty-strip" aria-label="仙盟悬赏令"></section>

            <div class="skill-strip" data-ref="skill-bar"></div>

            <div class="log-panel" data-ref="log-panel">
              <div class="log-head">
                <div class="log-head-left">
                  <span class="log-title" data-ref="log-title">问道手记</span>
                  <div class="quick-build-strip" data-ref="quick-build-strip"></div>
                </div>
                <div class="log-head-actions">
                  <button class="log-toggle-btn meter-toggle-btn" type="button" data-action="toggle-meter" data-ref="meter-toggle-btn">伤害统计</button>
                  <button class="log-toggle-btn" type="button" data-action="toggle-log" data-ref="log-toggle-btn">展开</button>
                </div>
              </div>
              <div class="log-list" data-ref="log-list"></div>
              <div class="damage-meter-panel hidden" data-ref="damage-meter-panel"></div>
            </div>
          </section>

          <aside class="side-column">
            <nav class="side-tabs" data-ref="side-tabs">
              <button class="side-tab active" type="button" data-tab="bag">
                <span>行囊法宝</span><span class="nav-count-badge mono" data-ref="side-bag-badge"></span>
              </button>
              <button class="side-tab" type="button" data-tab="skills">
                <span>功法灵兽</span><span class="nav-dot" data-ref="side-skills-dot" aria-hidden="true"></span>
              </button>
              <button class="side-tab" type="button" data-tab="cultivate">
                <span>灵根丹道</span><span class="nav-dot" data-ref="side-cultivate-dot" aria-hidden="true"></span>
              </button>
              <button class="side-tab" type="button" data-tab="refine">
                <span>淬炼属性</span><span class="nav-dot" data-ref="side-refine-dot" aria-hidden="true"></span>
              </button>
            </nav>
            <div class="side-body" data-ref="side-body"></div>
          </aside>
        </main>
      </div>
      <nav class="mobile-bottom-nav" data-ref="mobile-nav" aria-label="手机底部导航">
        <button class="m-nav-btn active" type="button" data-mpane="battle"><span>⚔</span><small>战斗</small></button>
        <button class="m-nav-btn" type="button" data-mpane="bag"><span>❖</span><small>行囊</small><span class="m-nav-count mono" data-ref="mobile-bag-badge"></span></button>
        <button class="m-nav-btn" type="button" data-mpane="skills"><span>✦</span><small>功法</small><span class="m-nav-dot" data-ref="mobile-skills-dot" aria-hidden="true"></span></button>
        <button class="m-nav-btn" type="button" data-mpane="cultivate"><span>☯</span><small>灵根</small><span class="m-nav-dot" data-ref="mobile-cultivate-dot" aria-hidden="true"></span></button>
        <button class="m-nav-btn" type="button" data-mpane="refine"><span>⚒</span><small>淬炼</small><span class="m-nav-dot" data-ref="mobile-refine-dot" aria-hidden="true"></span></button>
      </nav>
      <div class="modal-host" data-ref="modal-host"></div>
      <div class="popover-host" data-ref="popover-host"></div>
      <div class="mythic-loot-toast-stack" data-ref="mythic-toast-stack" aria-live="polite"></div>
    `;

    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    this.shellEl = q('[data-ref="game-shell"]');
    this.mobileNavEl = q('[data-ref="mobile-nav"]');
    this.miniFloorBtn = q<HTMLButtonElement>('[data-ref="mini-floor-btn"]');
    this.miniHpFillEl = q('[data-ref="mini-hp-fill"]');
    this.miniQiFillEl = q('[data-ref="mini-qi-fill"]');
    this.miniBreakBtn = q<HTMLButtonElement>('[data-ref="mini-break-btn"]');
    this.headerRealmEl = q('[data-ref="header-realm"]');
    this.headerStonesEl = q('[data-ref="header-stones"]');
    this.headerHerbsEl = q('[data-ref="header-herbs"]');
    this.headerPowerEl = q('[data-ref="header-power"]');
    this.talentBtnEl = q<HTMLButtonElement>('[data-ref="talent-btn"]');
    this.talentPtsDotEl = q('[data-ref="talent-pts-dot"]');
    this.talentAscTagEl = q('[data-ref="talent-asc-tag"]');
    this.towerBtnEl = q<HTMLButtonElement>('[data-ref="tower-btn"]');
    this.towerProgTagEl = q('[data-ref="tower-prog-tag"]');
    this.towerReadyDotEl = q('[data-ref="tower-ready-dot"]');
    this.achDotEl = q('[data-ref="ach-dot"]');
    this.caveBtnEl = q<HTMLButtonElement>('[data-ref="cave-btn"]');
    this.caveReadyDotEl = q('[data-ref="cave-ready-dot"]');
    this.encounterBtnEl = q<HTMLButtonElement>('[data-ref="encounter-btn"]');
    this.encSlipBadgeEl = q('[data-ref="enc-slip-badge"]');
    this.soundBtnEl = q('[data-action="toggle-sound"]');

    this.sideBagBadgeEl = q('[data-ref="side-bag-badge"]');
    this.sideSkillsDotEl = q('[data-ref="side-skills-dot"]');
    this.sideCultivateDotEl = q('[data-ref="side-cultivate-dot"]');
    this.sideRefineDotEl = q('[data-ref="side-refine-dot"]');
    this.mobileBagBadgeEl = q('[data-ref="mobile-bag-badge"]');
    this.mobileSkillsDotEl = q('[data-ref="mobile-skills-dot"]');
    this.mobileCultivateDotEl = q('[data-ref="mobile-cultivate-dot"]');
    this.mobileRefineDotEl = q('[data-ref="mobile-refine-dot"]');

    this.realmTitleEl = q('[data-ref="realm-title"]');
    this.realmEcoPillEl = q('[data-ref="realm-eco-pill"]');
    this.floorTextEl = q('[data-ref="floor-text"]');
    this.waveBadgeEl = q<HTMLButtonElement>('[data-ref="wave-badge"]');
    this.floorPrevBtn = q('[data-action="floor-prev"]');
    this.floorNextBtn = q('[data-action="floor-next"]');
    this.stageControlsEl = q('[data-ref="stage-controls"]');
    this.autoAdvBtn = q('[data-action="toggle-auto"]');
    this.bossRushBtnEl = q('[data-action="boss-rush"]');
    this.bossChallengeBtn = q('[data-action="challenge-boss"]');
    this.stageStatusStripEl = q('[data-ref="stage-status-strip"]');
    this.guideStripEl = q('[data-ref="guide-strip"]');

    this.playerHpTextEl = q('[data-ref="player-hp-text"]');
    this.playerHpGhostEl = q('[data-ref="player-hp-ghost"]');
    this.playerHpFillEl = q('[data-ref="player-hp-fill"]');
    this.playerShieldFillEl = q('[data-ref="player-shield-fill"]');
    this.qiTrackEl = q('[data-ref="qi-track"]');
    this.qiTextEl = q('[data-ref="qi-text"]');
    this.qiFillEl = q('[data-ref="qi-fill"]');
    this.breakthroughBtn = q<HTMLButtonElement>('[data-ref="breakthrough-btn"]');
    this.autoBreakBtn = q('[data-action="toggle-auto-break"]');

    this.enemyNameEl = q('[data-ref="enemy-name"]');
    this.enemySubEl = q('[data-ref="enemy-sub"]');
    this.bossTraitsRowEl = q('[data-ref="boss-traits-row"]');
    this.enemyHpTextEl = q('[data-ref="enemy-hp-text"]');
    this.enemyHpGhostEl = q('[data-ref="enemy-hp-ghost"]');
    this.enemyHpFillEl = q('[data-ref="enemy-hp-fill"]');
    this.enemyShieldFillEl = q('[data-ref="enemy-shield-fill"]');
    this.dpsTextEl = q('[data-ref="dps-text"]');

    this.canvasWrapEl = this.root.querySelector<HTMLElement>('.canvas-wrap');
    this.bountyStripEl = q('[data-role="bounty-strip"]');
    this.mythicToastStackEl = q('[data-ref="mythic-toast-stack"]');
    this.skillBarEl = q('[data-ref="skill-bar"]');
    this.logPanelEl = q('[data-ref="log-panel"]');
    this.logTitleEl = q('[data-ref="log-title"]');
    this.logToggleBtn = q<HTMLButtonElement>('[data-ref="log-toggle-btn"]');
    this.meterToggleBtn = q<HTMLButtonElement>('[data-ref="meter-toggle-btn"]');
    this.logListEl = q('[data-ref="log-list"]');
    this.damageMeterEl = q('[data-ref="damage-meter-panel"]');
    this.quickBuildStripEl = q('[data-ref="quick-build-strip"]');
    this.sideTabsEl = q('[data-ref="side-tabs"]');
    this.sideBodyEl = q('[data-ref="side-body"]');
    this.modalHostEl = q('[data-ref="modal-host"]');
    this.popoverHostEl = q('[data-ref="popover-host"]');

    const canvas = q<HTMLCanvasElement>('#battle-canvas');
    this.battleCanvas = new BattleCanvas(canvas, this.engine);
    this.battleCanvas.start();
  }

  private playUiSfx(kind: 'click' | 'tab' | 'upgrade' | 'forge' | 'salvage'): void {
    const fnMap = {
      click: 'playUiClick',
      tab: 'playUiTab',
      upgrade: 'playUiUpgrade',
      forge: 'playUiForge',
      salvage: 'playUiSalvage',
    } as const;
    const sound = this.engine.sound as unknown as Partial<
      Record<(typeof fnMap)[keyof typeof fnMap], () => void>
    >;
    sound[fnMap[kind]]?.();
  }

  private setTextIfChanged(el: HTMLElement, text: string): void {
    if (el.textContent !== text) {
      el.textContent = text;
    }
  }

  private setBarScaleX(el: HTMLElement, ratio: number): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    const quantized = Math.round(clamped * 400) / 400;
    if (this.barRatioCache.get(el) === quantized) return;
    this.barRatioCache.set(el, quantized);
    el.style.transform = `scaleX(${quantized})`;
  }

  private updateGhostBar(el: HTMLElement, nextRatio: number, snap: boolean): void {
    const clamped = Math.max(0, Math.min(1, nextRatio));
    const quantized = Math.round(clamped * 400) / 400;
    if (snap) {
      const prevRaf = this.ghostBarRafIds.get(el);
      if (prevRaf !== undefined) {
        window.cancelAnimationFrame(prevRaf);
      }
      el.classList.add('no-trans');
      if (this.barRatioCache.get(el) !== quantized) {
        this.barRatioCache.set(el, quantized);
        el.style.transform = `scaleX(${quantized})`;
      }
      const rafId = window.requestAnimationFrame(() => {
        this.ghostBarRafIds.delete(el);
        el.classList.remove('no-trans');
      });
      this.ghostBarRafIds.set(el, rafId);
      return;
    }
    if (this.barRatioCache.get(el) !== quantized) {
      this.barRatioCache.set(el, quantized);
      el.style.transform = `scaleX(${quantized})`;
    }
  }

  private bindStaticEvents(): void {
    this.root.querySelector('[data-action="toggle-sound"]')?.addEventListener('click', () => {
      this.engine.toggleSound();
      if (this.engine.save.soundEnabled) this.playUiSfx('click');
    });
    this.root.querySelector('[data-action="open-tower"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.closeAllModals();
      this.towerModalOpen = true;
      this.renderModals();
    });
    this.root.querySelector('[data-action="open-bestiary"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.closeAllModals();
      this.bestiaryModalOpen = true;
      this.renderModals();
    });
    this.root.querySelector('[data-action="open-talent"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.closeAllModals();
      this.talentModalOpen = true;
      this.renderModals();
    });
    this.root.querySelector('[data-action="open-achievement"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.closeAllModals();
      this.achievementModalOpen = true;
      this.lastModalSig = '';
      this.renderModals();
      if (this.engine.getUnseenAchievementCount() > 0) {
        this.engine.markAchievementsSeen();
      }
    });
    this.root.querySelector('[data-action="open-cave"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.openCaveModal();
    });
    this.root.querySelector('[data-action="open-encounter"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.closeAllModals();
      this.encounterModalOpen = true;
      this.lastModalSig = '';
      this.renderModals();
    });
    this.stageStatusStripEl.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-status-act]');
      if (!target) return;
      const act = target.dataset.statusAct;
      if (act === 'open-vow') {
        this.playUiSfx('click');
        this.openCaveModal('vow');
      } else if (act === 'open-cave-elixir') {
        this.playUiSfx('click');
        this.openCaveModal('cave');
      }
    });
    this.guideStripEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-action="dismiss-guide"]');
      if (!btn) return;
      this.playUiSfx('click');
      this.engine.dismissGuide();
      this.lastGuideSig = '';
      this.syncGuideStrip(this.engine.canBreakthrough(), this.engine.getNavigationBadges().bagUpgrades);
    });
    this.meterToggleBtn.addEventListener('click', () => {
      this.playUiSfx('tab');
      this.meterOpen = !this.meterOpen;
      if (this.meterOpen && this.logExpanded) {
        this.logExpanded = false;
        this.logPanelEl.classList.remove('expanded');
      }
      this.syncMeterToggleState();
      this.renderLogs(true);
      if (this.meterOpen) {
        this.renderDamageMeter(true);
      }
    });
    this.logToggleBtn.addEventListener('click', () => {
      this.playUiSfx('click');
      this.logExpanded = !this.logExpanded;
      if (this.logExpanded && this.meterOpen) {
        this.meterOpen = false;
        this.syncMeterToggleState();
      }
      this.logPanelEl.classList.toggle('expanded', this.logExpanded);
      this.renderLogs(true);
    });
    this.damageMeterEl.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const modeBtn = target.closest<HTMLElement>('[data-dm-mode]');
      if (modeBtn) {
        const mode = modeBtn.dataset.dmMode as DamageMeterMode | undefined;
        if (mode === 'session' || mode === 'boss') {
          this.playUiSfx('click');
          this.engine.setDamageMeterMode(mode);
          this.renderDamageMeter(true);
        }
        return;
      }
      if (target.closest('[data-dm-reset]')) {
        this.playUiSfx('click');
        this.engine.resetDamageMeter();
        this.renderDamageMeter(true);
      }
    });
    this.quickBuildStripEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-quick-build]');
      if (!btn) return;
      const idx = Number(btn.dataset.quickBuild);
      if (Number.isInteger(idx) && idx >= 0 && idx <= 2) {
        this.applyBuildLoadoutWithFeedback(idx);
      }
    });
    this.root.querySelector('[data-action="open-save"]')?.addEventListener('click', () => {
      this.playUiSfx('click');
      this.closeAllModals();
      this.saveModalOpen = true;
      this.saveToast = '';
      this.redeemFeedback = null;
      this.renderModals();
    });
    this.root.querySelectorAll('[data-action="open-floor-jump"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.engine.runtime.activeChallenge !== null) return;
        this.playUiSfx('click');
        this.closeAllModals();
        this.floorJumpModalOpen = true;
        this.renderModals();
      });
    });
    this.root.querySelector('[data-action="boss-key"]')?.addEventListener('click', () => {
      this.onToggleBossKey();
    });
    this.floorPrevBtn.addEventListener('click', () => {
      this.playUiSfx('click');
      this.engine.changeFloor(-1);
    });
    this.floorNextBtn.addEventListener('click', () => {
      this.playUiSfx('click');
      this.engine.changeFloor(1);
    });
    this.autoAdvBtn.addEventListener('click', () => {
      this.playUiSfx('click');
      this.engine.toggleAutoAdvance();
    });
    this.bossRushBtnEl.addEventListener('click', () => {
      this.playUiSfx('click');
      this.engine.toggleBossRush();
    });
    this.waveBadgeEl.addEventListener('click', () => {
      const ch = this.engine.runtime.activeChallenge;
      const isTransition = (this.engine.runtime.floorTransitionTimer ?? 0) > 0;
      if (
        ch !== null ||
        this.engine.save.bossRush ||
        this.engine.save.wave >= 5 ||
        isTransition ||
        this.engine.runtime.recoveringTimer > 0
      ) {
        return;
      }
      this.playUiSfx('click');
      this.engine.challengeFloorBossNow();
    });
    this.bossChallengeBtn.addEventListener('click', () => {
      this.playUiSfx('click');
      if (this.engine.runtime.activeChallenge !== null || this.engine.runtime.activeTowerStage !== null) {
        this.engine.exitChallenge();
      } else {
        this.engine.challengeFloorBossNow();
      }
    });
    this.breakthroughBtn.addEventListener('click', () => this.engine.breakthrough());
    this.miniBreakBtn.addEventListener('click', () => this.engine.breakthrough());
    this.autoBreakBtn.addEventListener('click', () => {
      this.playUiSfx('click');
      this.engine.toggleAutoBreakthrough();
    });

    this.sideTabsEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as SideTab;
        this.switchSideTab(tab);
      });
    });

    this.mobileNavEl.querySelectorAll<HTMLButtonElement>('[data-mpane]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pane = btn.dataset.mpane as MobilePane;
        const prevPane = this.mobilePane;
        this.mobilePane = pane;
        this.shellEl.dataset.mobilePane = pane;
        this.mobileNavEl.querySelectorAll('[data-mpane]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        if (pane !== 'battle') {
          if (prevPane === 'battle' && this.activeTab === pane) {
            this.playUiSfx('tab');
          }
          this.switchSideTab(pane);
        } else {
          if (prevPane !== 'battle') this.playUiSfx('tab');
          this.closeAllPopovers();
        }
        this.updateBattleCanvasPause();
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      });
    });

    this.bountyStripEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-claim-bounty]');
      if (!btn) return;
      const idx = Number(btn.dataset.claimBounty);
      if (!Number.isInteger(idx) || idx < 0) return;
      this.playUiSfx('click');
      this.engine.claimBounty(idx);
      this.renderBountyStrip(true);
    });

    document.addEventListener('pointerdown', this.handleDocumentPointerDown);
    window.addEventListener('resize', this.handleWindowResize);
    window.addEventListener('orientationchange', this.handleOrientationChange);

    this.popoverHostEl.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-pop-act]');
      if (!target) return;
      const act = target.dataset.popAct;
      const val = target.dataset.val ?? '';
      this.inSideClickAction = true;
      try {
        if (act === 'toggle-enabled') {
          this.playUiSfx('click');
          this.engine.updateAutoSalvageConfig({ enabled: !this.engine.save.autoSalvage.enabled });
          this.renderSalvagePopover();
        } else if (act === 'set-rarity') {
          this.playUiSfx('click');
          const raw = Number(val);
          if (raw < 0) {
            this.engine.updateAutoSalvageConfig({ maxRarity: -1 });
          } else {
            const r = Math.max(0, Math.min(11, raw)) as RarityId;
            // 再次点击当前已选品质时可取消品质过滤，仅保留战力清除规则
            const cur = this.engine.save.autoSalvage;
            if (cur.enabled && cur.maxRarity === r && cur.salvageLowerPower) {
              this.engine.updateAutoSalvageConfig({ maxRarity: -1 });
            } else {
              this.engine.updateAutoSalvageConfig({ enabled: true, maxRarity: r });
            }
          }
          this.renderSalvagePopover();
        } else if (act === 'toggle-salvage-lower') {
          this.playUiSfx('click');
          const nextVal = !this.engine.save.autoSalvage.salvageLowerPower;
          this.engine.updateAutoSalvageConfig({
            enabled: nextVal ? true : this.engine.save.autoSalvage.enabled,
            salvageLowerPower: nextVal,
          });
          this.renderSalvagePopover();
        } else if (act === 'toggle-keep-sets') {
          this.playUiSfx('click');
          this.engine.updateAutoSalvageConfig({ keepSets: !this.engine.save.autoSalvage.keepSets });
          this.renderSalvagePopover();
        } else if (act === 'toggle-salvage-replaced') {
          this.playUiSfx('click');
          this.engine.updateAutoSalvageConfig({
            salvageReplacedOnEquip: this.engine.save.autoSalvage.salvageReplacedOnEquip === false,
          });
          this.renderSalvagePopover();
        } else if (act === 'apply-bag') {
          this.playUiSfx('salvage');
          this.engine.applyAutoSalvageToBag();
          this.renderSalvagePopover();
        } else if (act === 'pick-wish-set') {
          this.playUiSfx('click');
          const nextSet = val && val in GEAR_SETS ? (val as GearSetId) : null;
          this.engine.setForgeWishSet(nextSet);
          this.closeWishPopover();
        } else if (act === 'close') {
          this.playUiSfx('click');
          this.closeAllPopovers();
        }
      } finally {
        this.inSideClickAction = false;
      }
    });

    this.sideBodyEl.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      if ((ev.target as HTMLElement).closest('[data-act]')) {
        if (this.sideReleaseTimerId !== null) {
          window.clearTimeout(this.sideReleaseTimerId);
          this.sideReleaseTimerId = null;
        }
        this.sidePointerDown = true;
      }
    });
    this.sideBodyEl.addEventListener('contextmenu', this.handleSidePointerRelease);
    window.addEventListener('pointerup', this.handleSidePointerRelease);
    window.addEventListener('pointercancel', this.handleSidePointerRelease);
    window.addEventListener('blur', this.handleSidePointerRelease);

    this.sideBodyEl.addEventListener('click', (ev) => {
      if (this.sideReleaseTimerId !== null) {
        window.clearTimeout(this.sideReleaseTimerId);
        this.sideReleaseTimerId = null;
      }
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!target || (target as HTMLButtonElement).disabled) {
        this.sidePointerDown = false;
        if (this.sideRenderDeferred) {
          this.sideRenderDeferred = false;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          if (this.activeTab === 'bag') {
            this.scheduleBagFitCheck();
          }
        }
        return;
      }
      this.sidePointerDown = false;
      this.sideRenderDeferred = false;
      this.inSideClickAction = true;
      const act = target.dataset.act;
      const id = target.dataset.id ?? '';
      try {
        if (act === 'equip') {
          this.playUiSfx('upgrade');
          this.engine.equipItem(id);
        } else if (act === 'unequip') {
          this.playUiSfx('click');
          if (this.inspectedEquipSlot === id) this.inspectedEquipSlot = null;
          this.engine.unequipSlot(id as keyof GameEngine['save']['equipped']);
        } else if (act === 'inspect-equip-slot') {
          this.playUiSfx('click');
          const slot = id as EquipSlot;
          if (!this.engine.save.equipped[slot]) {
            this.inspectedEquipSlot = null;
          } else {
            this.inspectedEquipSlot = this.inspectedEquipSlot === slot ? null : slot;
          }
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
        } else if (act === 'close-equip-detail') {
          this.playUiSfx('click');
          this.inspectedEquipSlot = null;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
        } else if (act === 'reforge-affix') {
          const [slotRaw, idxRaw] = id.split(':');
          const idx = Number(idxRaw);
          if (
            slotRaw &&
            SLOT_ORDER.includes(slotRaw as EquipSlot) &&
            Number.isInteger(idx) &&
            idx >= 0
          ) {
            const res = this.engine.reforgeEquippedAffix(slotRaw as EquipSlot, idx) as {
              ok: boolean;
              tier?: AffixQualityTier;
            };
            if (res.ok && res.tier?.id === 'ji') {
              this.lastJustRolledJi = {
                slot: slotRaw as EquipSlot,
                idx,
                until: Date.now() + 700,
              };
              if (this.jiFlashTimerId !== null) {
                window.clearTimeout(this.jiFlashTimerId);
              }
              this.jiFlashTimerId = window.setTimeout(() => {
                this.jiFlashTimerId = null;
                this.lastJustRolledJi = null;
                this.sideBodyEl
                  .querySelectorAll('.equip-affix-chip.just-rolled-ji')
                  .forEach((el) => el.classList.remove('just-rolled-ji'));
              }, 680);
            } else {
              this.lastJustRolledJi = null;
            }
            this.renderSidePanel();
            this.lastPanelSig = this.computePanelSignature(true);
            this.scheduleBagFitCheck();
          }
        } else if (act === 'toggle-sets-expand') {
          this.playUiSfx('click');
          this.setsExpanded = !this.setsExpanded;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
        } else if (act === 'lock') {
          this.playUiSfx('click');
          this.engine.toggleItemLock(id);
        } else if (act === 'lock-all') {
          this.playUiSfx('click');
          this.engine.lockAllBagItems();
        } else if (act === 'unlock-all') {
          this.playUiSfx('click');
          this.engine.unlockAllBagItems();
        } else if (act === 'expand-bag') {
          this.playUiSfx('upgrade');
          this.engine.expandBag();
        } else if (act === 'salvage') {
          this.playUiSfx('salvage');
          this.engine.salvageItem(id);
        } else if (act === 'equip-best') {
          this.playUiSfx('upgrade');
          this.engine.equipBestAll();
        } else if (act === 'set-loadout-preset') {
          if (isValidLoadoutPreset(id) && (this.engine.save.loadoutPreset ?? 'balanced') !== id) {
            this.playUiSfx('click');
            this.engine.setLoadoutPreset(id);
          }
        } else if (act === 'salvage-weaker') {
          this.playUiSfx('salvage');
          this.engine.salvageWeakerAll();
        } else if (act === 'salvage-all-unlocked') {
          this.playUiSfx('click');
          void this.confirmSalvageAllUnlocked();
        } else if (act === 'forge') {
          this.playUiSfx('forge');
          this.engine.forgeEquipment(1);
        } else if (act === 'forge-ten') {
          this.playUiSfx('forge');
          this.engine.forgeEquipment(10);
        } else if (act === 'toggle-wish-popover') {
          this.playUiSfx('click');
          if (this.wishPopoverOpen) {
            this.closeWishPopover();
          } else {
            this.openWishPopover(target);
          }
        } else if (act === 'toggle-salvage-popover') {
          this.playUiSfx('click');
          if (this.salvagePopoverOpen) {
            this.closeSalvagePopover();
          } else {
            this.openSalvagePopover(target);
          }
        } else if (act === 'set-bulk-mode') {
          this.playUiSfx('click');
          this.bulkMode = id as BulkMode;
          this.cachedBulkAffordKey = '';
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature(true);
        } else if (act === 'set-skill-sub') {
          if (this.skillSubTab !== (id as SkillSubTab)) this.playUiSfx('tab');
          this.skillSubTab = id as SkillSubTab;
          this.cachedBulkAffordKey = '';
          if (this.skillSubTab !== 'active') {
            this.editingBuildSlot = null;
          }
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature(true);
        } else if (act === 'save-build-slot') {
          const idx = Number(id);
          if (Number.isInteger(idx) && idx >= 0 && idx <= 2) {
            this.editingBuildSlot = null;
            this.engine.saveBuildLoadout(idx);
            this.renderQuickBuildStrip(true);
          }
        } else if (act === 'apply-build-slot') {
          const idx = Number(id);
          if (Number.isInteger(idx) && idx >= 0 && idx <= 2) {
            this.applyBuildLoadoutWithFeedback(idx);
          }
        } else if (act === 'rename-build-slot') {
          const idx = Number(id);
          if (Number.isInteger(idx) && idx >= 0 && idx <= 2 && this.engine.save.buildLoadouts?.[idx]) {
            this.playUiSfx('click');
            this.editingBuildSlot = idx;
            this.renderSidePanel();
            this.lastPanelSig = this.computePanelSignature();
            const input = this.sideBodyEl.querySelector<HTMLInputElement>(
              `[data-build-rename-input="${idx}"]`
            );
            if (input) {
              input.focus();
              input.select();
            }
          }
        } else if (act === 'confirm-rename-build') {
          const idx = Number(id);
          const input = this.sideBodyEl.querySelector<HTMLInputElement>(
            `[data-build-rename-input="${idx}"]`
          );
          this.commitBuildSlotRename(idx, input?.value ?? '');
        } else if (act === 'cancel-rename-build') {
          this.playUiSfx('click');
          this.editingBuildSlot = null;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
        } else if (act === 'clear-build-slot') {
          const idx = Number(id);
          if (Number.isInteger(idx) && idx >= 0 && idx <= 2) {
            this.playUiSfx('click');
            if (this.editingBuildSlot === idx) {
              this.editingBuildSlot = null;
            }
            this.engine.clearBuildLoadout(idx);
            this.renderQuickBuildStrip(true);
          }
        } else if (act === 'set-cult-sub') {
          if (this.cultivateSubTab !== (id as CultivateSubTab)) this.playUiSfx('tab');
          this.cultivateSubTab = id as CultivateSubTab;
          this.cachedBulkAffordKey = '';
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature(true);
        } else if (act === 'avg-equipped-skills') {
          this.playUiSfx('upgrade');
          this.engine.upgradeEquippedSkillsAverage();
        } else if (act === 'avg-passives') {
          this.playUiSfx('upgrade');
          this.engine.upgradePassivesAverage();
        } else if (act === 'avg-active-pets') {
          this.playUiSfx('upgrade');
          this.engine.upgradeActivePetsAverage();
        } else if (act === 'avg-all-pets') {
          this.playUiSfx('upgrade');
          this.engine.upgradeAllPetsAverage();
        } else if (act === 'avg-roots') {
          this.playUiSfx('upgrade');
          this.engine.upgradeRootsAverage();
        } else if (act === 'avg-pills') {
          this.playUiSfx('upgrade');
          this.engine.brewPillsAverage();
        } else if (act === 'avg-enhance') {
          this.playUiSfx('upgrade');
          this.engine.enhanceSlotsAverage();
        } else if (act === 'upgrade-skill') {
          this.playUiSfx('upgrade');
          this.engine.upgradeSkill(id as SkillId, this.bulkMode);
        } else if (act === 'toggle-skill-equip') {
          this.playUiSfx('click');
          this.engine.toggleEquipSkill(id as ActiveSkillId);
        } else if (act === 'move-skill-prev') {
          this.playUiSfx('click');
          this.engine.moveEquippedSkill(id as ActiveSkillId, -1);
        } else if (act === 'move-skill-next') {
          this.playUiSfx('click');
          this.engine.moveEquippedSkill(id as ActiveSkillId, 1);
        } else if (act === 'set-dao-heart') {
          if (isValidDaoHeart(id) && (this.engine.save.daoHeart ?? 'none') !== id) {
            this.playUiSfx('upgrade');
            this.engine.setDaoHeart(id);
          }
        } else if (act === 'enhance-slot') {
          this.playUiSfx('upgrade');
          this.engine.enhanceSlot(id as keyof GameEngine['save']['slotEnhance'], this.bulkMode);
        } else if (act === 'upgrade-root') {
          this.playUiSfx('upgrade');
          this.engine.upgradeRoot(id as ElementRootId, this.bulkMode);
        } else if (act === 'set-main-root') {
          this.playUiSfx('click');
          this.engine.setMainRoot(id as ElementRootId);
        } else if (act === 'pet-upgrade') {
          this.playUiSfx('upgrade');
          this.engine.upgradeOrUnlockPet(id as PetId, this.bulkMode);
        } else if (act === 'pet-activate') {
          this.playUiSfx('click');
          this.engine.setActivePet(id as PetId);
        } else if (act === 'brew-pill') {
          this.playUiSfx('upgrade');
          this.engine.brewPill(id as PillId, this.bulkMode);
        } else if (act === 'bag-prev') {
          this.playUiSfx('click');
          this.bagPage = Math.max(0, this.bagPage - 1);
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
        } else if (act === 'bag-next') {
          this.playUiSfx('click');
          this.bagPage += 1;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
        }
      } finally {
        this.inSideClickAction = false;
      }
    });

    this.sideBodyEl.addEventListener('keydown', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!target || !(target instanceof HTMLInputElement)) return;
      if (!target.hasAttribute('data-build-rename-input')) return;
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        const idx = Number(target.dataset.buildRenameInput);
        this.commitBuildSlotRename(idx, target.value);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.playUiSfx('click');
        this.editingBuildSlot = null;
        this.renderSidePanel();
        this.lastPanelSig = this.computePanelSignature();
      }
    });

    this.skillBarEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-skill-cast]');
      if (!btn) return;
      this.playUiSfx('click');
      this.engine.castSkillManual(btn.dataset.skillCast as ActiveSkillId);
    });
  }

  private switchSideTab(tab: SideTab, playSfx = true): void {
    const tabChanged = this.activeTab !== tab;
    if (tabChanged && playSfx) this.playUiSfx('tab');
    this.activeTab = tab;
    this.cachedBulkAffordKey = '';
    if (this.mobilePane !== 'battle') {
      this.mobilePane = tab;
      this.shellEl.dataset.mobilePane = tab;
      this.mobileNavEl.querySelectorAll<HTMLElement>('[data-mpane]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mpane === tab);
      });
    }
    if (this.activeTab !== 'bag') {
      this.closeAllPopovers();
      this.inspectedEquipSlot = null;
    }
    if (this.activeTab !== 'skills') {
      this.editingBuildSlot = null;
    }
    this.sideTabsEl.querySelectorAll('[data-tab]').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.tab === tab);
    });
    this.renderSidePanel();
    this.lastPanelSig = this.computePanelSignature(true);
    if (this.activeTab === 'bag') {
      this.scheduleBagFitCheck();
    }
  }

  private isPortraitPhone(): boolean {
    return window.innerWidth <= 640 && window.innerHeight > 540;
  }

  private isLandscapeHandheld(): boolean {
    return window.innerWidth >= 560 && window.innerHeight <= 540;
  }

  private isDualPaneLayout(): boolean {
    return window.innerWidth > 960 || this.isLandscapeHandheld();
  }

  private getViewportLayoutMode(): 'portrait' | 'landscape' | 'tablet' | 'desktop' {
    if (this.isPortraitPhone()) return 'portrait';
    if (this.isLandscapeHandheld()) return 'landscape';
    if (window.innerWidth <= 960) return 'tablet';
    return 'desktop';
  }

  private scheduleBagFitCheck(): void {
    if (this.adjustRafId !== null) {
      window.cancelAnimationFrame(this.adjustRafId);
    }
    this.adjustRafId = window.requestAnimationFrame(() => {
      this.adjustRafId = null;
      if (this.sidePointerDown) {
        this.sideRenderDeferred = true;
        return;
      }
      if (this.activeTab !== 'bag') return;
      if (this.isLandscapeHandheld()) {
        if (this.bagPageSize !== 6) {
          this.bagPageSize = 6;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
        }
        return;
      }
      if (!(this.isDualPaneLayout() && window.innerHeight > 540)) {
        if (this.bagPageSize !== 6) {
          this.bagPageSize = 6;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
        }
        return;
      }
      const listEl = this.sideBodyEl.querySelector<HTMLElement>('.bag-list');
      if (!listEl) return;
      const availH = listEl.clientHeight;
      if (availH < 100) return;

      // 仅当容器高度明显变化或翻页时重置自适应轮次，彻底杜绝变高卡片导致的 60fps 增减震荡死循环
      if (Math.abs(availH - this.bagFitLastAvailH) > 4 || this.bagPage !== this.bagFitLastPage) {
        this.bagFitLastAvailH = availH;
        this.bagFitLastPage = this.bagPage;
        this.bagFitShrankForState = false;
        this.bagFitPassCount = 0;
      }
      if (this.bagFitPassCount >= 4) return;

      const cards = listEl.querySelectorAll<HTMLElement>('.item-card');
      const gap = 6;
      if (cards.length > 0) {
        if (listEl.scrollHeight > availH + 2 && this.bagPageSize > 2) {
          this.bagFitShrankForState = true;
          this.bagFitPassCount += 1;
          this.bagPageSize -= 1;
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
          return;
        }
        if (this.bagFitShrankForState) return;
        let totalCardH = 0;
        cards.forEach((c) => {
          totalCardH += c.offsetHeight;
        });
        const usedH = totalCardH + (cards.length - 1) * gap;
        const avgUnit = totalCardH / cards.length + gap;
        const maxFit = Math.max(2, Math.min(24, Math.floor((availH + gap) / Math.max(52, avgUnit))));
        const remainingH = availH - usedH;
        if (maxFit > this.bagPageSize && remainingH >= avgUnit + 14) {
          this.bagFitPassCount += 1;
          this.bagPageSize = Math.min(this.bagPageSize + 1, maxFit);
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
          this.scheduleBagFitCheck();
        }
      } else {
        const est = Math.max(3, Math.min(24, Math.floor((availH + gap) / 62)));
        if (est !== this.bagPageSize) {
          this.bagPageSize = est;
        }
      }
    });
  }

  syncAll(force = false): void {
    const { save, runtime, stats } = this.engine;

    this.setTextIfChanged(this.headerRealmEl, getRealmDisplay(save.playerLevel));
    this.setTextIfChanged(this.headerPowerEl, formatNum(stats.combatPower));
    this.setTextIfChanged(this.headerStonesEl, formatNum(save.stones));
    this.setTextIfChanged(this.headerHerbsEl, formatNum(save.herbs));

    const isFever = (runtime.feverTimer ?? 0) > 0;
    if (isFever !== this.lastIsFever) {
      this.lastIsFever = isFever;
      this.canvasWrapEl?.classList.toggle('is-fever', isFever);
    }

    const badges = this.engine.getNavigationBadges();
    const availPts = getAvailableTalentPoints(save);
    const nextTalentPts = availPts > 0 ? `+${availPts}` : '';
    this.setTextIfChanged(this.talentPtsDotEl, nextTalentPts);
    this.talentPtsDotEl.classList.toggle('has-pts', availPts > 0);
    const showAsc = badges.ascensionReady && badges.ascensionPoints > 0;
    const nextAscTxt = showAsc ? `可飞 +${formatNum(badges.ascensionPoints)}` : '';
    this.setTextIfChanged(this.talentAscTagEl, nextAscTxt);
    this.talentAscTagEl.classList.toggle('visible', showAsc);
    this.talentAscTagEl.classList.toggle('is-record', showAsc && badges.ascensionIsRecord);
    this.talentBtnEl.classList.toggle('asc-record-glow', showAsc && badges.ascensionIsRecord);
    const nextTalentTip = showAsc
      ? `道果星图 · 兵解飞升\n当前可飞升获得 +${formatNum(badges.ascensionPoints)} 道果${badges.ascensionIsRecord ? '（含破纪录首通奖）' : ''}\n可用未分配星点：${availPts} 点`
      : `道果星图\n当前可用星点：${availPts} 点\n点击查看星图脉络与飞升进度`;
    if (nextTalentTip !== this.lastTalentTip) {
      this.lastTalentTip = nextTalentTip;
      setElementTooltip(this.talentBtnEl, nextTalentTip);
    }

    this.towerBtnEl.classList.toggle('trial-ready', badges.trialsReady);
    this.towerReadyDotEl.classList.toggle('on', badges.trialsReady);

    const unseenAchRaw = this.engine.getUnseenAchievementCount();
    const achMounted = Boolean(this.modalHostEl.querySelector('[data-ach-shell]'));
    if (this.achievementModalOpen && achMounted && unseenAchRaw > 0) {
      this.engine.markAchievementsSeen();
    }
    const unseenAch = this.achievementModalOpen ? 0 : unseenAchRaw;
    const nextAchTxt = unseenAch > 0 ? `+${unseenAch}` : '';
    this.setTextIfChanged(this.achDotEl, nextAchTxt);
    this.achDotEl.classList.toggle('has-pts', unseenAch > 0);
    this.syncCaveAndEncounterButtons(badges);
    this.syncStageStatusStrip();
    this.syncNavigationBadges(badges);
    const towerCleared = save.towerCleared ?? 0;
    const herbCleared = save.herbCleared ?? 0;
    const swordCleared = save.swordCleared ?? 0;
    const huntCleared = save.huntCleared ?? 0;
    const totalTrialsCleared =
      Math.min(TOWER_STAGES.length, towerCleared) +
      Math.min(HERB_TRIALS.length, herbCleared) +
      Math.min(SWORD_TRIALS.length, swordCleared) +
      Math.min(HUNT_TRIALS.length, huntCleared);
    const totalTrialsFixed =
      TOWER_STAGES.length + HERB_TRIALS.length + SWORD_TRIALS.length + HUNT_TRIALS.length;
    const endlessTrialsCleared =
      Math.max(0, towerCleared - TOWER_STAGES.length) +
      Math.max(0, herbCleared - HERB_TRIALS.length) +
      Math.max(0, swordCleared - SWORD_TRIALS.length) +
      Math.max(0, huntCleared - HUNT_TRIALS.length);
    this.setTextIfChanged(
      this.towerProgTagEl,
      endlessTrialsCleared > 0
        ? `${totalTrialsCleared}/${totalTrialsFixed}+${endlessTrialsCleared}`
        : `${totalTrialsCleared}/${totalTrialsFixed}`
    );
    if (this.talentModalOpen && this.talentModal) {
      this.talentModal.syncHeaderMeta();
    }
    if (this.salvagePopoverOpen) {
      const sal = save.autoSalvage;
      const popSig = `${save.bag.length}:${save.bag[0]?.id ?? ''}:${sal.enabled}:${sal.maxRarity}:${sal.salvageLowerPower}:${sal.keepSets}`;
      if (popSig !== this.lastPopoverBagSig) {
        this.lastPopoverBagSig = popSig;
        this.syncSalvagePopoverCount();
      }
    }
    this.setTextIfChanged(this.soundBtnEl, save.soundEnabled ? '音效开' : '已静音');
    this.soundBtnEl.classList.toggle('active', save.soundEnabled);

    const alive = getAliveEnemies(runtime.enemies);
    const primary = getPrimaryEnemy(runtime.enemies) ?? runtime.enemies[0];
    const hasBoss = alive.some((e) => e.isBoss);
    const ch = runtime.activeChallenge;

    if (ch !== null) {
      const roundIdx = (ch.repeatCount ?? 0) + 1;
      const isRespawning = (ch.respawnTimer ?? 0) > 0;
      if (ch.mode === 'tower') {
        const tCfg = getTowerStageConfig(ch.stage);
        this.setTextIfChanged(this.realmTitleEl, tCfg.title);
        this.setTextIfChanged(
          this.floorTextEl,
          ch.autoNext ? `连推第${ch.stage}重` : ch.autoRepeat ? `连刷#${roundIdx}` : '至尊试炼'
        );
        this.setTextIfChanged(
          this.waveBadgeEl,
          isRespawning
            ? ch.autoNext
              ? `下一重 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
              : `Boss复活 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
            : `镇妖 · ${Math.ceil(runtime.bossTimer)}s`
        );
      } else if (ch.mode === 'herb') {
        const hCfg = getHerbTrialConfig(ch.stage);
        this.setTextIfChanged(this.realmTitleEl, hCfg.title);
        if (isRespawning) {
          this.setTextIfChanged(
            this.floorTextEl,
            ch.autoNext
              ? `连推第${ch.stage}阶`
              : ch.autoRepeat
                ? `刷草第${roundIdx}轮`
                : `妖潮 ${ch.wave}/${ch.totalWaves}`
          );
          this.setTextIfChanged(
            this.waveBadgeEl,
            ch.autoNext
              ? `下一阶 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
              : `Boss复活 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
          );
        } else {
          this.setTextIfChanged(
            this.floorTextEl,
            ch.autoNext
              ? `连推#${ch.stage} · ${ch.wave}/${ch.totalWaves}`
              : ch.autoRepeat
                ? `刷草#${roundIdx} · ${ch.wave}/${ch.totalWaves}`
                : `妖潮 ${ch.wave}/${ch.totalWaves}`
          );
          this.setTextIfChanged(this.waveBadgeEl, `护丹 · ${Math.ceil(runtime.bossTimer)}s`);
        }
      } else if (ch.mode === 'sword') {
        const sCfg = getSwordTrialConfig(ch.stage);
        this.setTextIfChanged(this.realmTitleEl, sCfg.title);
        this.setTextIfChanged(
          this.floorTextEl,
          ch.autoNext ? `连推第${ch.stage}碑` : ch.autoRepeat ? `连刷#${roundIdx}` : '20s斩碑'
        );
        this.setTextIfChanged(
          this.waveBadgeEl,
          isRespawning
            ? ch.autoNext
              ? `下一碑 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
              : `剑碑重铸 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
            : `竞速 · ${Math.ceil(runtime.bossTimer)}s`
        );
      } else {
        const uCfg = getHuntTrialConfig(ch.stage);
        this.setTextIfChanged(this.realmTitleEl, uCfg.title);
        this.setTextIfChanged(
          this.floorTextEl,
          ch.autoNext ? `连推第${ch.stage}阶` : ch.autoRepeat ? `连刷#${roundIdx}` : '双王绝境'
        );
        this.setTextIfChanged(
          this.waveBadgeEl,
          isRespawning
            ? ch.autoNext
              ? `下一阶 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
              : `双王复活 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
            : `围猎 · ${Math.ceil(runtime.bossTimer)}s`
        );
      }
      this.waveBadgeEl.classList.toggle('is-boss', true);
      this.waveBadgeEl.classList.toggle('is-boss-rush', false);
      this.waveBadgeEl.classList.toggle('is-leap', false);
      this.waveBadgeEl.classList.toggle('clickable', false);
      this.waveBadgeEl.disabled = true;
      if (this.lastWaveTip !== '') {
        this.lastWaveTip = '';
        setElementTooltip(this.waveBadgeEl, '');
      }
      this.floorPrevBtn.disabled = true;
      this.floorNextBtn.disabled = true;
      this.stageControlsEl.classList.add('in-trial');
      this.bossChallengeBtn.classList.remove('hidden');
      this.bossChallengeBtn.disabled = false;
      this.setTextIfChanged(
        this.bossChallengeBtn,
        ch.autoNext ? '停止推关' : ch.autoRepeat ? '停止重刷' : '退出试炼'
      );
      if (this.lastRealmEcoSig !== 'trial') {
        this.lastRealmEcoSig = 'trial';
        this.realmEcoPillEl.classList.add('hidden');
        this.setTextIfChanged(this.realmEcoPillEl, '');
        setElementTooltip(this.realmEcoPillEl, '');
      }
    } else {
      const theme = getSecretRealmTheme(save.floor);
      const eco = getRealmEcology(save.floor);
      const elemMeta = ELEMENT_ROOTS[eco.element];
      const mainRoot = stats.mainRoot ?? save.mainRoot ?? 'metal';
      const isEcoCounter = doesElementCounter(mainRoot, eco.element);
      const nextEcoSig = `${eco.realmSlot}:${mainRoot}:${isEcoCounter ? 1 : 0}`;
      if (nextEcoSig !== this.lastRealmEcoSig) {
        this.lastRealmEcoSig = nextEcoSig;
        const setTags = eco.featuredSets.map((sid) => GEAR_SETS[sid].tag).join('/');
        const setNames = eco.featuredSets.map((sid) => GEAR_SETS[sid].name).join(' / ');
        const counterRoot = ELEMENT_ROOTS[getCounterRootFor(eco.element)];
        const favoredSchoolTxt = eco.favoredSchool
          ? `\n秘境加持派系：${SKILL_SCHOOL_META[eco.favoredSchool].name} (+12%)`
          : '';
        const counterLine = isEcoCounter
          ? `✓ 主脉「${ELEMENT_ROOTS[mainRoot].name}」克制本秘境（破灵障 +28% 伤害）`
          : `克制推荐：切换「${counterRoot.name}」为主脉可克制本秘境灵障`;
        this.setTextIfChanged(this.realmEcoPillEl, `${elemMeta.glyph}灵 · ${setTags}UP`);
        this.realmEcoPillEl.style.setProperty('--eco-col', elemMeta.color);
        this.realmEcoPillEl.style.color = elemMeta.color;
        this.realmEcoPillEl.style.borderColor = `${elemMeta.color}66`;
        this.realmEcoPillEl.classList.toggle('countered', isEcoCounter);
        this.realmEcoPillEl.classList.remove('hidden');
        setElementTooltip(
          this.realmEcoPillEl,
          `${eco.realmName} · ${elemMeta.glyph}灵秘境\n${eco.bonusLabel}\n定向套装 UP：${setNames}${favoredSchoolTxt}\n${counterLine}`
        );
      }
      const isTransition = (runtime.floorTransitionTimer ?? 0) > 0;
      const transMode = runtime.floorTransitionMode;
      const leapDelta = runtime.lastLeapDelta ?? 0;
      const isLeap = isTransition && transMode === 'leap' && leapDelta > 1;
      const bossRush = Boolean(save.bossRush);
      const fastClimbSig = `${save.floor}:${save.maxFloor}:${save.ascensionCount}:${stats.combatPower.mag}`;
      if (fastClimbSig !== this.lastFastClimbSig) {
        this.lastFastClimbSig = fastClimbSig;
        this.lastFastClimbActive = isAscensionFastClimbFloor(save, stats, save.floor);
      }
      const fastTag = this.lastFastClimbActive ? '疾行 · ' : '';
      const canClickToBoss =
        !bossRush && !isTransition && !hasBoss && save.wave < 5 && runtime.recoveringTimer <= 0;
      this.setTextIfChanged(this.realmTitleEl, theme.name);
      this.setTextIfChanged(this.floorTextEl, `第 ${save.floor} 层`);
      this.setTextIfChanged(
        this.waveBadgeEl,
        isTransition
          ? isLeap
            ? `跃层 +${leapDelta} · ${(runtime.floorTransitionTimer ?? 0).toFixed(1)}s`
            : transMode === 'repeat'
              ? bossRush
                ? `连刷妖王 · ${(runtime.floorTransitionTimer ?? 0).toFixed(1)}s`
                : `重整妖潮 · ${(runtime.floorTransitionTimer ?? 0).toFixed(1)}s`
              : transMode === 'wave'
                ? save.wave === 5
                  ? `${fastTag}妖王现身中`
                  : `${fastTag}波次 ${save.wave}/4`
                : bossRush
                  ? `${fastTag}直挑新层 · ${(runtime.floorTransitionTimer ?? 0).toFixed(1)}s`
                  : `${fastTag}踏入新层 · ${(runtime.floorTransitionTimer ?? 0).toFixed(1)}s`
          : bossRush
            ? hasBoss
              ? `直挑妖王 · ${Math.ceil(runtime.bossTimer)}s`
              : `直挑妖王 · ${alive.length}敌`
            : hasBoss
              ? `${fastTag}妖王 · ${Math.ceil(runtime.bossTimer)}s`
              : `${fastTag}波次 ${save.wave}/4`
      );
      this.waveBadgeEl.classList.toggle('is-leap', isLeap);
      this.waveBadgeEl.classList.toggle('is-boss-rush', !isLeap && bossRush);
      this.waveBadgeEl.classList.toggle(
        'is-boss',
        !isLeap && !bossRush && ((hasBoss && !isTransition) || (isTransition && transMode === 'wave' && save.wave === 5))
      );
      this.waveBadgeEl.classList.toggle('clickable', canClickToBoss);
      this.waveBadgeEl.disabled = !canClickToBoss;
      const nextWaveTip = canClickToBoss
        ? '点击立即跳过当前小怪波次，直接挑战本层妖王'
        : bossRush
          ? '直挑妖王已开启：跳过小怪波次直接迎战每层妖王'
          : '';
      if (nextWaveTip !== this.lastWaveTip) {
        this.lastWaveTip = nextWaveTip;
        setElementTooltip(this.waveBadgeEl, nextWaveTip);
      }
      this.floorPrevBtn.disabled = save.floor <= 1;
      this.floorNextBtn.disabled = save.floor >= save.maxFloor;
      this.stageControlsEl.classList.remove('in-trial');
      this.bossChallengeBtn.classList.add('hidden');
      this.bossChallengeBtn.disabled = true;
    }
    this.autoAdvBtn.classList.toggle('active', save.autoAdvance);
    this.setTextIfChanged(this.autoAdvBtn, save.autoAdvance ? '自动冲层' : '稳健挂机');
    this.autoAdvBtn.setAttribute('aria-pressed', String(save.autoAdvance));
    const nextAutoAdvTip = save.autoAdvance
      ? '已开启自动冲层：击败妖王后自动进入下一层（战力碾压时自动连跃多层）；点击切换为原地稳健挂机'
      : '当前已暂停自动冲层：击败妖王后留在本层循环挂机；点击开启自动冲层';
    if (nextAutoAdvTip !== this.lastAutoAdvTip) {
      this.lastAutoAdvTip = nextAutoAdvTip;
      setElementTooltip(this.autoAdvBtn, nextAutoAdvTip);
    }
    const bossRushOn = Boolean(save.bossRush);
    this.bossRushBtnEl.classList.toggle('active', bossRushOn);
    this.bossRushBtnEl.setAttribute('aria-pressed', String(bossRushOn));

    const hpRatio = Math.max(0, Math.min(1, decRatio(runtime.playerHp, stats.maxHp, 1)));
    const shieldRatio = Math.max(0, Math.min(1, decRatio(runtime.playerShield, stats.maxHp, 1)));
    this.setTextIfChanged(
      this.playerHpTextEl,
      runtime.playerShield.gt(0)
        ? `${formatNum(runtime.playerHp)} / ${formatNum(stats.maxHp)} (+${formatNum(runtime.playerShield)})`
        : `${formatNum(runtime.playerHp)} / ${formatNum(stats.maxHp)}`
    );
    this.setBarScaleX(this.playerHpFillEl, hpRatio);
    const snapPlayerGhost = this.lastPlayerHpRatio < 0 || hpRatio > this.lastPlayerHpRatio;
    this.updateGhostBar(this.playerHpGhostEl, hpRatio, snapPlayerGhost);
    this.lastPlayerHpRatio = hpRatio;
    this.setBarScaleX(this.playerShieldFillEl, shieldRatio);

    const qiReq = getQiRequired(save.playerLevel, save.tribulationStage);
    const atCap = isAtTribulationCap(save.playerLevel, save.tribulationStage);
    const canBreak = this.engine.canBreakthrough();
    this.syncGuideStrip(canBreak, badges.bagUpgrades);
    const breakCfg = getBreakthroughConfig(save.playerLevel, save.breakthroughFailStreak ?? 0);
    const ratePct = Math.round(breakCfg.successRate * 100);
    const qiRatio = Math.max(0, Math.min(1, decRatio(save.qi, qiReq, 1)));
    this.setTextIfChanged(this.qiTextEl, `${formatNum(save.qi)} / ${formatNum(qiReq)}`);
    this.setBarScaleX(this.qiFillEl, qiRatio);
    this.qiTrackEl.classList.toggle('is-full', canBreak);
    this.setBarScaleX(this.miniHpFillEl, hpRatio);
    this.setBarScaleX(this.miniQiFillEl, qiRatio);
    this.setTextIfChanged(
      this.miniFloorBtn,
      ch
        ? `${this.realmTitleEl.textContent} · ${this.floorTextEl.textContent}`
        : `第 ${save.floor} 层 · ${getSecretRealmTheme(save.floor).name} ▾`
    );
    this.miniFloorBtn.disabled = ch !== null;
    (this.floorTextEl as HTMLButtonElement).disabled = ch !== null;
    this.breakthroughBtn.disabled = !canBreak;
    this.breakthroughBtn.classList.toggle('ready', canBreak);
    this.miniBreakBtn.disabled = !canBreak;
    this.miniBreakBtn.classList.toggle('ready', canBreak);
    if (canBreak || atCap) {
      const mainText = canBreak ? (breakCfg.isMajor ? '大劫突破' : '突破') : '蓄劫';
      const nextHtml = `<span class="break-main">${mainText}</span><span class="break-sub">概率${ratePct}%</span>`;
      if (this.breakthroughBtn.innerHTML !== nextHtml) {
        this.breakthroughBtn.innerHTML = nextHtml;
      }
      const miniTxt = canBreak ? `${mainText} ${ratePct}%` : `蓄劫 ${ratePct}%`;
      this.setTextIfChanged(this.miniBreakBtn, miniTxt);
    } else {
      const text = `Lv.${save.playerLevel}`;
      this.setTextIfChanged(this.breakthroughBtn, text);
      this.setTextIfChanged(this.miniBreakBtn, text);
    }

    const autoUnlocked =
      save.playerLevel >= AUTO_BREAKTHROUGH_UNLOCK_LEVEL || (save.ascensionCount ?? 0) > 0;
    this.autoBreakBtn.classList.toggle('hidden', !autoUnlocked);
    this.autoBreakBtn.classList.toggle('active', save.autoBreakthrough);
    this.setTextIfChanged(this.autoBreakBtn, save.autoBreakthrough ? '自动:开' : '自动:关');

    if (primary) {
      const eHpRatio = Math.max(0, Math.min(1, decRatio(primary.hp, primary.maxHp, 1)));
      const rMeta = MONSTER_RARITIES[primary.monsterRarity];
      const tag =
        primary.monsterRarity === 'sovereign'
          ? '【镇妖至尊】'
          : primary.monsterRarity === 'ancient'
            ? '【古神】'
            : primary.isBoss
              ? '【妖王】'
              : primary.isMutant
                ? '【异变】'
                : primary.monsterRarity === 'elite'
                  ? '【精英】'
                  : '';
      this.setTextIfChanged(
        this.enemyNameEl,
        primary.isBoss ? `${tag}${primary.name}` : `${tag}${primary.name} Lv.${primary.level}`
      );
      const nextEnemyColor = primary.isMutant ? '#74fff0' : primary.isBoss ? rMeta.color : '';
      if (nextEnemyColor !== this.lastEnemyNameColor) {
        this.lastEnemyNameColor = nextEnemyColor;
        this.enemyNameEl.style.color = nextEnemyColor;
      }
      this.enemyNameEl.classList.toggle('is-boss', primary.isBoss);
      const statusTags: string[] = [];
      if (primary.freezeTimer > 0) statusTags.push('冰封');
      else if ((primary.shieldBrokenTimer ?? 0) > 0) statusTags.push('破盾易伤');
      else if (primary.debuffVulnTimer > 0) statusTags.push('易伤');
      if ((primary.mistActiveTimer ?? 0) > 0) statusTags.push('妖雾');
      else if (primary.frenzyActive) statusTags.push('狂暴');
      if (alive.length > 1) statusTags.push(`余 ${alive.length} 只`);
      this.setTextIfChanged(this.enemySubEl, statusTags.join(' · '));

      const hasEnemyShield = Boolean(
        primary.shield && primary.maxShield && primary.shield.gt(0) && primary.maxShield.gt(0)
      );
      const eShieldRatio = hasEnemyShield
        ? Math.max(0, Math.min(1, decRatio(primary.shield!, primary.maxShield!, 1)))
        : 0;
      this.setBarScaleX(this.enemyShieldFillEl, eShieldRatio);
      this.setTextIfChanged(
        this.enemyHpTextEl,
        hasEnemyShield
          ? `${formatNum(primary.hp)} / ${formatNum(primary.maxHp)} (盾 ${formatNum(primary.shield!)})`
          : `${formatNum(primary.hp)} / ${formatNum(primary.maxHp)}`
      );
      this.setBarScaleX(this.enemyHpFillEl, eHpRatio);

      const traits = primary.traits ?? [];
      const traitsSig =
        traits.length === 0
          ? 'none'
          : `${primary.id}:${traits.join(',')}:${primary.element ?? ''}:${stats.mainRoot}:${primary.frenzyActive ? 1 : 0}:${(primary.mistActiveTimer ?? 0) > 0 ? 1 : 0}:${(primary.shieldBrokenTimer ?? 0) > 0 ? 1 : 0}:${hasEnemyShield ? 1 : 0}`;
      if (traitsSig !== this.lastBossTraitsSig) {
        this.lastBossTraitsSig = traitsSig;
        if (traits.length === 0) {
          this.bossTraitsRowEl.classList.add('hidden');
          this.bossTraitsRowEl.innerHTML = '';
        } else {
          const pillsHtml = traits
            .map((tid) => {
              const meta = BOSS_TRAIT_META[tid];
              if (!meta) return '';
              if (tid === 'elem_ward' && primary.element) {
                const elemMeta = ELEMENT_ROOTS[primary.element];
                const counterId = getCounterRootFor(primary.element);
                const counterMeta = ELEMENT_ROOTS[counterId];
                const countered = doesElementCounter(stats.mainRoot, primary.element);
                const label = `${elemMeta.glyph}灵体(${counterMeta.glyph}克)`;
                const col = countered ? '#68f0cf' : elemMeta.color;
                const tip = this.escapeHtml(
                  `${meta.name} · ${elemMeta.glyph}灵护体\n${meta.desc}\n${
                    countered
                      ? `✓ 已克制：当前主脉「${ELEMENT_ROOTS[stats.mainRoot].name}」触发 +28% 增伤`
                      : `${meta.counterTip}（推荐切换「${counterMeta.name}」为主脉）`
                  }`
                );
                return `<span class="boss-trait-pill ${countered ? 'countered' : ''}" style="--trait-col:${col};color:${col};border-color:${col}66" data-tip="${tip}">${label}</span>`;
              }
              const isActive =
                (tid === 'frenzy' && Boolean(primary.frenzyActive)) ||
                (tid === 'mist_evade' && (primary.mistActiveTimer ?? 0) > 0) ||
                (tid === 'aegis_shield' && hasEnemyShield);
              const isBroken = tid === 'aegis_shield' && (primary.shieldBrokenTimer ?? 0) > 0;
              const label = isBroken ? '破盾' : meta.short;
              const col = isBroken ? '#68f0cf' : meta.color;
              const tip = this.escapeHtml(`${meta.name}\n${meta.desc}\n${meta.counterTip}`);
              return `<span class="boss-trait-pill ${isBroken ? 'countered' : ''} ${isActive ? 'active' : ''}" style="--trait-col:${col};color:${col};border-color:${col}66" data-tip="${tip}">${label}</span>`;
            })
            .join('');
          this.bossTraitsRowEl.innerHTML = pillsHtml;
          this.bossTraitsRowEl.classList.remove('hidden');
        }
      }
      const enemyChanged = this.lastPrimaryEnemyId !== primary.id;
      const snapEnemyGhost =
        enemyChanged || this.lastEnemyHpRatio < 0 || eHpRatio > this.lastEnemyHpRatio;
      this.updateGhostBar(this.enemyHpGhostEl, eHpRatio, snapEnemyGhost);
      this.lastPrimaryEnemyId = primary.id;
      this.lastEnemyHpRatio = eHpRatio;
    } else if (ch && (ch.respawnTimer ?? 0) > 0) {
      this.setTextIfChanged(
        this.enemyNameEl,
        ch.autoNext ? `即将迎战第 ${ch.stage} 阶` : '秘境妖潮重聚中'
      );
      const nextColor = ch.autoNext ? '#f4d38d' : '#82d99b';
      if (nextColor !== this.lastEnemyNameColor) {
        this.lastEnemyNameColor = nextColor;
        this.enemyNameEl.style.color = nextColor;
      }
      this.enemyNameEl.classList.remove('is-boss');
      this.setTextIfChanged(
        this.enemySubEl,
        `${(ch.respawnTimer ?? 0).toFixed(1)}s 后${ch.autoNext ? '开战' : '刷新'}`
      );
      this.setTextIfChanged(
        this.enemyHpTextEl,
        ch.autoNext ? '自动连推过渡' : 'Boss复活等待'
      );
      this.setBarScaleX(this.enemyHpFillEl, 0);
      this.setBarScaleX(this.enemyShieldFillEl, 0);
      if (this.lastBossTraitsSig !== 'none') {
        this.lastBossTraitsSig = 'none';
        this.bossTraitsRowEl.classList.add('hidden');
        this.bossTraitsRowEl.innerHTML = '';
      }
      this.updateGhostBar(this.enemyHpGhostEl, 0, this.lastEnemyHpRatio <= 0);
      this.lastPrimaryEnemyId = null;
      this.lastEnemyHpRatio = 0;
    } else if (!ch && (runtime.floorTransitionTimer ?? 0) > 0) {
      const mode = runtime.floorTransitionMode;
      const leapDelta = runtime.lastLeapDelta ?? 0;
      const isLeap = mode === 'leap' && leapDelta > 1;
      this.setTextIfChanged(
        this.enemyNameEl,
        isLeap
          ? `碾压跃层 +${leapDelta} · 第 ${save.floor} 层`
          : mode === 'repeat'
            ? save.bossRush
              ? `妖王重聚 · 第 ${save.floor} 层`
              : `重整妖潮 · 第 ${save.floor} 层`
            : mode === 'wave'
              ? save.wave === 5
                ? `第 ${save.floor} 层妖王现身中`
                : `第 ${save.floor} 层 · 波次 ${save.wave}/4`
              : `踏入第 ${save.floor} 层`
      );
      const nextColor = isLeap ? '#ffe89c' : mode === 'repeat' ? '#82d99b' : '#f4d38d';
      if (nextColor !== this.lastEnemyNameColor) {
        this.lastEnemyNameColor = nextColor;
        this.enemyNameEl.style.color = nextColor;
      }
      this.enemyNameEl.classList.remove('is-boss');
      this.setTextIfChanged(
        this.enemySubEl,
        `${(runtime.floorTransitionTimer ?? 0).toFixed(1)}s 后遇敌`
      );
      this.setTextIfChanged(
        this.enemyHpTextEl,
        isLeap
          ? `实力碾压，连跃 ${leapDelta} 层`
          : mode === 'repeat'
            ? save.bossRush
              ? '同层妖王再临中'
              : '同层妖潮重聚中'
            : mode === 'wave'
              ? '下波妖兽来袭'
              : '御剑前行中'
      );
      this.setBarScaleX(this.enemyHpFillEl, 0);
      this.setBarScaleX(this.enemyShieldFillEl, 0);
      if (this.lastBossTraitsSig !== 'none') {
        this.lastBossTraitsSig = 'none';
        this.bossTraitsRowEl.classList.add('hidden');
        this.bossTraitsRowEl.innerHTML = '';
      }
      this.updateGhostBar(this.enemyHpGhostEl, 0, this.lastEnemyHpRatio <= 0);
      this.lastPrimaryEnemyId = null;
      this.lastEnemyHpRatio = 0;
    }
    this.setTextIfChanged(this.dpsTextEl, `秒伤 ${formatNum(runtime.dpsSample)}`);

    const anyModalOpen = this.isAnyModalOpen();
    const isPortraitPhone = this.isPortraitPhone();
    const stageHidden = anyModalOpen || this.disguised || (isPortraitPhone && this.mobilePane !== 'battle');
    const sideHidden = anyModalOpen || this.disguised || (isPortraitPhone && this.mobilePane === 'battle');

    if (!stageHidden || force) {
      this.renderBountyStrip(force);
      this.renderSkillBar();
      this.renderLogs(force);
      this.renderQuickBuildStrip(force);
      if (this.meterOpen && !stageHidden) {
        this.renderDamageMeter(force);
      }
    }

    const immediate = force || this.inSideClickAction;
    if (!sideHidden || immediate) {
      const isRenamingBuild =
        this.editingBuildSlot !== null &&
        document.activeElement instanceof HTMLInputElement &&
        document.activeElement.hasAttribute('data-build-rename-input');
      if ((this.sidePointerDown || isRenamingBuild) && !immediate) {
        this.sideRenderDeferred = true;
      } else {
        const now = performance.now();
        const throttleMs = window.innerWidth <= 960 || this.isLandscapeHandheld() ? 550 : 300;
        const backgroundThrottled = !immediate && now - this.lastSideAutoRenderAt < throttleMs;
        if (!backgroundThrottled) {
          const sig = this.computePanelSignature(immediate);
          if (immediate || sig !== this.lastPanelSig) {
            this.lastPanelSig = sig;
            this.lastSideAutoRenderAt = now;
            this.renderSidePanel();
            if (this.activeTab === 'bag') {
              this.scheduleBagFitCheck();
            }
          } else if (this.activeTab === 'bag') {
            const forgeBtn = this.sideBodyEl.querySelector<HTMLButtonElement>('[data-act="forge"]');
            if (forgeBtn) {
              const forgeCost = this.engine.getForgeBatchCost(1);
              this.setTextIfChanged(forgeBtn, `炼宝·${formatNum(forgeCost)}`);
              const disabled = save.stones.lt(forgeCost);
              if (forgeBtn.disabled !== disabled) forgeBtn.disabled = disabled;
              setElementTooltip(forgeBtn, `单次炼宝 · 消耗 ${formatNum(forgeCost)} 灵石`);
            }
            const forgeTenBtn = this.sideBodyEl.querySelector<HTMLButtonElement>('[data-act="forge-ten"]');
            if (forgeTenBtn) {
              const forge10Cost = this.engine.getForgeBatchCost(10);
              const disabled10 = save.stones.lt(forge10Cost);
              if (forgeTenBtn.disabled !== disabled10) forgeTenBtn.disabled = disabled10;
              setElementTooltip(
                forgeTenBtn,
                `十连炼宝（自动适配穿戴等级与自动炼化）· 消耗 ${formatNum(forge10Cost)} 灵石`
              );
            }
          }
        }
      }

      if (this.activeTab === 'cultivate' && this.cultivateSubTab === 'pills') {
        const herbEl = this.sideBodyEl.querySelector<HTMLElement>('.accent-herb');
        if (herbEl) {
          this.setTextIfChanged(herbEl, `灵草 ${formatNum(save.herbs)}`);
        }
      } else if (this.activeTab === 'refine') {
        const killsEl = this.sideBodyEl.querySelector<HTMLElement>('[data-live-total-kills]');
        if (killsEl) {
          this.setTextIfChanged(killsEl, formatNum(save.totalKills));
        }
      }
    }

    const modalSig = this.computeModalSignature();
    if (force || modalSig !== this.lastModalSig) {
      const activeEl = document.activeElement;
      const editingSaveInput =
        this.saveModalOpen &&
        !force &&
        activeEl instanceof HTMLElement &&
        Boolean(activeEl.closest('[data-save-modal]')) &&
        (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement);
      const editingCaveInput =
        this.caveModalOpen &&
        !force &&
        activeEl instanceof HTMLElement &&
        Boolean(activeEl.closest('.cave-modal')) &&
        (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement);
      if (!editingSaveInput && !editingCaveInput) {
        this.lastModalSig = modalSig;
        this.renderModals();
      }
    }
  }

  private renderSkillBar(): void {
    const { save, runtime, stats } = this.engine;
    const maxSlots = stats.maxEquippedSkills;
    const layoutSig = `${maxSlots}:${save.equippedSkills.join(',')}`;
    if (layoutSig !== this.lastSkillBarLayoutSig) {
      this.lastSkillBarLayoutSig = layoutSig;
      const activeSet = new Set<string>(save.equippedSkills);
      for (const key of Array.from(this.prevSkillCooling.keys())) {
        if (!activeSet.has(key)) {
          this.prevSkillCooling.delete(key);
          const tid = this.skillReadyTimers.get(key);
          if (tid !== undefined) {
            window.clearTimeout(tid);
            this.skillReadyTimers.delete(key);
          }
        }
      }

      const slots: Array<ActiveSkillId | null> = [];
      for (let i = 0; i < maxSlots; i += 1) {
        slots.push(save.equippedSkills[i] ?? null);
      }
      const cols = maxSlots <= 5 ? maxSlots : Math.ceil(maxSlots / 2);
      this.skillBarEl.classList.toggle('compact', maxSlots > 5);
      this.skillBarEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;

      this.skillBarEl.innerHTML = slots
        .map((id) => {
          if (!id) {
            return `
              <button class="skill-pill locked" type="button" disabled>
                <span class="skill-pill-info"><span class="skill-pill-name">空槽</span></span>
              </button>
            `;
          }
          const def = SKILLS[id];
          const meta = getSkillVisualMeta(id);
          const lv = save.skills[id] ?? 0;
          const cd = runtime.skillCooldowns[id] ?? 0;
          const effCd = def.cooldown * (1 - stats.cdReduce);
          const ratio = effCd > 0 ? Math.max(0, Math.min(1, cd / effCd)) : 0;
          const quantRatio = Math.round(ratio * 400) / 400;
          const cooling = cd > 0;
          if (!this.prevSkillCooling.has(id)) {
            this.prevSkillCooling.set(id, cooling);
          }
          return `
            <button class="skill-pill ${cooling ? 'is-cooling' : 'skill-ready'}" type="button" data-skill-cast="${id}" style="--skill-accent:${meta.accent}" ${cooling ? 'disabled' : ''}>
              <span class="skill-icon-wrap" aria-hidden="true">${meta.svg}</span>
              <span class="skill-pill-info">
                <span class="skill-pill-name">${def.name}</span>
                <span class="skill-pill-meta mono">${cooling ? `${cd.toFixed(1)}s` : `Lv.${lv}`}</span>
              </span>
              <span class="skill-cd-mask" style="transform:scaleY(${quantRatio})"></span>
            </button>
          `;
        })
        .join('');

      this.skillSlotRefs = [];
      this.skillBarEl.querySelectorAll<HTMLButtonElement>('[data-skill-cast]').forEach((btn) => {
        const id = btn.dataset.skillCast as ActiveSkillId;
        const def = SKILLS[id];
        if (!def) return;
        const lv = save.skills[id] ?? 0;
        const cd = runtime.skillCooldowns[id] ?? 0;
        const effCd = def.cooldown * (1 - stats.cdReduce);
        const ratio = effCd > 0 ? Math.max(0, Math.min(1, cd / effCd)) : 0;
        const quantRatio = Math.round(ratio * 400) / 400;
        const cooling = cd > 0;
        this.skillSlotRefs.push({
          id,
          btn,
          maskEl: btn.querySelector<HTMLElement>('.skill-cd-mask'),
          metaEl: btn.querySelector<HTMLElement>('.skill-pill-meta'),
          lastCdStr: cooling ? `${cd.toFixed(1)}s` : `Lv.${lv}`,
          lastRatio: quantRatio,
          lastReady: !cooling,
        });
      });
      return;
    }

    for (const ref of this.skillSlotRefs) {
      const def = SKILLS[ref.id];
      if (!def) continue;
      const lv = save.skills[ref.id] ?? 0;
      const cd = runtime.skillCooldowns[ref.id] ?? 0;
      const effCd = def.cooldown * (1 - stats.cdReduce);
      const ratio = effCd > 0 ? Math.max(0, Math.min(1, cd / effCd)) : 0;
      const quantRatio = Math.round(ratio * 400) / 400;
      const cooling = cd > 0;
      const ready = !cooling;
      const wasCooling = this.prevSkillCooling.get(ref.id);

      if (ready !== ref.lastReady) {
        ref.lastReady = ready;
        ref.btn.classList.toggle('skill-ready', ready);
        ref.btn.classList.toggle('is-cooling', cooling);
        if (ref.btn.disabled !== cooling) ref.btn.disabled = cooling;
      }

      if (wasCooling === true && ready) {
        const oldTid = this.skillReadyTimers.get(ref.id);
        if (oldTid !== undefined) window.clearTimeout(oldTid);
        ref.btn.classList.add('just-ready');
        const btnRef = ref.btn;
        const idRef = ref.id;
        const tid = window.setTimeout(() => {
          this.skillReadyTimers.delete(idRef);
          btnRef.classList.remove('just-ready');
        }, 420);
        this.skillReadyTimers.set(ref.id, tid);
      } else if (cooling && ref.btn.classList.contains('just-ready')) {
        const oldTid = this.skillReadyTimers.get(ref.id);
        if (oldTid !== undefined) {
          window.clearTimeout(oldTid);
          this.skillReadyTimers.delete(ref.id);
        }
        ref.btn.classList.remove('just-ready');
      }
      this.prevSkillCooling.set(ref.id, cooling);

      if (ref.maskEl && quantRatio !== ref.lastRatio) {
        ref.lastRatio = quantRatio;
        ref.maskEl.style.transform = `scaleY(${quantRatio})`;
      }
      const nextMeta = cooling ? `${cd.toFixed(1)}s` : `Lv.${lv}`;
      if (ref.metaEl && nextMeta !== ref.lastCdStr) {
        ref.lastCdStr = nextMeta;
        ref.metaEl.textContent = nextMeta;
      }
    }
  }

  private syncNavigationBadges(badges: ReturnType<GameEngine['getNavigationBadges']>): void {
    const hasBagUp = badges.bagUpgrades > 0;
    const bagTxt = hasBagUp ? (badges.bagUpgrades > 99 ? '99+' : `${badges.bagUpgrades}`) : '';
    if (this.sideBagBadgeEl.textContent !== bagTxt) {
      this.sideBagBadgeEl.textContent = bagTxt;
    }
    this.sideBagBadgeEl.classList.toggle('on', hasBagUp);
    if (this.mobileBagBadgeEl.textContent !== bagTxt) {
      this.mobileBagBadgeEl.textContent = bagTxt;
    }
    this.mobileBagBadgeEl.classList.toggle('on', hasBagUp);

    this.sideSkillsDotEl.classList.toggle('on', badges.skillsReady);
    this.mobileSkillsDotEl.classList.toggle('on', badges.skillsReady);
    this.sideCultivateDotEl.classList.toggle('on', badges.cultivateReady);
    this.mobileCultivateDotEl.classList.toggle('on', badges.cultivateReady);
    this.sideRefineDotEl.classList.toggle('on', badges.enhanceReady);
    this.mobileRefineDotEl.classList.toggle('on', badges.enhanceReady);

    const subMap: Record<string, boolean> = {
      active: badges.activeReady,
      passive: badges.passiveReady,
      pets: badges.petsReady,
      roots: badges.rootsReady,
      pills: badges.pillsReady,
    };
    this.sideBodyEl.querySelectorAll<HTMLElement>('[data-sub-badge]').forEach((dot) => {
      const key = dot.dataset.subBadge;
      if (key && key in subMap) {
        dot.classList.toggle('on', subMap[key]);
      }
    });
  }

  private syncMeterToggleState(): void {
    this.logPanelEl.classList.toggle('meter-open', this.meterOpen);
    this.meterToggleBtn.classList.toggle('active', this.meterOpen);
    this.meterToggleBtn.textContent = this.meterOpen ? '收起统计' : '伤害统计';
    this.meterToggleBtn.setAttribute('aria-pressed', String(this.meterOpen));
    this.damageMeterEl.classList.toggle('hidden', !this.meterOpen);
  }

  private renderDamageMeter(force = false): void {
    if (!this.meterOpen) return;
    const now = performance.now();
    if (!force && now - this.lastMeterRenderAt < 350) return;
    this.lastMeterRenderAt = now;

    const meter = this.engine.runtime.damageMeter;
    if (!meter) {
      this.damageMeterEl.innerHTML = '';
      return;
    }

    const prevScroll = this.damageMeterEl.scrollTop;
    const elapsedSec = Math.max(1, (Date.now() - meter.startedAt) / 1000);
    const totalDmg = safeDec(meter.totalDamage, 0);
    const avgDps = totalDmg.div(elapsedSec);

    const catTotals: Record<DamageSourceCategory, Decimal> = {
      basic: ZERO,
      skill: ZERO,
      combo: ZERO,
      pet: ZERO,
      artifact: ZERO,
      set_reflect: ZERO,
    };

    const allEntries = Object.values(meter.entries).filter((entry) => entry.totalDamage.gt(0));
    for (const entry of allEntries) {
      catTotals[entry.category] = (catTotals[entry.category] ?? ZERO).add(entry.totalDamage);
    }

    const activeCats = DAMAGE_METER_CATEGORIES.map((cat) => {
      const dmg = catTotals[cat.id];
      const pct = totalDmg.gt(0) ? decRatio(dmg, totalDmg, 1) * 100 : 0;
      return { ...cat, dmg, pct };
    }).filter((cat) => cat.dmg.gt(0));

    const catBarHtml =
      activeCats.length > 0
        ? `
          <div class="dm-cat-bar">
            ${activeCats
              .map(
                (cat) =>
                  `<span class="dm-cat-seg" style="width:${cat.pct.toFixed(2)}%;background:${cat.color}" data-tip="${this.escapeHtml(`${cat.label}：${formatNum(cat.dmg)} (${cat.pct.toFixed(1)}%)`)}"></span>`
              )
              .join('')}
          </div>
          <div class="dm-cat-legend">
            ${activeCats
              .map((cat) => {
                const pctText = cat.pct < 1 ? `${cat.pct.toFixed(1)}%` : `${Math.round(cat.pct)}%`;
                return `<span class="dm-cat-item"><span class="dm-dot" style="background:${cat.color}"></span><span>${cat.label}</span><span class="mono">${pctText}</span></span>`;
              })
              .join('')}
          </div>
        `
        : '';

    allEntries.sort((a, b) => b.totalDamage.cmp(a.totalDamage));
    const topEntries = allEntries.slice(0, 8);
    const topEntry = topEntries[0] ?? null;

    const rowsHtml =
      topEntries.length === 0
        ? `<div class="dm-empty">${meter.mode === 'boss' ? '等待迎战妖王并记录单场伤害…' : '暂无斗法伤害记录，命中妖兽后自动实时统计…'}</div>`
        : topEntries
            .map((entry, idx) => {
              const sharePct = totalDmg.gt(0) ? decRatio(entry.totalDamage, totalDmg, 1) * 100 : 0;
              const relWidthPct =
                topEntry && topEntry.totalDamage.gt(0)
                  ? Math.max(4, decRatio(entry.totalDamage, topEntry.totalDamage, 1) * 100)
                  : 0;
              const critPct = entry.hits > 0 ? Math.round((entry.crits / entry.hits) * 100) : 0;
              const catMeta = DAMAGE_METER_CATEGORY_MAP[entry.category] ?? DAMAGE_METER_CATEGORIES[0];
              const hitInfo = `${entry.hits}击${critPct > 0 ? `·暴${critPct}%` : ''}`;
              return `
                <div class="dm-row">
                  <div class="dm-row-fill" style="width:${relWidthPct.toFixed(1)}%;background:${entry.color}"></div>
                  <div class="dm-row-content">
                    <div class="dm-row-left">
                      <span class="dm-rank mono">#${idx + 1}</span>
                      <span class="dm-dot" style="background:${entry.color}"></span>
                      <span class="dm-name">${this.escapeHtml(entry.label)}</span>
                      <span class="dm-cat-tag" style="color:${catMeta.color};border-color:${catMeta.color}55">${catMeta.short}</span>
                    </div>
                    <div class="dm-row-right">
                      <span class="dm-hits mono">${hitInfo}</span>
                      <span class="dm-val mono">${formatNum(entry.totalDamage)}</span>
                      <span class="dm-pct mono">${sharePct.toFixed(1)}%</span>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

    const bossBadgeHtml =
      meter.mode === 'boss' && meter.bossName
        ? `<span class="dm-boss-tag">${this.escapeHtml(meter.bossName)}</span>`
        : '';

    this.damageMeterEl.innerHTML = `
      <div class="dm-head">
        <div class="dm-summary mono">
          <span>总伤 <strong>${formatNum(totalDmg)}</strong> · 均伤 <strong>${formatNum(avgDps)}/s</strong></span>
          ${bossBadgeHtml}
        </div>
        <div class="dm-controls">
          <div class="dm-mode-group" role="group" aria-label="伤害统计模式">
            <button class="dm-mode-btn ${meter.mode === 'session' ? 'active' : ''}" type="button" data-dm-mode="session" data-tip="累计统计本次会话输出，手动重置清零">累计</button>
            <button class="dm-mode-btn ${meter.mode === 'boss' ? 'active' : ''}" type="button" data-dm-mode="boss" data-tip="每次迎战妖王/试炼首领自动清零，便于对比单场输出">单场妖王</button>
          </div>
          <button class="dm-reset-btn" type="button" data-dm-reset="1" data-tip="清零当前统计数据">重置</button>
        </div>
      </div>
      ${catBarHtml}
      <div class="dm-rows">${rowsHtml}</div>
    `;

    if (prevScroll > 0) {
      this.damageMeterEl.scrollTop = prevScroll;
    }
  }

  private formatBuildLoadoutTooltip(
    slot: BuildLoadoutSlot,
    idx: number,
    isActive: boolean
  ): string {
    const dh = DAO_HEARTS[slot.daoHeart] ?? DAO_HEARTS.none;
    const skillNames = slot.equippedSkills
      .map((sid) => SKILLS[sid]?.name)
      .filter((name): name is string => Boolean(name));
    const combos = getActiveSkillCombos(slot.equippedSkills);
    const comboText = combos.length > 0 ? combos.map((c) => c.name).join('、') : '无';
    const petNames = slot.activePets
      .map((pid) => PETS[pid]?.name)
      .filter((name): name is string => Boolean(name));
    const petText =
      slot.daoHeart === 'lone_sword'
        ? '孤剑封印'
        : petNames.length > 0
          ? petNames.join('、')
          : '无';
    const rootMeta = ELEMENT_ROOTS[slot.mainRoot] ?? ELEMENT_ROOTS.metal;
    const artMeta = NATAL_ARTIFACTS[slot.natalArtifactId] ?? NATAL_ARTIFACTS.bamboo_swords;
    const inscNames = slot.inscriptions
      .map((iid) => ARTIFACT_INSCRIPTIONS[iid]?.name)
      .filter((name): name is string => Boolean(name));
    const arrayMeta = CAVE_ARRAYS[slot.caveArrayFocus] ?? CAVE_ARRAYS.qi;
    const presetMeta = LOADOUT_PRESETS[slot.loadoutPreset] ?? LOADOUT_PRESETS.balanced;

    return [
      `流派方案 ${idx + 1} · ${slot.name}${isActive ? '（当前生效）' : ''}`,
      `道心：${dh.name}（${dh.tag}）`,
      `神通：${skillNames.length > 0 ? skillNames.join(' → ') : '无'}`,
      `法阵连携：${comboText}`,
      `出战灵兽：${petText}`,
      `主灵根：${rootMeta.name}`,
      `本命至宝：${artMeta.name}`,
      `器灵真言：${inscNames.length > 0 ? inscNames.join('、') : '无'}`,
      `聚灵阵：${arrayMeta.name}`,
      `换装策略：${presetMeta.name}`,
      isActive ? '当前构筑与此方案一致' : '点击一键切换全部 8 维构筑',
    ].join('\n');
  }

  private renderQuickBuildStrip(force = false): void {
    const { save } = this.engine;
    const slots = save.buildLoadouts ?? [null, null, null];
    const activeIdx = save.activeBuildSlot ?? null;
    const sig = `${activeIdx ?? '-'}|${slots
      .map((s) =>
        s
          ? `${s.name}:${s.savedAt}:${s.daoHeart}:${s.natalArtifactId}:${s.mainRoot}:${s.caveArrayFocus}:${s.loadoutPreset}:${s.equippedSkills.join('.')}:${s.activePets.join('.')}:${s.inscriptions.join('.')}`
          : '-'
      )
      .join('|')}`;
    if (!force && sig === this.lastQuickBuildSig) return;
    this.lastQuickBuildSig = sig;

    const hasSaved = slots.some((s) => s !== null);
    if (!hasSaved) {
      if (this.quickBuildStripEl.innerHTML !== '') {
        this.quickBuildStripEl.innerHTML = '';
      }
      return;
    }

    const chipsHtml = [0, 1, 2]
      .map((idx) => {
        const slot = slots[idx] ?? null;
        if (!slot) return '';
        const active = activeIdx === idx;
        const stripped = slot.name.replace(/^方案[一二三123][·\-\s]*/, '').trim() || slot.name;
        const shortName = stripped.length > 5 ? `${stripped.slice(0, 4)}…` : stripped;
        const tooltip = this.escapeHtml(this.formatBuildLoadoutTooltip(slot, idx, active));
        return `<button class="quick-build-chip ${active ? 'active' : ''}" type="button" data-quick-build="${idx}" data-tip="${tooltip}">流派${idx + 1}·${this.escapeHtml(shortName)}</button>`;
      })
      .join('');

    this.quickBuildStripEl.innerHTML = chipsHtml;
  }

  private applyBuildLoadoutWithFeedback(slotIndex: number): void {
    if (this.editingBuildSlot !== null) {
      this.editingBuildSlot = null;
    }
    const prevInAction = this.inSideClickAction;
    this.inSideClickAction = true;
    let res: { ok: boolean; notes: string[] };
    try {
      res = this.engine.applyBuildLoadout(slotIndex);
    } finally {
      this.inSideClickAction = prevInAction;
    }
    if (!res.ok) return;
    this.renderQuickBuildStrip(true);
    const activeBtn = this.quickBuildStripEl.querySelector<HTMLElement>(
      `[data-quick-build="${slotIndex}"]`
    );
    if (activeBtn) {
      activeBtn.classList.remove('just-applied');
      if (this.pendingQuickBuildRafId !== null) {
        window.cancelAnimationFrame(this.pendingQuickBuildRafId);
      }
      this.pendingQuickBuildRafId = window.requestAnimationFrame(() => {
        this.pendingQuickBuildRafId = null;
        if (activeBtn.isConnected) {
          activeBtn.classList.add('just-applied');
        }
      });
    }
  }

  private commitBuildSlotRename(slotIndex: number, rawName: string): void {
    const trimmed = rawName.trim().slice(0, 12);
    this.editingBuildSlot = null;
    if (trimmed && Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex <= 2) {
      const ok = this.engine.renameBuildLoadout(slotIndex, trimmed);
      if (ok) {
        this.playUiSfx('click');
        this.renderQuickBuildStrip(true);
      }
    } else {
      this.playUiSfx('click');
    }
    this.renderSidePanel();
    this.lastPanelSig = this.computePanelSignature();
  }

  private renderBuildSlotsBarHtml(): string {
    const { save } = this.engine;
    const slots = save.buildLoadouts ?? [null, null, null];
    const activeIdx = save.activeBuildSlot ?? null;
    if (this.editingBuildSlot !== null && !slots[this.editingBuildSlot]) {
      this.editingBuildSlot = null;
    }

    const cardsHtml = [0, 1, 2]
      .map((idx) => {
        const slot = slots[idx] ?? null;
        const isActive = slot !== null && activeIdx === idx;
        if (!slot) {
          return `
            <div class="build-slot-card empty">
              <button class="build-slot-save-empty" type="button" data-act="save-build-slot" data-id="${idx}" data-tip="一键保存当前全部 8 维构筑（道心、神通顺序、灵兽、主灵根、本命至宝、器灵真言、聚灵阵、换装策略）">+ 存为方案 ${idx + 1}</button>
            </div>
          `;
        }

        const escapedName = this.escapeHtml(slot.name);
        if (this.editingBuildSlot === idx) {
          return `
            <div class="build-slot-card editing ${isActive ? 'active' : ''}">
              <div class="build-slot-rename-row">
                <input class="build-slot-rename-input" type="text" maxlength="12" value="${escapedName}" data-build-rename-input="${idx}" aria-label="流派方案 ${idx + 1} 名称" />
                <div class="build-slot-rename-btns">
                  <button class="build-slot-micro primary" type="button" data-act="confirm-rename-build" data-id="${idx}">存</button>
                  <button class="build-slot-micro" type="button" data-act="cancel-rename-build" data-id="${idx}">消</button>
                </div>
              </div>
            </div>
          `;
        }

        const dh = DAO_HEARTS[slot.daoHeart] ?? DAO_HEARTS.none;
        const art = NATAL_ARTIFACTS[slot.natalArtifactId] ?? NATAL_ARTIFACTS.bamboo_swords;
        const combos = getActiveSkillCombos(slot.equippedSkills);
        const tip = this.escapeHtml(this.formatBuildLoadoutTooltip(slot, idx, isActive));
        return `
          <div class="build-slot-card saved ${isActive ? 'active' : ''}" style="--slot-accent:${dh.color}">
            <button class="build-slot-main" type="button" data-act="apply-build-slot" data-id="${idx}" data-tip="${tip}">
              <span class="build-slot-name">${escapedName}</span>
              <span class="build-slot-meta">${dh.short} · ${art.short} · ${combos.length}连携</span>
            </button>
            <div class="build-slot-actions">
              <button class="build-slot-micro" type="button" data-act="save-build-slot" data-id="${idx}" data-tip="用当前 8 维构筑覆盖此方案">覆盖</button>
              <button class="build-slot-micro" type="button" data-act="rename-build-slot" data-id="${idx}" data-tip="修改方案名称（最多 12 字）">改名</button>
              <button class="build-slot-micro danger" type="button" data-act="clear-build-slot" data-id="${idx}" data-tip="清空此流派方案槽位">清</button>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="build-slots-bar">
        <div class="build-slots-head">
          <span class="build-slots-label">一键切流派</span>
          <span class="build-slots-hint">保存全部 8 维构筑，战斗页可直接速切</span>
        </div>
        <div class="build-slots-grid">${cardsHtml}</div>
      </div>
    `;
  }

  private renderLogs(force: boolean): void {
    const allLogs = this.engine.runtime.logs;
    const totalCount = allLogs.length;
    const logs = this.logExpanded ? allLogs.slice(0, 40) : allLogs.slice(0, 2);
    this.logPanelEl.classList.toggle('expanded', this.logExpanded);
    this.logPanelEl.classList.toggle('meter-open', this.meterOpen);
    const nextBtnText = this.logExpanded ? '收起' : `展开(${totalCount})`;
    this.setTextIfChanged(this.logToggleBtn, nextBtnText);
    const nextTitle = this.meterOpen
      ? '斗法伤害统计'
      : this.logExpanded
        ? `问道手记 · 近 ${logs.length} 条`
        : '问道手记';
    this.setTextIfChanged(this.logTitleEl, nextTitle);
    const sig = `${this.logExpanded ? '1' : '0'}:${totalCount}:${logs.map((l) => l.id).join(',')}`;
    if (!force && sig === this.lastLogSig) return;
    this.lastLogSig = sig;
    this.logListEl.innerHTML = logs
      .map(
        (l) => `
      <div class="log-row tone-${l.tone}">
        <span class="log-time mono">${l.time}</span>
        <span class="log-text">${l.text}</span>
      </div>
    `
      )
      .join('');
  }

  private computePanelSignature(forceBulk = false): string {
    const { save } = this.engine;
    const fmt = save.numberFormat;
    const nowMs = performance.now();
    if (this.activeTab === 'bag') {
      const canForge = save.stones.gte(this.engine.getForgeBatchCost(1)) ? 1 : 0;
      const canForge10 = save.stones.gte(this.engine.getForgeBatchCost(10)) ? 1 : 0;
      const canExpand =
        save.bagCapacity < MAX_BAG_CAPACITY && save.stones.gte(getBagExpandCost(save.bagCapacity))
          ? 1
          : 0;
      const eqSig = SLOT_ORDER.map((s) => `${save.equipped[s]?.id ?? '-'}:${save.slotEnhance[s]}`).join('|');
      let equippableCount = 0;
      const bagParts: string[] = [];
      for (const it of save.bag) {
        if (canEquipItem(save, it)) equippableCount += 1;
        bagParts.push(`${it.id}:${it.locked ? 1 : 0}`);
      }
      const bagSig = bagParts.join(',');
      const sal = save.autoSalvage;
      const salSig = `${sal.enabled ? 1 : 0}:${sal.maxRarity}:${sal.salvageLowerPower ? 1 : 0}:${sal.keepSets ? 1 : 0}:${sal.keepHigherPower ? 1 : 0}:${sal.salvageReplacedOnEquip !== false ? 1 : 0}`;
      const inspItem = this.inspectedEquipSlot ? save.equipped[this.inspectedEquipSlot] : null;
      const inspRefSig = inspItem
        ? (() => {
            const rc = getReforgeAffixCost(inspItem);
            const canRef =
              save.stones.gte(rc.stones) && safeDec(save.artifactEssence, 0).gte(rc.essence)
                ? 1
                : 0;
            return `${canRef}:${inspItem.power}:${inspItem.affixes.map((a) => `${a.stat}:${a.kind}:${a.value}`).join(',')}`;
          })()
        : '';
      return `bag#${fmt}#${this.bagPage}#${this.bagPageSize}#${this.inspectedEquipSlot ?? '-'}#${inspRefSig}#${this.setsExpanded ? 1 : 0}#${equippableCount}#${save.bagCapacity}#${canExpand}#${save.forgeWishSet ?? 'none'}#${save.loadoutPreset ?? 'balanced'}#${salSig}#${canForge}:${canForge10}#${eqSig}#${bagSig}`;
    }
    if (this.activeTab === 'skills') {
      let unlockCount = 0;
      let levelsKey = '';
      if (this.skillSubTab === 'active') {
        unlockCount = ACTIVE_SKILL_ORDER.filter((id) => isSkillUnlocked(save, id)).length;
        levelsKey = ACTIVE_SKILL_ORDER.map((id) => save.skills[id]).join(',');
      } else if (this.skillSubTab === 'passive') {
        unlockCount = PASSIVE_SKILL_ORDER.filter((id) => isSkillUnlocked(save, id)).length;
        levelsKey = PASSIVE_SKILL_ORDER.map((id) => save.skills[id]).join(',');
      } else {
        unlockCount = PET_ORDER.filter((id) => isPetUnlocked(save, id)).length;
        levelsKey = PET_ORDER.map((id) => save.pets[id]).join(',');
      }
      const bulkKey = `skills:${this.skillSubTab}:${this.bulkMode}:${unlockCount}:${levelsKey}:${save.equippedSkills.join(',')}:${save.activePets.join(',')}`;
      const reuseBulk =
        this.bulkMode === 'max' &&
        !forceBulk &&
        bulkKey === this.cachedBulkAffordKey &&
        nowMs - this.cachedBulkAffordAt < 600;
      let bulkSig = this.cachedBulkAffordSig;
      if (!reuseBulk) {
        let listSig = '';
        let avgCnt = 0;
        if (this.skillSubTab === 'active') {
          listSig = ACTIVE_SKILL_ORDER.map((id) => {
            const lv = save.skills[id];
            const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
            const p = calcBulkUpgrade(lv, SKILLS[id].maxLevel, save.stones, effMode, (l) =>
              getSkillUpgradeCost(id, l)
            );
            return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
          }).join(',');
          avgCnt = this.engine.previewAverageEquippedSkills();
        } else if (this.skillSubTab === 'passive') {
          listSig = PASSIVE_SKILL_ORDER.map((id) => {
            const lv = save.skills[id];
            const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
            const p = calcBulkUpgrade(lv, SKILLS[id].maxLevel, save.stones, effMode, (l) =>
              getSkillUpgradeCost(id, l)
            );
            return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
          }).join(',');
          avgCnt = this.engine.previewAveragePassives();
        } else {
          listSig = PET_ORDER.map((id) => {
            const lv = save.pets[id];
            const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
            const p = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, save.stones, effMode, (l) =>
              getPetUpgradeCost(id, l)
            );
            return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
          }).join(',');
          avgCnt = this.engine.previewAverageActivePets() * 10000 + this.engine.previewAverageAllPets();
        }
        bulkSig = `${avgCnt}#${listSig}`;
        this.cachedBulkAffordKey = bulkKey;
        this.cachedBulkAffordSig = bulkSig;
        this.cachedBulkAffordAt = nowMs;
      }
      const buildLoadoutsSig = (save.buildLoadouts ?? [null, null, null])
        .map((s) =>
          s
            ? `${s.name}:${s.savedAt}:${s.daoHeart}:${s.natalArtifactId}:${s.equippedSkills.join('.')}`
            : '-'
        )
        .join('|');
      return `skills#${this.skillSubTab}#${fmt}#${this.bulkMode}#${unlockCount}#${save.towerCleared}#${save.swordCleared}#${save.huntCleared}#${this.engine.stats.maxEquippedSkills}#${this.engine.stats.maxActivePets}#${save.daoHeart ?? 'none'}#${save.activeBuildSlot ?? '-'}#${this.editingBuildSlot ?? '-'}#${buildLoadoutsSig}#${save.equippedSkills.join(',')}#${save.activePets.join(',')}#${bulkSig}`;
    }
    if (this.activeTab === 'cultivate') {
      const unlockedPills = PILL_ORDER.filter((id) => isPillUnlocked(save, id)).length;
      const levelsKey =
        this.cultivateSubTab === 'roots'
          ? ELEMENT_ROOT_ORDER.map((id) => save.roots[id]).join(',')
          : PILL_ORDER.map((id) => save.pills[id]).join(',');
      const bulkKey = `cultivate:${this.cultivateSubTab}:${this.bulkMode}:${unlockedPills}:${levelsKey}`;
      const reuseBulk =
        this.bulkMode === 'max' &&
        !forceBulk &&
        bulkKey === this.cachedBulkAffordKey &&
        nowMs - this.cachedBulkAffordAt < 600;
      let bulkSig = this.cachedBulkAffordSig;
      if (!reuseBulk) {
        let listSig = '';
        let avgCnt = 0;
        if (this.cultivateSubTab === 'roots') {
          listSig = ELEMENT_ROOT_ORDER.map((id) => {
            const lv = save.roots[id];
            const p = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, save.stones, this.bulkMode, getRootUpgradeCost);
            return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
          }).join(',');
          avgCnt = this.engine.previewAverageRoots();
        } else {
          listSig = PILL_ORDER.map((id) => {
            const eaten = save.pills[id];
            const p = calcBulkPill(id, eaten, save.herbs, save.stones, this.bulkMode);
            return `${eaten}:${p.count}:${p.canAfford ? 1 : 0}`;
          }).join(',');
          avgCnt = this.engine.previewAveragePills();
        }
        bulkSig = `${avgCnt}#${listSig}`;
        this.cachedBulkAffordKey = bulkKey;
        this.cachedBulkAffordSig = bulkSig;
        this.cachedBulkAffordAt = nowMs;
      }
      return `cultivate#${this.cultivateSubTab}#${fmt}#${this.bulkMode}#${unlockedPills}#${save.herbCleared}#${save.mainRoot ?? 'metal'}#${bulkSig}`;
    }
    const enhLevelsKey = SLOT_ORDER.map((s) => save.slotEnhance[s]).join(',');
    const refineBulkKey = `refine:${this.bulkMode}:${enhLevelsKey}`;
    const reuseRefineBulk =
      this.bulkMode === 'max' &&
      !forceBulk &&
      refineBulkKey === this.cachedBulkAffordKey &&
      nowMs - this.cachedBulkAffordAt < 600;
    let refineBulkSig = this.cachedBulkAffordSig;
    if (!reuseRefineBulk) {
      const enhSig = SLOT_ORDER.map((s) => {
        const lv = save.slotEnhance[s];
        const p = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, save.stones, this.bulkMode, getSlotEnhanceCost);
        return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
      }).join(',');
      const avgEnh = this.engine.previewAverageEnhance();
      refineBulkSig = `${avgEnh}#${enhSig}`;
      this.cachedBulkAffordKey = refineBulkKey;
      this.cachedBulkAffordSig = refineBulkSig;
      this.cachedBulkAffordAt = nowMs;
    }
    if (forceBulk || !this.cachedRefinePowerSig || nowMs - this.cachedRefinePowerAt >= 800) {
      this.cachedRefinePowerSig = formatNum(this.engine.stats.combatPower);
      this.cachedRefinePowerAt = nowMs;
    }
    const artLv = save.natalArtifact?.level ?? 0;
    const veinLv = save.cave?.veinLevel ?? 0;
    const vowCnt = save.completedVows?.length ?? 0;
    const canBreakFlag = this.engine.canBreakthrough() ? 1 : 0;
    return `refine#${fmt}#${this.bulkMode}#${canBreakFlag}#${save.tribulationStage}#${save.maxFloor}#${artLv}#${veinLv}#${vowCnt}#${this.cachedRefinePowerSig}#${refineBulkSig}`;
  }

  private renderSidePanel(): void {
    const subKey = `${this.activeTab}:${this.skillSubTab}:${this.cultivateSubTab}`;
    const sameSub = subKey === this.lastSubScrollKey;
    const prevSubScroll = sameSub
      ? (this.sideBodyEl.querySelector<HTMLElement>('.subpanel-scroll')?.scrollTop ?? 0)
      : 0;
    const prevBagScroll = sameSub
      ? (this.sideBodyEl.querySelector<HTMLElement>('.bag-list')?.scrollTop ?? 0)
      : 0;
    const prevSideBodyScroll = sameSub ? this.sideBodyEl.scrollTop : 0;
    this.lastSubScrollKey = subKey;

    if (this.activeTab === 'bag') this.renderBagTab();
    else if (this.activeTab === 'skills') this.renderSkillsAndPetsTab();
    else if (this.activeTab === 'cultivate') this.renderRootsAndAlchemyTab();
    else this.renderRefineAndStatsTab();

    this.sideBodyEl.scrollTop = prevSideBodyScroll;
    if (prevSubScroll > 0) {
      const nextScrollEl = this.sideBodyEl.querySelector<HTMLElement>('.subpanel-scroll');
      if (nextScrollEl) nextScrollEl.scrollTop = prevSubScroll;
    }
    if (prevBagScroll > 0) {
      const nextBagEl = this.sideBodyEl.querySelector<HTMLElement>('.bag-list');
      if (nextBagEl) nextBagEl.scrollTop = prevBagScroll;
    }
  }

  private renderBagTab(): void {
    const { save, stats } = this.engine;
    const { deltaById, bestLoadout } = this.engine.getCachedBagEval();

    const forgeCost = this.engine.getForgeBatchCost(1);
    const forge10Cost = this.engine.getForgeBatchCost(10);
    const expandCost = getBagExpandCost(save.bagCapacity);
    const canExpand = save.bagCapacity < MAX_BAG_CAPACITY && save.stones.gte(expandCost);
    const lockedCount = save.bag.filter((it) => it.locked).length;
    const bagFull = save.bag.length >= save.bagCapacity;
    const salvageAllPreview = this.engine.getSalvageAllUnlockedPreview();

    if (this.inspectedEquipSlot && !save.equipped[this.inspectedEquipSlot]) {
      this.inspectedEquipSlot = null;
    }

    const curPreset: LoadoutPreset = isValidLoadoutPreset(save.loadoutPreset) ? save.loadoutPreset : 'balanced';
    const upgradesCount = bestLoadout.powerDelta.gt(0) ? bestLoadout.changedSlots.length : 0;

    const baseUrl = import.meta.env.BASE_URL || './';
    const equippedHtml = SLOT_ORDER.map((slot) => {
      const meta = SLOTS[slot];
      const item = save.equipped[slot];
      const enh = save.slotEnhance[slot] ?? 0;
      const r = item ? RARITIES[item.rarity] : null;
      const isInspected = Boolean(item && this.inspectedEquipSlot === slot);
      const setTag = item?.setId
        ? `<span class="slot-set-dot" style="color:${GEAR_SETS[item.setId].color}">[${GEAR_SETS[item.setId].tag}]</span>`
        : '';
      const iconSrc = item ? this.getEquipmentIconUrl(item, baseUrl) : `${baseUrl}icons/equip/slot_${slot}.png`;
      return `
        <div class="equip-slot ${item ? 'filled' : ''} ${isInspected ? 'inspected' : ''}"
             ${item ? `data-act="inspect-equip-slot" data-id="${slot}" title="点击查看完整词条与单件战力"` : ''}
             style="${r ? `border-color:${r.border};background:${r.bgTint}` : ''}">
          <div class="slot-head">
            <span class="slot-tag">${meta.name}${enh > 0 ? `+${enh}` : ''}${setTag ? ` ${setTag}` : ''}</span>
            ${
              item
                ? `<span class="slot-head-actions"><span class="slot-lv mono">L${item.itemLevel}</span><button class="mini-link slot-unequip-btn" type="button" data-act="unequip" data-id="${slot}" title="${bagFull ? '行囊已满，请先炼化或扩充' : '卸下装备'}" ${bagFull ? 'disabled' : ''}>×</button></span>`
                : `<span class="slot-empty">空</span>`
            }
          </div>
          ${
            item && r
              ? `
            <div class="equip-slot-row">
              <span class="equip-icon-box" style="border-color:${r.border};background:${r.bgTint}">
                <img class="equip-icon-img" src="${iconSrc}" alt="${item.name}" loading="lazy" />
              </span>
              <div class="equip-slot-copy">
                <div class="slot-item-name" style="color:${r.color}">${item.name}</div>
                <div class="slot-item-stat slot-item-sub mono">${formatModifier(item.baseMod)}</div>
              </div>
            </div>
          `
              : `<div class="equip-slot-row empty-row"><span class="equip-icon-box empty"><img class="equip-icon-img" src="${iconSrc}" alt="${meta.name}" loading="lazy" /></span><div class="slot-placeholder">—</div></div>`
          }
        </div>
      `;
    }).join('');

    const equipDetailHtml = this.inspectedEquipSlot
      ? this.renderEquipDetailPanel(this.inspectedEquipSlot, baseUrl)
      : '';

    const setResPill =
      stats.setBonusScale > 1.001
        ? `<span class="bag-set-res-pill mono" data-tip="星图套装共鸣\n所有已激活的套装效果放大 ×${stats.setBonusScale.toFixed(2)}">共鸣×${stats.setBonusScale.toFixed(2)}</span>`
        : '';
    const setsBoxHtml =
      stats.activeSets.length === 0
        ? ''
        : (() => {
            const summaryPills = stats.activeSets
              .map((s) => {
                const col = GEAR_SETS[s.id].color;
                const mech = GEAR_SET_MECHANIC_TEXT[s.id];
                const activeTier = s.tier6Active ? '6件' : s.tier4Active ? '4件' : s.tier2Active ? '2件' : '';
                const tipText = this.escapeHtml(
                  [
                    `${s.name}（${s.count}/6）· ${mech.theme}`,
                    `${s.tier2Active ? '✓' : '○'} 2件：${s.bonus2Text}`,
                    `${s.tier4Active ? '✓' : '○'} 4件：${s.bonus4Text}`,
                    `   ✦ 机制：${mech.tier4Mech}`,
                    `${s.tier6Active ? '✓' : '○'} 6件：${s.bonus6Text}`,
                    `   ✦ 机制：${mech.tier6Mech}`,
                  ].join('\n')
                );
                return `<span class="bag-set-chip ${activeTier ? 'active' : ''}" style="--set-col:${col}" data-tip="${tipText}"><strong>${GEAR_SETS[s.id].tag}</strong><span class="mono">${s.count}/6</span>${activeTier ? `<em>${activeTier}</em>` : ''}</span>`;
              })
              .join('');

            const detailHtml = this.setsExpanded
              ? `<div class="bag-sets-detail">
                  ${
                    stats.setBonusScale > 1.001
                      ? `<div class="bag-set-line"><strong style="color:#f2c15a">星图套装共鸣</strong><span class="set-on">套装效果 ×${stats.setBonusScale.toFixed(2)}</span></div>`
                      : ''
                  }
                  ${stats.activeSets
                    .map((s) => {
                      const col = GEAR_SETS[s.id].color;
                      const mech = GEAR_SET_MECHANIC_TEXT[s.id];
                      return `
                        <div class="bag-set-line">
                          <strong style="color:${col}">${s.name} ${s.count}/6 · ${mech.theme}</strong>
                          <span class="${s.tier2Active ? 'set-on' : 'set-off'}">${s.tier2Active ? '✓' : '○'}2件 ${s.bonus2Text}</span>
                          <span class="${s.tier4Active ? 'set-on' : 'set-off'}">${s.tier4Active ? '✓' : '○'}4件 ${s.bonus4Text} · ${mech.tier4Mech}</span>
                          <span class="${s.tier6Active ? 'set-on' : 'set-off'}">${s.tier6Active ? '✓' : '○'}6件 ${s.bonus6Text} · ${mech.tier6Mech}</span>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : '';

            return `
              <div class="bag-sets-box">
                <div class="bag-sets-head" data-act="toggle-sets-expand" data-tip="${this.setsExpanded ? '点击收起套装详细词条' : '点击展开查看全部 2/4/6 件套装效果'}">
                  <div class="bag-sets-chips">
                    <span class="bag-sets-label">套装</span>
                    ${setResPill}
                    ${summaryPills}
                  </div>
                  <span class="bag-sets-toggle">${this.setsExpanded ? '收起 ▴' : '展开 ▾'}</span>
                </div>
                ${detailHtml}
              </div>
            `;
          })();

    const sortedBag = [...save.bag].sort((a, b) => {
      const ca = canEquipItem(save, a);
      const cb = canEquipItem(save, b);
      const da = deltaById.get(a.id) ?? ZERO;
      const db = deltaById.get(b.id) ?? ZERO;
      const rankA = ca && da.gt(0) ? 2 : da.gt(0) ? 1 : 0;
      const rankB = cb && db.gt(0) ? 2 : db.gt(0) ? 1 : 0;
      if (rankA !== rankB) return rankB - rankA;
      return b.power - a.power;
    });

    const totalPages = Math.max(1, Math.ceil(sortedBag.length / this.bagPageSize));
    if (this.bagPage >= totalPages) {
      this.bagPage = totalPages - 1;
    }
    const pageItems = sortedBag.slice(
      this.bagPage * this.bagPageSize,
      (this.bagPage + 1) * this.bagPageSize
    );

    const bagHtml =
      pageItems.length === 0
        ? `<div class="empty-bag">行囊空</div>`
        : pageItems.map((item) => this.renderItemCard(item, deltaById.get(item.id) ?? ZERO)).join('');

    const salCfg = save.autoSalvage;
    const salR = salCfg.maxRarity >= 0 ? RARITIES[salCfg.maxRarity as RarityId] : null;
    const salSummary = this.formatAutoSalvageSummary(salCfg);
    const salBtnStyle =
      salCfg.enabled && salR
        ? `border-color:${salR.border};color:${salR.color};background:${salR.bgTint}`
        : salCfg.enabled
          ? 'border-color:rgba(242,182,92,0.65);color:#ffd98a;background:rgba(242,156,76,0.14)'
          : '';

    const unlockedCount = save.bag.length - lockedCount;
    const salvageAllTitle =
      salvageAllPreview.count === 0 && salvageAllPreview.protectedUpgradeCount > 0
        ? `行囊内仅剩已锁定或 ${salvageAllPreview.protectedUpgradeCount} 件「一键换装」更强装备，已自动保护不参与全炼化`
        : salvageAllPreview.protectedUpgradeCount > 0
          ? `炼化其余未锁定装备（已锁定及 ${salvageAllPreview.protectedUpgradeCount} 件「一键换装」更强装备自动保留）`
          : '炼化行囊内全部未锁定装备（已锁定装备保留）';

    const loadoutPresetHtml = `
      <div class="loadout-preset-bar" role="group" aria-label="一键换装策略">
        <span class="loadout-preset-label">换装策略</span>
        <div class="loadout-preset-pills">
          ${LOADOUT_PRESET_ORDER.map((pid) => {
            const p = LOADOUT_PRESETS[pid];
            const active = curPreset === pid;
            const tip = this.escapeHtml(`一键换装策略 · ${p.name}\n${p.desc}`);
            return `<button class="loadout-preset-pill ${active ? 'active' : ''}" type="button" data-act="set-loadout-preset" data-id="${p.id}" data-tip="${tip}">${p.short}</button>`;
          }).join('')}
        </div>
      </div>
    `;

    this.sideBodyEl.innerHTML = `
      <div class="equip-grid">${equippedHtml}</div>
      ${equipDetailHtml}
      ${setsBoxHtml}

      <div class="bag-toolbar">
        <button class="act-btn cta-btn ${upgradesCount > 0 ? 'ready' : ''}" type="button" data-act="equip-best" ${upgradesCount === 0 ? 'disabled' : ''}>
          一键换装${upgradesCount > 0 ? `(${upgradesCount})` : ''}
        </button>
        <button class="act-btn" type="button" data-act="salvage-weaker">炼化低战</button>
        <button class="act-btn gold" type="button" data-act="forge" ${save.stones.lt(forgeCost) ? 'disabled' : ''} title="单次炼宝 · 消耗 ${formatNum(forgeCost)} 灵石">
          炼宝·${formatNum(forgeCost)}
        </button>
        <button class="act-btn gold forge-ten-btn" type="button" data-act="forge-ten" ${save.stones.lt(forge10Cost) ? 'disabled' : ''}
                title="十连炼宝（自动适配穿戴等级与自动炼化）· 消耗 ${formatNum(forge10Cost)} 灵石">
          十连×10
        </button>
        <button class="act-btn wish-btn ${save.forgeWishSet ? 'on' : ''} ${this.wishPopoverOpen ? 'open' : ''}" type="button" data-act="toggle-wish-popover"
                style="${save.forgeWishSet ? `border-color:${GEAR_SETS[save.forgeWishSet].color}88;color:${GEAR_SETS[save.forgeWishSet].color}` : ''}"
                title="点击展开炼宝定轨套装列表（出套装时 40% 概率定向出该套装）">
          <span>${save.forgeWishSet ? `定轨:${GEAR_SETS[save.forgeWishSet].tag}` : '定轨:随机'}</span>
          <span class="wish-caret">${this.wishPopoverOpen ? '▴' : '▾'}</span>
        </button>
      </div>

      ${loadoutPresetHtml}

      <div class="bag-batch-bar">
        <button class="bag-batch-btn" type="button" data-act="lock-all" ${unlockedCount === 0 ? 'disabled' : ''} title="锁定行囊内全部未锁定装备">
          全锁定${unlockedCount > 0 ? `(${unlockedCount})` : ''}
        </button>
        <button class="bag-batch-btn" type="button" data-act="unlock-all" ${lockedCount === 0 ? 'disabled' : ''} title="解锁行囊内全部已锁定装备">
          全解锁${lockedCount > 0 ? `(${lockedCount})` : ''}
        </button>
        <button class="bag-batch-btn danger" type="button" data-act="salvage-all-unlocked" ${salvageAllPreview.count === 0 ? 'disabled' : ''} title="${salvageAllTitle}">
          全炼化${salvageAllPreview.count > 0 ? `(${salvageAllPreview.count})` : ''}
        </button>
      </div>

      <div class="bag-subbar">
        <div class="bag-cap-group">
          <span class="bag-count mono">${save.bag.length}/${save.bagCapacity}</span>
          ${
            save.bagCapacity < MAX_BAG_CAPACITY
              ? `<button class="expand-bag-btn ${canExpand ? 'ready' : ''}" type="button" data-act="expand-bag" ${!canExpand ? 'disabled' : ''}>+${BAG_EXPAND_STEP}格·${formatNum(expandCost)}</button>`
              : `<span class="bag-max-tag">满阶</span>`
          }
        </div>
        <button class="auto-salvage-trigger ${salCfg.enabled ? 'on' : ''} ${this.salvagePopoverOpen ? 'open' : ''}"
                type="button" data-act="toggle-salvage-popover" style="${salBtnStyle}">
          <span>自动炼化：${salSummary}</span>
          <span class="salvage-caret">${this.salvagePopoverOpen ? '▴' : '▾'}</span>
        </button>
      </div>

      <div class="bag-list">${bagHtml}</div>

      <div class="bag-pager">
        <button class="pager-btn" type="button" data-act="bag-prev" ${this.bagPage <= 0 ? 'disabled' : ''}>◀</button>
        <span class="pager-info mono">${this.bagPage + 1} / ${totalPages}</span>
        <button class="pager-btn" type="button" data-act="bag-next" ${this.bagPage >= totalPages - 1 ? 'disabled' : ''}>▶</button>
      </div>
    `;
  }

  private renderEquipDetailPanel(slot: EquipSlot, baseUrl: string): string {
    const { save } = this.engine;
    const item = save.equipped[slot];
    if (!item) return '';
    const meta = SLOTS[slot];
    const enh = save.slotEnhance[slot] ?? 0;
    const r = RARITIES[item.rarity];
    const iconSrc = this.getEquipmentIconUrl(item, baseUrl);
    const setMeta = item.setId ? GEAR_SETS[item.setId] : null;
    const setMech = item.setId ? GEAR_SET_MECHANIC_TEXT[item.setId] : null;
    const setBadge = setMeta
      ? `<span class="set-mini" style="color:${setMeta.color};border-color:${setMeta.color}66">${setMeta.name}</span>`
      : '';
    const refCost = getReforgeAffixCost(item);
    const canReforge =
      save.stones.gte(refCost.stones) && safeDec(save.artifactEssence, 0).gte(refCost.essence);
    const reforgeTip = this.escapeHtml(
      `消耗 ${formatNum(refCost.stones)} 灵石 + ${formatNum(refCost.essence)} 灵韵洗炼此词条（必不重复，高保底区间，失败零惩罚）`
    );
    const nowTs = Date.now();
    const jiSlot =
      this.lastJustRolledJi && this.lastJustRolledJi.until > nowTs
        ? this.lastJustRolledJi
        : null;
    const affixesHtml =
      item.affixes.length > 0
        ? item.affixes
            .map((a, idx) => {
              const tier = getAffixQualityTier(a, item.itemLevel, item.rarity);
              const isJustJi = Boolean(jiSlot && jiSlot.slot === slot && jiSlot.idx === idx);
              return `<span class="equip-affix-chip${isJustJi ? ' just-rolled-ji' : ''}"><span class="affix-tier tier-${tier.id}">${tier.label}</span><span class="mod-affix">${formatModifier(a)}</span><button class="affix-reforge-btn" type="button" data-act="reforge-affix" data-id="${slot}:${idx}" ${!canReforge ? 'disabled' : ''} data-tip="${reforgeTip}">洗</button></span>`;
            })
            .join('')
        : `<span class="equip-detail-empty">无附加词条</span>`;

    return `
      <section class="equip-detail-panel" style="border-color:${r.border};background:${r.bgTint}" aria-label="已穿戴装备详情">
        <div class="equip-detail-head">
          <div class="equip-detail-title">
            <span class="bag-icon-box" style="border-color:${r.border};background:${r.bgTint}">
              <img class="bag-icon-img" src="${iconSrc}" alt="${item.name}" />
            </span>
            <span class="rarity-pill" style="color:${r.color};border-color:${r.border}">${r.name}</span>
            ${setBadge}
            <strong class="equip-detail-name" style="color:${r.color}">${item.name}</strong>
            <span class="equip-detail-meta mono">${meta.name}${enh > 0 ? `+${enh}` : ''} · Lv.${item.itemLevel}</span>
          </div>
          <div class="equip-detail-right">
            <span class="equip-detail-power mono">战力 ${formatNum(item.power)}</span>
            <button class="equip-detail-close" type="button" data-act="close-equip-detail" aria-label="关闭详情">✕</button>
          </div>
        </div>
        <div class="equip-detail-mods">
          <span class="mod-base">${formatModifier(item.baseMod)}</span>
          ${affixesHtml}
        </div>
        ${
          setMeta && setMech
            ? `<div class="equip-detail-setline" data-tip="${this.escapeHtml(`${setMeta.name} · ${setMech.theme}\n4件机制：${setMech.tier4Mech}\n6件机制：${setMech.tier6Mech}`)}">
                 <strong style="color:${setMeta.color}">${setMeta.name} · ${setMech.theme}</strong>
                 <span>2件 ${setMeta.bonus2Text} · 4件 ${setMeta.bonus4Text}（${setMech.tier4Mech}） · 6件 ${setMeta.bonus6Text}（${setMech.tier6Mech}）</span>
               </div>`
            : ''
        }
      </section>
    `;
  }

  private async confirmSalvageAllUnlocked(): Promise<void> {
    const pv = this.engine.getSalvageAllUnlockedPreview();
    if (pv.count <= 0) return;

    const sections: Array<{ heading: string; tone: 'reset' | 'keep' | 'info'; items: string[] }> = [];
    if (pv.protectedUpgradeCount > 0) {
      sections.push({
        heading: '自动保护保留',
        tone: 'keep',
        items: [`已自动保留 ${pv.protectedUpgradeCount} 件「一键换装」更强装备（不参与全炼化）`],
      });
    }

    const warnItems: string[] = [];
    if (pv.setCount > 0) {
      warnItems.push(`⚠️ 包含 ${pv.setCount} 件未锁定套装部件`);
    }
    if (pv.upgradeCount > 0) {
      warnItems.push(`⚠️ 包含 ${pv.upgradeCount} 件高战待穿装备（如越级未达穿戴等级的备选装）`);
    }
    if (warnItems.length > 0) {
      sections.push({
        heading: '高价值装备提醒',
        tone: 'reset',
        items: warnItems,
      });
    }

    const hasRisk = warnItems.length > 0;
    const confirmed = await showConfirmModal({
      title: '确认全炼化未锁定装备',
      message: `本次将炼化 ${pv.count} 件未锁定装备，预计获得 +${formatNum(pv.stones)} 灵石。`,
      sections: sections.length > 0 ? sections : undefined,
      confirmText: `确认炼化 (${pv.count}件)`,
      cancelText: '取消',
      danger: hasRisk,
      confirmTone: hasRisk ? 'danger' : 'gold',
    });

    if (confirmed) {
      this.playUiSfx('salvage');
      this.engine.salvageAllUnlocked();
    }
  }

  /** 根据装备槽位、名称关键字与套装五行属性匹配 36 款专属高清像素装备配图（同槽位 6 种独立外观） */
  private getEquipmentIconUrl(
    item: Pick<EquipmentItem, 'slot' | 'name' | 'setId'>,
    baseUrl?: string
  ): string {
    const base = baseUrl ?? (import.meta.env.BASE_URL || './');
    const name = item.name || '';
    const slot = item.slot;

    const matchByRules = (rules: Array<[RegExp, number]>): number | null => {
      for (const [re, idx] of rules) {
        if (re.test(name)) return idx;
      }
      return null;
    };

    let variant: number | null = null;
    switch (slot) {
      case 'weapon':
        variant = matchByRules([
          [/剑匣|剑魄|古剑|含光/, 4],
          [/霜|寒|冰|沧澜/, 2],
          [/重剑|赤|焚|诛仙|血/, 3],
          [/破军|斩龙|干将|问天|龙|戟/, 5],
          [/紫霄|星陨|星|流光|惊鸿|仙锋|矛/, 6],
          [/青莲|青冥|飞剑|道剑|长剑|灵刃|太阿|承影|神剑|青竹/, 1],
        ]);
        break;
      case 'armor':
        variant = matchByRules([
          [/鹤氅|羽衣|霞帔|霓裳|九华/, 2],
          [/龙鳞|神铠|灵甲|金缕/, 3],
          [/紫霞|星纱|太虚|仙裳/, 4],
          [/玄墨|赤凰|玄冥|战袍|玄衫/, 5],
          [/冰蚕|素雪|天蚕|沧溟|碧霄/, 6],
          [/云纹|青丝|流云|八卦|太清|道袍|道衣|云衣|法衣/, 1],
        ]);
        break;
      case 'seal':
        variant = matchByRules([
          [/护心镜|宝镜|玄鉴|护心/, 1],
          [/玉玺|昊天|昆仑|九鼎/, 2],
          [/番天印|金印|天印|镇岳|盘古/, 3],
          [/镇魂碑|镇魂|伏魔|道徽/, 4],
          [/阵盘|八卦|乾坤|天罡|山河/, 5],
          [/灵盾|玄武|灵龟|金刚|不动|镇海/, 6],
        ]);
        break;
      case 'jade':
        variant = matchByRules([
          [/玉环|神璧|灵珏|心珏|瑶池/, 2],
          [/玉符|玉简|灵圭|太清|清虚/, 3],
          [/道珠|玉髓|冰心|寒髓|玄冰|凝神/, 4],
          [/赤炎|朱雀|魂玉|白虎/, 5],
          [/紫薇|星辰|天机|苍穹|道坠|灵犀|九窍/, 6],
          [/玉佩|墨翠|温润|碧落|青龙/, 1],
        ]);
        break;
      case 'boots':
        variant = matchByRules([
          [/御风|乘风|疾风|风靴|飞履|轻靴|凌波/, 2],
          [/惊雷|追电|神靴|登霄/, 3],
          [/逐月|踏星|星靴|幻影|步虚/, 4],
          [/游龙|霞履|轻鸿|缩地/, 5],
          [/逍遥|青冥|道履|灵履|步靴|流履|御虚/, 6],
          [/踏云|流云|云履|仙靴|鹤影/, 1],
        ]);
        break;
      case 'artifact':
        variant = matchByRules([
          [/葫芦|紫金|乾坤袋|落宝/, 1],
          [/丹鼎|玄黄|山河|混元/, 2],
          [/宝塔|玲珑|万寿|仙幡/, 3],
          [/神钟|东皇|定海|玉笛/, 4],
          [/宝莲|造化|太极|阴阳|浮尘|道图/, 5],
          [/青灯|神灯|九幽|星盘|紫微|天机|星河|混沌/, 6],
        ]);
        break;
    }

    if (variant === null && item.setId) {
      const setAffinity: Record<string, Record<EquipmentItem['slot'], number>> = {
        qinglian: { weapon: 1, armor: 1, seal: 5, jade: 1, boots: 2, artifact: 5 },
        jiuxiao: { weapon: 6, armor: 4, seal: 3, jade: 6, boots: 3, artifact: 4 },
        xuanwu: { weapon: 5, armor: 3, seal: 6, jade: 2, boots: 6, artifact: 2 },
        taixu: { weapon: 6, armor: 4, seal: 5, jade: 6, boots: 4, artifact: 6 },
        chiyan: { weapon: 3, armor: 5, seal: 3, jade: 5, boots: 5, artifact: 2 },
        youming: { weapon: 3, armor: 5, seal: 4, jade: 5, boots: 6, artifact: 6 },
        xuanbing: { weapon: 2, armor: 6, seal: 1, jade: 4, boots: 1, artifact: 5 },
        hongmeng: { weapon: 5, armor: 2, seal: 2, jade: 3, boots: 5, artifact: 3 },
      };
      variant = setAffinity[item.setId]?.[slot] ?? null;
    }

    if (variant === null) {
      let hash = 0;
      for (let i = 0; i < name.length; i += 1) {
        hash = (hash * 31 + name.charCodeAt(i)) | 0;
      }
      variant = (Math.abs(hash) % 6) + 1;
    }

    return `${base}icons/equip/eq_${slot}_${variant}.png`;
  }

  private renderItemCard(item: EquipmentItem, delta: Decimal): string {
    const r = RARITIES[item.rarity];
    const slotMeta = SLOTS[item.slot];
    const equippable = canEquipItem(this.engine.save, item);
    const salvageVal = getSalvageValue(item);
    const iconSrc = this.getEquipmentIconUrl(item);
    const deltaHtml =
      delta.gt(0)
        ? `<span class="delta up mono">▲+${formatNum(delta)}</span>`
        : delta.lt(0)
          ? `<span class="delta down mono">▼-${formatNum(delta.abs())}</span>`
          : `<span class="delta flat mono">=0</span>`;

    const setBadge = item.setId
      ? `<span class="set-mini" style="color:${GEAR_SETS[item.setId].color};border-color:${GEAR_SETS[item.setId].color}55">${GEAR_SETS[item.setId].tag}</span>`
      : '';

    const isHighlighted = this.highlightedBagItemId === item.id;
    return `
      <article class="item-card ${!equippable ? 'level-locked' : ''}${isHighlighted ? ' is-mythic-highlight' : ''}" data-item-id="${this.escapeHtml(item.id)}" style="border-left-color:${r.color};background:${r.bgTint}">
        <div class="item-top">
          <div class="item-title-wrap">
            <span class="bag-icon-box" style="border-color:${r.border};background:${r.bgTint}">
              <img class="bag-icon-img" src="${iconSrc}" alt="${item.name}" loading="lazy" />
            </span>
            <span class="rarity-pill" style="color:${r.color};border-color:${r.border}">${r.name}</span>
            ${setBadge}
            <strong class="item-name" style="color:${r.color}">${item.name}</strong>
          </div>
          <div class="item-actions">
            <button class="mini-btn equip" type="button" data-act="equip" data-id="${item.id}" ${!equippable ? 'disabled' : ''}>穿戴</button>
            <button class="mini-btn" type="button" data-act="lock" data-id="${item.id}">${item.locked ? '已锁' : '锁'}</button>
            <button class="mini-btn danger" type="button" data-act="salvage" data-id="${item.id}" ${item.locked ? 'disabled' : ''}>
              炼+${formatNum(salvageVal)}
            </button>
          </div>
        </div>
        <div class="item-mods">
          <span class="item-meta mono">${equippable ? `${slotMeta.name}·Lv.${item.itemLevel}` : slotMeta.name}</span>
          ${!equippable ? `<span class="req-lv-tag mono">需Lv.${item.itemLevel}</span>` : ''}
          ${deltaHtml}
          <span class="mod-base">${formatModifier(item.baseMod)}</span>
          ${item.affixes
            .map((a) => {
              const tier = getAffixQualityTier(a, item.itemLevel, item.rarity);
              return `<span class="mod-affix"><span class="affix-tier tier-${tier.id}">${tier.label}</span>${formatModifier(a)}</span>`;
            })
            .join('')}
        </div>
      </article>
    `;
  }

  private renderBulkBarHtml(): string {
    const opts: Array<{ id: BulkMode; label: string }> = [
      { id: '1', label: '×1' },
      { id: '10', label: '×10' },
      { id: '100', label: '×100' },
      { id: 'max', label: '最高' },
    ];
    return `
      <div class="bulk-pills" role="group">
        ${opts
          .map(
            (o) =>
              `<button class="bulk-pill ${this.bulkMode === o.id ? 'active' : ''}" type="button" data-act="set-bulk-mode" data-id="${o.id}">${o.label}</button>`
          )
          .join('')}
      </div>
    `;
  }

  private renderSkillCard(id: SkillId, eqCount: number, maxSlots: number): string {
    const { save } = this.engine;
    const def = SKILLS[id];
    const lv = save.skills[id] ?? 0;
    const unlocked = isSkillUnlocked(save, id);
    const maxed = lv >= def.maxLevel;
    const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
    const plan = calcBulkUpgrade(lv, def.maxLevel, save.stones, effMode, (l) =>
      getSkillUpgradeCost(id, l)
    );
    const canPay = unlocked && !maxed && plan.canAfford;
    const isEquipped = def.kind === 'active' && save.equippedSkills.includes(id as ActiveSkillId);
    const eqIdx = isEquipped ? save.equippedSkills.indexOf(id as ActiveSkillId) : -1;
    const isSlotsFull = eqCount >= maxSlots;
    const canToggleEquip =
      def.kind === 'active' &&
      lv > 0 &&
      (isEquipped ? eqCount > 1 : true);
    const equipBtnLabel = isEquipped ? '已装' : isSlotsFull ? '替换出战' : '装配';
    const equipBtnTitle =
      !isEquipped && isSlotsFull ? '出战槽位已满，点击将替换最早出战的主动神通' : '';
    const lockReason = getSkillUnlockText(id);
    const isTrialSkill = Boolean(def.unlockTowerStage || def.unlockSwordStage || def.unlockHuntStage);
    const upgLabel = maxed
      ? '满级'
      : !unlocked
        ? lockReason
        : lv === 0
          ? `领悟·${formatNum(plan.cost)}`
          : `升${plan.count > 1 ? plan.count : ''}·${formatNum(plan.cost)}`;

    let schoolTagHtml = '';
    let awakenBadgeHtml = '';
    if (def.kind === 'active') {
      const activeId = id as ActiveSkillId;
      const school = SKILL_SCHOOL_META[SKILL_SCHOOL_MAP[activeId]];
      schoolTagHtml = `<span class="skill-school-tag" style="--school-col:${school.color};color:${school.color};border-color:${school.color}55" data-tip="${this.escapeHtml(`派系：${school.name}\n调整出战顺序可与相邻派系触发法阵连携`)}">${school.short}</span>`;
      const awaken = getSkillAwakening(activeId, lv);
      if (awaken.tier > 0 || awaken.nextLv !== null) {
        const roman = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ'][awaken.tier];
        const awakenText = awaken.tier > 0 ? `真意${roman}` : `${awaken.nextLv}级觉醒`;
        const awakenTip = this.escapeHtml(
          awaken.tier > 0
            ? `${awaken.label}（Lv.${lv}）\n${awaken.summary}${awaken.nextLv ? `\n下一重觉醒：Lv.${awaken.nextLv}` : '\n已达三重圆满真意'}`
            : `未觉醒（当前 Lv.${lv}）\n${awaken.summary}`
        );
        awakenBadgeHtml = `<span class="skill-awaken-badge ${awaken.tier > 0 ? `awakened tier-${awaken.tier}` : 'unawakened'}" data-tip="${awakenTip}">${awakenText}</span>`;
      }
    }

    const orderBtnsHtml =
      isEquipped && eqCount > 1
        ? `<span class="skill-order-group">
             <button class="mini-btn skill-order-btn" type="button" data-act="move-skill-prev" data-id="${id}" ${eqIdx <= 0 ? 'disabled' : ''} data-tip="前移神通槽位（当前第 ${eqIdx + 1}/${eqCount} 槽）">◀</button>
             <span class="skill-slot-num mono" data-tip="当前出战槽位序号（相邻槽位可触发法阵连携）">#${eqIdx + 1}</span>
             <button class="mini-btn skill-order-btn" type="button" data-act="move-skill-next" data-id="${id}" ${eqIdx >= eqCount - 1 ? 'disabled' : ''} data-tip="后移神通槽位（当前第 ${eqIdx + 1}/${eqCount} 槽）">▶</button>
           </span>`
        : '';

    return `
      <article class="skill-card ${!unlocked ? 'locked' : ''} ${isEquipped ? 'equipped' : ''} ${!unlocked && isTrialSkill ? 'tower-skill' : ''}">
        <div class="skill-card-head">
          <div class="skill-head-left">
            <strong class="serif">${def.name}</strong>
            ${schoolTagHtml}
            ${awakenBadgeHtml}
          </div>
          <span class="skill-lv mono">${lv > 0 ? `Lv.${lv}` : def.tag}</span>
        </div>
        <p class="skill-desc">${def.description(def.kind === 'active' ? softActionScale(Math.max(1, lv)) : Math.max(1, lv))}</p>
        <div class="skill-card-foot">
          <div class="skill-foot-left">
            ${orderBtnsHtml || `<span class="skill-tag">${def.tag}</span>`}
          </div>
          <div class="skill-head-btns">
            ${
              def.kind === 'active' && lv > 0
                ? `<button class="mini-btn ${isEquipped ? 'equip' : isSlotsFull ? 'replace' : ''}" type="button" data-act="toggle-skill-equip" data-id="${id}" ${!canToggleEquip ? 'disabled' : ''} ${equipBtnTitle ? `title="${equipBtnTitle}"` : ''}>${equipBtnLabel}</button>`
                : ''
            }
            <button class="mini-act-btn ${canPay ? 'gold' : ''}" type="button" data-act="upgrade-skill" data-id="${id}" ${
              !canPay ? 'disabled' : ''
            }>${upgLabel}</button>
          </div>
        </div>
      </article>
    `;
  }

  private renderSkillsAndPetsTab(): void {
    const { save, stats } = this.engine;
    const eqCount = save.equippedSkills.length;
    const maxSlots = stats.maxEquippedSkills;
    const maxPets = stats.maxActivePets;
    const activePetCount = save.activePets.length;
    const unlockedPassives = PASSIVE_SKILL_ORDER.filter((id) => isSkillUnlocked(save, id)).length;
    const ownedPets = PET_ORDER.filter((id) => (save.pets[id] ?? 0) > 0).length;

    const badges = this.engine.getNavigationBadges();
    const subTabsHtml = `
      <div class="subtab-bar">
        <button class="subtab-btn ${this.skillSubTab === 'active' ? 'active' : ''}" type="button" data-act="set-skill-sub" data-id="active">
          <span>主动神通</span><small class="mono">${eqCount}/${maxSlots}</small><span class="subtab-dot ${badges.activeReady ? 'on' : ''}" data-sub-badge="active" aria-hidden="true"></span>
        </button>
        <button class="subtab-btn ${this.skillSubTab === 'passive' ? 'active' : ''}" type="button" data-act="set-skill-sub" data-id="passive">
          <span>被动心法</span><small class="mono">${unlockedPassives}/${PASSIVE_SKILL_ORDER.length}</small><span class="subtab-dot ${badges.passiveReady ? 'on' : ''}" data-sub-badge="passive" aria-hidden="true"></span>
        </button>
        <button class="subtab-btn ${this.skillSubTab === 'pets' ? 'active' : ''}" type="button" data-act="set-skill-sub" data-id="pets">
          <span>本命灵兽</span><small class="mono">${ownedPets}/${PET_ORDER.length}</small><span class="subtab-dot ${badges.petsReady ? 'on' : ''}" data-sub-badge="pets" aria-hidden="true"></span>
        </button>
      </div>
    `;

    const curDaoHeart: DaoHeartId = isValidDaoHeart(save.daoHeart) ? save.daoHeart : 'none';

    if (this.skillSubTab === 'active') {
      const avgSteps = this.engine.previewAverageEquippedSkills();
      const nextSlotHint = maxSlots < 8 ? ' · 星图可扩至8槽' : ' · 已满槽';
      const curDh = DAO_HEARTS[curDaoHeart];
      const daoHeartHtml = `
        <div class="dao-heart-bar" style="--dh-active-col:${curDh.color}">
          <div class="dao-heart-head">
            <span class="dao-heart-label">道心抉择</span>
            <span class="dao-heart-summary" style="color:${curDh.color}">${curDh.tag} · ${curDh.pros}</span>
          </div>
          <div class="dao-heart-chips" role="group" aria-label="本命道心抉择">
            ${DAO_HEART_ORDER.map((dhId) => {
              const dh = DAO_HEARTS[dhId];
              const active = curDaoHeart === dhId;
              const tip = this.escapeHtml(
                `${dh.name}（${dh.tag}）\n${dh.summary}\n✦ 增益：${dh.pros}\n✧ 代价：${dh.cons}`
              );
              return `<button class="dao-heart-chip ${active ? 'active' : ''}" type="button" data-act="set-dao-heart" data-id="${dh.id}" style="--dh-col:${dh.color}${active ? `;border-color:${dh.color};color:${dh.color};background:${dh.color}1e` : ''}" data-tip="${tip}">${dh.name}</button>`;
            }).join('')}
          </div>
        </div>
      `;

      const activeCombos = getActiveSkillCombos(save.equippedSkills);
      const activeComboIds = new Set(activeCombos.map((c) => c.id));
      const orderedCombos = [
        ...SKILL_COMBO_ORDER.filter((cid) => activeComboIds.has(cid)),
        ...SKILL_COMBO_ORDER.filter((cid) => !activeComboIds.has(cid)),
      ];
      const comboStripHtml = `
        <div class="combo-strip">
          <span class="combo-strip-label">法阵连携 <small class="mono">${activeCombos.length}/${SKILL_COMBO_ORDER.length}</small></span>
          <div class="combo-pills">
            ${orderedCombos
              .map((cid) => {
                const c = SKILL_COMBOS[cid];
                const isOn = activeComboIds.has(cid);
                const tip = this.escapeHtml(
                  `${isOn ? '✦ 已激活 · ' : '○ 未激活 · '}${c.name}（${c.tag}）\n触发条件：${c.requirement}\n连携效果：${c.desc}`
                );
                return `<span class="combo-pill ${isOn ? 'active' : 'inactive'}" style="--combo-col:${c.color}${isOn ? `;border-color:${c.color}88;color:${c.color};background:${c.color}1e` : ''}" data-tip="${tip}">${isOn ? `✦ ${c.name}` : `${c.name}`}</span>`;
              })
              .join('')}
          </div>
        </div>
      `;

      const buildSlotsHtml = this.renderBuildSlotsBarHtml();
      const cardsHtml = ACTIVE_SKILL_ORDER.map((id) =>
        this.renderSkillCard(id, eqCount, maxSlots)
      ).join('');
      this.sideBodyEl.innerHTML = `
        ${subTabsHtml}
        <div class="panel-section-head">
          <div class="panel-head-left">
            <span class="mono accent-jade">出战 ${eqCount}/${maxSlots}${nextSlotHint}</span>
            <button class="avg-upg-btn ${avgSteps > 0 ? 'ready' : ''}" type="button" data-act="avg-equipped-skills" ${avgSteps <= 0 ? 'disabled' : ''}>
              一键均升装配${avgSteps > 0 ? ` +${avgSteps}` : ''}
            </button>
          </div>
          ${this.renderBulkBarHtml()}
        </div>
        ${buildSlotsHtml}
        ${daoHeartHtml}
        ${comboStripHtml}
        <div class="subpanel-scroll">
          <div class="skill-grid">${cardsHtml}</div>
        </div>
      `;
      return;
    }

    if (this.skillSubTab === 'passive') {
      const avgSteps = this.engine.previewAveragePassives();
      const totalPassiveLv = PASSIVE_SKILL_ORDER.reduce((acc, id) => acc + (save.skills[id] ?? 0), 0);
      const passTier = getCultivationStaircaseInfo(totalPassiveLv, 1.04);
      const cardsHtml = PASSIVE_SKILL_ORDER.map((id) =>
        this.renderSkillCard(id, eqCount, maxSlots)
      ).join('');
      this.sideBodyEl.innerHTML = `
        ${subTabsHtml}
        <div class="panel-section-head">
          <div class="panel-head-left">
            <span class="resonance-badge mono">心法·${passTier.tierName} ${formatMult(passTier.mult)} · 差${passTier.toNext}级破阶</span>
            <button class="avg-upg-btn ${avgSteps > 0 ? 'ready' : ''}" type="button" data-act="avg-passives" ${avgSteps <= 0 ? 'disabled' : ''}>
              一键均升被动${avgSteps > 0 ? ` +${avgSteps}` : ''}
            </button>
          </div>
          ${this.renderBulkBarHtml()}
        </div>
        <div class="subpanel-scroll">
          <div class="skill-grid">${cardsHtml}</div>
        </div>
      `;
      return;
    }

    const base = import.meta.env.BASE_URL || './';
    const avgPets = this.engine.previewAverageActivePets();
    const avgAllPets = this.engine.previewAverageAllPets();
    const activeBonds = getActivePetBonds(save.activePets);
    const activeBondSet = new Set(activeBonds.map((b) => b.id));
    const uniqueActivePets = new Set(save.activePets);
    const doubleBonds = curDaoHeart === 'beast_lord';
    const sealedByLoneSword = curDaoHeart === 'lone_sword';
    const visibleBondIds = PET_BOND_ORDER.filter(
      (bid) => !(bid === 'four_beasts_2' && activeBondSet.has('four_beasts_4'))
    );
    const orderedBondIds = [
      ...visibleBondIds.filter((bid) => activeBondSet.has(bid)),
      ...visibleBondIds.filter((bid) => !activeBondSet.has(bid)),
    ];
    const petBondStripHtml = `
      <div class="pet-bond-strip">
        <span class="pet-bond-label">神兽羁绊${
          doubleBonds
            ? '<em class="bond-x2">万兽×2</em>'
            : sealedByLoneSword
              ? '<em class="bond-sealed">孤剑封印</em>'
              : ''
        }</span>
        <div class="pet-bond-pills">
          ${orderedBondIds
            .map((bid) => {
              const b = PET_BONDS[bid];
              const isOn = activeBondSet.has(bid);
              const matched =
                bid === 'primordial_swarm'
                  ? uniqueActivePets.has('chaos_beast')
                    ? uniqueActivePets.size
                    : 0
                  : b.members.filter((m) => uniqueActivePets.has(m)).length;
              const near = !isOn && matched >= Math.max(1, b.minCount - 1);
              const tip = this.escapeHtml(
                `${isOn ? '✦ 已激活 · ' : '○ 未激活 · '}${b.name}${isOn && doubleBonds ? '（万兽代战效果翻倍）' : ''}\n激活条件：${b.requirement}\n羁绊效果：${b.desc}`
              );
              const text = isOn
                ? `✦ ${b.name}`
                : matched > 0
                  ? `${b.name} ${Math.min(matched, b.minCount)}/${b.minCount}`
                  : b.name;
              return `<span class="pet-bond-pill ${isOn ? 'active' : near ? 'near' : 'inactive'}" style="--bond-col:${b.color}${isOn ? `;border-color:${b.color}88;color:${b.color};background:${b.color}1e` : ''}" data-tip="${tip}">${text}</span>`;
            })
            .join('')}
        </div>
      </div>
    `;

    const petsHtml = PET_ORDER.map((id) => {
      const meta = PETS[id];
      const roleMeta = PET_ROLE_META[id];
      const lv = save.pets[id] ?? 0;
      const unlocked = isPetUnlocked(save, id);
      const active = save.activePets.includes(id);
      const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
      const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, save.stones, effMode, (l) => getPetUpgradeCost(id, l));
      const canPay = unlocked && plan.canAfford && plan.count > 0;
      const petLabel = !unlocked
        ? getPetUnlockText(id)
        : plan.count <= 0
          ? '满阶'
          : lv === 0
            ? `唤灵·${formatNum(plan.cost)}`
            : `升${plan.count > 1 ? plan.count : '阶'}·${formatNum(plan.cost)}`;
      const disableToggle = active && activePetCount <= 1;
      const imgClass = meta.flipHorizontal ? 'pet-thumb flip-x' : 'pet-thumb';
      return `
        <article class="pet-card ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}" style="border-color:${active ? meta.color : 'var(--border-subtle)'}">
          <div class="pet-card-top">
            <div class="pet-thumb-box">
              <img class="${imgClass}" src="${base}sprites/${meta.spriteKey}.png" alt="${meta.name}" />
            </div>
            <div class="pet-card-main">
              <div class="pet-head">
                <div class="pet-title-line">
                  <strong style="color:${unlocked ? meta.color : 'var(--ink-muted)'}">${meta.name}</strong>
                  <span class="pet-role-pill" style="--role-col:${roleMeta.color};color:${roleMeta.color};border-color:${roleMeta.color}55" data-tip="${this.escapeHtml(`${roleMeta.role}\n${roleMeta.shortDesc}`)}">${roleMeta.role}</span>
                  <span class="pet-lv mono">${lv > 0 ? `${lv}阶` : ''}</span>
                </div>
                ${
                  lv > 0
                    ? `<button class="mini-btn ${active ? 'equip' : ''}" type="button" data-act="pet-activate" data-id="${id}" ${disableToggle ? 'disabled' : ''}>${active ? (activePetCount > 1 ? '下阵' : '出战') : '上阵'}</button>`
                    : `<span class="pet-tag">${meta.tag}</span>`
                }
              </div>
              <div class="pet-desc">${meta.passiveText(Math.max(1, lv))}</div>
              <div class="pet-role-desc">${roleMeta.shortDesc}</div>
            </div>
          </div>
          <div class="pet-foot">
            <span class="pet-skill">${meta.skillLabel}·${meta.aoeTargets}体 · <span class="mono">${meta.attackInterval.toFixed(1)}s 独立出手</span></span>
            <button class="mini-act-btn ${canPay ? 'gold' : ''}" type="button" data-act="pet-upgrade" data-id="${id}" ${
              !canPay ? 'disabled' : ''
            }>${petLabel}</button>
          </div>
        </article>
      `;
    }).join('');

    const totalPetLv = PET_ORDER.reduce((acc, id) => acc + (save.pets[id] ?? 0), 0);
    const petTier = getCultivationStaircaseInfo(totalPetLv, 1.05);
    this.sideBodyEl.innerHTML = `
      ${subTabsHtml}
      <div class="panel-section-head">
        <div class="panel-head-left">
          <span class="resonance-badge mono">出战 ${activePetCount}/${maxPets} · ${petTier.tierName}${formatMult(petTier.mult)} · 差${petTier.toNext}阶破境</span>
          <button class="avg-upg-btn ${avgPets > 0 ? 'ready' : ''}" type="button" data-act="avg-active-pets" ${avgPets <= 0 ? 'disabled' : ''}>
            一键均升上阵${avgPets > 0 ? ` +${avgPets}` : ''}
          </button>
          <button class="avg-upg-btn avg-all-pets-btn ${avgAllPets > 0 ? 'ready' : ''}" type="button" data-act="avg-all-pets" ${avgAllPets <= 0 ? 'disabled' : ''} title="均升全部已解锁灵兽，快速吃满永久光环与破境阶梯加成">
            均升全部${avgAllPets > 0 ? ` (+${avgAllPets})` : ''}
          </button>
        </div>
        ${this.renderBulkBarHtml()}
      </div>
      ${petBondStripHtml}
      <div class="subpanel-scroll">
        <div class="pet-grid">${petsHtml}</div>
      </div>
    `;
  }

  private renderRootsAndAlchemyTab(): void {
    const { save } = this.engine;
    const totalRoot = ELEMENT_ROOT_ORDER.reduce((acc, id) => acc + (save.roots[id] ?? 0), 0);
    const unlockedPills = PILL_ORDER.filter((id) => isPillUnlocked(save, id)).length;
    const totalPillsEaten = PILL_ORDER.reduce((acc, id) => acc + (save.pills[id] ?? 0), 0);
    const rootTier = getCultivationStaircaseInfo(totalRoot, 1.06);
    const pillTier = getCultivationStaircaseInfo(totalPillsEaten, 1.05);

    const badges = this.engine.getNavigationBadges();
    const subTabsHtml = `
      <div class="subtab-bar">
        <button class="subtab-btn ${this.cultivateSubTab === 'roots' ? 'active' : ''}" type="button" data-act="set-cult-sub" data-id="roots">
          <span>五行灵根</span><small class="mono">共${totalRoot}重</small><span class="subtab-dot ${badges.rootsReady ? 'on' : ''}" data-sub-badge="roots" aria-hidden="true"></span>
        </button>
        <button class="subtab-btn ${this.cultivateSubTab === 'pills' ? 'active' : ''}" type="button" data-act="set-cult-sub" data-id="pills">
          <span>洞府炼丹</span><small class="mono">${unlockedPills}/${PILL_ORDER.length}方·服${totalPillsEaten}</small><span class="subtab-dot ${badges.pillsReady ? 'on' : ''}" data-sub-badge="pills" aria-hidden="true"></span>
        </button>
      </div>
    `;

    if (this.cultivateSubTab === 'roots') {
      const avgRoots = this.engine.previewAverageRoots();
      const mainRoot: ElementRootId = save.mainRoot ?? 'metal';
      const activeSyn = ELEMENT_SYNERGY_MAP[mainRoot];
      const subRoot = activeSyn.sub;
      const synLv = Math.min(save.roots[mainRoot] ?? 0, save.roots[subRoot] ?? 0);
      const synParams = activeSyn.getParams(synLv);
      const harmonyMult = this.engine.stats.rootHarmonyMult;
      const synPillsHtml = ELEMENT_ROOT_ORDER.map((rid) => {
        const syn = ELEMENT_SYNERGY_MAP[rid];
        const isOn = rid === mainRoot;
        return `
          <button class="syn-chip ${isOn ? 'active' : ''}" type="button" data-act="set-main-root" data-id="${rid}" style="${
            isOn ? `border-color:${syn.color};color:${syn.color};background:${syn.color}1e` : ''
          }">
            ${syn.pairLabel}
          </button>
        `;
      }).join('');

      const rootsHtml = ELEMENT_ROOT_ORDER.map((id) => {
        const meta = ELEMENT_ROOTS[id];
        const lv = save.roots[id] ?? 0;
        const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, save.stones, this.bulkMode, getRootUpgradeCost);
        const maxed = plan.count <= 0;
        const label = maxed
          ? '满级'
          : plan.count > 1
            ? `温养${plan.count}·${formatNum(plan.cost)}`
            : `温养·${formatNum(plan.cost)}`;
        const roleTag =
          id === mainRoot
            ? `<span class="root-role-tag main">主脉</span>`
            : id === subRoot
              ? `<span class="root-role-tag sub">相生</span>`
              : '';
        return `
          <div class="root-row ${id === mainRoot ? 'is-main' : id === subRoot ? 'is-sub' : ''}">
            <span class="root-glyph serif" style="color:${meta.color};border-color:${meta.color}66;background:${meta.color}18">${meta.glyph}</span>
            <div class="root-info">
              <div class="root-title-line">
                <strong style="color:${meta.color}">${meta.name}</strong>
                <span class="mono root-lv">${lv}重</span>
                ${roleTag}
              </div>
              <div class="root-desc">${meta.summary(lv)}</div>
            </div>
            <button class="mini-act-btn ${plan.canAfford ? 'gold' : ''}" type="button" data-act="upgrade-root" data-id="${id}" ${
              !plan.canAfford ? 'disabled' : ''
            }>${label}</button>
          </div>
        `;
      }).join('');

      this.sideBodyEl.innerHTML = `
        ${subTabsHtml}
        <div class="panel-section-head">
          <div class="panel-head-left">
            <span class="resonance-badge mono">${rootTier.tierName} ${formatMult(rootTier.mult)} · 差${rootTier.toNext}重破阶${
              harmonyMult > 1.001 ? ` · 圆满×${harmonyMult.toFixed(2)}` : ''
            }</span>
            <button class="avg-upg-btn ${avgRoots > 0 ? 'ready' : ''}" type="button" data-act="avg-roots" ${avgRoots <= 0 ? 'disabled' : ''}>
              一键均温养${avgRoots > 0 ? ` +${avgRoots}` : ''}
            </button>
          </div>
          ${this.renderBulkBarHtml()}
        </div>
        <div class="root-synergy-card" style="border-color:${activeSyn.color}55">
          <div class="root-synergy-top">
            <div class="root-synergy-chips">${synPillsHtml}</div>
            <span class="mono root-synergy-lv" style="color:${activeSyn.color}">相生 ${synLv}重</span>
          </div>
          <div class="root-synergy-desc">
            <strong style="color:${activeSyn.color}">【${activeSyn.pairLabel}·${activeSyn.name}】</strong>${synParams.desc}
          </div>
        </div>
        <div class="subpanel-scroll">
          <div class="root-list">${rootsHtml}</div>
        </div>
      `;
      return;
    }

    const avgPills = this.engine.previewAveragePills();
    const pillsHtml = PILL_ORDER.map((id) => {
      const meta = PILLS[id];
      const eaten = save.pills[id] ?? 0;
      const unlocked = isPillUnlocked(save, id);
      const maxed = eaten >= meta.maxCount;
      const plan = calcBulkPill(id, eaten, save.herbs, save.stones, this.bulkMode);
      const canBrew = unlocked && !maxed && plan.canAfford;
      const btnText = !unlocked
        ? getPillUnlockText(id)
        : maxed
          ? '圆满'
          : plan.count > 1
            ? `炼服${plan.count}`
            : '炼服';
      return `
        <article class="pill-card ${!unlocked ? 'locked' : ''} ${!unlocked && meta.unlockHerbStage ? 'herb-pill' : ''}">
          <div class="pill-head">
            <div class="skill-head-left">
              <strong style="color:${unlocked ? meta.color : 'var(--ink-muted)'}">${meta.name}</strong>
            </div>
            <span class="mono pill-count">${meta.maxCount >= INFINITE_UPGRADE_CAP ? `${eaten}颗` : `${eaten}/${meta.maxCount}`}</span>
          </div>
          <div class="pill-desc">${meta.effectText(Math.max(1, eaten))}</div>
          <div class="pill-foot">
            <span class="mono pill-cost">${!unlocked ? (meta.unlockHerbStage ? '通关灵药秘境解锁' : `道行 Lv.${meta.unlockLevel} 解锁`) : maxed ? '已满' : `${formatNum(plan.herbs)}灵草 · ${formatNum(plan.stones)}灵石`}</span>
            <button class="mini-act-btn ${canBrew ? 'primary' : ''}" type="button" data-act="brew-pill" data-id="${id}" ${
              !canBrew ? 'disabled' : ''
            }>${btnText}</button>
          </div>
        </article>
      `;
    }).join('');

    this.sideBodyEl.innerHTML = `
      ${subTabsHtml}
      <div class="panel-section-head">
        <div class="panel-head-left">
          <span class="mono accent-herb">灵草 ${formatNum(save.herbs)}</span>
          <span class="resonance-badge mono">丹韵·${pillTier.tierName} ${formatMult(pillTier.mult)} · 差${pillTier.toNext}颗破阶</span>
          <button class="avg-upg-btn ${avgPills > 0 ? 'ready' : ''}" type="button" data-act="avg-pills" ${avgPills <= 0 ? 'disabled' : ''}>
            一键均炼${avgPills > 0 ? ` +${avgPills}` : ''}
          </button>
        </div>
        ${this.renderBulkBarHtml()}
      </div>
      <div class="subpanel-scroll">
        <div class="pill-grid">${pillsHtml}</div>
      </div>
    `;
  }

  private renderRefineAndStatsTab(): void {
    const { save, stats } = this.engine;
    const enhanceRows = SLOT_ORDER.map((slot) => {
      const meta = SLOTS[slot];
      const lv = save.slotEnhance[slot] ?? 0;
      const info = getSlotEnhanceInfo(lv);
      const bonusStr = info.pctBonus.lt(1e4)
        ? (() => {
            const pctNum = Math.round(info.pctBonus.toNumber() * 100);
            return pctNum >= 10000 ? `+${formatNum(pctNum)}%` : `+${pctNum}%`;
          })()
        : formatMult(info.mult);
      const plan = calcBulkUpgrade(lv, INFINITE_UPGRADE_CAP, save.stones, this.bulkMode, getSlotEnhanceCost);
      const maxed = plan.count <= 0;
      const label = maxed
        ? '满级'
        : plan.count > 1
          ? `淬${plan.count}·${formatNum(plan.cost)}`
          : `淬炼·${formatNum(plan.cost)}`;
      return `
        <div class="refine-row">
          <div class="refine-info">
            <strong>${meta.name} <span class="mono accent-gold">+${lv}</span> <small style="color:var(--ink-muted);font-weight:500">[${info.tierName}]</small></strong>
            <span class="refine-sub">${bonusStr} · 差${info.toNext}级${info.nextTierName}</span>
          </div>
          <button class="mini-act-btn ${plan.canAfford ? 'gold' : ''}" type="button" data-act="enhance-slot" data-id="${slot}" ${
            !plan.canAfford ? 'disabled' : ''
          }>${label}</button>
        </div>
      `;
    }).join('');

    const statPairs: Array<[string, string]> = [
      ['攻击力', formatNum(stats.atk)],
      ['最大气血', formatNum(stats.maxHp)],
      ['护体防御', formatNum(stats.def)],
      ['攻击速度', `${stats.atkSpeed.toFixed(2)}/s`],
      ['最终伤害', `+${Math.round((stats.finalDmgMult - 1) * 100)}%`],
      ['斩神真伤', stats.pctHpDmg > 0 ? `${(stats.pctHpDmg * 100).toFixed(1)}%最大血` : '0%'],
      ['会心率', formatPct(stats.critChance)],
      ['会心伤害', `${Math.round(stats.critMult * 100)}%`],
      ['破甲穿透', formatPct(stats.penetration)],
      ['飞剑连击', formatPct(stats.comboChance)],
      ['身法闪避', formatPct(stats.dodgeChance)],
      ['御伤减免', formatPct(stats.dmgReduce)],
      ['气血吸取', formatPct(stats.lifesteal)],
      ['冷却缩减', formatPct(stats.cdReduce)],
      ['神通威力', formatMult(stats.skillPowerMult)],
      ['灵兽威力', formatMult(stats.petPowerMult)],
      ['悟性修为', `${Math.round(stats.qiGainMult * 100)}%`],
      ['灵石财运', `${Math.round(stats.stoneGainMult * 100)}%`],
      ['气运掉宝', `+${Math.round(stats.dropLuck * 100)}%`],
      ['斩妖/最高层', `<span data-live-total-kills>${formatNum(save.totalKills)}</span> · ${save.maxFloor}层`],
    ];

    const activeSetParts: string[] = [];
    if (stats.setDmgMult > 1.001) activeSetParts.push(`攻×${stats.setDmgMult.toFixed(2)}`);
    if (stats.setHpMult > 1.001) activeSetParts.push(`血×${stats.setHpMult.toFixed(2)}`);
    if (stats.setSkillMult > 1.001) activeSetParts.push(`技×${stats.setSkillMult.toFixed(2)}`);
    if (stats.setPetMult > 1.001) activeSetParts.push(`兽×${stats.setPetMult.toFixed(2)}`);
    const activeSetMultText = activeSetParts.length > 0 ? activeSetParts.join(' ') : '×1.00';

    const skinBonus = getSkinCollectionBonus(save);
    const multPairs: Array<[string, string, boolean?]> = [
      ['大境乘区', formatMult(stats.realmBreakMult)],
      ['灵根共鸣', formatMult(stats.rootMult)],
      ['丹道增幅', formatMult(stats.pillMult)],
      ['灵兽共鸣', formatMult(stats.petAuraMult)],
      ['心法独立', formatMult(stats.passiveMult)],
      ['万妖图鉴', `×${stats.bestiaryDmgMult.toFixed(2)}`],
      ['法相收藏', `×${skinBonus.dmgHpMult.toFixed(2)}`],
      ['本命至宝', formatMult(stats.artifactMult)],
      ['洞府仙脉', formatMult(stats.caveMult)],
      ['天道誓约', formatMult(stats.vowMult)],
      ['宗门大阵', formatMult(stats.sectMult)],
      ['道果星图', formatMult(stats.talentDmgMult)],
      ['混沌道果', formatMult(stats.chaosInfusionMult)],
      ['套装独立', activeSetMultText, activeSetParts.length >= 2],
      ['历练制霸', formatMult(stats.trialDominationMult)],
      ['轮回飞升', formatMult(stats.ascensionMult)],
    ];

    const avgEnh = this.engine.previewAverageEnhance();
    this.sideBodyEl.innerHTML = `
      <div class="panel-section-head">
        <div class="panel-head-left">
          <span class="panel-section-title">槽位淬炼</span>
          <button class="avg-upg-btn ${avgEnh > 0 ? 'ready' : ''}" type="button" data-act="avg-enhance" ${avgEnh <= 0 ? 'disabled' : ''}>
            一键均淬${avgEnh > 0 ? ` +${avgEnh}` : ''}
          </button>
        </div>
        ${this.renderBulkBarHtml()}
      </div>
      <div class="refine-list">${enhanceRows}</div>

      <div class="panel-section-title">核心增幅与乘区</div>
      <div class="mult-grid">
        ${multPairs
          .map(
            ([k, v, isWide]) => `
          <div class="${isWide ? 'mult-cell is-wide' : 'mult-cell'}">
            <span>${k}</span>
            <strong class="mono accent-gold">${v}</strong>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="panel-section-title">道体属性</div>
      <div class="stats-grid">
        ${statPairs
          .map(
            ([k, v]) => `
          <div class="stat-cell">
            <span class="stat-k">${k}</span>
            <strong class="stat-v mono">${v}</strong>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  setDisguised(active: boolean): void {
    this.disguised = active;
    this.updateBattleCanvasPause();
    if (active) {
      this.clearMythicToasts();
    } else {
      this.lastPanelSig = '';
      this.lastQuickBuildSig = '';
      this.lastBountySig = '';
      this.lastMeterRenderAt = 0;
      if (this.talentModalOpen) {
        this.talentModal.syncHeaderMeta();
      }
      this.syncAll(false);
    }
  }

  private renderBountyStrip(force = false): void {
    const { save } = this.engine;
    const bounties = save.bounties;
    if (!bounties || !Array.isArray(bounties.slots) || bounties.slots.length === 0) {
      if (this.lastBountySig !== 'empty') {
        this.lastBountySig = 'empty';
        this.bountyStripEl.classList.add('hidden');
        this.bountyStripEl.innerHTML = '';
      }
      return;
    }

    const completed = Math.max(0, Math.floor(bounties.completedCount ?? 0));
    const floorBucket = Math.floor(Math.max(1, save.floor) / 5);
    const maxFloorBucket = Math.floor(Math.max(1, save.maxFloor) / 10);
    const sectFlag = save.sect?.founded ? 1 : 0;
    const sig = `${completed}:${floorBucket}:${maxFloorBucket}:${sectFlag}:${save.numberFormat}:${bounties.slots
      .map((s) => `${s.id}:${s.progress}/${s.target}:${s.rewardKind}`)
      .join('|')}`;
    if (!force && sig === this.lastBountySig) return;
    this.lastBountySig = sig;

    const isNextDouble = (completed + 1) % 5 === 0;
    const headTagText = isNextDouble ? '本单双倍加码！' : `悬赏 · 加码 ${completed % 5}/5`;
    const headTip = this.escapeHtml(
      `仙盟悬赏令 · 累计完成 ${completed} 单\n每完成 5 单悬赏，第 5 单必触发双倍加码奖励！\n${
        isNextDouble
          ? '✦ 当前已达第 5 单里程碑，任意领赏均享 2 倍双倍奖励！'
          : `再完成 ${5 - (completed % 5)} 单即可触发双倍加码`
      }`
    );

    const cardsHtml = bounties.slots
      .slice(0, 3)
      .map((slot, i) => {
        const cur = Math.min(slot.progress, slot.target);
        const ratio = slot.target > 0 ? Math.max(0, Math.min(1, cur / slot.target)) : 1;
        const ready = slot.progress >= slot.target;
        const preview = getBountyRewardPreview(save, slot, isNextDouble);
        const tip = this.escapeHtml(
          `${slot.label}（${cur}/${slot.target}）\n奖励：${preview.text}${isNextDouble ? '（双倍加码）' : ''}${
            ready ? '\n点击立即领取悬赏奖励并刷新新单！' : ''
          }`
        );
        if (ready) {
          return `
            <button class="bounty-card is-ready" type="button" data-claim-bounty="${i}" data-tip="${tip}">
              <div class="bounty-card-top">
                <span class="bounty-title">${this.escapeHtml(slot.label)}</span>
                <span class="bounty-claim-tag mono">领赏 · ${this.escapeHtml(preview.shortText)}</span>
              </div>
              <div class="bounty-track" aria-hidden="true">
                <div class="bounty-bar-fill" style="width:100%;transform-origin:left center;transform:scaleX(1)"></div>
              </div>
            </button>
          `;
        }
        return `
          <div class="bounty-card" data-tip="${tip}">
            <div class="bounty-card-top">
              <span class="bounty-title">${this.escapeHtml(slot.label)}</span>
              <span class="bounty-prog-text mono">${cur}/${slot.target} · ${this.escapeHtml(preview.shortText)}</span>
            </div>
            <div class="bounty-track" aria-hidden="true">
              <div class="bounty-bar-fill" style="width:100%;transform-origin:left center;transform:scaleX(${(Math.round(ratio * 200) / 200).toFixed(3)})"></div>
            </div>
          </div>
        `;
      })
      .join('');

    this.bountyStripEl.classList.remove('hidden');
    this.bountyStripEl.innerHTML = `
      <div class="bounty-streak-pill${isNextDouble ? ' is-double' : ''}"${
        isNextDouble
          ? ' style="border-color:rgba(255,213,92,0.82);color:#ffe89c;box-shadow:0 0 10px rgba(255,213,92,0.28)"'
          : ''
      } data-tip="${headTip}">${headTagText}</div>
      <div class="bounty-cards">${cardsHtml}</div>
    `;
  }

  private handleVisualEvent(ev: VisualEvent): void {
    if (
      ev.type === 'loot_drop' &&
      (ev.rarity ?? 0) >= 8 &&
      ev.label &&
      !this.disguised &&
      !this.engine.save.disableBanners
    ) {
      this.showMythicLootToast(ev.rarity as RarityId, ev.label, ev.itemId);
    }
  }

  private clearMythicToasts(): void {
    for (const tid of this.mythicToastTimers) {
      window.clearTimeout(tid);
    }
    this.mythicToastTimers.clear();
    if (this.mythicToastStackEl) {
      this.mythicToastStackEl.innerHTML = '';
    }
  }

  private showMythicLootToast(rarity: RarityId, label: string, itemId?: string): void {
    const r = RARITIES[rarity];
    if (!r || !this.mythicToastStackEl) return;

    while (this.mythicToastStackEl.children.length >= 2) {
      this.mythicToastStackEl.firstElementChild?.remove();
    }

    const toast = document.createElement('button');
    toast.type = 'button';
    toast.className = 'mythic-loot-toast';
    toast.style.setProperty('--toast-accent', r.color);
    toast.innerHTML = `
      <span class="mythic-loot-icon" style="color:${r.color}" aria-hidden="true">★</span>
      <span class="mythic-loot-body">
        <span class="mythic-loot-head">
          <span class="mythic-loot-badge">★ ${this.escapeHtml(r.name)}神装降临</span>
        </span>
        <strong class="mythic-loot-title">【${this.escapeHtml(label)}】</strong>
        <span class="mythic-loot-sub">点击查看行囊</span>
      </span>
    `;

    let fadeTid = 0;
    let removeTid = 0;
    const cleanup = (): void => {
      if (fadeTid) {
        window.clearTimeout(fadeTid);
        this.mythicToastTimers.delete(fadeTid);
      }
      if (removeTid) {
        window.clearTimeout(removeTid);
        this.mythicToastTimers.delete(removeTid);
      }
      toast.remove();
    };

    toast.addEventListener('click', () => {
      this.playUiSfx('click');
      cleanup();
      this.openBagAndHighlightItem(itemId);
    });

    fadeTid = window.setTimeout(() => {
      this.mythicToastTimers.delete(fadeTid);
      toast.classList.add('is-leaving');
    }, 4200);
    removeTid = window.setTimeout(() => {
      this.mythicToastTimers.delete(removeTid);
      toast.remove();
    }, 4500);
    this.mythicToastTimers.add(fadeTid);
    this.mythicToastTimers.add(removeTid);

    this.mythicToastStackEl.appendChild(toast);
  }

  private openBagAndHighlightItem(itemId?: string): void {
    const hadModal = this.isAnyModalOpen();
    this.closeAllModals();
    this.closeAllPopovers();
    if (hadModal) {
      this.renderModals();
    }

    if (this.isPortraitPhone()) {
      this.mobilePane = 'bag';
      this.shellEl.dataset.mobilePane = 'bag';
      this.mobileNavEl.querySelectorAll<HTMLElement>('[data-mpane]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mpane === 'bag');
      });
      this.updateBattleCanvasPause();
    }

    if (itemId) {
      const { save } = this.engine;
      const { deltaById } = this.engine.getCachedBagEval();
      const sortedBag = [...save.bag].sort((a, b) => {
        const ca = canEquipItem(save, a);
        const cb = canEquipItem(save, b);
        const da = deltaById.get(a.id) ?? ZERO;
        const db = deltaById.get(b.id) ?? ZERO;
        const rankA = ca && da.gt(0) ? 2 : da.gt(0) ? 1 : 0;
        const rankB = cb && db.gt(0) ? 2 : db.gt(0) ? 1 : 0;
        if (rankA !== rankB) return rankB - rankA;
        return b.power - a.power;
      });
      const idx = sortedBag.findIndex((it) => it.id === itemId);
      if (idx >= 0) {
        this.bagPage = Math.floor(idx / Math.max(1, this.bagPageSize));
      }
      this.highlightedBagItemId = itemId;
      if (this.highlightedBagTimerId !== null) {
        window.clearTimeout(this.highlightedBagTimerId);
      }
      this.highlightedBagTimerId = window.setTimeout(() => {
        this.highlightedBagTimerId = null;
        this.highlightedBagItemId = null;
        this.sideBodyEl
          .querySelectorAll('.item-card.is-mythic-highlight')
          .forEach((el) => el.classList.remove('is-mythic-highlight'));
      }, 2200);
    }

    this.switchSideTab('bag', false);

    if (itemId) {
      const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(itemId) : itemId.replace(/"/g, '\\"');
      const card = this.sideBodyEl.querySelector<HTMLElement>(`[data-item-id="${escaped}"]`);
      if (card) {
        card.classList.add('is-mythic-highlight');
        card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  private closeAllModals(): void {
    this.towerModalOpen = false;
    this.bestiaryModalOpen = false;
    this.talentModalOpen = false;
    this.saveModalOpen = false;
    this.floorJumpModalOpen = false;
    this.achievementModalOpen = false;
    this.caveModalOpen = false;
    this.encounterModalOpen = false;
  }

  private openCaveModal(initialTab?: CaveModalTab): void {
    this.closeAllModals();
    this.caveModalOpen = true;
    this.caveInitialTab = initialTab;
    this.lastModalSig = '';
    this.renderModals();
  }

  private formatShortClock(sec: number): string {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  private syncCaveAndEncounterButtons(
    badges: ReturnType<GameEngine['getNavigationBadges']>
  ): void {
    const { save, stats } = this.engine;
    const nowMs = Date.now();
    const exps = save.cave?.expeditions ?? [];
    let readyExps = 0;
    for (const exp of exps) {
      if ((nowMs - exp.startedAt) / 1000 >= exp.durationSec) {
        readyExps += 1;
      }
    }
    const artId = save.natalArtifact?.id ?? 'bamboo_swords';
    const artDef = NATAL_ARTIFACTS[artId] ?? NATAL_ARTIFACTS.bamboo_swords;
    const artLv = save.natalArtifact?.level ?? 0;
    const essence = safeDec(save.artifactEssence, 0);
    const canUpgradeArtifact = essence.gte(getArtifactUpgradeCost(artLv));
    const badgeExt = badges as typeof badges & { caveReady?: boolean };
    const caveReady =
      badgeExt.caveReady !== undefined
        ? Boolean(badgeExt.caveReady)
        : readyExps > 0 || canUpgradeArtifact;

    this.caveBtnEl.classList.toggle('cave-ready', caveReady);
    this.caveReadyDotEl.classList.toggle('on', caveReady);

    const slips = Math.max(0, Math.floor(save.encounterSlips ?? 0));
    const maxSlips = Math.max(1, stats.maxEncounterSlips || getMaxEncounterSlips(save));
    const hasSlips = slips > 0;
    const nextSlipTxt = hasSlips ? `${slips}` : '';
    this.setTextIfChanged(this.encSlipBadgeEl, nextSlipTxt);
    this.encSlipBadgeEl.classList.toggle('has-slips', hasSlips);
    this.encounterBtnEl.classList.toggle('has-slips', hasSlips);

    const stateSig = `${caveReady ? 1 : 0}:${readyExps}:${exps.length}:${artId}:${artLv}:${slips}:${maxSlips}:${save.totalEncounters ?? 0}`;
    if (stateSig !== this.lastCaveEncStateSig || nowMs - this.lastCaveEncTipAt >= 1000) {
      this.lastCaveEncStateSig = stateSig;
      this.lastCaveEncTipAt = nowMs;

      const expLine =
        readyExps > 0
          ? `灵兽巡山：${readyExps} 队待一键收菜！`
          : exps.length > 0
            ? `灵兽巡山：${exps.length}/${stats.maxExpeditionSlots || 1} 队探索中`
            : `灵兽巡山：空闲（可派驻 ${stats.maxExpeditionSlots || 1} 队）`;
      setElementTooltip(
        this.caveBtnEl,
        `仙府洞天 · 本命法宝 / 灵脉丹房 / 灵兽巡山 / 天道誓约 / 开宗立派\n本命法宝：${artDef.name} Lv.${artLv}（灵韵 ${formatNum(essence)}）\n${expLine}`
      );

      const elapsedSec = Math.max(0, save.encounterTimerSec ?? 0);
      const remainSec = Math.max(0, ENCOUNTER_INTERVAL_SEC - elapsedSec);
      const encTip =
        slips >= maxSlips
          ? `梦境奇遇玉简 · ${slips}/${maxSlips} 枚（已满）\n点击展开玉简，抉择诗意因果与丰厚机缘`
          : `梦境奇遇玉简 · ${slips}/${maxSlips} 枚\n下枚玉简凝聚倒计时：${this.formatShortClock(remainSec)}\n已历奇遇：${save.totalEncounters ?? 0} 次`;
      setElementTooltip(this.encounterBtnEl, encTip);
    }
  }

  private syncStageStatusStrip(): void {
    const { save } = this.engine;
    const activeVow = save.activeVow ?? null;
    const activeBuffs = (save.tempBuffs ?? []).filter((b) => b && b.remainingSec > 0);

    if (!activeVow && activeBuffs.length === 0) {
      if (this.lastStatusStripSig !== 'empty') {
        this.lastStatusStripSig = 'empty';
        this.stageStatusStripEl.classList.add('hidden');
        this.stageStatusStripEl.innerHTML = '';
      }
      return;
    }

    const vowSig = activeVow ? `${activeVow.id}:${save.floor}/${activeVow.targetFloor}` : '';
    const buffsSig = activeBuffs
      .map((b) => `${b.id}:${Math.ceil(b.remainingSec)}`)
      .join(',');
    const sig = `${vowSig}|${buffsSig}`;
    if (sig === this.lastStatusStripSig) return;
    this.lastStatusStripSig = sig;

    const parts: string[] = [];
    if (activeVow) {
      const vowDef = HEAVENLY_VOWS[activeVow.id];
      if (vowDef) {
        const vowTip = this.escapeHtml(
          `天道誓约 · ${vowDef.name}（${vowDef.tag}）\n誓约限制：${vowDef.restrictionText}\n永久奖励：${vowDef.rewardText}\n目标：登临第 ${activeVow.targetFloor} 层（当前第 ${save.floor} 层）\n点击前往洞府·天道誓约页查看或放弃`
        );
        parts.push(
          `<button class="status-vow-pill" type="button" data-status-act="open-vow" data-tip="${vowTip}">
            <span class="status-pill-dot"></span>
            <span>誓约·${vowDef.name}</span>
            <strong class="mono">${save.floor}/${activeVow.targetFloor}</strong>
          </button>`
        );
      }
    }

    for (const buff of activeBuffs) {
      const mods: string[] = [];
      if (buff.dmgPct) mods.push(`全伤 +${Math.round(buff.dmgPct * 100)}%`);
      if (buff.atkSpeedPct) mods.push(`攻速 +${Math.round(buff.atkSpeedPct * 100)}%`);
      if (buff.critBonus) mods.push(`暴击 +${Math.round(buff.critBonus * 100)}%`);
      if (buff.dmgReduceBonus) mods.push(`御伤 +${Math.round(buff.dmgReduceBonus * 100)}%`);
      if (buff.qiMultAdd) mods.push(`修为 +${Math.round(buff.qiMultAdd * 100)}%`);
      if (buff.herbMultAdd) mods.push(`灵草 +${Math.round(buff.herbMultAdd * 100)}%`);
      if (buff.dropLuckAdd) mods.push(`掉宝 +${Math.round(buff.dropLuckAdd * 100)}%`);
      if (buff.stoneMultAdd) mods.push(`灵石 +${Math.round(buff.stoneMultAdd * 100)}%`);
      if (buff.tribulationRateBonus) {
        mods.push(`渡劫成功率 +${Math.round(buff.tribulationRateBonus * 100)}%`);
      }
      const clock = this.formatShortClock(buff.remainingSec);
      const buffTip = this.escapeHtml(
        `${buff.label} · 剩余 ${clock}\n${mods.length > 0 ? mods.join(' · ') : '奇遇灵韵加持中'}`
      );
      const col = buff.color || '#68f0cf';
      parts.push(
        `<button class="status-buff-pill" type="button" data-status-act="open-cave-elixir" style="--buff-col:${col};border-color:${col}66;color:${col}" data-tip="${buffTip}">
          <span>${this.escapeHtml(buff.label)}</span>
          <strong class="mono">${clock}</strong>
        </button>`
      );
    }

    this.stageStatusStripEl.innerHTML = parts.join('');
    this.stageStatusStripEl.classList.remove('hidden');
  }

  private syncGuideStrip(canBreak: boolean, bagUpgrades: number): void {
    const { save } = this.engine;
    const visible = save.maxFloor <= 50 && save.ascensionCount === 0 && !save.guideDismissed;
    if (!visible) {
      if (this.lastGuideSig !== 'hidden') {
        this.lastGuideSig = 'hidden';
        this.guideStripEl.classList.add('hidden');
        this.guideStripEl.innerHTML = '';
      }
      return;
    }

    let text: string;
    if (canBreak) {
      text = '仙途指引：修为已满！点击下方金键「突破」进阶境界';
    } else if (bagUpgrades > 0) {
      text = '仙途指引：行囊有更强法宝！切至「行囊法宝」点「一键换装」战力飙升';
    } else if ((save.encounterSlips ?? 0) > 0) {
      text = '仙途指引：顶栏「奇遇」玉简已亮！点开领取专属机缘奖励';
    } else if (save.maxFloor < 20) {
      text = '仙途指引：保持「自动冲层」挂机推图，攒灵石去「功法灵兽」点一键均升';
    } else {
      text = '仙途指引：冲至第 50 层即可开启「星图」兵解飞升，也可去「洞府」温养本命至宝';
    }

    if (this.lastGuideSig === text) return;
    this.lastGuideSig = text;
    this.guideStripEl.innerHTML = `
      <span class="guide-strip-dot" aria-hidden="true"></span>
      <span class="guide-strip-text">${text}</span>
      <button class="guide-dismiss-btn" type="button" data-action="dismiss-guide" title="不再显示新手仙途指引" aria-label="关闭新手指引">×</button>
    `;
    this.guideStripEl.classList.remove('hidden');
  }

  private isAnyModalOpen(): boolean {
    return (
      this.talentModalOpen ||
      this.towerModalOpen ||
      this.bestiaryModalOpen ||
      this.saveModalOpen ||
      this.floorJumpModalOpen ||
      this.achievementModalOpen ||
      this.caveModalOpen ||
      this.encounterModalOpen ||
      Boolean(this.engine.runtime.pendingOfflineReport)
    );
  }

  private updateBattleCanvasPause(): void {
    const anyModalOpen = this.isAnyModalOpen();
    const stageHiddenOnPhone = this.isPortraitPhone() && this.mobilePane !== 'battle';
    this.battleCanvas?.setPaused(this.disguised || anyModalOpen || stageHiddenOnPhone);
  }

  private computeModalSignature(): string {
    const report = this.engine.runtime.pendingOfflineReport;
    const fmt = this.engine.save.numberFormat;
    if (report) {
      return `offline#${report.id}#${report.rawElapsedSec}#${report.kills}#${report.itemsKept.length}#${report.levelAfter}#${report.floorBefore ?? report.floor}#${report.floor}#${report.tribulationsCleared ?? 0}#${report.overflowDropsSalvaged ?? 0}#${formatNum(safeDec(report.essenceGained, 0))}#${report.encounterSlipsGained ?? 0}#${report.expeditionsCompleted ?? 0}#${formatNum(safeDec(report.daoYunGained, 0))}#${fmt}`;
    }
    if (this.talentModalOpen) {
      return `talent#open`;
    }
    if (this.towerModalOpen) {
      const ch = this.engine.runtime.activeChallenge;
      const pwrSig = formatNum(this.engine.stats.combatPower);
      return `tower#${fmt}#${pwrSig}#${this.engine.save.towerCleared}#${this.engine.save.herbCleared}#${this.engine.save.swordCleared}#${this.engine.save.huntCleared}#${ch ? `${ch.mode}:${ch.stage}` : '-'}`;
    }
    if (this.bestiaryModalOpen) {
      return `bestiary#${fmt}#${this.engine.save.totalKills}`;
    }
    if (this.achievementModalOpen) {
      return `ach#${this.engine.save.activeSkin ?? 'default'}#${(this.engine.save.unlockedSkins ?? []).length}#${(this.engine.save.achievements ?? []).length}`;
    }
    if (this.caveModalOpen) {
      const s = this.engine.save;
      const art = s.natalArtifact;
      const cave = s.cave;
      const sect = s.sect;
      const exps = cave?.expeditions ?? [];
      const buffs = (s.tempBuffs ?? []).filter((b) => b && b.remainingSec > 0);
      const liveTick =
        exps.length > 0 || buffs.length > 0 || Boolean(sect?.founded)
          ? Math.floor(Date.now() / 1000)
          : 0;
      const elixSig = cave
        ? `${cave.elixirs.tribulation_ward},${cave.elixirs.berserk_fury},${cave.elixirs.fortune_seeker},${cave.elixirs.dao_enlightenment}|${cave.autoElixirs.tribulation_ward ? 1 : 0}${cave.autoElixirs.berserk_fury ? 1 : 0}${cave.autoElixirs.fortune_seeker ? 1 : 0}${cave.autoElixirs.dao_enlightenment ? 1 : 0}`
        : '';
      const expSig = exps.map((e) => `${e.zoneId}:${e.petId}:${e.startedAt}`).join(',');
      const vowSig = s.activeVow ? `${s.activeVow.id}:${s.floor}/${s.activeVow.targetFloor}` : '-';
      const sectSig = sect
        ? `${sect.founded ? 1 : 0}:${sect.name}:${sect.doctrine}:${formatNum(safeDec(sect.daoYun, 0))}:${sect.disciples.disciple_sword},${sect.disciples.disciple_pill},${sect.disciples.disciple_forge},${sect.disciples.disciple_beast},${sect.disciples.disciple_slack}:${sect.laws.join(',')}:${sect.subArtifactId ?? ''}`
        : `0:${s.maxFloor >= 200 || (s.ascensionCount ?? 0) >= 1 ? 1 : 0}`;
      return `cave#${fmt}#${art?.id ?? ''}:${art?.level ?? 0}:${art?.inscriptions.join(',') ?? ''}:${art?.unlockedInscriptions.length ?? 0}#${formatNum(safeDec(s.artifactEssence, 0))}#${cave?.veinLevel ?? 0}:${cave?.arrayFocus ?? ''}#${elixSig}#${expSig}#${vowSig}#${(s.completedVows ?? []).join(',')}#${sectSig}#${formatNum(s.stones)}#${formatNum(s.herbs)}#${liveTick}`;
    }
    if (this.encounterModalOpen) {
      const s = this.engine.save;
      const slips = s.encounterSlips ?? 0;
      const activeId = s.activeEncounterId ?? '';
      const timerTick = !activeId && slips < getMaxEncounterSlips(s) ? Math.floor(s.encounterTimerSec ?? 0) : 0;
      return `enc#${fmt}#${slips}#${activeId}#${s.totalEncounters ?? 0}#${(s.encounterHistory ?? []).length}#${timerTick}`;
    }
    if (this.floorJumpModalOpen) {
      return `floorjump#${this.engine.save.floor}#${this.engine.save.maxFloor}`;
    }
    if (this.saveModalOpen) {
      const s = this.engine.save;
      const redeemedCnt = s.redeemedCodes?.length ?? 0;
      const sfxVolPct = Math.round((s.sfxVolume ?? 0.75) * 100);
      const bgmVolPct = Math.round((s.bgmVolume ?? 0.45) * 100);
      return `save#${fmt}#${Boolean(s.powerSaver)}#${Boolean(s.disableShake)}#${Boolean(s.disableFloatingText)}#${Boolean(s.disableBanners)}#${s.daoName}#${Boolean(s.soundEnabled)}#${Boolean(s.bgmEnabled)}#${sfxVolPct}#${bgmVolPct}#${redeemedCnt}#${this.saveToast}#${this.redeemFeedback?.text ?? ''}`;
    }
    return 'none';
  }

  private renderModals(): void {
    this.lastModalSig = this.computeModalSignature();
    const report = this.engine.runtime.pendingOfflineReport;
    const anyModalOpen = this.isAnyModalOpen();
    const justClosedModal = this.wasModalOpen && !anyModalOpen;
    this.wasModalOpen = anyModalOpen;
    document.body.classList.toggle('modal-open', anyModalOpen);
    if (anyModalOpen) this.closeAllPopovers();
    this.updateBattleCanvasPause();
    if (justClosedModal) {
      this.renderSidePanel();
      this.lastPanelSig = this.computePanelSignature();
      this.renderQuickBuildStrip(true);
      if (this.meterOpen) {
        this.renderDamageMeter(true);
      }
      if (this.activeTab === 'bag') this.scheduleBagFitCheck();
    }
    if (!this.floorJumpModalOpen || report) {
      this.floorJumpModal.unmount();
    }
    if (report) {
      dismissConfirmModal();
      this.talentModal.unmount();
      const realmName = getSecretRealmTheme(report.floor).name;
      const leveledUp = report.levelAfter > report.levelBefore;
      const floorAdvanced = Boolean(report.floorBefore && report.floor > report.floorBefore);
      const tribulationsCleared = report.tribulationsCleared ?? 0;
      const overflowDropsSalvaged = report.overflowDropsSalvaged ?? 0;
      const atCap =
        !leveledUp &&
        isAtTribulationCap(this.engine.save.playerLevel, this.engine.save.tribulationStage);
      const totalStones = report.stonesGained.add(report.salvageStones);
      const essenceGained = safeDec(report.essenceGained, 0);
      const encounterSlipsGained = Math.max(0, Math.floor(report.encounterSlipsGained ?? 0));
      const expeditionsCompleted = Math.max(0, Math.floor(report.expeditionsCompleted ?? 0));
      const daoYunGained = safeDec(report.daoYunGained, 0);
      const v08Badges: string[] = [];
      if (essenceGained.gt(0)) {
        v08Badges.push(
          `<span class="offline-v08-badge offline-v08-essence mono">法宝灵韵 +${formatNum(essenceGained)}</span>`
        );
      }
      if (daoYunGained.gt(0)) {
        v08Badges.push(
          `<span class="offline-v08-badge offline-v08-daoyun mono">宗门道韵 +${formatNum(daoYunGained)}</span>`
        );
      }
      if (encounterSlipsGained > 0) {
        v08Badges.push(
          `<span class="offline-v08-badge offline-v08-enc mono">奇遇玉简 +${encounterSlipsGained}</span>`
        );
      }
      if (expeditionsCompleted > 0) {
        v08Badges.push(
          `<span class="offline-v08-badge offline-v08-exp mono">巡山灵兽 ${expeditionsCompleted} 队已完成</span>`
        );
      }
      const v08StripHtml =
        v08Badges.length > 0 ? `<div class="offline-v08-strip">${v08Badges.join('')}</div>` : '';
      const previewItems = report.itemsKept.slice(0, 6);
      const extraItems = report.itemsKept.length - previewItems.length;

      const lootChipsHtml =
        previewItems.length > 0
          ? `${previewItems
              .map((it) => {
                const r = RARITIES[it.rarity];
                return `<span class="offline-loot-chip" style="border-color:${r.border};color:${r.color};background:${r.bgTint}">[${r.short}] ${it.name} <small class="mono">Lv.${it.itemLevel}</small></span>`;
              })
              .join('')}${extraItems > 0 ? `<span class="offline-loot-more mono">+其余 ${extraItems} 件</span>` : ''}`
          : `<span class="offline-loot-empty">${report.itemsSalvaged > 0 ? '掉落已全部自动炼化' : '暂无掉落'}</span>`;

      this.modalHostEl.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card offline-modal">
            <div class="modal-head-row">
              <h2 class="serif">离线收获</h2>
              <span class="offline-time-pill mono">离线 ${formatDuration(report.rawElapsedSec)}${report.capped ? ` · 上限${24 + this.engine.stats.extraOfflineHours}时` : ''}</span>
            </div>
            <div class="offline-meta">
              <span class="offline-floor ${floorAdvanced ? 'offline-floor-up' : ''} mono">
                ${floorAdvanced ? `离线推进：第 ${report.floorBefore} 层 → 第 ${report.floor} 层 · ${realmName}` : `第 ${report.floor} 层 · ${realmName}`}
              </span>
              ${
                leveledUp
                  ? `<span class="offline-lv-up">${getRealmDisplay(report.levelBefore)} → ${getRealmDisplay(report.levelAfter)}</span>`
                  : atCap
                    ? `<span class="offline-cap-hint">${getRealmDisplay(report.levelAfter)} · 待突破</span>`
                    : `<span class="offline-realm-cur">${getRealmDisplay(report.levelAfter)}</span>`
              }
              ${
                tribulationsCleared > 0
                  ? `<span class="offline-trib-badge mono">自动渡劫：+${tribulationsCleared} 重</span>`
                  : ''
              }
            </div>
            <div class="offline-grid">
              <div class="off-cell">
                <span>斩妖</span>
                <strong class="mono">${formatNum(report.kills)} 只</strong>
              </div>
              <div class="off-cell">
                <span>修为</span>
                <strong class="mono accent-jade">+${formatNum(report.qiGained)}</strong>
              </div>
              <div class="off-cell">
                <span>灵石</span>
                <strong class="mono accent-gold">+${formatNum(totalStones)}</strong>
                ${report.salvageStones.gt(0) ? `<em class="off-sub mono">含炼化 +${formatNum(report.salvageStones)}</em>` : ''}
              </div>
              <div class="off-cell">
                <span>灵草</span>
                <strong class="mono">+${formatNum(report.herbsGained)}</strong>
              </div>
            </div>
            ${v08StripHtml}
            <div class="offline-loot-box">
              <div class="offline-loot-head">
                <span>法宝收获</span>
                <span class="mono">${report.itemsKept.length} 件入囊${report.itemsSalvaged > 0 ? ` · ${report.itemsSalvaged} 件炼化` : ''}</span>
              </div>
              ${
                overflowDropsSalvaged > 0
                  ? `<div class="offline-overflow-note mono">含超额掉落 ${formatNum(overflowDropsSalvaged)} 件已自动折算灵石与保底</div>`
                  : ''
              }
              <div class="offline-loot-chips">${lootChipsHtml}</div>
            </div>
            <div class="modal-actions">
              <button class="act-btn primary offline-claim-btn" type="button" data-modal-act="close-offline">收入囊中</button>
            </div>
          </div>
        </div>
      `;
      this.modalHostEl.querySelector('[data-modal-act="close-offline"]')?.addEventListener('click', () => {
        this.playUiSfx('click');
        this.engine.dismissOfflineReport();
        this.renderModals();
      });
      return;
    }

    if (this.talentModalOpen) {
      if (this.modalHostEl.querySelector('.talent-shell')) {
        this.talentModal.syncHeaderMeta();
      } else {
        this.talentModal.mount(this.modalHostEl, this.engine, () => {
          this.talentModalOpen = false;
          this.talentModal.unmount();
          this.renderModals();
        });
      }
      return;
    }

    this.talentModal.unmount();

    if (this.towerModalOpen) {
      this.towerModal.render(
        this.modalHostEl,
        this.engine,
        () => {
          this.towerModalOpen = false;
          this.renderModals();
        },
        (mode, stage) => {
          if (this.engine.challengeTrial(mode, stage)) {
            this.towerModalOpen = false;
            if (this.mobilePane !== 'battle') {
              this.mobilePane = 'battle';
              this.shellEl.dataset.mobilePane = 'battle';
              this.mobileNavEl.querySelectorAll<HTMLElement>('[data-mpane]').forEach((b) => {
                b.classList.toggle('active', b.dataset.mpane === 'battle');
              });
            }
            this.renderModals();
            this.updateBattleCanvasPause();
          }
        }
      );
      return;
    }

    if (this.bestiaryModalOpen) {
      this.bestiaryModal.render(this.modalHostEl, this.engine, () => {
        this.bestiaryModalOpen = false;
        this.renderModals();
      });
      return;
    }

    if (this.achievementModalOpen) {
      this.achievementModal.render(
        this.modalHostEl,
        this.engine,
        () => {
          this.achievementModalOpen = false;
          this.renderModals();
        },
        (skinId) => {
          this.engine.equipSkin(skinId);
        }
      );
      return;
    }

    if (this.caveModalOpen) {
      const initTab = this.caveInitialTab;
      this.caveInitialTab = undefined;
      this.caveModal.render(
        this.modalHostEl,
        this.engine,
        () => {
          this.caveModalOpen = false;
          this.renderModals();
        },
        initTab
      );
      return;
    }

    if (this.encounterModalOpen) {
      this.encounterModal.render(this.modalHostEl, this.engine, () => {
        this.encounterModalOpen = false;
        this.renderModals();
      });
      return;
    }

    if (this.floorJumpModalOpen) {
      this.floorJumpModal.render(
        this.modalHostEl,
        this.engine.save.floor,
        this.engine.save.maxFloor,
        (targetFloor) => {
          this.floorJumpModalOpen = false;
          this.floorJumpModal.unmount();
          this.engine.jumpToFloor(targetFloor);
          this.renderModals();
        },
        () => {
          this.floorJumpModalOpen = false;
          this.floorJumpModal.unmount();
          this.renderModals();
        }
      );
      return;
    }

    if (this.saveModalOpen) {
      const prevSaveScroll =
        this.modalHostEl.querySelector<HTMLElement>('.modal-card[data-save-modal]')?.scrollTop ?? 0;
      const save = this.engine.save;
      const code = this.engine.exportSave();
      const fmt = save.numberFormat;
      const powerSaverOn = Boolean(save.powerSaver);
      const sfxOn = Boolean(save.soundEnabled);
      const bgmOn = Boolean(save.bgmEnabled);
      const sfxVolPct = Math.round((save.sfxVolume ?? 0.75) * 100);
      const bgmVolPct = Math.round((save.bgmVolume ?? 0.45) * 100);
      const redeemedCount = save.redeemedCodes?.length ?? 0;
      const redeemMsgHtml = this.redeemFeedback
        ? `<div class="redeem-msg ${this.redeemFeedback.ok ? 'ok' : 'err'}" data-redeem-msg>${this.escapeHtml(this.redeemFeedback.text)}</div>`
        : `<div class="redeem-msg empty" data-redeem-msg></div>`;
      const fmtOpts: Array<{ id: NumberFormatMode; label: string }> = [
        { id: 'zh', label: '中文单位' },
        { id: 'en', label: '英文单位' },
        { id: 'sci', label: '科学计数' },
      ];
      this.modalHostEl.innerHTML = `
        <div class="modal-backdrop" data-save-backdrop>
          <div class="modal-card" data-save-modal>
            <div class="modal-head-row">
              <h2 class="serif">设置</h2>
              <span class="version-tag mono">V1.1.0 · by Romantic-White</span>
            </div>

            <div class="settings-card-group">
              <div class="settings-group-title">
                <span>道号与战报名片</span>
                <span class="settings-group-sub">生成高清玄墨玉雕战报图</span>
              </div>
              <div class="dao-name-row">
                <input
                  class="dao-name-input"
                  type="text"
                  maxlength="10"
                  value="${this.escapeHtml(save.daoName)}"
                  data-ref="dao-name-input"
                  placeholder="输入道号（最多10字）"
                  autocomplete="off"
                />
                <button class="act-btn gold" type="button" data-modal-act="save-dao-name">修改道号</button>
              </div>
              <div class="share-card-row">
                <button class="act-btn share-card-btn-gold" type="button" data-modal-act="download-card">生成道尊名片 (PNG)</button>
                <button class="act-btn" type="button" data-modal-act="copy-card">复制名片图片</button>
              </div>
            </div>

            <div class="settings-card-group">
              <div class="settings-group-title">
                <span>音效与国风雅乐</span>
                <span class="settings-group-sub">默认静音，摸鱼更安心</span>
              </div>
              <div class="setting-row">
                <span class="setting-label">战斗音效</span>
                <button class="pill-toggle ${sfxOn ? 'active' : ''}" type="button" data-modal-act="toggle-sfx">${sfxOn ? '已开启' : '已静音'}</button>
              </div>
              <div class="setting-row">
                <span class="setting-label">国风雅乐（古琴/洞箫）</span>
                <button class="pill-toggle ${bgmOn ? 'active' : ''}" type="button" data-modal-act="toggle-bgm">${bgmOn ? '已开启' : '已静音'}</button>
              </div>
              <div class="audio-slider-row">
                <span class="audio-slider-label">音效音量</span>
                <input class="audio-range-slider" type="range" min="0" max="100" step="1" value="${sfxVolPct}" data-modal-range="sfx" aria-label="音效音量" />
                <span class="audio-slider-val mono" data-range-val="sfx">${sfxVolPct}%</span>
              </div>
              <div class="audio-slider-row">
                <span class="audio-slider-label">雅乐音量</span>
                <input class="audio-range-slider" type="range" min="0" max="100" step="1" value="${bgmVolPct}" data-modal-range="bgm" aria-label="雅乐音量" />
                <span class="audio-slider-val mono" data-range-val="bgm">${bgmVolPct}%</span>
              </div>
            </div>

            <div class="settings-card-group">
              <div class="settings-group-title">
                <span>画面与流畅度</span>
                <span class="settings-group-sub">卡顿时可关闭抖动、飘字与横幅</span>
              </div>
              <div class="setting-row">
                <span class="setting-label">数值单位</span>
                <div class="setting-pills" role="group">
                  ${fmtOpts
                    .map(
                      (o) =>
                        `<button class="setting-pill ${fmt === o.id ? 'active' : ''}" type="button" data-fmt="${o.id}">${o.label}</button>`
                    )
                    .join('')}
                </div>
              </div>
              <div class="setting-preview mono">预览：${formatNum(12500)} / ${formatNum(384000000)} / ${formatNum(9.2e15)}</div>

              <div class="setting-row">
                <span class="setting-label">战斗画面抖动</span>
                <div class="setting-pills" role="group">
                  <button class="setting-pill ${!save.disableShake ? 'active' : ''}" type="button" data-opt-shake="on">开启</button>
                  <button class="setting-pill ${save.disableShake ? 'active' : ''}" type="button" data-opt-shake="off">关闭</button>
                </div>
              </div>
              <div class="setting-row">
                <span class="setting-label">战斗伤害飘字</span>
                <div class="setting-pills" role="group">
                  <button class="setting-pill ${!save.disableFloatingText ? 'active' : ''}" type="button" data-opt-text="on">开启</button>
                  <button class="setting-pill ${save.disableFloatingText ? 'active' : ''}" type="button" data-opt-text="off">关闭</button>
                </div>
              </div>
              <div class="setting-row">
                <span class="setting-label">妖王与过场横幅</span>
                <div class="setting-pills" role="group">
                  <button class="setting-pill ${!save.disableBanners ? 'active' : ''}" type="button" data-opt-banner="on">开启</button>
                  <button class="setting-pill ${save.disableBanners ? 'active' : ''}" type="button" data-opt-banner="off">关闭</button>
                </div>
              </div>

              <div class="setting-row">
                <span class="setting-label">挂机省电模式</span>
                <div class="setting-pills" role="group">
                  <button class="setting-pill ${!powerSaverOn ? 'active' : ''}" type="button" data-power-saver="off">标准</button>
                  <button class="setting-pill ${powerSaverOn ? 'active' : ''}" type="button" data-power-saver="on">省电 (15fps)</button>
                </div>
              </div>
              <div class="setting-preview">${powerSaverOn ? '已开启：画布降至 15fps 并简化粒子特效，适合手机长时间挂机' : '高频高攻速卡顿时建议关闭「画面抖动」与「伤害飘字」，或开启省电模式'}</div>
            </div>

            <div class="settings-card-group redeem-section">
              <div class="settings-group-title">
                <span>兑换码礼包</span>
                ${redeemedCount > 0 ? `<span class="redeem-count mono">已领 ${redeemedCount} 个</span>` : ''}
              </div>
              <div class="redeem-row">
                <textarea
                  class="redeem-input redeem-textarea mono"
                  id="redeem-code-input"
                  rows="2"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="输入或粘贴兑换码（每行一个，支持批量兑换）"
                ></textarea>
                <button class="act-btn gold redeem-submit-btn" type="button" data-redeem-submit data-tip="支持多行粘贴一次全部兑换（快捷键 Ctrl+Enter）">批量兑换</button>
              </div>
              ${redeemMsgHtml}
            </div>

            <div class="settings-card-group">
              <div class="settings-group-title">
                <span>存档文件与文本码</span>
                <span class="save-len-tag mono">${code.length} 字符</span>
              </div>
              <div class="file-save-row">
                <button class="act-btn primary" type="button" data-modal-act="download-save-file">下载存档 (.moyu)</button>
                <button class="act-btn" type="button" data-modal-act="import-save-file">导入文件 (.moyu)</button>
              </div>
              <textarea class="save-textarea mono" id="save-code-box" rows="3">${code}</textarea>
              <input type="file" id="save-file-input" accept=".moyu,.txt,text/plain" style="display:none" />
            </div>

            ${this.saveToast ? `<div class="save-toast" data-save-toast>${this.escapeHtml(this.saveToast)}</div>` : `<div class="save-toast hidden" data-save-toast></div>`}
            <div class="modal-actions">
              <button class="act-btn primary" type="button" data-modal-act="copy-save">复制文本码</button>
              <button class="act-btn" type="button" data-modal-act="import-save">导入文本码</button>
              <button class="act-btn danger-btn" type="button" data-modal-act="reset-save">重开</button>
              <button class="act-btn" type="button" data-modal-act="close-save">关闭</button>
            </div>
          </div>
        </div>
      `;

      const showSaveToast = (msg: string): void => {
        this.saveToast = msg;
        const toastEl = this.modalHostEl.querySelector<HTMLElement>('[data-save-toast]');
        if (toastEl) {
          toastEl.textContent = msg;
          toastEl.classList.toggle('hidden', !msg);
        }
        this.lastModalSig = this.computeModalSignature();
      };

      const daoNameInput = this.modalHostEl.querySelector<HTMLInputElement>(
        '[data-ref="dao-name-input"]'
      );
      const commitDaoName = (): void => {
        const raw = daoNameInput?.value ?? '';
        const ok = this.engine.setDaoName(raw);
        if (ok) {
          this.playUiSfx('upgrade');
          this.saveToast = `道号已更新为「${this.engine.save.daoName}」`;
          this.renderModals();
        } else {
          this.playUiSfx('click');
          showSaveToast('道号不能为空，请输入 1~10 个字');
          daoNameInput?.focus();
        }
      };
      this.modalHostEl
        .querySelector('[data-modal-act="save-dao-name"]')
        ?.addEventListener('click', commitDaoName);
      daoNameInput?.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          daoNameInput.blur();
        } else if (ev.key === 'Enter') {
          ev.preventDefault();
          ev.stopPropagation();
          commitDaoName();
        }
      });

      this.modalHostEl
        .querySelector<HTMLButtonElement>('[data-modal-act="download-card"]')
        ?.addEventListener('click', async (ev) => {
          const btn = ev.currentTarget as HTMLButtonElement;
          this.playUiSfx('click');
          btn.disabled = true;
          showSaveToast('正在绘制高清道尊战报名片…');
          try {
            const ok = await downloadDaoShareCard(this.engine);
            showSaveToast(ok ? '已生成并下载道尊战报名片 (PNG)' : '名片生成失败，请稍后重试');
          } finally {
            btn.disabled = false;
          }
        });

      this.modalHostEl
        .querySelector<HTMLButtonElement>('[data-modal-act="copy-card"]')
        ?.addEventListener('click', async (ev) => {
          const btn = ev.currentTarget as HTMLButtonElement;
          this.playUiSfx('click');
          btn.disabled = true;
          showSaveToast('正在复制战报名片图片…');
          try {
            const res = await copyDaoShareCard(this.engine);
            showSaveToast(
              res === 'copied'
                ? '已复制名片图片到剪贴板，可直接粘贴分享！'
                : '当前浏览器不支持图片剪贴板，已自动下载 PNG 名片'
            );
          } catch {
            showSaveToast('名片复制失败，请点击「生成道尊名片 (PNG)」下载');
          } finally {
            btn.disabled = false;
          }
        });

      this.modalHostEl
        .querySelector('[data-modal-act="toggle-sfx"]')
        ?.addEventListener('click', () => {
          this.engine.toggleSound();
          this.renderModals();
        });

      this.modalHostEl
        .querySelector('[data-modal-act="toggle-bgm"]')
        ?.addEventListener('click', () => {
          const nextOn = this.engine.toggleBgm();
          if (this.engine.save.soundEnabled) this.playUiSfx('click');
          this.saveToast = nextOn ? '已开启国风雅乐（古琴/洞箫）' : '已关闭国风雅乐';
          this.renderModals();
        });

      this.modalHostEl
        .querySelectorAll<HTMLInputElement>('[data-modal-range]')
        .forEach((slider) => {
          slider.addEventListener('input', () => {
            const kind = slider.dataset.modalRange;
            const pct = Math.max(0, Math.min(100, Number(slider.value) || 0));
            const valEl = this.modalHostEl.querySelector<HTMLElement>(`[data-range-val="${kind}"]`);
            if (valEl) valEl.textContent = `${pct}%`;
            if (kind === 'sfx') {
              this.engine.setAudioVolumes(pct / 100, undefined);
            } else if (kind === 'bgm') {
              this.engine.setAudioVolumes(undefined, pct / 100);
            }
            this.lastModalSig = this.computeModalSignature();
          });
          slider.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
              ev.stopPropagation();
              slider.blur();
            }
          });
        });

      this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextFmt = btn.dataset.fmt as NumberFormatMode;
          if (this.engine.save.numberFormat === nextFmt) return;
          this.playUiSfx('click');
          this.lastPanelSig = '';
          this.lastModalSig = '';
          this.lastMeterRenderAt = 0;
          this.engine.setNumberFormat(nextFmt);
        });
      });
      this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-power-saver]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wantOn = btn.dataset.powerSaver === 'on';
          if (Boolean(this.engine.save.powerSaver) !== wantOn) {
            this.playUiSfx('click');
            this.lastModalSig = '';
            this.engine.togglePowerSaver();
          }
        });
      });
      this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-opt-shake]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wantDisable = btn.dataset.optShake === 'off';
          if (Boolean(this.engine.save.disableShake) !== wantDisable) {
            this.playUiSfx('click');
            this.lastModalSig = '';
            this.engine.toggleDisableShake();
          }
        });
      });
      this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-opt-text]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wantDisable = btn.dataset.optText === 'off';
          if (Boolean(this.engine.save.disableFloatingText) !== wantDisable) {
            this.playUiSfx('click');
            this.lastModalSig = '';
            this.engine.toggleDisableFloatingText();
          }
        });
      });
      this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-opt-banner]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wantDisable = btn.dataset.optBanner === 'off';
          if (Boolean(this.engine.save.disableBanners) !== wantDisable) {
            this.playUiSfx('click');
            this.lastModalSig = '';
            this.engine.toggleDisableBanners();
          }
        });
      });
      const redeemInput = this.modalHostEl.querySelector<HTMLTextAreaElement>('#redeem-code-input');
      const redeemBtn = this.modalHostEl.querySelector<HTMLButtonElement>('[data-redeem-submit]');
      const submitRedeem = (): void => {
        const raw = redeemInput?.value ?? '';
        const res = this.engine.redeemCodesBatch(raw);
        this.redeemFeedback = { ok: res.ok, text: res.message };
        if (res.ok) {
          this.renderModals();
        } else {
          const msgEl = this.modalHostEl.querySelector<HTMLElement>('[data-redeem-msg]');
          if (msgEl) {
            msgEl.textContent = res.message;
            msgEl.classList.remove('ok', 'empty');
            msgEl.classList.add('err');
          }
          this.lastModalSig = this.computeModalSignature();
          redeemInput?.focus();
        }
      };
      redeemBtn?.addEventListener('click', submitRedeem);
      redeemInput?.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          redeemInput.blur();
        } else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
          ev.preventDefault();
          submitRedeem();
        }
      });
      const box = this.modalHostEl.querySelector<HTMLTextAreaElement>('#save-code-box');
      box?.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          ev.stopPropagation();
          box.blur();
        }
      });
      const fileInput = this.modalHostEl.querySelector<HTMLInputElement>('#save-file-input');
      this.modalHostEl.querySelector('[data-modal-act="copy-save"]')?.addEventListener('click', () => {
        if (!box) return;
        const text = box.value;
        const fallbackCopy = (): boolean => {
          try {
            box.focus();
            box.select();
            box.setSelectionRange(0, text.length);
            return document.execCommand('copy');
          } catch {
            return false;
          }
        };
        if (navigator.clipboard?.writeText) {
          navigator.clipboard
            .writeText(text)
            .then(() => {
              showSaveToast(`已复制存档码（${text.length} 字符）`);
            })
            .catch(() => {
              showSaveToast(
                fallbackCopy()
                  ? `已复制存档码（${text.length} 字符）`
                  : '请长按文本框全选复制，或点「下载存档 (.moyu)」'
              );
            });
        } else {
          showSaveToast(
            fallbackCopy()
              ? `已复制存档码（${text.length} 字符）`
              : '请长按文本框全选复制，或点「下载存档 (.moyu)」'
          );
        }
      });
      this.modalHostEl
        .querySelector('[data-modal-act="download-save-file"]')
        ?.addEventListener('click', () => {
          this.playUiSfx('click');
          const exported = this.engine.exportSave();
          const safeDaoName =
            (this.engine.save.daoName || '摸鱼散修')
              .replace(/[\\/:*?"<>|\s]+/g, '')
              .slice(0, 10) || '道友';
          const blob = new Blob([exported], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `moyu-xiuxian-${safeDaoName}-F${this.engine.save.maxFloor}.moyu`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1500);
          showSaveToast(`已下载存档文件：${a.download}`);
        });
      this.modalHostEl
        .querySelector('[data-modal-act="import-save-file"]')
        ?.addEventListener('click', () => {
          this.playUiSfx('click');
          if (fileInput) fileInput.value = '';
          fileInput?.click();
        });
      fileInput?.addEventListener('change', () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          const content = typeof reader.result === 'string' ? reader.result : '';
          const ok = this.engine.importSave(content);
          if (ok) {
            this.editingBuildSlot = null;
            this.lastQuickBuildSig = '';
            this.lastGuideSig = '';
            this.lastMeterRenderAt = 0;
          }
          this.saveToast = ok ? `文件存档导入成功（${f.name}）` : '存档文件格式无效，请检查 .moyu / .txt 文件';
          this.renderModals();
        };
        reader.readAsText(f, 'utf-8');
      });
      this.modalHostEl.querySelector('[data-modal-act="import-save"]')?.addEventListener('click', () => {
        if (!box) return;
        const ok = this.engine.importSave(box.value);
        if (ok) {
          this.editingBuildSlot = null;
          this.lastQuickBuildSig = '';
          this.lastGuideSig = '';
          this.lastMeterRenderAt = 0;
          this.saveToast = '存档码导入成功';
          this.renderModals();
        } else {
          showSaveToast('存档码格式无效，请确认完整粘贴 MOYU6 存档码');
        }
      });
      this.modalHostEl.querySelector('[data-modal-act="reset-save"]')?.addEventListener('click', async () => {
        const confirmed = await showConfirmModal({
          title: '确认重开存档',
          message: '清空后将从炼气一重第 1 层重新开始，且无法撤销（建议先下载 .moyu 存档或复制存档码备份）。',
          sections: [
            {
              heading: '将永久清空',
              tone: 'reset',
              items: ['道行境界、全部装备与资源', '灵根、丹道、淬炼、功法、灵兽', '万妖图鉴、四大历练进度与道果星图'],
            },
          ],
          confirmText: '确认清空重开',
          cancelText: '取消',
          danger: true,
        });
        if (confirmed) {
          this.editingBuildSlot = null;
          this.lastQuickBuildSig = '';
          this.lastGuideSig = '';
          this.lastMeterRenderAt = 0;
          this.engine.resetSave();
          this.saveModalOpen = false;
          this.renderModals();
        }
      });
      const saveBackdrop = this.modalHostEl.querySelector<HTMLElement>('[data-save-backdrop]');
      saveBackdrop?.addEventListener('click', (ev) => {
        if (ev.target === saveBackdrop) {
          this.saveModalOpen = false;
          this.renderModals();
        }
      });
      this.modalHostEl.querySelector('[data-modal-act="close-save"]')?.addEventListener('click', () => {
        this.playUiSfx('click');
        this.saveModalOpen = false;
        this.renderModals();
      });
      if (prevSaveScroll > 0) {
        const nextSaveCard = this.modalHostEl.querySelector<HTMLElement>('.modal-card[data-save-modal]');
        if (nextSaveCard) nextSaveCard.scrollTop = prevSaveScroll;
      }
      return;
    }

    this.modalHostEl.innerHTML = '';
  }

  private handleSidePointerRelease = (ev?: Event): void => {
    if (!this.sidePointerDown) return;
    if (this.sideReleaseTimerId !== null) {
      window.clearTimeout(this.sideReleaseTimerId);
    }
    const delayMs = ev instanceof PointerEvent && ev.pointerType === 'touch' ? 120 : 0;
    this.sideReleaseTimerId = window.setTimeout(() => {
      this.sideReleaseTimerId = null;
      this.sidePointerDown = false;
      if (this.sideRenderDeferred) {
        this.sideRenderDeferred = false;
        this.lastPanelSig = '';
        this.renderSidePanel();
        this.lastPanelSig = this.computePanelSignature();
        if (this.activeTab === 'bag') {
          this.scheduleBagFitCheck();
        }
      }
    }, delayMs);
  };

  private handleDocumentPointerDown = (ev: PointerEvent): void => {
    if (!this.salvagePopoverOpen && !this.wishPopoverOpen) return;
    const el = ev.target as HTMLElement | null;
    if (!el) return;
    if (
      el.closest('.salvage-popover') ||
      el.closest('.game-tooltip') ||
      el.closest('[data-act="toggle-salvage-popover"]') ||
      el.closest('[data-act="toggle-wish-popover"]')
    ) {
      return;
    }
    this.closeAllPopovers();
  };

  private lastWinWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
  private lastWinHeight = typeof window !== 'undefined' ? window.innerHeight : 720;
  private lastLayoutMode: 'portrait' | 'landscape' | 'tablet' | 'desktop' =
    typeof window !== 'undefined' ? this.getViewportLayoutMode() : 'desktop';
  private orientationSyncTimerId: number | null = null;

  private handleWindowResize = (): void => {
    const nextW = window.innerWidth;
    const nextH = window.innerHeight;
    const nextMode = this.getViewportLayoutMode();
    const modeChanged = nextMode !== this.lastLayoutMode;
    if (
      !modeChanged &&
      Math.abs(nextW - this.lastWinWidth) < 2 &&
      Math.abs(nextH - this.lastWinHeight) < 2
    ) {
      return;
    }
    this.lastWinWidth = nextW;
    this.lastWinHeight = nextH;
    this.lastLayoutMode = nextMode;

    this.updateBattleCanvasPause();
    if (this.salvagePopoverOpen || this.wishPopoverOpen) {
      this.closeAllPopovers();
    }
    if (modeChanged) {
      this.bagFitLastAvailH = 0;
      this.lastPanelSig = '';
      if (!this.isAnyModalOpen() && !this.disguised) {
        const showBothPanes = !this.isPortraitPhone();
        if (showBothPanes || this.mobilePane !== 'battle') {
          this.renderSidePanel();
          this.lastPanelSig = this.computePanelSignature();
        }
        if (showBothPanes || this.mobilePane === 'battle') {
          this.renderBountyStrip(true);
          this.renderSkillBar();
          this.renderLogs(true);
          this.renderQuickBuildStrip(true);
          if (this.meterOpen) {
            this.renderDamageMeter(true);
          }
        }
      }
    }
    if (this.activeTab === 'bag') {
      this.scheduleBagFitCheck();
    }
  };

  private handleOrientationChange = (): void => {
    this.handleWindowResize();
    if (this.orientationSyncTimerId !== null) {
      window.clearTimeout(this.orientationSyncTimerId);
    }
    this.orientationSyncTimerId = window.setTimeout(() => {
      this.orientationSyncTimerId = null;
      this.handleWindowResize();
    }, 140);
  };

  private closeAllPopovers(): void {
    this.closeSalvagePopover();
    this.closeWishPopover();
  }

  private syncSalvageTriggerVisual(): void {
    const trigger = this.sideBodyEl.querySelector<HTMLElement>('[data-act="toggle-salvage-popover"]');
    if (!trigger) return;
    trigger.classList.toggle('open', this.salvagePopoverOpen);
    const caret = trigger.querySelector<HTMLElement>('.salvage-caret');
    if (caret) caret.textContent = this.salvagePopoverOpen ? '▴' : '▾';
  }

  private syncWishTriggerVisual(): void {
    const trigger = this.sideBodyEl.querySelector<HTMLElement>('[data-act="toggle-wish-popover"]');
    if (!trigger) return;
    trigger.classList.toggle('open', this.wishPopoverOpen);
    const caret = trigger.querySelector<HTMLElement>('.wish-caret');
    if (caret) caret.textContent = this.wishPopoverOpen ? '▴' : '▾';
  }

  /**
   * 通用浮层视口防裁切定位：
   * 依据渲染后的真实内容高度与触发按钮位置，自动优先向下/向上翻转并严格钳制 top + maxHeight <= vh - margin，
   * 彻底杜绝下拉弹窗（定轨套装 / 自动炼化）超出屏幕底部导致选不到底下按钮的问题。
   */
  private placeFloatingPopover(popoverEl: HTMLElement | null, triggerRect: DOMRect | null): void {
    if (!popoverEl || !triggerRect) return;
    // 手机竖屏（<= 640px 且高 > 540px）走 CSS 底部抽屉，不覆盖内联定位
    if (this.isPortraitPhone()) {
      popoverEl.style.top = '';
      popoverEl.style.right = '';
      popoverEl.style.maxHeight = '';
      return;
    }

    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const vLeft = vv ? vv.offsetLeft : 0;
    const vTop = vv ? vv.offsetTop : 0;
    const margin = this.isLandscapeHandheld() ? 8 : 12;
    const gap = 6;
    const minPopH = Math.min(180, Math.max(120, vh - margin * 2));
    const maxViewportH = Math.max(minPopH, vh - margin * 2);

    // 先重置约束以测量自然宽高
    popoverEl.style.maxHeight = `${maxViewportH}px`;
    const popW = popoverEl.offsetWidth || 340;
    const naturalH = Math.min(maxViewportH, popoverEl.scrollHeight || popoverEl.offsetHeight || 420);

    const viewTop = vTop + margin;
    const viewBottom = vTop + vh - margin;
    const spaceBelow = viewBottom - triggerRect.bottom - gap;
    const spaceAbove = triggerRect.top - gap - viewTop;

    let top: number;
    let availH: number;

    if (naturalH <= spaceBelow) {
      // 下方空间充裕：紧贴按钮下方展开
      top = triggerRect.bottom + gap;
      availH = spaceBelow;
    } else if (naturalH <= spaceAbove) {
      // 下方不够但上方放得下：自动向上翻转展开
      top = triggerRect.top - gap - naturalH;
      availH = spaceAbove;
    } else if (spaceAbove > spaceBelow + 60) {
      // 两侧都放不下完整高度，且上方空间明显更大：贴顶向下铺满至按钮上方
      top = viewTop;
      availH = Math.max(minPopH, spaceAbove);
    } else {
      // 居中/贴底拉升：把弹窗上移让整个可视视口高度都可用，确保底部按钮永远在屏内
      top = Math.max(viewTop, viewBottom - naturalH);
      availH = Math.max(minPopH, viewBottom - top);
    }

    const clampedTop = Math.round(Math.max(viewTop, Math.min(viewBottom - minPopH, top)));
    const finalMaxH = Math.round(Math.max(minPopH, Math.min(availH, viewBottom - clampedTop)));
    const layoutW = window.innerWidth;
    const minRight = Math.max(margin, layoutW - (vLeft + vw) + margin);
    const maxRight = Math.max(minRight, layoutW - vLeft - popW - margin);
    const rawRight = layoutW - triggerRect.right;
    const clampedRight = Math.round(Math.max(minRight, Math.min(maxRight, rawRight)));

    popoverEl.style.top = `${clampedTop}px`;
    popoverEl.style.right = `${clampedRight}px`;
    popoverEl.style.maxHeight = `${finalMaxH}px`;
  }

  private openSalvagePopover(triggerBtn: HTMLElement): void {
    if (this.wishPopoverOpen) {
      this.wishPopoverOpen = false;
      this.wishPopoverTriggerRect = null;
      this.syncWishTriggerVisual();
    }
    this.salvagePopoverTriggerRect = triggerBtn.getBoundingClientRect();
    this.salvagePopoverOpen = true;
    this.lastPopoverBagSig = '';
    this.renderSalvagePopover();
    this.syncSalvageTriggerVisual();
  }

  private closeSalvagePopover(): void {
    if (!this.salvagePopoverOpen) return;
    this.salvagePopoverOpen = false;
    this.salvagePopoverTriggerRect = null;
    this.lastPopoverBagSig = '';
    if (!this.wishPopoverOpen) {
      this.popoverHostEl.innerHTML = '';
    }
    this.syncSalvageTriggerVisual();
  }

  private openWishPopover(triggerBtn: HTMLElement): void {
    if (this.salvagePopoverOpen) {
      this.salvagePopoverOpen = false;
      this.salvagePopoverTriggerRect = null;
      this.lastPopoverBagSig = '';
      this.syncSalvageTriggerVisual();
    }
    this.wishPopoverTriggerRect = triggerBtn.getBoundingClientRect();
    this.wishPopoverOpen = true;
    this.renderWishPopover();
    this.syncWishTriggerVisual();
  }

  private closeWishPopover(): void {
    if (!this.wishPopoverOpen) return;
    this.wishPopoverOpen = false;
    this.wishPopoverTriggerRect = null;
    if (!this.salvagePopoverOpen) {
      this.popoverHostEl.innerHTML = '';
    }
    this.syncWishTriggerVisual();
  }

  private renderWishPopover(): void {
    if (!this.wishPopoverOpen || !this.wishPopoverTriggerRect) {
      this.popoverHostEl.innerHTML = '';
      return;
    }
    const prevListScroll =
      this.popoverHostEl.querySelector<HTMLElement>('.wish-option-list')?.scrollTop ?? 0;
    const save = this.engine.save;
    const currentWish = save.forgeWishSet ?? null;
    const base = import.meta.env.BASE_URL || './';

    const equippedCounts = new Map<GearSetId, number>();
    for (const slot of SLOT_ORDER) {
      const it = save.equipped[slot];
      if (it?.setId) {
        equippedCounts.set(it.setId, (equippedCounts.get(it.setId) ?? 0) + 1);
      }
    }

    const setsHtml = GEAR_SET_ORDER.map((setId) => {
      const meta = GEAR_SETS[setId];
      const mech = GEAR_SET_MECHANIC_TEXT[setId];
      const active = currentWish === setId;
      const worn = equippedCounts.get(setId) ?? 0;
      const wornTag = worn > 0 ? `<span class="wish-worn-tag mono">已穿 ${worn}/6</span>` : '';
      const wishTip = this.escapeHtml(
        `${meta.name} · ${mech.theme}\n2件：${meta.bonus2Text}\n4件：${meta.bonus4Text}\n   ✦ ${mech.tier4Mech}\n6件：${meta.bonus6Text}\n   ✦ ${mech.tier6Mech}`
      );
      return `
        <button class="wish-option ${active ? 'active' : ''}" type="button" data-pop-act="pick-wish-set" data-val="${setId}"
                style="--set-col:${meta.color}" data-tip="${wishTip}">
          <span class="wish-opt-icon">
            <img src="${base}icons/equip/set_${setId}.png" alt="${meta.name}" />
          </span>
          <span class="wish-opt-copy">
            <span class="wish-opt-title">
              <strong style="color:${meta.color}">${meta.name}</strong>
              ${wornTag}
            </span>
            <span class="wish-opt-desc">${mech.theme} · ${mech.tier4Mech}</span>
            <span class="wish-opt-desc">6件 ${meta.bonus6Text}</span>
          </span>
          <span class="wish-opt-check">${active ? '✓' : ''}</span>
        </button>
      `;
    }).join('');

    this.popoverHostEl.innerHTML = `
      <div class="salvage-mobile-mask" data-pop-act="close"></div>
      <div class="salvage-popover wish-popover">
        <div class="sal-pop-head">
          <strong class="serif">炼宝套装定轨</strong>
          <span class="wish-pop-tip mono">出套装时 40% 定向</span>
        </div>
        <div class="wish-option-list">
          <button class="wish-option ${currentWish === null ? 'active' : ''}" type="button" data-pop-act="pick-wish-set" data-val=""
                  style="--set-col:#9fb8b3">
            <span class="wish-opt-icon random-icon">随</span>
            <span class="wish-opt-copy">
              <span class="wish-opt-title"><strong>随机（不限套装）</strong></span>
              <span class="wish-opt-desc">八大套装等权随机掉落</span>
            </span>
            <span class="wish-opt-check">${currentWish === null ? '✓' : ''}</span>
          </button>
          ${setsHtml}
        </div>
      </div>
    `;
    const popEl = this.popoverHostEl.querySelector<HTMLElement>('.wish-popover');
    this.placeFloatingPopover(popEl, this.wishPopoverTriggerRect);
    if (prevListScroll > 0) {
      const listEl = this.popoverHostEl.querySelector<HTMLElement>('.wish-option-list');
      if (listEl) listEl.scrollTop = prevListScroll;
    }
  }

  /** 顶部按钮摘要与弹窗内部配置同源生成 */
  private formatAutoSalvageSummary(cfg: AutoSalvageConfig): string {
    if (!cfg.enabled) return '关';
    const parts: string[] = [];
    if (cfg.maxRarity >= 0) {
      const r = RARITIES[cfg.maxRarity as RarityId];
      parts.push(cfg.maxRarity === 0 ? '仅凡品' : `≤${r.name}`);
    } else {
      parts.push('不限品质');
    }
    if (cfg.salvageLowerPower) parts.push('清低战');
    if (cfg.keepSets && cfg.maxRarity >= 0) parts.push('护套装');
    return parts.join(' · ');
  }

  private formatRarityThresholdHint(maxRarity: number): string {
    if (maxRarity < 0) return '不按品质（仅按下方战力规则）';
    if (maxRarity === 0) return '仅凡品';
    const r = RARITIES[maxRarity as RarityId];
    return `≤${r.name}`;
  }

  private syncSalvagePopoverCount(): void {
    const cfg = this.engine.save.autoSalvage;
    const preview = cfg.enabled ? this.engine.previewAutoSalvageBag() : { count: 0, stones: ZERO };
    const previewEl = this.popoverHostEl.querySelector<HTMLElement>('[data-pop-preview]');
    if (previewEl) {
      const nextPreview = !cfg.enabled
        ? '已关闭（开启后生效，高战力与空槽位永不误炼）'
        : preview.count > 0
          ? `可炼化 ${preview.count} 件 · 预计灵石 +${formatNum(preview.stones)}`
          : '当前行囊无符合条件的可炼化装备';
      if (previewEl.textContent !== nextPreview) previewEl.textContent = nextPreview;
      previewEl.classList.toggle('has-match', cfg.enabled && preview.count > 0);
    }
    const btn = this.popoverHostEl.querySelector<HTMLButtonElement>('[data-pop-act="apply-bag"]');
    if (!btn) return;
    const nextText = `立即清理行囊${preview.count > 0 ? `(${preview.count})` : ''}`;
    if (btn.textContent !== nextText) btn.textContent = nextText;
    const disabled = !cfg.enabled || preview.count === 0;
    if (btn.disabled !== disabled) btn.disabled = disabled;
    btn.classList.toggle('primary', !disabled);
  }

  private renderSalvagePopover(): void {
    if (!this.salvagePopoverOpen || !this.salvagePopoverTriggerRect) {
      this.popoverHostEl.innerHTML = '';
      return;
    }
    const prevPopoverScroll =
      this.popoverHostEl.querySelector<HTMLElement>('.sal-pop-body')?.scrollTop ?? 0;
    const cfg = this.engine.save.autoSalvage;
    const preview = cfg.enabled ? this.engine.previewAutoSalvageBag() : { count: 0, stones: ZERO };
    const rangeHint = this.formatRarityThresholdHint(cfg.maxRarity);
    // 最高可炼品质单选唯一高亮，彻底消除多档同时高亮的误导
    const rarityGridHtml = RARITY_ORDER.map((rId) => {
      const meta = RARITIES[rId];
      const active = cfg.enabled && cfg.maxRarity === rId;
      const style = active
        ? `border-color:${meta.color};color:${meta.color};background:${meta.bgTint};box-shadow:0 0 0 1px ${meta.color}66`
        : `color:${meta.color}b0`;
      return `
        <button class="sal-rarity-btn ${active ? 'active' : ''}"
                type="button" data-pop-act="set-rarity" data-val="${rId}" style="${style}">
          ${rId === 0 ? '仅凡品' : `≤${meta.name}`}
        </button>
      `;
    }).join('');

    const previewText = !cfg.enabled
      ? '已关闭（开启后生效，高战力与空槽位永不误炼）'
      : preview.count > 0
        ? `可炼化 ${preview.count} 件 · 预计灵石 +${formatNum(preview.stones)}`
        : '当前行囊无符合条件的可炼化装备';

    this.popoverHostEl.innerHTML = `
      <div class="salvage-mobile-mask" data-pop-act="close"></div>
      <div class="salvage-popover">
        <div class="sal-pop-head">
          <strong class="serif">自动炼化条件</strong>
          <button class="sal-switch-btn ${cfg.enabled ? 'on' : ''}" type="button" data-pop-act="toggle-enabled">
            ${cfg.enabled ? '已开启' : '已关闭'}
          </button>
        </div>

        <div class="sal-pop-body">
          <div class="sal-pop-section">
            <div class="sal-pop-label-row">
              <span class="sal-pop-label">最高可炼品质 · ${rangeHint}</span>
              <button class="sal-clear-rarity ${cfg.maxRarity < 0 ? 'active' : ''}" type="button" data-pop-act="set-rarity" data-val="-1">不按品质</button>
            </div>
            <div class="sal-rarity-grid">${rarityGridHtml}</div>
          </div>

          <div class="sal-pop-section">
            <div class="sal-pop-label">战力与套装规则（高战力与空槽位始终保留）</div>
            <button class="sal-cond-row warn-row ${cfg.salvageLowerPower ? 'on' : ''}" type="button" data-pop-act="toggle-salvage-lower">
              <div class="sal-cond-copy">
                <strong>清除更低战力</strong>
                <small>战力低于当前同槽位穿戴即炼化（穿透高品，同战力不处理）</small>
              </div>
              <span class="sal-cond-pill">${cfg.salvageLowerPower ? '✓ 开启' : '关闭'}</span>
            </button>
            <button class="sal-cond-row ${cfg.keepSets ? 'on' : ''}" type="button" data-pop-act="toggle-keep-sets">
              <div class="sal-cond-copy">
                <strong>保留套装装备</strong>
                <small>${cfg.salvageLowerPower ? '仅防品质误炼；低战力套装仍由上方规则清除' : '全部 8 大套装装备不被品质炼化'}</small>
              </div>
              <span class="sal-cond-pill">${cfg.keepSets ? '✓ 保留' : '不保留'}</span>
            </button>
          </div>

          <div class="sal-pop-section">
            <div class="sal-pop-label">一键换装附带（独立生效，不受上方总开关影响）</div>
            <button class="sal-cond-row ${cfg.salvageReplacedOnEquip !== false ? 'on' : ''}" type="button" data-pop-act="toggle-salvage-replaced">
              <div class="sal-cond-copy">
                <strong>换装自动清低战</strong>
                <small>点「一键换装」后自动扫描行囊，将全部未上锁低战装备炼化为灵石</small>
              </div>
              <span class="sal-cond-pill">${cfg.salvageReplacedOnEquip !== false ? '✓ 开启' : '关闭'}</span>
            </button>
          </div>
        </div>

        <div class="sal-preview-bar mono ${cfg.enabled && preview.count > 0 ? 'has-match' : ''}" data-pop-preview>${previewText}</div>

        <div class="sal-pop-foot">
          <button class="act-btn ${cfg.enabled && preview.count > 0 ? 'primary' : ''}" type="button"
                  data-pop-act="apply-bag" ${!cfg.enabled || preview.count === 0 ? 'disabled' : ''}>
            立即清理行囊${preview.count > 0 ? `(${preview.count})` : ''}
          </button>
          <button class="act-btn" type="button" data-pop-act="close">完成</button>
        </div>
      </div>
    `;
    const popEl = this.popoverHostEl.querySelector<HTMLElement>('.salvage-popover');
    this.placeFloatingPopover(popEl, this.salvagePopoverTriggerRect);
    if (prevPopoverScroll > 0) {
      const nextBody = this.popoverHostEl.querySelector<HTMLElement>('.sal-pop-body');
      if (nextBody) nextBody.scrollTop = prevPopoverScroll;
    }
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  destroy(): void {
    document.body.classList.remove('modal-open');
    this.unsubVisual?.();
    this.unsubVisual = null;
    this.clearMythicToasts();
    for (const rafId of this.ghostBarRafIds.values()) {
      window.cancelAnimationFrame(rafId);
    }
    this.ghostBarRafIds.clear();
    if (this.pendingQuickBuildRafId !== null) {
      window.cancelAnimationFrame(this.pendingQuickBuildRafId);
      this.pendingQuickBuildRafId = null;
    }
    if (this.jiFlashTimerId !== null) {
      window.clearTimeout(this.jiFlashTimerId);
      this.jiFlashTimerId = null;
    }
    if (this.highlightedBagTimerId !== null) {
      window.clearTimeout(this.highlightedBagTimerId);
      this.highlightedBagTimerId = null;
    }
    document.removeEventListener('pointerdown', this.handleDocumentPointerDown);
    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    if (this.orientationSyncTimerId !== null) {
      window.clearTimeout(this.orientationSyncTimerId);
      this.orientationSyncTimerId = null;
    }
    window.removeEventListener('pointerup', this.handleSidePointerRelease);
    window.removeEventListener('pointercancel', this.handleSidePointerRelease);
    window.removeEventListener('blur', this.handleSidePointerRelease);
    if (this.sideReleaseTimerId !== null) {
      window.clearTimeout(this.sideReleaseTimerId);
      this.sideReleaseTimerId = null;
    }
    for (const tid of this.skillReadyTimers.values()) {
      window.clearTimeout(tid);
    }
    this.skillReadyTimers.clear();
    this.prevSkillCooling.clear();
    this.skillSlotRefs = [];
    this.talentModal?.unmount();
    this.floorJumpModal?.unmount();
    this.sideResizeObserver?.disconnect();
    if (this.adjustRafId !== null) window.cancelAnimationFrame(this.adjustRafId);
    this.battleCanvas?.destroy();
  }
}
