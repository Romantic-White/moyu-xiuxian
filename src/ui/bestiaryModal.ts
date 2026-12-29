import {
  computeBestiarySummary,
  getBestiaryStar,
  getNextStarKills,
  getRealmLoreTag,
  getTowerSovereignLore,
  REALM_BESTIARY_GROUPS,
  UNIQUE_BESTIARY_ENTRIES,
  type BestiaryEntry,
  type RealmBestiaryGroup,
} from '../game/bestiary';
import {
  HUNT_TRIALS,
  MONSTER_RARITIES,
  MONSTER_RARITY_ORDER,
  SWORD_TRIALS,
  TOWER_STAGES,
} from '../game/data';
import type { GameEngine } from '../game/engine';
import type { ChallengeMode, MonsterRarity } from '../game/types';
import { formatNum } from './format';

type BestiaryStatusFilter = 'all' | 'uncollected' | 'not_max_star';

const ENTRY_START_FLOOR = new Map<string, number>();
for (const group of REALM_BESTIARY_GROUPS) {
  if (!group.isTowerGroup) {
    const startFloor = group.realmOrderIndex * 10 + 1;
    for (const entry of group.entries) {
      if (!ENTRY_START_FLOOR.has(entry.id)) {
        ENTRY_START_FLOOR.set(entry.id, startFloor);
      }
    }
  }
}

function resolveExclusiveTrialTarget(
  entry: BestiaryEntry,
  save: GameEngine['save']
): { mode: ChallengeMode; stage: number; unlocked: boolean; lockLabel: string } | null {
  if (!entry.isTowerExclusive || !entry.towerStage) return null;
  const stage = entry.towerStage;
  switch (entry.exclusiveSource) {
    case 'tower': {
      const unlocked = stage <= (save.towerCleared ?? 0) + 1;
      return { mode: 'tower', stage, unlocked, lockLabel: `需通镇妖${stage - 1}重` };
    }
    case 'sword': {
      const unlocked = stage <= (save.swordCleared ?? 0) + 1;
      return { mode: 'sword', stage, unlocked, lockLabel: `需通剑碑${stage - 1}碑` };
    }
    case 'hunt': {
      const unlocked = stage <= (save.huntCleared ?? 0) + 1;
      return { mode: 'hunt', stage, unlocked, lockLabel: `需通猎场${stage - 1}阶` };
    }
    case 'endless': {
      const swordStage = SWORD_TRIALS.length + stage;
      if (swordStage <= (save.swordCleared ?? 0) + 1) {
        return { mode: 'sword', stage: swordStage, unlocked: true, lockLabel: '' };
      }
      const huntStage = HUNT_TRIALS.length + stage;
      if (huntStage <= (save.huntCleared ?? 0) + 1) {
        return { mode: 'hunt', stage: huntStage, unlocked: true, lockLabel: '' };
      }
      const towerStage = TOWER_STAGES.length + stage;
      if (towerStage <= (save.towerCleared ?? 0) + 1) {
        return { mode: 'tower', stage: towerStage, unlocked: true, lockLabel: '' };
      }
      return { mode: 'sword', stage: swordStage, unlocked: false, lockLabel: '需开启无尽历练' };
    }
    default:
      return null;
  }
}

function getLockedHint(entry: BestiaryEntry): string {
  if (!entry.isTowerExclusive) {
    return `${entry.realmName} · 击杀 1 只解锁`;
  }
  switch (entry.exclusiveSource) {
    case 'sword':
      return `古剑试炼第 ${entry.towerStage} 碑收录`;
    case 'hunt':
      return `洪荒猎场第 ${entry.towerStage} 阶收录`;
    case 'endless':
      return '无尽历练专属现身';
    case 'tower':
    default:
      return `镇妖塔第 ${entry.towerStage} 重专属收录`;
  }
}

