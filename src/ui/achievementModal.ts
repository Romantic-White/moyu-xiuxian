import {
  ACHIEVEMENTS,
  getSkinCollectionBonus,
  getVisibleSkinOrder,
  PLAYER_SKINS,
  type AchievementCategory,
} from '../game/achievements';
import type { GameEngine } from '../game/engine';
import type { PlayerSkinId } from '../game/types';
import { formatNum } from './format';

type AchModalTab = 'skins' | 'achievements';
type AchCategoryFilter = AchievementCategory | 'all';
type AchStatusFilter = 'all' | 'unachieved' | 'unachieved_first';

const CATEGORY_TABS: Array<{ id: AchCategoryFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'realm', label: '境界' },
  { id: 'floor', label: '推层' },
  { id: 'trial', label: '历练' },
  { id: 'bestiary', label: '图鉴' },
  { id: 'talent', label: '星图' },
  { id: 'slay', label: '斩妖' },
  { id: 'cultivate', label: '养成' },
];

const CATEGORY_LABELS: Record<AchievementCategory, string> = {
  realm: '境界',
  floor: '推层',
  trial: '历练',
  bestiary: '图鉴',
  talent: '星图',
  slay: '斩妖',
  cultivate: '养成',
};

export class AchievementModal {
  private activeTab: AchModalTab = 'skins';
  private categoryFilter: AchCategoryFilter = 'all';
  private statusFilter: AchStatusFilter = 'all';
  private knownAchievedIds: Set<string> | null = null;
  private newlyAchievedSnapshot = new Set<string>();
  private host: HTMLElement | null = null;
  private engine: GameEngine | null = null;
  private onClose: (() => void) | null = null;
  private onEquipSkin: ((skinId: PlayerSkinId) => void) | null = null;

  render(
    host: HTMLElement,
    engine: GameEngine,
    onClose: () => void,
    onEquipSkin: (skinId: PlayerSkinId) => void
  ): void {
    this.host = host;
    this.engine = engine;
    this.onClose = onClose;
    this.onEquipSkin = onEquipSkin;

    const existingShell = host.querySelector<HTMLElement>('[data-ach-shell]');
    if (!existingShell) {
      const unseenCount = engine.getUnseenAchievementCount();
      const currentIds = engine.save.achievements ?? [];
      this.newlyAchievedSnapshot.clear();
      if (this.knownAchievedIds !== null) {
        for (const id of currentIds) {
          if (!this.knownAchievedIds.has(id)) {
            this.newlyAchievedSnapshot.add(id);
          }
        }
      }
      if (unseenCount > 0) {
        this.activeTab = 'achievements';
        if (this.newlyAchievedSnapshot.size === 0 && currentIds.length > 0) {
          const sliceCount = Math.min(unseenCount, currentIds.length);
          for (let i = currentIds.length - sliceCount; i < currentIds.length; i += 1) {
            this.newlyAchievedSnapshot.add(currentIds[i]);
          }
        }
      } else if (this.newlyAchievedSnapshot.size > 0) {
        this.activeTab = 'achievements';
      }
      this.knownAchievedIds = new Set(currentIds);
      this.mountShell(host);
    } else {
      for (const id of engine.save.achievements ?? []) {
        this.knownAchievedIds?.add(id);
      }
    }

    this.updateDynamicContent();
  }

