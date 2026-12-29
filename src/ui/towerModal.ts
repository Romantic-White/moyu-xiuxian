import { getBestiaryStar } from '../game/bestiary';
import {
  getFieldMobHerb,
  getHerbTrialConfig,
  getHuntTrialConfig,
  getSwordTrialConfig,
  getTowerStageConfig,
  getTrialQiReward,
  getTrialRecommendedPower,
  getTrialStoneReward,
  HERB_TRIALS,
  HUNT_TRIALS,
  RARITIES,
  SWORD_TRIALS,
  TOWER_STAGES,
} from '../game/data';
import type { GameEngine } from '../game/engine';
import { decMax, decMul, decRatio, decRound, safeDec, type Decimal } from '../game/mathSafe';
import type { ChallengeMode } from '../game/types';
import { formatNum } from './format';

function renderReadinessPill(playerPower: Decimal, recPower: Decimal): string {
  const ratio = decRatio(playerPower, recPower, 999);
  if (ratio >= 1.15) {
    const ratioText = ratio >= 999 ? '999+' : ratio.toFixed(2);
    return `<span class="trial-ready-pill safe" title="当前战力约为推荐战力的 ${ratioText} 倍">稳过</span>`;
  }
  if (ratio >= 0.78) {
    return `<span class="trial-ready-pill try" title="当前战力约为推荐战力的 ${Math.round(ratio * 100)}%">可试</span>`;
  }
  return `<span class="trial-ready-pill low" title="当前战力约为推荐战力的 ${Math.round(ratio * 100)}%">战力不足</span>`;
}

function hasReadyFixedStage(
  mode: ChallengeMode,
  cleared: number,
  fixedTotal: number,
  playerPower: Decimal
): boolean {
  if (cleared >= fixedTotal) return false;
  const recPower = getTrialRecommendedPower(mode, cleared + 1);
  return recPower.gt(0) && decRatio(playerPower, recPower, 999) >= 1.0;
}

export class TowerModal {
  private activeMode: ChallengeMode = 'tower';
  private lastRenderedMode: ChallengeMode | null = null;
  private hostRef: HTMLElement | null = null;
  private engineRef: GameEngine | null = null;
  private onCloseRef: (() => void) | null = null;
  private onStartTrialRef: ((mode: ChallengeMode, stage: number) => void) | null = null;
  private lastProgText = '';
  private lastPowerText = '';
  private lastHeadActionsHtml = '';
  private lastTabsHtml = '';
  private lastRuleText = '';
  private lastExtraHtml = '';
  private lastGridHtml = '';