function getGroupMasteryLabels(group: RealmBestiaryGroup): { labelA: string; labelB: string } {
  if (!group.isTowerGroup) {
    return {
      labelA: '秘境全收（攻击+8% · 掉宝+5%）',
      labelB: '全员3星（攻击+10% · 掉宝+6%）',
    };
  }
  const titleMap: Record<string, { a: string; b: string }> = {
    tower_exclusive: { a: '12至尊全收', b: '至尊全3星' },
    sword_exclusive: { a: '六碑全收', b: '六碑全3星' },
    hunt_exclusive: { a: '双王全收', b: '双王全3星' },
    endless_exclusive: { a: '六尊全收', b: '六尊全3星' },
  };
  const labels = titleMap[group.groupKey] ?? { a: '全组收齐', b: '全组3星' };
  return {
    labelA: `${labels.a}（攻击+20% · 掉宝+12%）`,
    labelB: `${labels.b}（攻击+25% · 掉宝+15%）`,
  };
}

export class BestiaryModal {
  private selectedGroupIdx = 0;
  private rarityFilter: MonsterRarity | 'all' = 'all';
  private statusFilter: BestiaryStatusFilter = 'all';
  private searchQuery = '';
  private isComposing = false;
  private host: HTMLElement | null = null;
  private engine: GameEngine | null = null;
  private onClose: (() => void) | null = null;

  render(host: HTMLElement, engine: GameEngine, onClose: () => void): void {
    this.host = host;
    this.engine = engine;
    this.onClose = onClose;

    const existingShell = host.querySelector<HTMLElement>('[data-bestiary-shell]');
    const wasMounted = existingShell !== null;
    if (!wasMounted) {
      this.mountShell(host);
    }

    const searchInput = host.querySelector<HTMLInputElement>('[data-b-search]');
    if (
      searchInput &&
      !this.isComposing &&
      document.activeElement !== searchInput &&
      searchInput.value !== this.searchQuery
    ) {
      searchInput.value = this.searchQuery;
    }

    this.updateDynamicContent(!wasMounted, false);
  }