  private mountShell(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop" data-ach-shell>
        <div class="modal-card ach-modal" role="dialog" aria-modal="true" aria-label="仙途录 · 法相与成就">
          <div class="modal-head-row">
            <div class="ach-title-wrap">
              <h2 class="serif">仙途录 · 法相与成就</h2>
              <span class="version-tag mono" data-ach-count></span>
            </div>
            <button class="act-btn" type="button" data-ach-close>关闭</button>
          </div>

          <div class="ach-tabs" data-ach-tabs></div>

          <div class="ach-body" data-ach-body></div>
        </div>
      </div>
    `;

    const backdrop = host.querySelector<HTMLElement>('[data-ach-shell]');
    backdrop?.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        this.engine?.sound.playUiClick();
        this.onClose?.();
      }
    });

    host.querySelector('[data-ach-close]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.onClose?.();
    });

    host.querySelector('[data-ach-tabs]')?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-ach-tab]');
      if (!btn) return;
      const nextTab = btn.dataset.achTab as AchModalTab | undefined;
      if ((nextTab === 'skins' || nextTab === 'achievements') && nextTab !== this.activeTab) {
        this.engine?.sound.playUiTab();
        this.activeTab = nextTab;
        this.updateDynamicContent();
      }
    });

    host.querySelector('[data-ach-body]')?.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;

      const equipBtn = target.closest<HTMLButtonElement>('[data-skin-equip]');
      if (equipBtn && !equipBtn.disabled) {
        const skinId = equipBtn.dataset.skinEquip as PlayerSkinId | undefined;
        if (skinId && skinId in PLAYER_SKINS) {
          this.engine?.sound.playUiUpgrade();
          this.onEquipSkin?.(skinId);
          this.updateDynamicContent();
        }
        return;
      }

      const catBtn = target.closest<HTMLButtonElement>('[data-ach-cat]');
      if (catBtn) {
        const cat = catBtn.dataset.achCat as AchCategoryFilter | undefined;
        if (cat && cat !== this.categoryFilter) {
          this.engine?.sound.playUiClick();
          this.categoryFilter = cat;
          this.updateDynamicContent();
        }
        return;
      }

      const statusBtn = target.closest<HTMLButtonElement>('[data-ach-status]');
      if (statusBtn) {
        const nextStatus = statusBtn.dataset.achStatus as AchStatusFilter | undefined;
        if (
          (nextStatus === 'all' || nextStatus === 'unachieved' || nextStatus === 'unachieved_first') &&
          nextStatus !== this.statusFilter
        ) {
          this.engine?.sound.playUiClick();
          this.statusFilter = nextStatus;
          this.updateDynamicContent();
        }
      }
    });
  }

  private updateDynamicContent(): void {
    const host = this.host;
    const engine = this.engine;
    if (!host || !engine) return;

    const save = engine.save;
    const bonus = getSkinCollectionBonus(save);
    const base = import.meta.env.BASE_URL || './';

    const countEl = host.querySelector<HTMLElement>('[data-ach-count]');
    if (countEl) {
      countEl.textContent = `法相 ${bonus.unlockedCount}/${bonus.totalSkins} · 成就 ${bonus.achievementCount}/${bonus.totalAchievements}`;
    }

    const tabsEl = host.querySelector<HTMLElement>('[data-ach-tabs]');
    if (tabsEl) {
      tabsEl.innerHTML = `
        <button class="ach-tab ${this.activeTab === 'skins' ? 'active' : ''}" type="button" data-ach-tab="skins">
          <span>道尊法相</span>
          <small class="mono">${bonus.unlockedCount}/${bonus.totalSkins}</small>
        </button>
        <button class="ach-tab ${this.activeTab === 'achievements' ? 'active' : ''}" type="button" data-ach-tab="achievements">
          <span>仙途成就</span>
          <small class="mono">${bonus.achievementCount}/${bonus.totalAchievements}</small>
        </button>
      `;
    }

    const bodyEl = host.querySelector<HTMLElement>('[data-ach-body]');
    if (!bodyEl) return;

    const prevScrollEl = bodyEl.querySelector<HTMLElement>('[data-ach-scroll]');
    const prevScrollTop = prevScrollEl ? prevScrollEl.scrollTop : 0;
    const prevTabMode = bodyEl.dataset.achRenderedTab;

    if (this.activeTab === 'skins') {
      bodyEl.innerHTML = this.renderSkinsTab(save, bonus, base);
    } else {
      bodyEl.innerHTML = this.renderAchievementsTab(save);
    }
    bodyEl.dataset.achRenderedTab = this.activeTab;

    if (prevTabMode === this.activeTab && prevScrollTop > 0) {
      const nextScrollEl = bodyEl.querySelector<HTMLElement>('[data-ach-scroll]');
      if (nextScrollEl) nextScrollEl.scrollTop = prevScrollTop;
    }
  }

  private renderSkinsTab(
    save: GameEngine['save'],
    bonus: ReturnType<typeof getSkinCollectionBonus>,
    base: string
  ): string {
    const activeSkin: PlayerSkinId = save.activeSkin && save.activeSkin in PLAYER_SKINS ? save.activeSkin : 'default';
    const unlockedSet = new Set<PlayerSkinId>(save.unlockedSkins ?? ['default']);
    unlockedSet.add('default');

    const cardsHtml = getVisibleSkinOrder(save).map((skinId) => {
      const skin = PLAYER_SKINS[skinId];
      const isUnlocked = unlockedSet.has(skinId);
      const isEquipped = activeSkin === skinId;
      const isHiddenLimited = Boolean(skin.hidden);

      const auraStyle = isUnlocked
        ? `border-color:${skin.swordColor};box-shadow:0 0 ${isEquipped ? '20px' : '12px'} ${skin.swordGlow}${isEquipped ? '88' : '44'},inset 0 0 12px ${skin.swordColor}2e`
        : '';

      const actionBtnHtml = isEquipped
        ? `<button class="skin-act-btn equipped" type="button" disabled>穿戴中</button>`
        : isUnlocked
          ? `<button class="skin-act-btn equip" type="button" data-skin-equip="${skin.id}">换上此法相</button>`
          : `<button class="skin-act-btn locked" type="button" disabled>未解锁</button>`;

      return `
        <article class="skin-card ${isUnlocked ? 'unlocked' : 'locked'} ${isEquipped ? 'equipped' : ''} ${isHiddenLimited ? 'limited-skin' : ''}"
                 style="--skin-color:${skin.swordColor};--skin-glow:${skin.swordGlow}">
          <div class="skin-sprite-box ${isUnlocked ? 'unlocked' : 'locked'} ${isEquipped ? 'equipped' : ''}" style="${auraStyle}">
            <img class="skin-preview-img" src="${base}sprites/${skin.spriteKey}.png" alt="${skin.name}" />
          </div>
          <div class="skin-card-info">
            <div class="skin-name-row">
              <strong class="skin-name">${skin.name}</strong>
              ${isHiddenLimited ? '<span class="skin-limited-badge">限定</span>' : ''}
              <span class="skin-title">${skin.title}</span>
            </div>
            <div class="skin-sword-chip">
              <img class="skin-weapon-mini" src="${base}sprites/${skin.weaponKey}.png" alt="${skin.weaponName}" />
              <span class="skin-weapon-text" style="color:${skin.swordColor}">${skin.weaponName}</span>
              <span class="skin-weapon-sep">·</span>
              <span>${skin.attackLabel}</span>
            </div>
            <div class="skin-unlock-desc">${skin.unlockDesc}</div>
            <div class="skin-actions">${actionBtnHtml}</div>
          </div>
        </article>
      `;
    }).join('');

    return `
      <div class="ach-bonus-pill mono">
        已收集 ${bonus.unlockedCount}/${bonus.totalSkins} 套 · 永久全攻血 ×${bonus.dmgHpMult.toFixed(2)}（解锁即生效，可自由切换外观、专属灵器与普攻特效）
      </div>
      <div class="skin-grid" data-ach-scroll>
        ${cardsHtml}
      </div>
    `;
  }

  private renderAchievementsTab(save: GameEngine['save']): string {
    const achSet = new Set<string>(save.achievements ?? []);

    const filterPillsHtml = CATEGORY_TABS.map((tab) => {
      const list = tab.id === 'all' ? ACHIEVEMENTS : ACHIEVEMENTS.filter((a) => a.category === tab.id);
      const done = list.filter((a) => achSet.has(a.id)).length;
      const active = this.categoryFilter === tab.id;
      return `
        <button class="ach-filter-pill ${active ? 'active' : ''}" type="button" data-ach-cat="${tab.id}">
          <span>${tab.label}</span>
          <small class="mono">${done}/${list.length}</small>
        </button>
      `;
    }).join('');

    const baseAchievements =
      this.categoryFilter === 'all'
        ? ACHIEVEMENTS
        : ACHIEVEMENTS.filter((a) => a.category === this.categoryFilter);

    const unachievedCount = baseAchievements.filter((a) => !achSet.has(a.id)).length;
    const statusPillsHtml = [
      { id: 'all' as const, label: '全部' },
      { id: 'unachieved' as const, label: `仅看未达成(${unachievedCount})` },
      { id: 'unachieved_first' as const, label: '未达成优先' },
    ]
      .map(
        (opt) =>
          `<button class="ach-status-pill ${this.statusFilter === opt.id ? 'active' : ''}" type="button" data-ach-status="${opt.id}">${opt.label}</button>`
      )
      .join('');

    let visibleAchievements = baseAchievements;
    if (this.statusFilter === 'unachieved') {
      visibleAchievements = baseAchievements.filter((a) => !achSet.has(a.id));
    } else if (this.statusFilter === 'unachieved_first') {
      visibleAchievements = [...baseAchievements].sort((a, b) => {
        const aDone = achSet.has(a.id) ? 1 : 0;
        const bDone = achSet.has(b.id) ? 1 : 0;
        return aDone - bDone;
      });
    } else if (this.newlyAchievedSnapshot.size > 0) {
      visibleAchievements = [...baseAchievements].sort((a, b) => {
        const aNew = this.newlyAchievedSnapshot.has(a.id) ? 0 : 1;
        const bNew = this.newlyAchievedSnapshot.has(b.id) ? 0 : 1;
        return aNew - bNew;
      });
    }

    const cardsHtml =
      visibleAchievements.length === 0
        ? `<div class="ach-empty">当前分类下的成就已全部达成！</div>`
        : visibleAchievements
            .map((ach) => {
              const isDone = achSet.has(ach.id);
              const isNew = isDone && this.newlyAchievedSnapshot.has(ach.id);
              const rawCur = Math.max(0, ach.getCurrent(save));
              const displayCur = isDone ? Math.max(rawCur, ach.target) : Math.min(rawCur, ach.target);
              const pct = isDone ? 100 : Math.min(100, Math.round((rawCur / Math.max(1, ach.target)) * 100));
              const rewardSkin = ach.rewardSkinId ? PLAYER_SKINS[ach.rewardSkinId] : null;

              return `
                <article class="ach-card ${isDone ? 'completed' : ''} ${isNew ? 'is-new' : ''} ${rewardSkin ? 'has-skin-reward' : ''}">
                  <div class="ach-card-head">
                    <div class="ach-card-title">
                      <strong class="ach-name">${ach.name}</strong>
                      <span class="ach-cat-tag">${CATEGORY_LABELS[ach.category]}</span>
                      ${isNew ? '<span class="ach-new-badge">新达成</span>' : ''}
                    </div>
                    <div class="ach-card-right">
                      ${
                        rewardSkin
                          ? `<span class="ach-reward-badge" style="--skin-color:${rewardSkin.swordColor}" title="达成后解锁法相：${rewardSkin.name}">
                               <span class="skin-sword-dot" style="background:${rewardSkin.swordColor};box-shadow:0 0 6px ${rewardSkin.swordGlow}"></span>
                               <span>法相·${rewardSkin.name}</span>
                             </span>`
                          : ''
                      }
                      <span class="ach-status ${isDone ? 'done' : ''}">${isDone ? '✓ 已达成' : '未达成'}</span>
                    </div>
                  </div>
                  <div class="ach-desc" title="${ach.desc}">${ach.desc}</div>
                  <div class="ach-prog-row">
                    <div class="ach-prog-bar">
                      <div class="ach-prog-fill" style="width:${pct}%"></div>
                    </div>
                    <span class="ach-prog-txt mono">${formatNum(displayCur)} / ${formatNum(ach.target)}</span>
                  </div>
                </article>
              `;
            })
            .join('');

    return `
      <div class="ach-toolbar-row">
        <div class="ach-filter-row">
          ${filterPillsHtml}
        </div>
        <div class="ach-status-pills" role="group" aria-label="成就状态筛选">
          ${statusPillsHtml}
        </div>
      </div>
      <div class="ach-list" data-ach-scroll>
        ${cardsHtml}
      </div>
    `;
  }
}
