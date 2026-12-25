import {
  computeBestiarySummary,
  getBestiaryStar,
  getNextStarKills,
  REALM_BESTIARY_GROUPS,
  UNIQUE_BESTIARY_ENTRIES,
  type BestiaryEntry,
} from '../game/bestiary';
import { MONSTER_RARITIES, MONSTER_RARITY_ORDER } from '../game/data';
import type { GameEngine } from '../game/engine';
import type { MonsterRarity } from '../game/types';
import { formatNum } from './format';

export class BestiaryModal {
  private selectedGroupIdx = 0;
  private rarityFilter: MonsterRarity | 'all' = 'all';
  private searchQuery = '';

  render(host: HTMLElement, engine: GameEngine, onClose: () => void): void {
    const save = engine.save;
    const summary = computeBestiarySummary(save);
    const base = import.meta.env.BASE_URL || './';
    const record = save.bestiary ?? {};
    const activeGroup = REALM_BESTIARY_GROUPS[this.selectedGroupIdx] ?? REALM_BESTIARY_GROUPS[0];
    const query = this.searchQuery.trim().toLowerCase();
    const isFiltering = query.length > 0 || this.rarityFilter !== 'all';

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
              const bonusText = `攻血+${(stars * rMeta.starDmg * 100).toFixed(1)}% · 修石+${(stars * rMeta.starRes * 100).toFixed(1)}%`;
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
                      ${
                        unlocked
                          ? bonusText
                          : entry.isTowerExclusive
                            ? `镇妖塔第 ${entry.towerStage} 重专属收录`
                            : `${entry.realmName} · 击杀 1 只解锁`
                      }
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

    const masteryLabelA = activeGroup.isTowerGroup
      ? '12至尊全收（独立攻击+25% · 掉宝+15%）'
      : '秘境全收（独立攻击+8% · 掉宝+5%）';
    const masteryLabelB = activeGroup.isTowerGroup
      ? '至尊全3星（独立攻击+35% · 掉宝+20%）'
      : '全员3星（独立攻击+10% · 掉宝+6%）';

    host.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-card bestiary-modal">
          <div class="modal-head-row">
            <div class="bestiary-title-wrap">
              <h2 class="serif">万妖图鉴</h2>
              <span class="version-tag mono">${summary.unlockedCount}/${summary.totalUnique} 种 · 镇妖 ${summary.towerUnlockedCount}/${summary.towerTotal} · ${summary.totalStars}★</span>
              <span class="bestiary-mult-pill mono">攻击 ×${summary.dmgMult.toFixed(2)} · 气血 ×${summary.hpMult.toFixed(2)} · 收益 ×${summary.resMult.toFixed(2)}</span>
            </div>
            <button class="act-btn" type="button" data-bestiary-close>关闭</button>
          </div>

          <div class="bestiary-filter-row">
            <div class="b-filter-pills">${filterPillsHtml}</div>
            <input class="b-search-input" type="text" placeholder="搜索妖兽名或秘境..." value="${this.searchQuery.replace(/"/g, '&quot;')}" data-b-search />
          </div>

          <div class="bestiary-realm-tabs">${realmTabsHtml}</div>

          <div class="bestiary-realm-bar">
            ${
              isFiltering
                ? `<span><strong>筛选结果</strong> <small class="mono">共 ${visibleEntries.length} 只</small></span>
                   <button class="mini-link" type="button" data-b-clear-filter>重置筛选</button>`
                : `<span><strong>${activeGroup.realmName}</strong> <small class="mono">(${activeGroup.floorRange})</small></span>
                   <span class="bestiary-mastery-tags">
                     <em class="mastery-tag ${realmUnlockedAll ? 'on' : ''}">${realmUnlockedAll ? '✓' : '○'} ${masteryLabelA}</em>
                     <em class="mastery-tag ${realmMasteredAll ? 'on' : ''}">${realmMasteredAll ? '✓' : '○'} ${masteryLabelB}</em>
                   </span>`
            }
          </div>

          <div class="bestiary-grid ${isFiltering || activeGroup.isTowerGroup ? 'scrollable' : ''}">${cardsHtml}</div>
        </div>
      </div>
    `;

    host.querySelector('[data-bestiary-close]')?.addEventListener('click', onClose);
    if (window.innerWidth <= 960 && !isFiltering) {
      const activeTab = host.querySelector<HTMLElement>('.bestiary-realm-tab.active');
      activeTab?.scrollIntoView({ inline: 'center', block: 'nearest' });
    }
    host.querySelectorAll<HTMLButtonElement>('[data-b-realm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedGroupIdx = Number(btn.dataset.bRealm) || 0;
        this.rarityFilter = 'all';
        this.searchQuery = '';
        this.render(host, engine, onClose);
      });
    });
    host.querySelectorAll<HTMLButtonElement>('[data-b-rarity]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rarityFilter = (btn.dataset.bRarity as MonsterRarity | 'all') || 'all';
        this.render(host, engine, onClose);
      });
    });
    const searchInput = host.querySelector<HTMLInputElement>('[data-b-search]');
    searchInput?.addEventListener('input', () => {
      this.searchQuery = searchInput.value;
      const pos = searchInput.selectionStart ?? this.searchQuery.length;
      this.render(host, engine, onClose);
      const nextInput = host.querySelector<HTMLInputElement>('[data-b-search]');
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(pos, pos);
      }
    });
    host.querySelector('[data-b-clear-filter]')?.addEventListener('click', () => {
      this.rarityFilter = 'all';
      this.searchQuery = '';
      this.render(host, engine, onClose);
    });
  }
}