  private mountShell(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop" data-bestiary-shell>
        <div class="modal-card bestiary-modal">
          <div class="modal-head-row">
            <div class="bestiary-title-wrap">
              <h2 class="serif">万妖图鉴</h2>
              <span class="version-tag mono" data-b-count></span>
              <span class="bestiary-mult-pill mono" data-b-mult></span>
            </div>
            <button class="act-btn" type="button" data-bestiary-close>关闭</button>
          </div>

          <div class="bestiary-milestone-strip" data-b-milestones></div>

          <div class="bestiary-filter-row">
            <div class="b-filter-groups">
              <div class="b-filter-pills" data-b-pills></div>
              <div class="b-status-pills" data-b-status-pills></div>
            </div>
            <input class="b-search-input" type="text" placeholder="搜索妖兽名或秘境..." value="${this.searchQuery.replace(/"/g, '&quot;')}" data-b-search />
          </div>

          <div class="bestiary-realm-tabs" data-b-tabs></div>

          <div class="bestiary-realm-bar" data-b-bar></div>
          <p class="bestiary-lore-line hidden" data-b-lore></p>

          <div class="bestiary-grid" data-b-grid></div>
        </div>
      </div>
    `;

    const backdrop = host.querySelector<HTMLElement>('[data-bestiary-shell]');
    backdrop?.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        this.engine?.sound.playUiClick();
        this.onClose?.();
      }
    });

    host.querySelector('[data-bestiary-close]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.onClose?.();
    });

    const searchInput = host.querySelector<HTMLInputElement>('[data-b-search]');
    searchInput?.addEventListener('compositionstart', () => {
      this.isComposing = true;
    });
    searchInput?.addEventListener('compositionend', () => {
      this.isComposing = false;
      this.searchQuery = searchInput.value;
      this.updateDynamicContent(false, true);
    });
    searchInput?.addEventListener('input', () => {
      if (this.isComposing) return;
      this.searchQuery = searchInput.value;
      this.updateDynamicContent(false, true);
    });

    host.querySelector('[data-b-pills]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-rarity]');
      if (!btn) return;
      const nextRarity = (btn.dataset.bRarity as MonsterRarity | 'all') || 'all';
      if (nextRarity === this.rarityFilter) return;
      this.engine?.sound.playUiClick();
      this.rarityFilter = nextRarity;
      this.updateDynamicContent(false, true);
    });

    host.querySelector('[data-b-status-pills]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-status]');
      if (!btn) return;
      const nextStatus = (btn.dataset.bStatus as BestiaryStatusFilter) || 'all';
      if (nextStatus === this.statusFilter) return;
      this.engine?.sound.playUiClick();
      this.statusFilter = nextStatus;
      this.updateDynamicContent(false, true);
    });

    host.querySelector('[data-b-tabs]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-realm]');
      if (!btn) return;
      const nextIdx = Number(btn.dataset.bRealm) || 0;
      const wasFiltering =
        this.searchQuery.trim().length > 0 ||
        this.rarityFilter !== 'all' ||
        this.statusFilter !== 'all';
      if (nextIdx === this.selectedGroupIdx && !wasFiltering) return;
      this.engine?.sound.playUiTab();
      this.selectedGroupIdx = nextIdx;
      this.rarityFilter = 'all';
      this.statusFilter = 'all';
      this.searchQuery = '';
      if (searchInput) searchInput.value = '';
      this.updateDynamicContent(true, true);
    });

    host.querySelector('[data-b-bar]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-clear-filter]');
      if (!btn) return;
      this.engine?.sound.playUiClick();
      this.rarityFilter = 'all';
      this.statusFilter = 'all';
      this.searchQuery = '';
      if (searchInput) searchInput.value = '';
      this.updateDynamicContent(true, true);
    });

    host.querySelector('[data-b-grid]')?.addEventListener('click', (ev) => {
      if (!this.engine) return;
      const floorBtn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-jump-floor]');
      if (floorBtn && !floorBtn.disabled) {
        const targetFloor = Number(floorBtn.dataset.bJumpFloor);
        if (Number.isFinite(targetFloor) && targetFloor >= 1 && this.engine.save.maxFloor >= targetFloor) {
          this.engine.sound.playUiClick();
          this.engine.jumpToFloor(targetFloor);
          this.onClose?.();
        }
        return;
      }
      const trialBtn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-jump-trial]');
      if (trialBtn && !trialBtn.disabled) {
        const [mode, stageStr] = (trialBtn.dataset.bJumpTrial ?? '').split(':');
        const stage = Number(stageStr);
        if (
          (mode === 'tower' || mode === 'herb' || mode === 'sword' || mode === 'hunt') &&
          Number.isFinite(stage) &&
          stage >= 1
        ) {
          if (this.engine.challengeTrial(mode, stage)) {
            this.engine.sound.playUiClick();
            this.onClose?.();
          }
        }
      }
    });
  }

  private updateDynamicContent(scrollActiveTab: boolean, resetGridScroll = false): void {
    const host = this.host;
    const engine = this.engine;
    if (!host || !engine) return;

    const modalEl = host.querySelector<HTMLElement>('.bestiary-modal');
    const prevModalScroll = !resetGridScroll && modalEl ? modalEl.scrollTop : 0;
    const gridEl = host.querySelector<HTMLElement>('[data-b-grid]');
    const prevGridScroll = !resetGridScroll && gridEl ? gridEl.scrollTop : 0;

    const save = engine.save;
    const summary = computeBestiarySummary(save);
    const base = import.meta.env.BASE_URL || './';
    const record = save.bestiary ?? {};
    const activeGroup = REALM_BESTIARY_GROUPS[this.selectedGroupIdx] ?? REALM_BESTIARY_GROUPS[0];
    const query = this.searchQuery.trim().toLowerCase();
    const isFiltering =
      query.length > 0 || this.rarityFilter !== 'all' || this.statusFilter !== 'all';

    const countEl = host.querySelector<HTMLElement>('[data-b-count]');
    if (countEl) {
      countEl.textContent = `${summary.unlockedCount}/${summary.totalUnique} 种 · 历练 ${summary.towerUnlockedCount}/${summary.towerTotal} · ${summary.totalStars}★`;
    }
    const multEl = host.querySelector<HTMLElement>('[data-b-mult]');
    if (multEl) {
      multEl.textContent = `攻击 ×${summary.dmgMult.toFixed(2)} · 气血 ×${summary.hpMult.toFixed(2)} · 收益 ×${summary.resMult.toFixed(2)}`;
    }

    const milestonesEl = host.querySelector<HTMLElement>('[data-b-milestones]');
    if (milestonesEl) {
      let nextMarked = false;
      const pillsHtml = summary.milestones
        .map((m) => {
          const done = summary.unlockedCount >= m.target;
          const isNext = !done && !nextMarked;
          if (isNext) nextMarked = true;
          const stateCls = done ? 'done' : isNext ? 'next' : '';
          const tip = `${m.name}（${m.target}种）：独立攻血+${Math.round(m.dmgBonus * 100)}% · 收益+${Math.round(m.resBonus * 100)}%`;
          return `<span class="bm-pill mono ${stateCls}" title="${tip}">${done ? '✓' : '○'} ${m.target}种</span>`;
        })
        .join('');
      const bonusSummary =
        summary.unlockedMilestones.length > 0
          ? `攻血 ×${summary.milestoneDmgMult.toFixed(2)} · 收益 ×${summary.milestoneResMult.toFixed(2)}`
          : '未达成';
      milestonesEl.innerHTML = `
        <div class="bm-pills-row">
          <strong class="bm-title">里程碑</strong>
          ${pillsHtml}
        </div>
        <span class="bm-summary mono ${summary.unlockedMilestones.length > 0 ? 'active' : ''}">加成(${summary.unlockedMilestones.length}/${summary.milestones.length})：${bonusSummary}</span>
      `;
    }

    const realmTabsHtml = REALM_BESTIARY_GROUPS.map((g, idx) => {
      const unlocked = g.entries.filter((e) => (record[e.id] ?? 0) >= 1).length;
      const done = unlocked === g.entries.length;
      return `
        <button class="bestiary-realm-tab ${!isFiltering && idx === this.selectedGroupIdx ? 'active' : ''} ${done ? 'completed' : ''} ${g.isTowerGroup ? 'tower-tab' : ''}"
                type="button" data-b-realm="${idx}">
          <span>${g.realmName}</span>
          <small class="mono">${unlocked}/${g.entries.length}</small>
        </button>
      `;
    }).join('');

    const filterPillsHtml = [
      `<button class="b-filter-pill ${this.rarityFilter === 'all' ? 'active' : ''}" type="button" data-b-rarity="all">全部(${UNIQUE_BESTIARY_ENTRIES.length})</button>`,
      ...MONSTER_RARITY_ORDER.map((rId) => {
        const meta = MONSTER_RARITIES[rId];
        const active = this.rarityFilter === rId;
        const style = active
          ? `border-color:${meta.color};color:${meta.color};background:${meta.bgTint}`
          : '';
        return `<button class="b-filter-pill ${active ? 'active' : ''}" type="button" data-b-rarity="${rId}" style="${style}">${meta.name}</button>`;
      }),
    ].join('');

    let uncollectedTotal = 0;
    let notMaxStarTotal = 0;
    for (const entry of UNIQUE_BESTIARY_ENTRIES) {
      const stars = getBestiaryStar(record[entry.id] ?? 0, entry.isTowerExclusive);
      if (stars === 0) uncollectedTotal += 1;
      if (stars < 5) notMaxStarTotal += 1;
    }

    const statusPillsHtml = [
      { id: 'all' as const, label: '全部状态' },
      { id: 'uncollected' as const, label: `未收录(${uncollectedTotal})` },
      { id: 'not_max_star' as const, label: `未满星(${notMaxStarTotal})` },
    ]
      .map(
        (s) =>
          `<button class="b-status-pill ${this.statusFilter === s.id ? 'active' : ''}" type="button" data-b-status="${s.id}">${s.label}</button>`
      )
      .join('');

    let visibleEntries: BestiaryEntry[];
    if (isFiltering) {
      visibleEntries = UNIQUE_BESTIARY_ENTRIES.filter((entry) => {
        if (this.rarityFilter !== 'all' && entry.monsterRarity !== this.rarityFilter) return false;
        const stars = getBestiaryStar(record[entry.id] ?? 0, entry.isTowerExclusive);
        if (this.statusFilter === 'uncollected' && stars > 0) return false;
        if (this.statusFilter === 'not_max_star' && stars >= 5) return false;
        if (query) {
          const hay = `${entry.name} ${entry.realmName} ${entry.title ?? ''}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });
    } else {
      visibleEntries = activeGroup.entries;
    }

    const realmUnlockedAll = activeGroup.entries.every((e) => (record[e.id] ?? 0) >= 1);
    const realmMasteredAll = activeGroup.entries.every(
      (e) => getBestiaryStar(record[e.id] ?? 0, e.isTowerExclusive) >= 3
    );

    const cardsHtml =
      visibleEntries.length === 0
        ? `<div class="bestiary-empty">暂无匹配的妖兽记录</div>`
        : visibleEntries
            .map((entry) => {
              const kills = record[entry.id] ?? 0;
              const stars = getBestiaryStar(kills, entry.isTowerExclusive);
              const nextReq = getNextStarKills(kills, entry.isTowerExclusive);
              const unlocked = stars > 0;
              const starStr = '★'.repeat(stars) + '☆'.repeat(5 - stars);
              const pct = nextReq ? Math.min(100, Math.round((kills / nextReq) * 100)) : 100;
              const rMeta = MONSTER_RARITIES[entry.monsterRarity];
              const bonusText = `攻血+${(stars * rMeta.starDmg * 100).toFixed(1)}% · 修为灵石+${(stars * rMeta.starRes * 100).toFixed(1)}%`;
              const variantStyle =
                unlocked && (entry.hue || (entry.sat && entry.sat !== 1))
                  ? `filter:hue-rotate(${entry.hue ?? 0}deg) saturate(${entry.sat ?? 1})`
                  : '';

              let actionBtnHtml = '';
              if (!entry.isTowerExclusive) {
                const targetFloor = ENTRY_START_FLOOR.get(entry.id) ?? 1;
                const canJump = save.maxFloor >= targetFloor;
                actionBtnHtml = canJump
                  ? `<button class="b-jump-btn" type="button" data-b-jump-floor="${targetFloor}" title="传送至 ${entry.realmName} 第 ${targetFloor} 层">前往第 ${targetFloor} 层</button>`
                  : `<button class="b-jump-btn locked" type="button" disabled title="最高层抵达第 ${targetFloor} 层解锁直达">需到达第 ${targetFloor} 层</button>`;
              } else {
                const trial = resolveExclusiveTrialTarget(entry, save);
                if (trial) {
                  actionBtnHtml = trial.unlocked
                    ? `<button class="b-jump-btn trial" type="button" data-b-jump-trial="${trial.mode}:${trial.stage}" title="立即进入对应试炼挑战">前往挑战</button>`
                    : `<button class="b-jump-btn locked" type="button" disabled title="${trial.lockLabel}">${trial.lockLabel}</button>`;
                }
              }

              let sovereignLoreHtml = '';
              if (entry.isTowerExclusive && entry.exclusiveSource === 'tower') {
                const lore = getTowerSovereignLore(entry.id);
                sovereignLoreHtml = `<div class="bestiary-sovereign-lore">${
                  unlocked && lore ? `「${lore}」` : '「封镇塔影深处，待破关一窥真容」'
                }</div>`;
              }

              return `
                <div class="bestiary-card ${unlocked ? 'unlocked' : 'locked'} ${entry.isBoss ? 'is-boss' : ''} rarity-${entry.monsterRarity}"
                     style="${unlocked ? `border-color:${rMeta.border}` : ''}">
                  <div class="bestiary-sprite-box">
                    <img class="bestiary-sprite" src="${base}sprites/${entry.spriteId}.png" alt="${entry.name}" style="${variantStyle}" />
                    <span class="bestiary-rarity-tag" style="color:${rMeta.color};border-color:${rMeta.border};background:${rMeta.bgTint}">${rMeta.name}</span>
                  </div>
                  <div class="bestiary-info">
                    <div class="bestiary-name-row">
                      <strong style="color:${unlocked ? entry.color : 'var(--ink-muted)'}">${unlocked ? entry.name : '???'}</strong>
                      <span class="bestiary-stars">${starStr}</span>
                    </div>
                    <div class="bestiary-bonus mono">
                      ${unlocked ? bonusText : getLockedHint(entry)}
                    </div>
                    ${sovereignLoreHtml}
                    <div class="bestiary-foot-row">
                      <div class="bestiary-prog">
                        <div class="bestiary-prog-bar"><div class="bestiary-prog-fill" style="width:${pct}%"></div></div>
                        <span class="mono bestiary-prog-txt">${nextReq ? `${formatNum(kills)} / ${formatNum(nextReq)}` : `${formatNum(kills)} · 满星`}</span>
                      </div>
                      ${actionBtnHtml}
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

    const { labelA: masteryLabelA, labelB: masteryLabelB } = getGroupMasteryLabels(activeGroup);

    const pillsEl = host.querySelector<HTMLElement>('[data-b-pills]');
    if (pillsEl) pillsEl.innerHTML = filterPillsHtml;

    const statusPillsEl = host.querySelector<HTMLElement>('[data-b-status-pills]');
    if (statusPillsEl) statusPillsEl.innerHTML = statusPillsHtml;

    const tabsEl = host.querySelector<HTMLElement>('[data-b-tabs]');
    if (tabsEl) {
      const prevScrollLeft = tabsEl.scrollLeft;
      tabsEl.innerHTML = realmTabsHtml;
      if (!scrollActiveTab) {
        tabsEl.scrollLeft = prevScrollLeft;
      }
    }

    const barEl = host.querySelector<HTMLElement>('[data-b-bar]');
    if (barEl) {
      barEl.innerHTML = isFiltering
        ? `<span><strong>筛选结果</strong> <small class="mono">共 ${visibleEntries.length} 只</small></span>
           <button class="mini-link" type="button" data-b-clear-filter>重置筛选</button>`
        : `<span><strong>${activeGroup.realmName}</strong> <small class="mono">(${activeGroup.floorRange})</small></span>
           <span class="bestiary-mastery-tags">
             <em class="mastery-tag ${realmUnlockedAll ? 'on' : ''}">${realmUnlockedAll ? '✓' : '○'} ${masteryLabelA}</em>
             <em class="mastery-tag ${realmMasteredAll ? 'on' : ''}">${realmMasteredAll ? '✓' : '○'} ${masteryLabelB}</em>
           </span>`;
    }

    const loreEl = host.querySelector<HTMLElement>('[data-b-lore]');
    if (loreEl) {
      if (!isFiltering && !activeGroup.isTowerGroup) {
        loreEl.textContent = `「${getRealmLoreTag(activeGroup.realmIndex)}」`;
        loreEl.classList.remove('hidden');
      } else {
        loreEl.textContent = '';
        loreEl.classList.add('hidden');
      }
    }

    if (gridEl) {
      gridEl.className = 'bestiary-grid';
      gridEl.innerHTML = cardsHtml;
      gridEl.scrollTop = prevGridScroll;
    }
    if (modalEl) {
      modalEl.scrollTop = prevModalScroll;
    }

    if (scrollActiveTab && window.innerWidth <= 960 && !isFiltering) {
      const activeTab = host.querySelector<HTMLElement>('.bestiary-realm-tab.active');
      activeTab?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
  }
}
