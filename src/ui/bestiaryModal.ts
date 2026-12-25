import {
  computeBestiarySummary,
  getBestiaryStar,
  getNextStarKills,
  REALM_BESTIARY_GROUPS,
  UNIQUE_BESTIARY_ENTRIES,
  type BestiaryEntry,
  type RealmBestiaryGroup,
} from '../game/bestiary';
import { MONSTER_RARITIES, MONSTER_RARITY_ORDER } from '../game/data';
import type { GameEngine } from '../game/engine';
import type { MonsterRarity } from '../game/types';
import { formatNum } from './format';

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

          <div class="bestiary-milestone-strip" data-b-milestones style="flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 10px;margin-bottom:8px;border-radius:9px;background:rgba(14,22,25,0.58);border:1px solid var(--border-subtle);font-size:12px"></div>

          <div class="bestiary-filter-row">
            <div class="b-filter-pills" data-b-pills></div>
            <input class="b-search-input" type="text" placeholder="搜索妖兽名或秘境..." value="${this.searchQuery.replace(/"/g, '&quot;')}" data-b-search />
          </div>

          <div class="bestiary-realm-tabs" data-b-tabs></div>

          <div class="bestiary-realm-bar" data-b-bar></div>

          <div class="bestiary-grid" data-b-grid style="flex:1 1 auto;min-height:0"></div>
        </div>
      </div>
    `;

    host.querySelector('[data-bestiary-close]')?.addEventListener('click', () => {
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
      this.rarityFilter = nextRarity;
      this.updateDynamicContent(false, true);
    });

    host.querySelector('[data-b-tabs]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-realm]');
      if (!btn) return;
      const nextIdx = Number(btn.dataset.bRealm) || 0;
      const wasFiltering = this.searchQuery.trim().length > 0 || this.rarityFilter !== 'all';
      if (nextIdx === this.selectedGroupIdx && !wasFiltering) return;
      this.selectedGroupIdx = nextIdx;
      this.rarityFilter = 'all';
      this.searchQuery = '';
      if (searchInput) searchInput.value = '';
      this.updateDynamicContent(true, true);
    });

    host.querySelector('[data-b-bar]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-b-clear-filter]');
      if (!btn) return;
      this.rarityFilter = 'all';
      this.searchQuery = '';
      if (searchInput) searchInput.value = '';
      this.updateDynamicContent(true, true);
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
    const isFiltering = query.length > 0 || this.rarityFilter !== 'all';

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
          const pillStyle = done
            ? 'border:1px solid rgba(78,184,157,0.58);background:rgba(78,184,157,0.16);color:var(--accent-jade-bright);font-weight:600'
            : isNext
              ? 'border:1px solid rgba(222,176,90,0.48);background:rgba(222,176,90,0.08);color:var(--ink-primary)'
              : 'border:1px solid var(--border-subtle);background:rgba(14,22,25,0.55);color:var(--ink-muted)';
          const tip = `${m.name}（${m.target}种）：独立攻血+${Math.round(m.dmgBonus * 100)}% · 收益+${Math.round(m.resBonus * 100)}%`;
          return `<span class="mono" title="${tip}" style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:99px;font-size:11.5px;${pillStyle}">${done ? '✓' : '○'} ${m.target}种</span>`;
        })
        .join('');
      const bonusSummary =
        summary.unlockedMilestones.length > 0
          ? `攻血 ×${summary.milestoneDmgMult.toFixed(2)} · 收益 ×${summary.milestoneResMult.toFixed(2)}`
          : '未达成';
      milestonesEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <strong style="color:var(--accent-gold);font-size:12px;white-space:nowrap">图鉴收集里程碑</strong>
          ${pillsHtml}
        </div>
        <span class="mono" style="color:${summary.unlockedMilestones.length > 0 ? 'var(--accent-jade-bright)' : 'var(--ink-muted)'};font-size:11.5px;white-space:nowrap">里程碑加成(${summary.unlockedMilestones.length}/${summary.milestones.length})：${bonusSummary}</span>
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

    let visibleEntries: BestiaryEntry[];
    if (isFiltering) {
      visibleEntries = UNIQUE_BESTIARY_ENTRIES.filter((entry) => {
        if (this.rarityFilter !== 'all' && entry.monsterRarity !== this.rarityFilter) return false;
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
                    <div class="bestiary-prog">
                      <div class="bestiary-prog-bar"><div class="bestiary-prog-fill" style="width:${pct}%"></div></div>
                      <span class="mono bestiary-prog-txt">${nextReq ? `${formatNum(kills)} / ${formatNum(nextReq)}` : `${formatNum(kills)} · 满星`}</span>
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

    const { labelA: masteryLabelA, labelB: masteryLabelB } = getGroupMasteryLabels(activeGroup);

    const pillsEl = host.querySelector<HTMLElement>('[data-b-pills]');
    if (pillsEl) pillsEl.innerHTML = filterPillsHtml;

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

    if (gridEl) {
      gridEl.className = `bestiary-grid ${isFiltering || activeGroup.isTowerGroup ? 'scrollable' : ''}`;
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
