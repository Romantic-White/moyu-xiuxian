import { getAliveEnemies, getPrimaryEnemy } from '../game/combat';
import {
  AUTO_BREAKTHROUGH_UNLOCK_LEVEL,
  BAG_EXPAND_STEP,
  calcBulkPill,
  calcBulkUpgrade,
  ELEMENT_ROOT_ORDER,
  ELEMENT_ROOTS,
  GEAR_SETS,
  getBagExpandCost,
  getBreakthroughConfig,
  getForgeCost,
  getPetUpgradeCost,
  getQiRequired,
  getRealmDisplay,
  getRootUpgradeCost,
  getSecretRealmTheme,
  getSkillUpgradeCost,
  getSlotEnhanceCost,
  isAtTribulationCap,
  MAX_BAG_CAPACITY,
  MAX_EQUIPPED_SKILLS,
  PET_ORDER,
  PETS,
  PILL_ORDER,
  PILLS,
  RARITIES,
  SKILL_ORDER,
  SKILLS,
  SLOT_ORDER,
  SLOTS,
  type BulkMode,
} from '../game/data';
import type { GameEngine } from '../game/engine';
import { getSalvageValue } from '../game/loot';
import { canEquipItem, getEquipPowerDelta } from '../game/stats';
import type {
  ActiveSkillId,
  ElementRootId,
  EquipmentItem,
  NumberFormatMode,
  PetId,
  PillId,
  SkillId,
} from '../game/types';
import { BattleCanvas } from '../render/battleCanvas';
import { formatDuration, formatModifier, formatNum, formatPct } from './format';

type SideTab = 'bag' | 'skills' | 'cultivate' | 'refine';

export class AppView {
  private root: HTMLElement;
  private engine: GameEngine;
  private onToggleBossKey: () => void;
  private battleCanvas: BattleCanvas | null = null;
  private activeTab: SideTab = 'bag';
  private bulkMode: BulkMode = '1';
  private bagPage = 0;
  private bagPageSize = 6;
  private saveModalOpen = false;
  private saveToast = '';
  private lastPanelSig = '';
  private lastLogSig = '';
  private lastModalSig = '';
  private sideResizeObserver: ResizeObserver | null = null;
  private adjustRafId: number | null = null;

  private headerRealmEl!: HTMLElement;
  private headerStonesEl!: HTMLElement;
  private headerHerbsEl!: HTMLElement;
  private headerPowerEl!: HTMLElement;
  private soundBtnEl!: HTMLButtonElement;

  private realmTitleEl!: HTMLElement;
  private floorTextEl!: HTMLElement;
  private waveBadgeEl!: HTMLElement;
  private floorPrevBtn!: HTMLButtonElement;
  private floorNextBtn!: HTMLButtonElement;
  private autoAdvBtn!: HTMLButtonElement;
  private bossChallengeBtn!: HTMLButtonElement;

  private playerHpTextEl!: HTMLElement;
  private playerHpFillEl!: HTMLElement;
  private playerShieldFillEl!: HTMLElement;
  private qiTextEl!: HTMLElement;
  private qiFillEl!: HTMLElement;
  private breakthroughBtn!: HTMLButtonElement;
  private autoBreakBtn!: HTMLButtonElement;

  private enemyNameEl!: HTMLElement;
  private enemySubEl!: HTMLElement;
  private enemyHpTextEl!: HTMLElement;
  private enemyHpFillEl!: HTMLElement;
  private dpsTextEl!: HTMLElement;

  private skillBarEl!: HTMLElement;
  private logListEl!: HTMLElement;
  private sideTabsEl!: HTMLElement;
  private sideBodyEl!: HTMLElement;
  private modalHostEl!: HTMLElement;