  private mountShell(host: HTMLElement): void {
    host.innerHTML = `
      <div class="modal-backdrop" data-tower-backdrop>
        <div class="modal-card tower-modal">
          <div class="modal-head-row">
            <div class="bestiary-title-wrap">
              <h2 class="serif">秘境历练 · 四大试炼</h2>
              <span class="version-tag mono" data-tower-prog></span>
              <span class="tower-power-pill mono" data-tower-power></span>
            </div>
            <div class="tower-head-actions" data-tower-head-actions></div>
          </div>

          <div class="trial-mode-tabs" data-trial-tabs></div>
          <div class="trial-rule-banner" data-trial-rule></div>
          <div data-trial-extra class="hidden" style="flex:0 0 auto"></div>

          <div class="tower-grid" data-tower-grid></div>
        </div>
      </div>
    `;

    this.lastRenderedMode = null;
    this.lastProgText = '';
    this.lastPowerText = '';
    this.lastHeadActionsHtml = '';
    this.lastTabsHtml = '';
    this.lastRuleText = '';
    this.lastExtraHtml = '';
    this.lastGridHtml = '';

    const backdrop = host.querySelector<HTMLElement>('[data-tower-backdrop]');
    backdrop?.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        this.engineRef?.sound.playUiClick();
        this.onCloseRef?.();
        return;
      }
      const el = ev.target as HTMLElement;
      if (el.closest('[data-tower-close]')) {
        this.engineRef?.sound.playUiClick();
        this.onCloseRef?.();
        return;
      }
      if (el.closest('[data-trial-mode-cycle]')) {
        if (this.engineRef && this.hostRef && this.onCloseRef && this.onStartTrialRef) {
          this.engineRef.sound.playUiClick();
          this.engineRef.cycleTrialMode();
          this.render(this.hostRef, this.engineRef, this.onCloseRef, this.onStartTrialRef);
        }
        return;
      }
      if (el.closest('[data-tower-exit]')) {
        this.engineRef?.sound.playUiClick();
        this.engineRef?.exitChallenge();
        this.onCloseRef?.();
        return;
      }
      const tabBtn = el.closest<HTMLButtonElement>('[data-trial-tab]');
      if (tabBtn) {
        const nextMode = tabBtn.dataset.trialTab as ChallengeMode;
        if (nextMode !== this.activeMode && this.hostRef && this.engineRef && this.onCloseRef && this.onStartTrialRef) {
          this.engineRef.sound.playUiTab();
          this.activeMode = nextMode;
          this.render(this.hostRef, this.engineRef, this.onCloseRef, this.onStartTrialRef);
        }
        return;
      }
      const goBtn = el.closest<HTMLButtonElement>('[data-trial-go]');
      if (goBtn && !goBtn.disabled) {
        this.engineRef?.sound.playUiClick();
        const raw = goBtn.dataset.trialGo ?? '';
        const [mode, stStr] = raw.split(':');
        this.onStartTrialRef?.(mode as ChallengeMode, Number(stStr) || 1);
      }
    });
  }

  render(
    host: HTMLElement,
    engine: GameEngine,
    onClose: () => void,
    onStartTrial: (mode: ChallengeMode, stage: number) => void
  ): void {
    this.hostRef = host;
    this.engineRef = engine;
    this.onCloseRef = onClose;
    this.onStartTrialRef = onStartTrial;

    if (!host.querySelector('[data-tower-backdrop]')) {
      this.mountShell(host);
    }

    const existingModal = host.querySelector<HTMLElement>('.tower-modal');
    const gridEl = host.querySelector<HTMLElement>('[data-tower-grid]');
    const sameMode = this.lastRenderedMode === this.activeMode;
    const prevGridScroll = sameMode ? (gridEl?.scrollTop ?? 0) : 0;
    const prevModalScroll = sameMode ? (existingModal?.scrollTop ?? 0) : 0;
    this.lastRenderedMode = this.activeMode;

    const save = engine.save;
    const playerPower = safeDec(engine.stats.combatPower, 0);
    const activeCh = engine.runtime.activeChallenge;
    const base = import.meta.env.BASE_URL || './';
    const record = save.bestiary ?? {};

    const towerCleared = save.towerCleared ?? 0;
    const herbCleared = save.herbCleared ?? 0;
    const swordCleared = save.swordCleared ?? 0;
    const huntCleared = save.huntCleared ?? 0;
    const formatTabProg = (cleared: number, fixedTotal: number): string =>
      cleared > fixedTotal ? `${fixedTotal}+${cleared - fixedTotal}` : `${cleared}/${fixedTotal}`;

    const modeTabs: Array<{ id: ChallengeMode; name: string; prog: string; sub: string; readyDot: boolean }> = [
      {
        id: 'tower',
        name: '镇妖塔',
        prog: formatTabProg(towerCleared, TOWER_STAGES.length),
        sub: '被动 · 灵兽 · 至尊图鉴',
        readyDot: hasReadyFixedStage('tower', towerCleared, TOWER_STAGES.length, playerPower),
      },
      {
        id: 'herb',
        name: '灵药秘境',
        prog: formatTabProg(herbCleared, HERB_TRIALS.length),
        sub: '妖潮连战 · 解锁古丹方',
        readyDot: hasReadyFixedStage('herb', herbCleared, HERB_TRIALS.length, playerPower),
      },
      {
        id: 'sword',
        name: '古剑试炼',
        prog: formatTabProg(swordCleared, SWORD_TRIALS.length),
        sub: '20s竞速 · 解锁主动神通',
        readyDot: hasReadyFixedStage('sword', swordCleared, SWORD_TRIALS.length, playerPower),
      },
      {
        id: 'hunt',
        name: '洪荒猎场',
        prog: formatTabProg(huntCleared, HUNT_TRIALS.length),
        sub: '双王夹击 · 灵兽/被动/终极增幅',
        readyDot: hasReadyFixedStage('hunt', huntCleared, HUNT_TRIALS.length, playerPower),
      },
    ];

    const tabsHtml = modeTabs
      .map(
        (t) => `
        <button class="trial-mode-tab ${this.activeMode === t.id ? 'active' : ''}" type="button" data-trial-tab="${t.id}">
          <div class="trial-tab-top">
            <span class="trial-tab-title"><strong>${t.name}</strong>${t.readyDot ? '<span class="trial-tab-ready-dot" title="下一阶战力已达标，可稳过"></span>' : ''}</span>
            <span class="mono">${t.prog}</span>
          </div>
          <small>${t.sub}</small>
        </button>
      `
      )
      .join('');

    let ruleBanner = '';
    let extraBar = '';
    let cardsHtml = '';

    if (this.activeMode === 'tower') {
      ruleBanner = '限时60秒 · 镇压至尊与护法 · 首通解锁心法/灵兽并叠加历练制霸';
      if (towerCleared >= TOWER_STAGES.length) {
        const nextEndless = towerCleared + 1;
        const cfg = getTowerStageConfig(nextEndless);
        const dropMeta = RARITIES[cfg.minDropRarity];
        const recPowNum = getTrialRecommendedPower('tower', nextEndless);
        const recPow = formatNum(recPowNum);
        const readyPill = renderReadinessPill(playerPower, recPowNum);
        const isCurrentEndless = activeCh?.mode === 'tower' && activeCh.stage === nextEndless;
        const isCurrentFarm = activeCh?.mode === 'tower' && activeCh.stage === towerCleared;
        const farmBtn =
          towerCleared > TOWER_STAGES.length
            ? `<button class="act-btn primary" type="button" data-trial-go="tower:${towerCleared}" ${isCurrentFarm ? 'disabled' : ''}>${isCurrentFarm ? '重刷中' : `重刷第 ${towerCleared} 阶`}</button>`
            : '';
        extraBar = `
          <div class="tower-endless-bar">
            <div class="tower-endless-info">
              <div class="tower-endless-title-row">
                <strong class="serif" style="color:#ffe875">无尽镇妖已开启 · 第 ${nextEndless} 重【${cfg.name}】</strong>
                ${readyPill}
              </div>
              <span class="mono">推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow} · 保底<em style="color:${dropMeta.color};font-style:normal">${dropMeta.name}</em></span>
            </div>
            <div class="tower-endless-actions">
              ${farmBtn}
              <button class="act-btn gold" type="button" data-trial-go="tower:${nextEndless}" ${isCurrentEndless ? 'disabled' : ''}>${isCurrentEndless ? '激战中' : `挑战第 ${nextEndless} 重`}</button>
            </div>
          </div>
        `;
      }

      cardsHtml = TOWER_STAGES.map((cfg) => {
        const isCleared = cfg.stage <= towerCleared;
        const isUnlocked = cfg.stage <= towerCleared + 1;
        const isNextTarget = !isCleared && isUnlocked;
        const isCurrent = activeCh?.mode === 'tower' && activeCh.stage === cfg.stage;
        const kills = record[cfg.id] ?? 0;
        const stars = getBestiaryStar(kills, true);
        const starStr = '★'.repeat(stars) + '☆'.repeat(5 - stars);
        const dropMeta = RARITIES[cfg.minDropRarity];
        const recPowNum = getTrialRecommendedPower('tower', cfg.stage);
        const recPow = formatNum(recPowNum);
        const readyPill = !isCleared ? renderReadinessPill(playerPower, recPowNum) : '';
        const filterStyle =
          cfg.hue || (cfg.sat && cfg.sat !== 1)
            ? `filter:hue-rotate(${cfg.hue ?? 0}deg) saturate(${cfg.sat ?? 1})`
            : '';

        const headStatusHtml = isCurrent
          ? `<span class="tower-badge fighting">激战中</span>`
          : isCleared
            ? `<span class="tower-cleared-status mono" style="font-size:12px;color:var(--accent-jade-bright);white-space:nowrap">已首通 · 斩 ${formatNum(kills)} · <span class="tower-stars">${starStr}</span></span>`
            : `${readyPill}${
                isUnlocked
                  ? `<span class="tower-badge next">可挑战</span>`
                  : `<span class="tower-badge locked">镇妖${cfg.stage - 1}阶</span>`
              }`;
        const btnLabel = isCurrent ? '激战中' : isCleared ? '再战' : isUnlocked ? '挑战' : '未解锁';

        return `
          <article class="tower-card ${isCleared ? 'cleared is-cleared' : ''} ${isNextTarget ? 'is-next-target' : ''} ${!isUnlocked ? 'locked' : ''} ${isCurrent ? 'fighting' : ''}">
            <div class="tower-sprite-box">
              <img class="tower-sprite" src="${base}sprites/${cfg.spriteId}.png" alt="${cfg.name}" style="${isUnlocked ? filterStyle : ''}" />
              <span class="tower-stage-num mono">第${cfg.stage}重</span>
            </div>
            <div class="tower-card-body">
              <div class="tower-card-head">
                <strong style="color:${isUnlocked ? cfg.color : 'var(--ink-muted)'}">${cfg.name}</strong>
                <div class="tower-head-badges">
                  ${headStatusHtml}
                </div>
              </div>
              <div class="tower-meta-row mono">
                <span>推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow}</span>
                ${isCleared ? '' : `<span class="tower-stars">${starStr}</span>`}
              </div>
              ${
                cfg.unlockRewardText
                  ? `<div class="tower-unlock-line ${isCleared ? 'done' : ''}">${isCleared ? '✓ 已解锁' : '★ 首通解锁'} ${cfg.unlockRewardText}</div>`
                  : ''
              }
              <div class="tower-reward-row">
                <span class="tower-reward-chip" style="color:${dropMeta.color};border-color:${dropMeta.border};background:${dropMeta.bgTint}">保底${dropMeta.name}</span>
                ${isCleared ? '' : `<span class="tower-reward-chip gold">首通解锁</span>`}
                <button class="mini-act-btn ${isUnlocked && !isCurrent ? 'gold' : ''}" type="button"
                        data-trial-go="tower:${cfg.stage}" ${!isUnlocked || isCurrent ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            </div>
          </article>
        `;
      }).join('');
    } else if (this.activeMode === 'herb') {
      ruleBanner = '限时75秒 · 3波妖潮连战 · 首通解锁古丹方并赐巨额灵草';
      if (herbCleared >= HERB_TRIALS.length) {
        const nextEndless = herbCleared + 1;
        const cfg = getHerbTrialConfig(nextEndless);
        const recPowNum = getTrialRecommendedPower('herb', nextEndless);
        const recPow = formatNum(recPowNum);
        const readyPill = renderReadinessPill(playerPower, recPowNum);
        const isCurrentNext = activeCh?.mode === 'herb' && activeCh.stage === nextEndless;
        const isCurrentFarm = activeCh?.mode === 'herb' && activeCh.stage === herbCleared;
        const farmBtn =
          herbCleared > HERB_TRIALS.length
            ? `<button class="act-btn primary" type="button" data-trial-go="herb:${herbCleared}" ${isCurrentFarm ? 'disabled' : ''}>${isCurrentFarm ? '刷草中' : `重刷第 ${herbCleared} 阶`}</button>`
            : '';
        extraBar = `
          <div class="tower-endless-bar">
            <div class="tower-endless-info">
              <div class="tower-endless-title-row">
                <strong class="serif" style="color:#82d99b">无尽药境已开启 · 第 ${nextEndless} 阶【${cfg.name}】</strong>
                ${readyPill}
              </div>
              <span class="mono">推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow} · 首通 +${formatNum(cfg.herbReward)}灵草 · 重刷 +${formatNum(cfg.repeatHerbReward)}灵草</span>
            </div>
            <div class="tower-endless-actions">
              ${farmBtn}
              <button class="act-btn gold" type="button" data-trial-go="herb:${nextEndless}" ${isCurrentNext ? 'disabled' : ''}>${isCurrentNext ? '激战中' : `挑战第 ${nextEndless} 阶`}</button>
            </div>
          </div>
        `;
      }
      cardsHtml = HERB_TRIALS.map((cfg) => {
        const isCleared = cfg.stage <= herbCleared;
        const isUnlocked = cfg.stage <= herbCleared + 1;
        const isNextTarget = !isCleared && isUnlocked;
        const isCurrent = activeCh?.mode === 'herb' && activeCh.stage === cfg.stage;
        const recPowNum = getTrialRecommendedPower('herb', cfg.stage);
        const recPow = formatNum(recPowNum);
        const readyPill = !isCleared ? renderReadinessPill(playerPower, recPowNum) : '';
        const headStatusHtml = isCurrent
          ? `<span class="tower-badge fighting">护丹中</span>`
          : isCleared
            ? `<span class="tower-cleared-status mono" style="font-size:12px;color:var(--accent-jade-bright);white-space:nowrap">已首通 · 可刷灵草</span>`
            : `${readyPill}${
                isUnlocked
                  ? `<span class="tower-badge next">可挑战</span>`
                  : `<span class="tower-badge locked">药境${cfg.stage - 1}阶</span>`
              }`;
        const btnLabel = isCurrent
          ? activeCh?.autoRepeat
            ? '刷草中'
            : '激战中'
          : isCleared
            ? '刷灵草'
            : isUnlocked
              ? '挑战'
              : '未解锁';

        return `
          <article class="tower-card trial-herb-card ${isCleared ? 'cleared is-cleared' : ''} ${isNextTarget ? 'is-next-target' : ''} ${!isUnlocked ? 'locked' : ''} ${isCurrent ? 'fighting' : ''}">
            <div class="tower-sprite-box">
              <img class="tower-sprite" src="${base}sprites/${cfg.spriteId}.png" alt="${cfg.name}" />
              <span class="tower-stage-num mono">${cfg.waves}波潮</span>
            </div>
            <div class="tower-card-body">
              <div class="tower-card-head">
                <strong style="color:${isUnlocked ? cfg.color : 'var(--ink-muted)'}">${cfg.name}</strong>
                <div class="tower-head-badges">
                  ${headStatusHtml}
                </div>
              </div>
              <div class="tower-meta-row mono">
                <span>推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow}</span>
                <span class="accent-herb">${isCleared ? `重复 +${formatNum(cfg.repeatHerbReward)}灵草` : `首通 +${formatNum(cfg.herbReward)}灵草`}</span>
              </div>
              ${
                cfg.unlockRewardText
                  ? `<div class="tower-unlock-line ${isCleared ? 'done' : ''}">${isCleared ? '✓ 已解锁' : '★ 首通解锁'} ${cfg.unlockRewardText}</div>`
                  : ''
              }
              <div class="tower-reward-row">
                ${isCleared ? `<span class="mono" style="font-size:12px;color:var(--ink-secondary)">丹方已录</span>` : `<span class="tower-reward-chip gold">首通 +${formatNum(cfg.herbReward)}灵草</span>`}
                <button class="mini-act-btn ${isUnlocked && !isCurrent ? 'primary' : ''}" type="button"
                        data-trial-go="herb:${cfg.stage}" ${!isUnlocked || isCurrent ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            </div>
          </article>
        `;
      }).join('');
    } else if (this.activeMode === 'sword') {
      ruleBanner = '限时20秒极速斩碑 · 首通领悟高阶主动神通';
      if (swordCleared >= SWORD_TRIALS.length) {
        const nextEndless = swordCleared + 1;
        const cfg = getSwordTrialConfig(nextEndless);
        const recPowNum = getTrialRecommendedPower('sword', nextEndless);
        const recPow = formatNum(recPowNum);
        const readyPill = renderReadinessPill(playerPower, recPowNum);
        const bonusStones = formatNum(decRound(decMul(getTrialStoneReward('sword', nextEndless), 1.5)));
        const bonusQi = formatNum(decRound(decMul(getTrialQiReward('sword', nextEndless), 1.5)));
        const isCurrentEndless = activeCh?.mode === 'sword' && activeCh.stage === nextEndless;
        const isCurrentFarm = activeCh?.mode === 'sword' && activeCh.stage === swordCleared;
        const farmBtn =
          swordCleared > SWORD_TRIALS.length
            ? `<button class="act-btn primary" type="button" data-trial-go="sword:${swordCleared}" ${isCurrentFarm ? 'disabled' : ''}>${isCurrentFarm ? '重刷中' : `重刷第 ${swordCleared} 阶`}</button>`
            : '';
        extraBar = `
          <div class="tower-endless-bar">
            <div class="tower-endless-info">
              <div class="tower-endless-title-row">
                <strong class="serif" style="color:#94fff6">无尽剑碑已开启 · 第 ${nextEndless} 碑【${cfg.name}】</strong>
                ${readyPill}
              </div>
              <span class="mono">推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow} · ${cfg.timeLimitSec}s竞速 · +${bonusStones}灵石 +${bonusQi}修为</span>
            </div>
            <div class="tower-endless-actions">
              ${farmBtn}
              <button class="act-btn gold" type="button" data-trial-go="sword:${nextEndless}" ${isCurrentEndless ? 'disabled' : ''}>${isCurrentEndless ? '激战中' : `挑战第 ${nextEndless} 碑`}</button>
            </div>
          </div>
        `;
      }
      cardsHtml = SWORD_TRIALS.map((cfg) => {
        const isCleared = cfg.stage <= swordCleared;
        const isUnlocked = cfg.stage <= swordCleared + 1;
        const isNextTarget = !isCleared && isUnlocked;
        const isCurrent = activeCh?.mode === 'sword' && activeCh.stage === cfg.stage;
        const recPowNum = getTrialRecommendedPower('sword', cfg.stage);
        const recPow = formatNum(recPowNum);
        const readyPill = !isCleared ? renderReadinessPill(playerPower, recPowNum) : '';
        const filterStyle =
          cfg.hue || (cfg.sat && cfg.sat !== 1)
            ? `filter:hue-rotate(${cfg.hue ?? 0}deg) saturate(${cfg.sat ?? 1})`
            : '';
        const headStatusHtml = isCurrent
          ? `<span class="tower-badge fighting">斩碑中</span>`
          : isCleared
            ? `<span class="tower-cleared-status mono" style="font-size:12px;color:var(--accent-jade-bright);white-space:nowrap">已斩破 · 神通已悟</span>`
            : `${readyPill}${
                isUnlocked
                  ? `<span class="tower-badge next">可试剑</span>`
                  : `<span class="tower-badge locked">剑碑${cfg.stage - 1}碑</span>`
              }`;
        const btnLabel = isCurrent ? '激战中' : isCleared ? '再试剑' : isUnlocked ? '试剑' : '未解锁';

        return `
          <article class="tower-card trial-sword-card ${isCleared ? 'cleared is-cleared' : ''} ${isNextTarget ? 'is-next-target' : ''} ${!isUnlocked ? 'locked' : ''} ${isCurrent ? 'fighting' : ''}">
            <div class="tower-sprite-box">
              <img class="tower-sprite" src="${base}sprites/${cfg.spriteId}.png" alt="${cfg.name}" style="${isUnlocked ? filterStyle : ''}" />
              <span class="tower-stage-num mono">${cfg.timeLimitSec}s限</span>
            </div>
            <div class="tower-card-body">
              <div class="tower-card-head">
                <strong style="color:${isUnlocked ? cfg.color : 'var(--ink-muted)'}">${cfg.name}</strong>
                <div class="tower-head-badges">
                  ${headStatusHtml}
                </div>
              </div>
              <div class="tower-meta-row mono">
                <span>推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow}</span>
                <span>限时 ${cfg.timeLimitSec} 秒</span>
              </div>
              ${
                cfg.unlockRewardText
                  ? `<div class="tower-unlock-line ${isCleared ? 'done' : ''}">${isCleared ? '✓ 已领悟' : '★ 首通领悟'} ${cfg.unlockRewardText}</div>`
                  : ''
              }
              <div class="tower-reward-row">
                ${isCleared ? '' : `<span class="tower-reward-chip gold">首通领悟</span>`}
                <button class="mini-act-btn ${isUnlocked && !isCurrent ? 'gold' : ''}" type="button"
                        data-trial-go="sword:${cfg.stage}" ${!isUnlocked || isCurrent ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            </div>
          </article>
        `;
      }).join('');
    } else {
      ruleBanner = '限时60秒 · 双王夹击 · 首通解锁灵兽/被动与六阶全攻血+15%';
      if (huntCleared >= HUNT_TRIALS.length) {
        const nextEndless = huntCleared + 1;
        const cfg = getHuntTrialConfig(nextEndless);
        const dropMeta = RARITIES[cfg.minDropRarity];
        const recPowNum = getTrialRecommendedPower('hunt', nextEndless);
        const recPow = formatNum(recPowNum);
        const readyPill = renderReadinessPill(playerPower, recPowNum);
        const bonusStones = formatNum(decRound(decMul(getTrialStoneReward('hunt', nextEndless), 1.4)));
        const bonusHerbs = formatNum(decMax(8, decRound(decMul(getFieldMobHerb(cfg.powerScaleFloor), 18))));
        const isCurrentEndless = activeCh?.mode === 'hunt' && activeCh.stage === nextEndless;
        const isCurrentFarm = activeCh?.mode === 'hunt' && activeCh.stage === huntCleared;
        const farmBtn =
          huntCleared > HUNT_TRIALS.length
            ? `<button class="act-btn primary" type="button" data-trial-go="hunt:${huntCleared}" ${isCurrentFarm ? 'disabled' : ''}>${isCurrentFarm ? '重刷中' : `重刷第 ${huntCleared} 阶`}</button>`
            : '';
        extraBar = `
          <div class="tower-endless-bar">
            <div class="tower-endless-info">
              <div class="tower-endless-title-row">
                <strong class="serif" style="color:#ff9e7d">无尽猎场已开启 · 第 ${nextEndless} 阶【${cfg.name}】</strong>
                ${readyPill}
              </div>
              <span class="mono">推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow} · 保底<em style="color:${dropMeta.color};font-style:normal">${dropMeta.name}</em> · +${bonusStones}灵石 +${bonusHerbs}灵草</span>
            </div>
            <div class="tower-endless-actions">
              ${farmBtn}
              <button class="act-btn gold" type="button" data-trial-go="hunt:${nextEndless}" ${isCurrentEndless ? 'disabled' : ''}>${isCurrentEndless ? '激战中' : `挑战第 ${nextEndless} 阶`}</button>
            </div>
          </div>
        `;
      }
      cardsHtml = HUNT_TRIALS.map((cfg) => {
        const isCleared = cfg.stage <= huntCleared;
        const isUnlocked = cfg.stage <= huntCleared + 1;
        const isNextTarget = !isCleared && isUnlocked;
        const isCurrent = activeCh?.mode === 'hunt' && activeCh.stage === cfg.stage;
        const dropMeta = RARITIES[cfg.minDropRarity];
        const recPowNum = getTrialRecommendedPower('hunt', cfg.stage);
        const recPow = formatNum(recPowNum);
        const readyPill = !isCleared ? renderReadinessPill(playerPower, recPowNum) : '';
        const filterA =
          cfg.bossA.hue || (cfg.bossA.sat && cfg.bossA.sat !== 1)
            ? `filter:hue-rotate(${cfg.bossA.hue ?? 0}deg) saturate(${cfg.bossA.sat ?? 1})`
            : '';
        const filterB =
          cfg.bossB.hue || (cfg.bossB.sat && cfg.bossB.sat !== 1)
            ? `filter:hue-rotate(${cfg.bossB.hue ?? 0}deg) saturate(${cfg.bossB.sat ?? 1})`
            : '';
        const headStatusHtml = isCurrent
          ? `<span class="tower-badge fighting">围猎中</span>`
          : isCleared
            ? `<span class="tower-cleared-status mono" style="font-size:12px;color:var(--accent-jade-bright);white-space:nowrap">已首通</span>`
            : `${readyPill}${
                isUnlocked
                  ? `<span class="tower-badge next">可围猎</span>`
                  : `<span class="tower-badge locked">猎场${cfg.stage - 1}阶</span>`
              }`;
        const btnLabel = isCurrent ? '激战中' : isCleared ? '再猎' : isUnlocked ? '出猎' : '未解锁';

        return `
          <article class="tower-card trial-hunt-card ${isCleared ? 'cleared is-cleared' : ''} ${isNextTarget ? 'is-next-target' : ''} ${!isUnlocked ? 'locked' : ''} ${isCurrent ? 'fighting' : ''}">
            <div class="tower-sprite-box twin-box">
              <img class="tower-sprite twin-a" src="${base}sprites/${cfg.bossA.spriteId}.png" alt="${cfg.bossA.name}" style="${isUnlocked ? filterA : ''}" />
              <img class="tower-sprite twin-b" src="${base}sprites/${cfg.bossB.spriteId}.png" alt="${cfg.bossB.name}" style="${isUnlocked ? filterB : ''}" />
              <span class="tower-stage-num mono">双王</span>
            </div>
            <div class="tower-card-body">
              <div class="tower-card-head">
                <strong style="color:${isUnlocked ? cfg.bossA.color : 'var(--ink-muted)'}">${cfg.name}</strong>
                <div class="tower-head-badges">
                  ${headStatusHtml}
                </div>
              </div>
              <div class="tower-meta-row mono">
                <span>推荐 ${cfg.recommendedFloor}层 · 战力 ${recPow}</span>
                <span>${cfg.bossA.name} & ${cfg.bossB.name}</span>
              </div>
              ${
                cfg.unlockRewardText
                  ? `<div class="tower-unlock-line ${isCleared ? 'done' : ''}">${isCleared ? '✓ 已解锁' : '★ 首通解锁'} ${cfg.unlockRewardText}</div>`
                  : ''
              }
              <div class="tower-reward-row">
                <span class="tower-reward-chip" style="color:${dropMeta.color};border-color:${dropMeta.border};background:${dropMeta.bgTint}">保底${dropMeta.name}</span>
                ${isCleared ? '' : `<span class="tower-reward-chip gold">首通解锁</span>`}
                <button class="mini-act-btn ${isUnlocked && !isCurrent ? 'gold' : ''}" type="button"
                        data-trial-go="hunt:${cfg.stage}" ${!isUnlocked || isCurrent ? 'disabled' : ''}>${btnLabel}</button>
              </div>
            </div>
          </article>
        `;
      }).join('');
    }

    const totalCleared =
      Math.min(TOWER_STAGES.length, towerCleared) +
      Math.min(HERB_TRIALS.length, herbCleared) +
      Math.min(SWORD_TRIALS.length, swordCleared) +
      Math.min(HUNT_TRIALS.length, huntCleared);
    const totalStages =
      TOWER_STAGES.length + HERB_TRIALS.length + SWORD_TRIALS.length + HUNT_TRIALS.length;
    const totalEndless =
      Math.max(0, towerCleared - TOWER_STAGES.length) +
      Math.max(0, herbCleared - HERB_TRIALS.length) +
      Math.max(0, swordCleared - SWORD_TRIALS.length) +
      Math.max(0, huntCleared - HUNT_TRIALS.length);
    const headerProgressText =
      totalEndless > 0
        ? `总进度 ${totalCleared}/${totalStages} · 无尽 +${totalEndless}`
        : `总进度 ${totalCleared}/${totalStages}`;
    const trialMode = engine.getTrialMode();
    const modeLabel =
      trialMode === 'auto_next'
        ? '模式：自动推关'
        : trialMode === 'auto_repeat'
          ? '模式：自动重刷'
          : '模式：单次挑战';
    const modeTitle =
      trialMode === 'auto_next'
        ? '通关当前阶后 1s 自动进入下一阶，无需反复打开历练面板（点击切换模式）'
        : trialMode === 'auto_repeat'
          ? '已通关关卡将持续自动重刷当前阶（每轮 Boss 复活 1s，点击切换模式）'
          : '通关一次后立即返回挂机层（点击切换模式）';
    const exitLabel = activeCh?.autoNext
      ? '停止推关'
      : activeCh?.autoRepeat
        ? '停止重刷'
        : '退出试炼';

    const headActionsHtml = `
      <button class="act-btn ${trialMode === 'auto_next' ? 'gold' : trialMode === 'auto_repeat' ? 'primary' : ''}" type="button" data-trial-mode-cycle
              title="${modeTitle}">
        ${modeLabel}
      </button>
      ${
        activeCh !== null
          ? `<button class="act-btn danger-btn" type="button" data-tower-exit>${exitLabel}</button>`
          : ''
      }
      <button class="act-btn" type="button" data-tower-close>关闭</button>
    `;

    const progEl = host.querySelector<HTMLElement>('[data-tower-prog]');
    if (progEl && headerProgressText !== this.lastProgText) {
      this.lastProgText = headerProgressText;
      progEl.textContent = headerProgressText;
    }

    const powerText = `当前战力：${formatNum(playerPower)}`;
    const powerEl = host.querySelector<HTMLElement>('[data-tower-power]');
    if (powerEl && powerText !== this.lastPowerText) {
      this.lastPowerText = powerText;
      powerEl.textContent = powerText;
    }

    const headActionsEl = host.querySelector<HTMLElement>('[data-tower-head-actions]');
    if (headActionsEl && headActionsHtml !== this.lastHeadActionsHtml) {
      this.lastHeadActionsHtml = headActionsHtml;
      headActionsEl.innerHTML = headActionsHtml;
    }

    const tabsEl = host.querySelector<HTMLElement>('[data-trial-tabs]');
    if (tabsEl && tabsHtml !== this.lastTabsHtml) {
      this.lastTabsHtml = tabsHtml;
      tabsEl.innerHTML = tabsHtml;
    }

    const ruleEl = host.querySelector<HTMLElement>('[data-trial-rule]');
    if (ruleEl && ruleBanner !== this.lastRuleText) {
      this.lastRuleText = ruleBanner;
      ruleEl.textContent = ruleBanner;
    }

    const extraEl = host.querySelector<HTMLElement>('[data-trial-extra]');
    if (extraEl && extraBar !== this.lastExtraHtml) {
      this.lastExtraHtml = extraBar;
      extraEl.innerHTML = extraBar;
      extraEl.classList.toggle('hidden', extraBar.length === 0);
    }

    if (gridEl) {
      gridEl.classList.toggle('cols-2', this.activeMode !== 'tower');
      if (cardsHtml !== this.lastGridHtml) {
        this.lastGridHtml = cardsHtml;
        gridEl.innerHTML = cardsHtml;
      }
      gridEl.scrollTop = sameMode ? prevGridScroll : 0;
    }
    if (existingModal) {
      existingModal.scrollTop = sameMode ? prevModalScroll : 0;
    }
  }
}