  constructor(root: HTMLElement, engine: GameEngine, onToggleBossKey: () => void) {
    this.root = root;
    this.engine = engine;
    this.onToggleBossKey = onToggleBossKey;
    this.buildShell();
    this.bindStaticEvents();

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
      <div class="game-shell">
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
            <button class="icon-btn" type="button" data-action="toggle-sound">已静音</button>
            <button class="icon-btn" type="button" data-action="open-save">设置</button>
            <button class="boss-trigger-btn" type="button" data-action="boss-key">
              <span class="kbd">Esc</span> 老板键
            </button>
          </div>
        </header>

        <main class="workspace">
          <section class="stage-column">
            <div class="stage-card">
              <div class="stage-topbar">
                <div class="realm-loc">
                  <span class="realm-name serif" data-ref="realm-title"></span>
                  <div class="floor-stepper">
                    <button class="step-btn" type="button" data-action="floor-prev">◀</button>
                    <span class="floor-num mono" data-ref="floor-text"></span>
                    <button class="step-btn" type="button" data-action="floor-next">▶</button>
                  </div>
                  <span class="wave-badge mono" data-ref="wave-badge"></span>
                </div>
                <div class="stage-controls">
                  <button class="pill-toggle" type="button" data-action="toggle-auto">自动冲层</button>
                  <button class="pill-boss" type="button" data-action="challenge-boss">邀战妖王</button>
                </div>
              </div>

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
                    <div class="bar-fill hp-fill" data-ref="player-hp-fill"></div>
                    <div class="bar-fill shield-fill" data-ref="player-shield-fill"></div>
                  </div>

                  <div class="qi-row">
                    <div class="qi-bar-col">
                      <div class="bar-row">
                        <span class="bar-label">修为</span>
                        <span class="bar-val mono" data-ref="qi-text"></span>
                      </div>
                      <div class="bar-track qi-track">
                        <div class="bar-fill qi-fill" data-ref="qi-fill"></div>
                      </div>
                    </div>
                    <button class="break-btn" type="button" data-action="breakthrough">突破</button>
                    <button class="auto-break-btn hidden" type="button" data-action="toggle-auto-break">自动</button>
                  </div>
                </div>

                <div class="hud-divider"></div>

                <div class="hud-side">
                  <div class="bar-row">
                    <span class="enemy-name serif" data-ref="enemy-name"></span>
                    <span class="enemy-sub mono" data-ref="enemy-sub"></span>
                  </div>
                  <div class="bar-track enemy-track">
                    <div class="bar-fill enemy-fill" data-ref="enemy-hp-fill"></div>
                  </div>
                  <div class="bar-row enemy-meta">
                    <span class="bar-val mono" data-ref="enemy-hp-text"></span>
                    <span class="dps-val mono" data-ref="dps-text"></span>
                  </div>
                </div>
              </div>
            </div>

            <div class="skill-strip" data-ref="skill-bar"></div>

            <div class="log-panel">
              <div class="log-list" data-ref="log-list"></div>
            </div>
          </section>

          <aside class="side-column">
            <nav class="side-tabs" data-ref="side-tabs">
              <button class="side-tab active" type="button" data-tab="bag">行囊法宝</button>
              <button class="side-tab" type="button" data-tab="skills">功法灵兽</button>
              <button class="side-tab" type="button" data-tab="cultivate">灵根丹道</button>
              <button class="side-tab" type="button" data-tab="refine">淬炼属性</button>
            </nav>
            <div class="side-body" data-ref="side-body"></div>
          </aside>
        </main>
      </div>
      <div class="modal-host" data-ref="modal-host"></div>
    `;

    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    this.headerRealmEl = q('[data-ref="header-realm"]');
    this.headerStonesEl = q('[data-ref="header-stones"]');
    this.headerHerbsEl = q('[data-ref="header-herbs"]');
    this.headerPowerEl = q('[data-ref="header-power"]');
    this.soundBtnEl = q('[data-action="toggle-sound"]');

    this.realmTitleEl = q('[data-ref="realm-title"]');
    this.floorTextEl = q('[data-ref="floor-text"]');
    this.waveBadgeEl = q('[data-ref="wave-badge"]');
    this.floorPrevBtn = q('[data-action="floor-prev"]');
    this.floorNextBtn = q('[data-action="floor-next"]');
    this.autoAdvBtn = q('[data-action="toggle-auto"]');
    this.bossChallengeBtn = q('[data-action="challenge-boss"]');

    this.playerHpTextEl = q('[data-ref="player-hp-text"]');
    this.playerHpFillEl = q('[data-ref="player-hp-fill"]');
    this.playerShieldFillEl = q('[data-ref="player-shield-fill"]');
    this.qiTextEl = q('[data-ref="qi-text"]');
    this.qiFillEl = q('[data-ref="qi-fill"]');
    this.breakthroughBtn = q('[data-action="breakthrough"]');
    this.autoBreakBtn = q('[data-action="toggle-auto-break"]');

    this.enemyNameEl = q('[data-ref="enemy-name"]');
    this.enemySubEl = q('[data-ref="enemy-sub"]');
    this.enemyHpTextEl = q('[data-ref="enemy-hp-text"]');
    this.enemyHpFillEl = q('[data-ref="enemy-hp-fill"]');
    this.dpsTextEl = q('[data-ref="dps-text"]');

    this.skillBarEl = q('[data-ref="skill-bar"]');
    this.logListEl = q('[data-ref="log-list"]');
    this.sideTabsEl = q('[data-ref="side-tabs"]');
    this.sideBodyEl = q('[data-ref="side-body"]');
    this.modalHostEl = q('[data-ref="modal-host"]');

    const canvas = q<HTMLCanvasElement>('#battle-canvas');
    this.battleCanvas = new BattleCanvas(canvas, this.engine);
    this.battleCanvas.start();
  }

  private bindStaticEvents(): void {
    this.root.querySelector('[data-action="toggle-sound"]')?.addEventListener('click', () => {
      this.engine.toggleSound();
    });
    this.root.querySelector('[data-action="open-save"]')?.addEventListener('click', () => {
      this.saveModalOpen = true;
      this.saveToast = '';
      this.renderModals();
    });
    this.root.querySelector('[data-action="boss-key"]')?.addEventListener('click', () => {
      this.onToggleBossKey();
    });
    this.floorPrevBtn.addEventListener('click', () => this.engine.changeFloor(-1));
    this.floorNextBtn.addEventListener('click', () => this.engine.changeFloor(1));
    this.autoAdvBtn.addEventListener('click', () => this.engine.toggleAutoAdvance());
    this.bossChallengeBtn.addEventListener('click', () => this.engine.challengeBossNow());
    this.breakthroughBtn.addEventListener('click', () => this.engine.breakthrough());
    this.autoBreakBtn.addEventListener('click', () => this.engine.toggleAutoBreakthrough());

    this.sideTabsEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as SideTab;
        this.sideTabsEl.querySelectorAll('[data-tab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        this.lastPanelSig = '';
        this.renderSidePanel();
        if (this.activeTab === 'bag') {
          this.scheduleBagFitCheck();
        }
      });
    });

    this.sideBodyEl.addEventListener('click', (ev) => {
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!target) return;
      const act = target.dataset.act;
      const id = target.dataset.id ?? '';
      if (act === 'equip') this.engine.equipItem(id);
      else if (act === 'unequip') this.engine.unequipSlot(id as keyof GameEngine['save']['equipped']);
      else if (act === 'lock') this.engine.toggleItemLock(id);
      else if (act === 'unlock-all') this.engine.unlockAllBagItems();
      else if (act === 'expand-bag') this.engine.expandBag();
      else if (act === 'salvage') this.engine.salvageItem(id);
      else if (act === 'equip-best') this.engine.equipBestAll();
      else if (act === 'salvage-weaker') this.engine.salvageWeakerAll();
      else if (act === 'forge') this.engine.forgeEquipment();
      else if (act === 'set-auto-salvage') this.engine.setAutoSalvageRarity(Number(id));
      else if (act === 'set-bulk-mode') {
        this.bulkMode = id as BulkMode;
        this.lastPanelSig = '';
        this.renderSidePanel();
      } else if (act === 'upgrade-skill') this.engine.upgradeSkill(id as SkillId, this.bulkMode);
      else if (act === 'toggle-skill-equip') this.engine.toggleEquipSkill(id as ActiveSkillId);
      else if (act === 'enhance-slot') this.engine.enhanceSlot(id as keyof GameEngine['save']['slotEnhance'], this.bulkMode);
      else if (act === 'upgrade-root') this.engine.upgradeRoot(id as ElementRootId, this.bulkMode);
      else if (act === 'pet-upgrade') this.engine.upgradeOrUnlockPet(id as PetId, this.bulkMode);
      else if (act === 'pet-activate') this.engine.setActivePet(id as PetId);
      else if (act === 'brew-pill') this.engine.brewPill(id as PillId, this.bulkMode);
      else if (act === 'bag-prev') {
        this.bagPage = Math.max(0, this.bagPage - 1);
        this.lastPanelSig = '';
        this.renderSidePanel();
      } else if (act === 'bag-next') {
        this.bagPage += 1;
        this.lastPanelSig = '';
        this.renderSidePanel();
      }
    });

    this.skillBarEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-skill-cast]');
      if (!btn) return;
      this.engine.castSkillManual(btn.dataset.skillCast as ActiveSkillId);
    });
  }

  private scheduleBagFitCheck(): void {
    if (this.adjustRafId !== null) {
      window.cancelAnimationFrame(this.adjustRafId);
    }
    this.adjustRafId = window.requestAnimationFrame(() => {
      this.adjustRafId = null;
      if (this.activeTab !== 'bag' || window.innerWidth <= 960) return;
      const listEl = this.sideBodyEl.querySelector<HTMLElement>('.bag-list');
      if (!listEl) return;
      const availH = listEl.clientHeight;
      if (availH < 100) return;

      const cards = listEl.querySelectorAll<HTMLElement>('.item-card');
      const gap = 6;
      if (cards.length > 0) {
        if (listEl.scrollHeight > availH + 2 && this.bagPageSize > 2) {
          this.bagPageSize -= 1;
          this.lastPanelSig = '';
          this.renderSidePanel();
          this.scheduleBagFitCheck();
          return;
        }
        let totalCardH = 0;
        cards.forEach((c) => {
          totalCardH += c.offsetHeight;
        });
        const usedH = totalCardH + (cards.length - 1) * gap;
        const avgUnit = totalCardH / cards.length + gap;
        const maxFit = Math.max(2, Math.min(24, Math.floor((availH + gap) / Math.max(48, avgUnit))));
        const remainingH = availH - usedH;
        if (maxFit > this.bagPageSize && remainingH >= avgUnit - 2) {
          this.bagPageSize = maxFit;
          this.lastPanelSig = '';
          this.renderSidePanel();
          this.scheduleBagFitCheck();
        }
      } else {
        const est = Math.max(3, Math.min(24, Math.floor((availH + gap) / 60)));
        if (est !== this.bagPageSize) {
          this.bagPageSize = est;
        }
      }
    });
  }

  syncAll(force = false): void {
    const { save, runtime, stats } = this.engine;

    this.headerRealmEl.textContent = getRealmDisplay(save.playerLevel);
    this.headerPowerEl.textContent = formatNum(stats.combatPower);
    this.headerStonesEl.textContent = formatNum(save.stones);
    this.headerHerbsEl.textContent = formatNum(save.herbs);
    this.soundBtnEl.textContent = save.soundEnabled ? '音效开' : '已静音';
    this.soundBtnEl.classList.toggle('active', save.soundEnabled);

    const alive = getAliveEnemies(runtime.enemies);
    const primary = getPrimaryEnemy(runtime.enemies) ?? runtime.enemies[0];
    const hasBoss = alive.some((e) => e.isBoss);

    const theme = getSecretRealmTheme(save.floor);
    this.realmTitleEl.textContent = theme.name;
    this.floorTextEl.textContent = `第 ${save.floor} 层`;
    this.waveBadgeEl.textContent = hasBoss
      ? `妖王 · ${Math.ceil(runtime.bossTimer)}s`
      : `波次 ${save.wave}/4 · 1v${alive.length}`;
    this.waveBadgeEl.classList.toggle('is-boss', hasBoss);

    this.floorPrevBtn.disabled = save.floor <= 1;
    this.floorNextBtn.disabled = save.floor >= save.maxFloor;
    this.autoAdvBtn.classList.toggle('active', save.autoAdvance);
    this.autoAdvBtn.textContent = save.autoAdvance ? '自动冲层' : '稳健挂机';
    this.bossChallengeBtn.disabled = hasBoss || runtime.recoveringTimer > 0;

    const hpPct = Math.max(0, Math.min(100, (runtime.playerHp / stats.maxHp) * 100));
    const shieldPct = Math.max(0, Math.min(100, (runtime.playerShield / stats.maxHp) * 100));
    this.playerHpTextEl.textContent =
      runtime.playerShield > 0
        ? `${formatNum(runtime.playerHp)} / ${formatNum(stats.maxHp)} (+${formatNum(runtime.playerShield)})`
        : `${formatNum(runtime.playerHp)} / ${formatNum(stats.maxHp)}`;
    this.playerHpFillEl.style.width = `${hpPct}%`;
    this.playerShieldFillEl.style.width = `${shieldPct}%`;

    const qiReq = getQiRequired(save.playerLevel, save.tribulationStage);
    const atCap = isAtTribulationCap(save.playerLevel, save.tribulationStage);
    const canBreak = this.engine.canBreakthrough();
    const breakCfg = getBreakthroughConfig(save.playerLevel);
    const ratePct = Math.round(breakCfg.successRate * 100);
    const qiPct = Math.min(100, (save.qi / qiReq) * 100);
    this.qiTextEl.textContent = `${formatNum(save.qi)} / ${formatNum(qiReq)}`;
    this.qiFillEl.style.width = `${qiPct}%`;
    this.breakthroughBtn.disabled = !canBreak;
    this.breakthroughBtn.classList.toggle('ready', canBreak);
    if (canBreak || atCap) {
      const mainText = canBreak ? (breakCfg.isMajor ? '大劫突破' : '突破') : '蓄劫';
      const nextHtml = `<span class="break-main">${mainText}</span><span class="break-sub">概率${ratePct}%</span>`;
      if (this.breakthroughBtn.innerHTML !== nextHtml) {
        this.breakthroughBtn.innerHTML = nextHtml;
      }
    } else {
      const text = `Lv.${save.playerLevel}`;
      if (this.breakthroughBtn.textContent !== text) {
        this.breakthroughBtn.textContent = text;
      }
    }

    const autoUnlocked = save.playerLevel >= AUTO_BREAKTHROUGH_UNLOCK_LEVEL;
    this.autoBreakBtn.classList.toggle('hidden', !autoUnlocked);
    this.autoBreakBtn.classList.toggle('active', save.autoBreakthrough);
    this.autoBreakBtn.textContent = save.autoBreakthrough ? '自动:开' : '自动:关';

    if (primary) {
      const eHpPct = Math.max(0, Math.min(100, (primary.hp / primary.maxHp) * 100));
      this.enemyNameEl.textContent = primary.isBoss
        ? `【妖王】${primary.name}`
        : `${primary.name} Lv.${primary.level}`;
      this.enemyNameEl.classList.toggle('is-boss', primary.isBoss);
      this.enemySubEl.textContent =
        primary.freezeTimer > 0
          ? `冰封 · 余${alive.length}`
          : primary.debuffVulnTimer > 0
            ? `易伤+30% · 余${alive.length}`
            : `余 ${alive.length} 只`;
      this.enemyHpTextEl.textContent = `${formatNum(primary.hp)} / ${formatNum(primary.maxHp)}`;
      this.enemyHpFillEl.style.width = `${eHpPct}%`;
    }
    this.dpsTextEl.textContent = `秒伤 ${formatNum(runtime.dpsSample)}`;

    this.renderSkillBar();
    this.renderLogs(force);

    const sig = this.computePanelSignature();
    if (force || sig !== this.lastPanelSig) {
      this.lastPanelSig = sig;
      this.renderSidePanel();
      if (this.activeTab === 'bag') {
        this.scheduleBagFitCheck();
      }
    }

    const modalSig = this.computeModalSignature();
    if (force || modalSig !== this.lastModalSig) {
      this.lastModalSig = modalSig;
      this.renderModals();
    }
  }

  private renderSkillBar(): void {
    const { save, runtime } = this.engine;
    const slots: Array<ActiveSkillId | null> = [];
    for (let i = 0; i < MAX_EQUIPPED_SKILLS; i += 1) {
      slots.push(save.equippedSkills[i] ?? null);
    }

    this.skillBarEl.innerHTML = slots
      .map((id) => {
        if (!id) {
          return `
            <button class="skill-pill locked" type="button" disabled>
              <span class="skill-pill-name">空神通槽</span>
              <span class="skill-pill-meta">功法页装配</span>
            </button>
          `;
        }
        const def = SKILLS[id];
        const lv = save.skills[id] ?? 0;
        const cd = runtime.skillCooldowns[id] ?? 0;
        const effCd = def.cooldown * (1 - this.engine.stats.cdReduce);
        const pct = effCd > 0 ? Math.min(100, (cd / effCd) * 100) : 0;
        return `
          <button class="skill-pill ${cd <= 0 ? 'ready' : 'cooling'}"
                  type="button" data-skill-cast="${id}" ${cd > 0 ? 'disabled' : ''}>
            <span class="skill-cd-mask" style="height:${pct}%"></span>
            <span class="skill-pill-name">${def.name}</span>
            <span class="skill-pill-meta mono">${cd > 0 ? `${cd.toFixed(1)}s` : `Lv.${lv}`}</span>
          </button>
        `;
      })
      .join('');
  }

  private renderLogs(force: boolean): void {
    const logs = this.engine.runtime.logs.slice(0, 4);
    const sig = logs.map((l) => l.id).join(',');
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

  private computePanelSignature(): string {
    const { save } = this.engine;
    const fmt = save.numberFormat;
    if (this.activeTab === 'bag') {
      const canForge = save.stones >= getForgeCost(save.floor) ? 1 : 0;
      const canExpand =
        save.bagCapacity < MAX_BAG_CAPACITY && save.stones >= getBagExpandCost(save.bagCapacity)
          ? 1
          : 0;
      const eqSig = SLOT_ORDER.map((s) => `${save.equipped[s]?.id ?? '-'}:${save.slotEnhance[s]}`).join('|');
      const bagSig = save.bag.map((it) => `${it.id}:${it.locked ? 1 : 0}`).join(',');
      return `bag#${fmt}#${this.bagPage}#${this.bagPageSize}#${save.playerLevel}#${save.bagCapacity}#${canExpand}#${save.floor}#${save.autoSalvageRarity}#${canForge}#${eqSig}#${bagSig}`;
    }
    if (this.activeTab === 'skills') {
      const skSig = SKILL_ORDER.map((id) => {
        const lv = save.skills[id];
        const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
        const p = calcBulkUpgrade(lv, SKILLS[id].maxLevel, save.stones, effMode, (l) =>
          getSkillUpgradeCost(id, l)
        );
        return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
      }).join(',');
      const petSig = PET_ORDER.map((id) => {
        const lv = save.pets[id];
        const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
        const p = calcBulkUpgrade(lv, 999, save.stones, effMode, (l) => getPetUpgradeCost(id, l));
        return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
      }).join(',');
      return `skills#${fmt}#${this.bulkMode}#${save.playerLevel}#${save.equippedSkills.join(',')}#${save.activePet ?? '-'}#${skSig}#${petSig}`;
    }
    if (this.activeTab === 'cultivate') {
      const rootSig = ELEMENT_ROOT_ORDER.map((id) => {
        const lv = save.roots[id];
        const p = calcBulkUpgrade(lv, 9999, save.stones, this.bulkMode, getRootUpgradeCost);
        return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
      }).join(',');
      const pillSig = PILL_ORDER.map((id) => {
        const eaten = save.pills[id];
        const p = calcBulkPill(id, eaten, save.herbs, save.stones, this.bulkMode);
        return `${eaten}:${p.count}:${p.canAfford ? 1 : 0}`;
      }).join(',');
      return `cultivate#${fmt}#${this.bulkMode}#${rootSig}#${pillSig}`;
    }
    const enhSig = SLOT_ORDER.map((s) => {
      const lv = save.slotEnhance[s];
      const p = calcBulkUpgrade(lv, 9999, save.stones, this.bulkMode, getSlotEnhanceCost);
      return `${lv}:${p.count}:${p.canAfford ? 1 : 0}`;
    }).join(',');
    return `refine#${fmt}#${this.bulkMode}#${save.playerLevel}#${save.maxFloor}#${save.totalKills}#${this.engine.stats.combatPower}#${enhSig}`;
  }

  private renderSidePanel(): void {
    if (this.activeTab === 'bag') this.renderBagTab();
    else if (this.activeTab === 'skills') this.renderSkillsAndPetsTab();
    else if (this.activeTab === 'cultivate') this.renderRootsAndAlchemyTab();
    else this.renderRefineAndStatsTab();
  }

  private renderBagTab(): void {
    const { save, stats } = this.engine;
    const forgeCost = getForgeCost(save.floor);
    const expandCost = getBagExpandCost(save.bagCapacity);
    const canExpand = save.bagCapacity < MAX_BAG_CAPACITY && save.stones >= expandCost;
    const lockedCount = save.bag.filter((it) => it.locked).length;

    let upgradesCount = 0;
    for (const slot of SLOT_ORDER) {
      const hasBetter = save.bag.some(
        (it) => it.slot === slot && canEquipItem(save, it) && getEquipPowerDelta(save, it) > 0
      );
      if (hasBetter) upgradesCount += 1;
    }

    const equippedHtml = SLOT_ORDER.map((slot) => {
      const meta = SLOTS[slot];
      const item = save.equipped[slot];
      const enh = save.slotEnhance[slot] ?? 0;
      const r = item ? RARITIES[item.rarity] : null;
      const setTag = item?.setId
        ? `<span class="slot-set-dot" style="color:${GEAR_SETS[item.setId].color}">[${GEAR_SETS[item.setId].tag}]</span>`
        : '';
      return `
        <div class="equip-slot" style="${r ? `border-color:${r.border};background:${r.bgTint}` : ''}">
          <div class="slot-head">
            <span class="slot-tag">${meta.name}${enh > 0 ? ` +${enh}` : ''} ${setTag}</span>
            ${
              item
                ? `<button class="mini-link" type="button" data-act="unequip" data-id="${slot}">卸下</button>`
                : `<span class="slot-empty">空</span>`
            }
          </div>
          ${
            item && r
              ? `
            <div class="slot-item-name" style="color:${r.color}">${item.name}</div>
            <div class="slot-item-sub mono">Lv.${item.itemLevel} · ${formatModifier(item.baseMod)}</div>
          `
              : `<div class="slot-placeholder">—</div>`
          }
        </div>
      `;
    }).join('');

    const setsHtml =
      stats.activeSets.length === 0
        ? `<div class="bag-sets-empty">套装：暂无</div>`
        : stats.activeSets
            .map((s) => {
              const col = GEAR_SETS[s.id].color;
              return `
                <div class="bag-set-line">
                  <strong style="color:${col}">${s.name} ${s.count}/4</strong>
                  <span class="${s.tier2Active ? 'set-on' : 'set-off'}">${s.tier2Active ? '✓' : '○'}2件 ${s.bonus2Text}</span>
                  <span class="${s.tier4Active ? 'set-on' : 'set-off'}">${s.tier4Active ? '✓' : '○'}4件 ${s.bonus4Text}</span>
                </div>
              `;
            })
            .join('');

    const sortedBag = [...save.bag].sort((a, b) => {
      const ca = canEquipItem(save, a);
      const cb = canEquipItem(save, b);
      const da = getEquipPowerDelta(save, a);
      const db = getEquipPowerDelta(save, b);
      const rankA = ca && da > 0 ? 2 : da > 0 ? 1 : 0;
      const rankB = cb && db > 0 ? 2 : db > 0 ? 1 : 0;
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
        : pageItems.map((item) => this.renderItemCard(item)).join('');

    const salvageOptions: Array<{ val: number; label: string; color?: string }> = [
      { val: -1, label: '关' },
      { val: 0, label: '凡', color: RARITIES[0].color },
      { val: 1, label: '≤灵', color: RARITIES[1].color },
      { val: 2, label: '≤玄', color: RARITIES[2].color },
      { val: 3, label: '≤地', color: RARITIES[3].color },
      { val: 4, label: '≤天', color: RARITIES[4].color },
    ];

    const salvageBarHtml = salvageOptions
      .map((o) => {
        const active = save.autoSalvageRarity === o.val;
        const style =
          active && o.color ? `border-color:${o.color};color:${o.color};background:${o.color}22` : '';
        return `<button class="salvage-pill ${active ? 'active' : ''}" type="button" data-act="set-auto-salvage" data-id="${o.val}" style="${style}">${o.label}</button>`;
      })
      .join('');

    this.sideBodyEl.innerHTML = `
      <div class="equip-grid">${equippedHtml}</div>
      <div class="bag-sets-box">${setsHtml}</div>

      <div class="bag-toolbar">
        <button class="act-btn primary" type="button" data-act="equip-best" ${upgradesCount === 0 ? 'disabled' : ''}>
          一键换装${upgradesCount > 0 ? `(${upgradesCount})` : ''}
        </button>
        <button class="act-btn" type="button" data-act="salvage-weaker">炼化低战</button>
        ${
          lockedCount > 0
            ? `<button class="act-btn" type="button" data-act="unlock-all">全解锁(${lockedCount})</button>`
            : ''
        }
        <button class="act-btn gold" type="button" data-act="forge" ${save.stones < forgeCost ? 'disabled' : ''}>
          炼宝·${formatNum(forgeCost)}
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
        <div class="salvage-group" role="group">
          <span class="salvage-label">自动炼</span>
          <div class="salvage-pills">${salvageBarHtml}</div>
        </div>
      </div>

      <div class="bag-list">${bagHtml}</div>

      <div class="bag-pager">
        <button class="pager-btn" type="button" data-act="bag-prev" ${this.bagPage <= 0 ? 'disabled' : ''}>◀</button>
        <span class="pager-info mono">${this.bagPage + 1} / ${totalPages}</span>
        <button class="pager-btn" type="button" data-act="bag-next" ${this.bagPage >= totalPages - 1 ? 'disabled' : ''}>▶</button>
      </div>
    `;
  }

  private renderItemCard(item: EquipmentItem): string {
    const r = RARITIES[item.rarity];
    const slotMeta = SLOTS[item.slot];
    const equippable = canEquipItem(this.engine.save, item);
    const delta = getEquipPowerDelta(this.engine.save, item);
    const salvageVal = getSalvageValue(item);
    const deltaHtml =
      delta > 0
        ? `<span class="delta up mono">▲+${formatNum(delta)}</span>`
        : delta < 0
          ? `<span class="delta down mono">▼${formatNum(delta)}</span>`
          : `<span class="delta flat mono">=0</span>`;

    const setBadge = item.setId
      ? `<span class="set-mini" style="color:${GEAR_SETS[item.setId].color};border-color:${GEAR_SETS[item.setId].color}55">${GEAR_SETS[item.setId].tag}</span>`
      : '';

    return `
      <article class="item-card ${!equippable ? 'level-locked' : ''}" style="border-left-color:${r.color};background:${r.bgTint}">
        <div class="item-top">
          <div class="item-title-wrap">
            <span class="rarity-pill" style="color:${r.color};border-color:${r.border}">${r.name}</span>
            ${setBadge}
            <strong class="item-name" style="color:${r.color}">${item.name}</strong>
            <span class="item-meta mono">${slotMeta.name}·Lv.${item.itemLevel}</span>
            ${!equippable ? `<span class="req-lv-tag mono">需Lv.${item.itemLevel}</span>` : ''}
            ${deltaHtml}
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
          <span class="mod-base">${formatModifier(item.baseMod)}</span>
          ${item.affixes.map((a) => `<span class="mod-affix">${formatModifier(a)}</span>`).join('')}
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

  private renderSkillsAndPetsTab(): void {
    const { save } = this.engine;
    const eqCount = save.equippedSkills.length;

    const skillsHtml = SKILL_ORDER.map((id) => {
      const def = SKILLS[id];
      const lv = save.skills[id] ?? 0;
      const unlocked = save.playerLevel >= def.unlockLevel;
      const maxed = lv >= def.maxLevel;
      const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
      const plan = calcBulkUpgrade(lv, def.maxLevel, save.stones, effMode, (l) =>
        getSkillUpgradeCost(id, l)
      );
      const canPay = unlocked && !maxed && plan.canAfford;
      const isEquipped = def.kind === 'active' && save.equippedSkills.includes(id as ActiveSkillId);
      const canToggleEquip =
        def.kind === 'active' &&
        lv > 0 &&
        (isEquipped ? eqCount > 1 : eqCount < MAX_EQUIPPED_SKILLS);
      const upgLabel = maxed
        ? '满级'
        : !unlocked
          ? `需Lv.${def.unlockLevel}`
          : lv === 0
            ? `领悟·${formatNum(plan.cost)}`
            : `升${plan.count > 1 ? plan.count : ''}·${formatNum(plan.cost)}`;

      return `
        <article class="skill-card ${!unlocked ? 'locked' : ''} ${isEquipped ? 'equipped' : ''}">
          <div class="skill-card-head">
            <div class="skill-head-left">
              <strong class="serif">${def.name}</strong>
              <span class="skill-tag">${def.tag}</span>
              <span class="skill-lv mono">${lv > 0 ? `Lv.${lv}` : ''}</span>
            </div>
            <div class="skill-head-btns">
              ${
                def.kind === 'active' && lv > 0
                  ? `<button class="mini-btn ${isEquipped ? 'equip' : ''}" type="button" data-act="toggle-skill-equip" data-id="${id}" ${!canToggleEquip ? 'disabled' : ''}>${isEquipped ? '已装' : '装配'}</button>`
                  : ''
              }
              <button class="mini-act-btn ${canPay ? 'gold' : ''}" type="button" data-act="upgrade-skill" data-id="${id}" ${
                !canPay ? 'disabled' : ''
              }>${upgLabel}</button>
            </div>
          </div>
          <p class="skill-desc">${def.description(Math.max(1, lv))}</p>
        </article>
      `;
    }).join('');

    const petsHtml = PET_ORDER.map((id) => {
      const meta = PETS[id];
      const lv = save.pets[id] ?? 0;
      const active = save.activePet === id;
      const effMode: BulkMode = lv === 0 ? '1' : this.bulkMode;
      const plan = calcBulkUpgrade(lv, 999, save.stones, effMode, (l) => getPetUpgradeCost(id, l));
      const petLabel =
        plan.count <= 0
          ? '满阶'
          : lv === 0
            ? `唤灵·${formatNum(plan.cost)}`
            : `升${plan.count > 1 ? plan.count : '阶'}·${formatNum(plan.cost)}`;
      return `
        <article class="pet-card ${active ? 'active' : ''}" style="border-color:${active ? meta.color : 'var(--border-subtle)'}">
          <div class="pet-head">
            <div>
              <strong style="color:${meta.color}">${meta.name}</strong>
              <span class="pet-lv mono">${lv > 0 ? `${lv}阶` : ''}</span>
            </div>
            ${
              lv > 0
                ? `<button class="mini-btn ${active ? 'equip' : ''}" type="button" data-act="pet-activate" data-id="${id}" ${active ? 'disabled' : ''}>${active ? '出战' : '上阵'}</button>`
                : `<span class="pet-tag">${meta.tag}</span>`
            }
          </div>
          <div class="pet-desc">${meta.passiveText(Math.max(1, lv))}</div>
          <div class="pet-foot">
            <span class="pet-skill">${meta.skillLabel}·${meta.aoeTargets}体</span>
            <button class="mini-act-btn ${plan.canAfford ? 'gold' : ''}" type="button" data-act="pet-upgrade" data-id="${id}" ${
              !plan.canAfford ? 'disabled' : ''
            }>${petLabel}</button>
          </div>
        </article>
      `;
    }).join('');

    this.sideBodyEl.innerHTML = `
      <div class="panel-section-head">
        <div class="panel-head-left">
          <span class="panel-section-title">功法神通</span>
          <span class="mono accent-jade">出战 ${eqCount}/${MAX_EQUIPPED_SKILLS}</span>
        </div>
        ${this.renderBulkBarHtml()}
      </div>
      <div class="skill-grid">${skillsHtml}</div>
      <div class="panel-section-title">本命灵兽</div>
      <div class="pet-grid">${petsHtml}</div>
    `;
  }

  private renderRootsAndAlchemyTab(): void {
    const { save } = this.engine;
    const totalRoot = ELEMENT_ROOT_ORDER.reduce((acc, id) => acc + (save.roots[id] ?? 0), 0);
    const resTier = Math.floor(totalRoot / 10);
    const nextNeed = 10 - (totalRoot % 10);

    const rootsHtml = ELEMENT_ROOT_ORDER.map((id) => {
      const meta = ELEMENT_ROOTS[id];
      const lv = save.roots[id] ?? 0;
      const plan = calcBulkUpgrade(lv, 9999, save.stones, this.bulkMode, getRootUpgradeCost);
      const label = plan.count > 1 ? `温养${plan.count}·${formatNum(plan.cost)}` : `温养·${formatNum(plan.cost)}`;
      return `
        <div class="root-row">
          <span class="root-glyph serif" style="color:${meta.color};border-color:${meta.color}66;background:${meta.color}18">${meta.glyph}</span>
          <div class="root-info">
            <div class="root-title-line">
              <strong style="color:${meta.color}">${meta.name}</strong>
              <span class="mono root-lv">${lv}重</span>
            </div>
            <div class="root-desc">${meta.summary(lv)}</div>
          </div>
          <button class="mini-act-btn ${plan.canAfford ? 'gold' : ''}" type="button" data-act="upgrade-root" data-id="${id}" ${
            !plan.canAfford ? 'disabled' : ''
          }>${label}</button>
        </div>
      `;
    }).join('');

    const pillsHtml = PILL_ORDER.map((id) => {
      const meta = PILLS[id];
      const eaten = save.pills[id] ?? 0;
      const maxed = eaten >= meta.maxCount;
      const plan = calcBulkPill(id, eaten, save.herbs, save.stones, this.bulkMode);
      const btnText = maxed ? '圆满' : plan.count > 1 ? `炼服${plan.count}` : '炼服';
      return `
        <article class="pill-card">
          <div class="pill-head">
            <strong style="color:${meta.color}">${meta.name}</strong>
            <span class="mono pill-count">${eaten}/${meta.maxCount}</span>
          </div>
          <div class="pill-desc">${meta.effectText(Math.max(1, eaten))}</div>
          <div class="pill-foot">
            <span class="mono pill-cost">${maxed ? '已满' : `${formatNum(plan.herbs)}灵草 · ${formatNum(plan.stones)}灵石`}</span>
            <button class="mini-act-btn ${plan.canAfford ? 'primary' : ''}" type="button" data-act="brew-pill" data-id="${id}" ${
              !plan.canAfford ? 'disabled' : ''
            }>${btnText}</button>
          </div>
        </article>
      `;
    }).join('');

    this.sideBodyEl.innerHTML = `
      <div class="panel-section-head">
        <div class="panel-head-left">
          <span class="panel-section-title">五行灵根</span>
          <span class="resonance-badge mono">共鸣+${resTier * 6}% · 差${nextNeed}重</span>
        </div>
        ${this.renderBulkBarHtml()}
      </div>
      <div class="root-list">${rootsHtml}</div>

      <div class="panel-section-head">
        <span class="panel-section-title">洞府炼丹</span>
        <span class="mono accent-herb">灵草 ${formatNum(save.herbs)}</span>
      </div>
      <div class="pill-grid">${pillsHtml}</div>
    `;
  }

  private renderRefineAndStatsTab(): void {
    const { save, stats } = this.engine;
    const enhanceRows = SLOT_ORDER.map((slot) => {
      const meta = SLOTS[slot];
      const lv = save.slotEnhance[slot] ?? 0;
      const plan = calcBulkUpgrade(lv, 9999, save.stones, this.bulkMode, getSlotEnhanceCost);
      const label = plan.count > 1 ? `淬${plan.count}·${formatNum(plan.cost)}` : `淬炼·${formatNum(plan.cost)}`;
      return `
        <div class="refine-row">
          <div class="refine-info">
            <strong>${meta.name} <span class="mono accent-gold">+${lv}</span></strong>
            <span class="refine-sub">主属性 +${lv * 10}%</span>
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
      ['会心率', formatPct(stats.critChance)],
      ['会心伤害', `${Math.round(stats.critMult * 100)}%`],
      ['破甲穿透', formatPct(stats.penetration)],
      ['飞剑连击', formatPct(stats.comboChance)],
      ['身法闪避', formatPct(stats.dodgeChance)],
      ['御伤减免', formatPct(stats.dmgReduce)],
      ['气血吸取', formatPct(stats.lifesteal)],
      ['冷却缩减', formatPct(stats.cdReduce)],
      ['神通威力', `${Math.round(stats.skillPowerMult * 100)}%`],
      ['灵兽威力', `${Math.round(stats.petPowerMult * 100)}%`],
      ['悟性修为', `${Math.round(stats.qiGainMult * 100)}%`],
      ['灵石财运', `${Math.round(stats.stoneGainMult * 100)}%`],
      ['气运掉宝', `+${Math.round(stats.dropLuck * 100)}%`],
      ['斩妖/最高层', `${formatNum(save.totalKills)} · ${save.maxFloor}层`],
    ];

    this.sideBodyEl.innerHTML = `
      <div class="panel-section-head">
        <span class="panel-section-title">槽位淬炼</span>
        ${this.renderBulkBarHtml()}
      </div>
      <div class="refine-list">${enhanceRows}</div>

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

  private computeModalSignature(): string {
    const report = this.engine.runtime.pendingOfflineReport;
    const fmt = this.engine.save.numberFormat;
    if (report) {
      return `offline#${report.id}#${report.rawElapsedSec}#${report.kills}#${report.itemsKept.length}#${report.levelAfter}#${fmt}`;
    }
    if (this.saveModalOpen) {
      return `save#${fmt}#${this.saveToast}`;
    }
    return 'none';
  }

  private renderModals(): void {
    this.lastModalSig = this.computeModalSignature();
    const report = this.engine.runtime.pendingOfflineReport;
    if (report) {
      const realmName = getSecretRealmTheme(report.floor).name;
      const leveledUp = report.levelAfter > report.levelBefore;
      const atCap =
        !leveledUp &&
        isAtTribulationCap(this.engine.save.playerLevel, this.engine.save.tribulationStage);
      const totalStones = report.stonesGained + report.salvageStones;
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
              <span class="offline-time-pill mono">离线 ${formatDuration(report.rawElapsedSec)}${report.capped ? ' · 上限24时' : ''}</span>
            </div>
            <div class="offline-meta">
              <span class="offline-floor mono">第 ${report.floor} 层 · ${realmName}</span>
              ${
                leveledUp
                  ? `<span class="offline-lv-up">${getRealmDisplay(report.levelBefore)} → ${getRealmDisplay(report.levelAfter)}</span>`
                  : atCap
                    ? `<span class="offline-cap-hint">${getRealmDisplay(report.levelAfter)} · 待突破</span>`
                    : `<span class="offline-realm-cur">${getRealmDisplay(report.levelAfter)}</span>`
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
                ${report.salvageStones > 0 ? `<em class="off-sub mono">含炼化 +${formatNum(report.salvageStones)}</em>` : ''}
              </div>
              <div class="off-cell">
                <span>灵草</span>
                <strong class="mono">+${formatNum(report.herbsGained)}</strong>
              </div>
            </div>
            <div class="offline-loot-box">
              <div class="offline-loot-head">
                <span>法宝收获</span>
                <span class="mono">${report.itemsKept.length} 件入囊${report.itemsSalvaged > 0 ? ` · ${report.itemsSalvaged} 件炼化` : ''}</span>
              </div>
              <div class="offline-loot-chips">${lootChipsHtml}</div>
            </div>
            <div class="modal-actions">
              <button class="act-btn primary offline-claim-btn" type="button" data-modal-act="close-offline">收入囊中</button>
            </div>
          </div>
        </div>
      `;
      this.modalHostEl.querySelector('[data-modal-act="close-offline"]')?.addEventListener('click', () => {
        this.engine.dismissOfflineReport();
        this.renderModals();
      });
      return;
    }

    if (this.saveModalOpen) {
      const code = this.engine.exportSave();
      const fmt = this.engine.save.numberFormat;
      const fmtOpts: Array<{ id: NumberFormatMode; label: string }> = [
        { id: 'zh', label: '中文单位' },
        { id: 'en', label: '英文单位' },
        { id: 'sci', label: '科学计数' },
      ];
      this.modalHostEl.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-card">
            <div class="modal-head-row">
              <h2 class="serif">设置</h2>
              <span class="version-tag mono">V0.2</span>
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

            <div class="setting-divider"></div>

            <div class="setting-label" style="margin-bottom:6px">存档</div>
            <textarea class="save-textarea mono" id="save-code-box" rows="4">${code}</textarea>
            ${this.saveToast ? `<div class="save-toast">${this.saveToast}</div>` : ''}
            <div class="modal-actions">
              <button class="act-btn primary" type="button" data-modal-act="copy-save">复制</button>
              <button class="act-btn" type="button" data-modal-act="import-save">导入</button>
              <button class="act-btn danger-btn" type="button" data-modal-act="reset-save">重开</button>
              <button class="act-btn" type="button" data-modal-act="close-save">关闭</button>
            </div>
          </div>
        </div>
      `;
      this.modalHostEl.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.engine.setNumberFormat(btn.dataset.fmt as NumberFormatMode);
          this.lastPanelSig = '';
          this.syncAll(true);
          this.renderModals();
        });
      });
      const box = this.modalHostEl.querySelector<HTMLTextAreaElement>('#save-code-box');
      this.modalHostEl.querySelector('[data-modal-act="copy-save"]')?.addEventListener('click', () => {
        if (box) {
          navigator.clipboard?.writeText(box.value).catch(() => {});
          this.saveToast = '已复制';
          this.renderModals();
        }
      });
      this.modalHostEl.querySelector('[data-modal-act="import-save"]')?.addEventListener('click', () => {
        if (!box) return;
        const ok = this.engine.importSave(box.value);
        this.saveToast = ok ? '导入成功' : '格式无效';
        this.renderModals();
      });
      this.modalHostEl.querySelector('[data-modal-act="reset-save"]')?.addEventListener('click', () => {
        if (window.confirm('确认清空当前存档重开？')) {
          this.engine.resetSave();
          this.saveModalOpen = false;
          this.renderModals();
        }
      });
      this.modalHostEl.querySelector('[data-modal-act="close-save"]')?.addEventListener('click', () => {
        this.saveModalOpen = false;
        this.renderModals();
      });
      return;
    }

    this.modalHostEl.innerHTML = '';
  }

  destroy(): void {
    this.sideResizeObserver?.disconnect();
    if (this.adjustRafId !== null) window.cancelAnimationFrame(this.adjustRafId);
    this.battleCanvas?.destroy();
  }
}
