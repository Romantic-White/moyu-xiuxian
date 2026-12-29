import { DAO_HEARTS, isValidDaoHeart } from '../game/builds';
import { getAscensionLeapCap, getAscensionStartFloorCap } from '../game/combat';
import type { GameEngine } from '../game/engine';
import {
  calcAscensionPreview,
  canRefundTalentNode,
  computeTalentBonuses,
  findShortestPathToNode,
  getAllocatedNodeCount,
  getAvailableTalentPoints,
  getBranchRefundNodes,
  getChaosInfusionCost,
  getPathTalentCost,
  getSpentTalentPoints,
  planChaosInfusion,
  SECTOR_META,
  TALENT_MECHANIC_CAPS,
  TALENT_TREE,
  type TalentNodeDef,
} from '../game/talents';
import { dismissConfirmModal, showConfirmModal } from './confirmModal';
import { formatMult } from './format';
import { setElementTooltip } from './tooltip';

export class TalentTreeModal {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private tooltipEl: HTMLElement | null = null;
  private ptsBadgeEl: HTMLElement | null = null;
  private ascBtnEl: HTMLButtonElement | null = null;
  private autoAllocBtnEl: HTMLButtonElement | null = null;
  private resetBtnEl: HTMLButtonElement | null = null;
  private statsBodyEl: HTMLElement | null = null;
  private statsPanelEl: HTMLElement | null = null;
  private statsToggleBtnEl: HTMLButtonElement | null = null;
  private statsCollapsed = false;
  private lastMetaSig = '';
  private searchInputEl: HTMLInputElement | null = null;
  private searchCountEl: HTMLElement | null = null;
  private searchNextBtnEl: HTMLButtonElement | null = null;
  private engine: GameEngine | null = null;

  private panX = 0;
  private panY = 0;
  private zoom = 0.72;
  private dragging = false;
  private dragMoved = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private panStartX = 0;
  private panStartY = 0;

  private hoveredId: string | null = null;
  private pendingConfirmNodeId: string | null = null;
  private previewPath: string[] = [];
  private searchMatches: TalentNodeDef[] = [];
  private searchMatchIndex = -1;
  private focusAnimId: number | null = null;
  private cachedNodesRef: string[] | null = null;
  private cachedNodesLen = -1;
  private cachedLastNodeId = '';
  private cachedAllocatedSet = new Set<string>(['origin']);
  private cachedReachableSet = new Set<string>();
  private rafId: number | null = null;
  private needsRedraw = false;
  private resizeObs: ResizeObserver | null = null;
  private stageEl: HTMLElement | null = null;
  private orientationRafId: number | null = null;
  private readonly handleOrientationChange = (): void => {
    if (!this.stageEl) return;
    const stage = this.stageEl;
    this.resizeCanvas(stage);
    if (this.orientationRafId !== null) {
      window.cancelAnimationFrame(this.orientationRafId);
    }
    this.orientationRafId = window.requestAnimationFrame(() => {
      this.orientationRafId = null;
      if (this.stageEl === stage) {
        this.resizeCanvas(stage);
      }
    });
  };
  private width = 960;
  private height = 600;
  private dpr = 1;
  private lastTouchEndAt = 0;

  mount(host: HTMLElement, engine: GameEngine, onClose: () => void): void {
    this.unmount();
    this.engine = engine;
    this.hoveredId = null;
    this.pendingConfirmNodeId = null;
    this.previewPath = [];
    this.searchMatches = [];
    this.searchMatchIndex = -1;

    host.innerHTML = `
      <div class="modal-backdrop talent-backdrop">
        <div class="talent-shell">
          <header class="talent-topbar">
            <div class="talent-left-meta">
              <strong class="serif talent-title">道果星图</strong>
              <span class="talent-pts-badge mono" data-t-pts></span>
            </div>

            <div class="talent-search-wrap">
              <input class="talent-search-input" type="text" placeholder="搜索星点、效果或 #编号（如 出战位 / 会心 / #15）" data-t-search />
              <span class="talent-search-count mono hidden" data-t-match-count></span>
              <button class="talent-mini-btn talent-search-next hidden" type="button" data-tt-search-next title="定位到下一个命中星点">下一个</button>
            </div>

            <div class="talent-tools">
              <button class="talent-mini-btn auto-alloc" type="button" data-t-auto-alloc>一键加点</button>
              <div class="talent-zoom-group" role="group" aria-label="星图缩放">
                <button class="talent-mini-btn talent-zoom-btn" type="button" data-t-zoom-out title="缩小星图">−</button>
                <button class="talent-mini-btn talent-zoom-btn" type="button" data-t-zoom-in title="放大星图">+</button>
              </div>
              <button class="talent-mini-btn" type="button" data-t-overview>总览</button>
              <button class="talent-mini-btn" type="button" data-t-center>起点</button>
              <button class="talent-mini-btn" type="button" data-t-reset>洗点</button>
              <button class="talent-asc-btn" type="button" data-t-ascend></button>
              <button class="talent-mini-btn close-x" type="button" data-t-close>关闭</button>
            </div>
          </header>

          <div class="talent-stage" data-t-stage>
            <canvas class="talent-canvas" data-t-canvas></canvas>
            <aside class="talent-stats-panel" data-t-stats-panel>
              <div class="talent-stats-head">
                <strong>星图属性总览</strong>
                <button class="talent-stats-toggle" type="button" data-t-stats-toggle>收起</button>
              </div>
              <div class="talent-stats-body" data-t-stats-body></div>
            </aside>
            <div class="talent-tooltip hidden" data-t-tip></div>
            <div class="talent-hint-bar" data-t-hint>
              <span class="hint-desktop"><kbd>悬停</kbd> 预览效果与路径</span>
              <span class="hint-desktop"><kbd>左键</kbd> 加点（多星路径二次点击确认）</span>
              <span class="hint-desktop"><kbd>右键</kbd> 退回节点 / 整条星脉</span>
              <span class="hint-desktop"><kbd>拖动 / 滚轮</kbd> 移动缩放</span>
              <span class="hint-mobile"><kbd>单指</kbd> 拖动</span>
              <span class="hint-mobile"><kbd>双指</kbd> 缩放</span>
              <span class="hint-mobile"><kbd>轻点星点</kbd> 查看与加退点</span>
            </div>
          </div>
        </div>
      </div>
    `;

    this.canvas = host.querySelector<HTMLCanvasElement>('[data-t-canvas]');
    this.ctx = this.canvas?.getContext('2d') ?? null;
    this.tooltipEl = host.querySelector<HTMLElement>('[data-t-tip]');
    this.ptsBadgeEl = host.querySelector<HTMLElement>('[data-t-pts]');
    this.ascBtnEl = host.querySelector<HTMLButtonElement>('[data-t-ascend]');
    this.autoAllocBtnEl = host.querySelector<HTMLButtonElement>('[data-t-auto-alloc]');
    this.resetBtnEl = host.querySelector<HTMLButtonElement>('[data-t-reset]');
    this.statsPanelEl = host.querySelector<HTMLElement>('[data-t-stats-panel]');
    this.statsBodyEl = host.querySelector<HTMLElement>('[data-t-stats-body]');
    this.statsToggleBtnEl = host.querySelector<HTMLButtonElement>('[data-t-stats-toggle]');
    this.searchInputEl = host.querySelector<HTMLInputElement>('[data-t-search]');
    this.searchCountEl = host.querySelector<HTMLElement>('[data-t-match-count]');
    this.searchNextBtnEl = host.querySelector<HTMLButtonElement>('[data-tt-search-next]');
    // 手机小屏与矮横屏默认收起左侧属性总览，避免遮挡星图主体（点「展开」随时可看）
    this.setStatsCollapsed(window.innerWidth <= 960 || window.innerHeight <= 540);
    this.lastMetaSig = '';

    const stage = host.querySelector<HTMLElement>('[data-t-stage]');
    if (stage) {
      this.stageEl = stage;
      this.resizeCanvas(stage);
      this.fitOverview();
      this.resizeObs = new ResizeObserver(() => this.resizeCanvas(stage));
      this.resizeObs.observe(stage);
      window.addEventListener('orientationchange', this.handleOrientationChange);
    }

    this.syncHeaderMeta();

    const backdrop = host.querySelector<HTMLElement>('.talent-backdrop');
    backdrop?.addEventListener('click', (ev) => {
      if (ev.target === backdrop) onClose();
    });

    host.querySelector('[data-t-close]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      onClose();
    });
    this.autoAllocBtnEl?.addEventListener('click', () => {
      if (!this.engine) return;
      this.pendingConfirmNodeId = null;
      const res = this.engine.autoAllocateTalents();
      if (res.count > 0) {
        this.engine.sound.playUiUpgrade();
        this.invalidateNodeCache();
        this.previewPath = [];
        this.syncHeaderMeta();
        this.requestDraw();
      }
    });
    this.statsToggleBtnEl?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.setStatsCollapsed(!this.statsCollapsed);
    });
    this.statsPanelEl?.addEventListener('mousedown', (ev) => ev.stopPropagation());
    this.statsPanelEl?.addEventListener('wheel', (ev) => ev.stopPropagation());
    this.statsPanelEl?.addEventListener('touchstart', (ev) => ev.stopPropagation(), { passive: true });
    this.statsPanelEl?.addEventListener('touchmove', (ev) => ev.stopPropagation(), { passive: true });
    this.statsBodyEl?.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-chaos-act]');
      if (!btn || !this.engine) return;
      const act = btn.dataset.chaosAct;
      const res = this.engine.infuseChaosPoints(act === 'all' ? 10000 : 1);
      if (res.levels > 0) {
        this.engine.sound.playUiUpgrade();
        this.invalidateNodeCache();
        this.lastMetaSig = '';
        this.syncHeaderMeta();
        this.requestDraw();
      }
    });
    host.querySelector('[data-t-zoom-in]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.zoomAroundCenter(1.26);
    });
    host.querySelector('[data-t-zoom-out]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.zoomAroundCenter(0.79);
    });
    host.querySelector('[data-t-overview]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.cancelFocusAnimation();
      this.fitOverview();
    });
    host.querySelector('[data-t-center]')?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.cancelFocusAnimation();
      this.panX = this.getVisibleCenterOffsetX();
      this.panY = 0;
      this.zoom = 1.08;
      this.requestDraw();
    });
    this.resetBtnEl?.addEventListener('click', async () => {
      if (!this.engine) return;
      const spent = getSpentTalentPoints(this.engine.save);
      if (spent <= 0) return;
      this.engine.sound.playUiClick();
      const ok = await showConfirmModal({
        title: '重置道果星图',
        message: `确认洗点并返还全部已分配的 ${spent} 点道果？`,
        confirmText: '确认洗点',
        cancelText: '取消',
        danger: true,
      });
      if (!ok || !this.engine) return;
      this.pendingConfirmNodeId = null;
      this.engine.resetTalentTree();
      this.invalidateNodeCache();
      this.previewPath = [];
      this.syncHeaderMeta();
      this.requestDraw();
    });
    this.ascBtnEl?.addEventListener('click', async () => {
      if (!this.engine) return;
      const pv = calcAscensionPreview(this.engine.save);
      if (!pv.canAscend || pv.pointsGain <= 0) return;
      const nextBest = Math.max(this.engine.save.ascensionBestFloor ?? 0, this.engine.save.maxFloor);
      const startCap = getAscensionStartFloorCap(nextBest);
      const leapCap = getAscensionLeapCap(nextBest);
      const pointsDetail =
        pv.recordPointsGain > 0
          ? `破纪录首通 +${pv.recordPointsGain} · 轮回 +${pv.repeatPointsGain}（深潜 ${pv.depthPct}%）`
          : `轮回 +${pv.repeatPointsGain}（当前深潜效率 ${pv.depthPct}%；推至第 ${nextBest} 层享 100% 满额，突破更高层另获丰厚破纪录奖）`;
      const rewardItems: string[] = [
        `永久获得 +${pv.pointsGain} 点道果天赋点（${pointsDetail}）`,
      ];
      if (pv.recordPointsGain > 0) {
        rewardItems.push(`★ 破纪录首通 +${pv.recordPointsGain} 点道果！突破历史新高解锁阶梯爆发奖励`);
      }
      if (pv.isQuotaExhausted) {
        rewardItems.push(
          `本层段圆满轮回已领满 (${pv.bracketUsed}/${pv.bracketQuota}) · 冲至第 ${pv.bracketResetTarget} 层解锁下一阶满额轮回与巨额破纪录道果`
        );
      } else if (pv.willRefreshBracket) {
        rewardItems.push(
          `已跨入第 ${pv.bracketResetTarget} 层新阶，本次飞升后自动刷新 ${pv.bracketQuota}/${pv.bracketQuota} 次圆满轮回额度`
        );
      } else {
        rewardItems.push(
          `本层段圆满轮回额度：已用 ${pv.bracketUsed}/${pv.bracketQuota}（剩 ${pv.bracketRemaining} 次，冲至第 ${pv.bracketResetTarget} 层解锁下一阶刷新）`
        );
      }
      rewardItems.push(
        `轮回独立乘区按历史最高层结算，提升至 ${formatMult(pv.nextAscensionMult)}`,
        `轮回起步：按飞升后实战战力自动折算安全起步层（最高直达第 ${startCap} 层，历史最高层 25% 取整（同步传承对应道行等级））`,
        `轮回疾行：重爬旧层直通妖王并按战力动态跃层，单次最高 +${leapCap} 层（历史最高层 10% 取整（已渡之劫极速必成））`
      );
      const sections: Array<{ heading: string; tone: 'info' | 'keep' | 'reset'; items: string[] }> = [
        {
          heading: '飞升收获',
          tone: 'info',
          items: rewardItems,
        },
      ];
      if (!pv.willRefreshBracket && pv.depthPct < 100 && pv.bracketRemaining > 0) {
        sections.push({
          heading: '深潜效率提醒',
          tone: 'reset',
          items: [
            `当前深潜效率 ${pv.depthPct}%，本次仍消耗 1 次圆满轮回额度（剩 ${pv.bracketRemaining}/${pv.bracketQuota} 次），建议推至历史最高层享 100% 满额`,
          ],
        });
      }
      sections.push(
        {
          heading: '永久保留',
          tone: 'keep',
          items: ['灵根、丹道、淬炼、功法、灵兽、万妖图鉴、四大历练、星图点数'],
        },
        {
          heading: '重置内容',
          tone: 'reset',
          items: ['爬塔层数归至安全起步层、道行境界与修为归零、装备与行囊清空'],
        }
      );
      const ok = await showConfirmModal({
        title: `第 ${this.engine.save.ascensionCount + 1} 次 · 兵解飞升`,
        message: '本轮达历史最高层 50%（最低 50 层）即可飞升；推得越深单次收益呈倍跃升，突破新层阶更可刷新满额轮回额度并领破纪录首通奖。',
        sections,
        confirmText: '确认飞升',
        cancelText: '暂不飞升',
        confirmTone: 'gold',
      });
      if (!ok || !this.engine) return;
      this.pendingConfirmNodeId = null;
      this.engine.performAscension();
      this.invalidateNodeCache();
      this.syncHeaderMeta();
      this.requestDraw();
    });

    this.searchInputEl?.addEventListener('input', () => {
      this.updateSearch(this.searchInputEl?.value ?? '');
    });
    this.searchInputEl?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && this.searchMatches.length > 0) {
        ev.preventDefault();
        this.cycleSearchMatch();
      }
    });
    this.searchNextBtnEl?.addEventListener('click', () => {
      this.engine?.sound.playUiClick();
      this.cycleSearchMatch();
    });

    // 移动端底部节点卡片操作（点亮 / 退回 / 退回整脉 / 关闭）
    this.tooltipEl?.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-tip-act]');
      if (!btn || !this.engine) return;
      const act = btn.dataset.tipAct;
      const nodeId = btn.dataset.nodeId;
      if (act === 'close') {
        this.engine.sound.playUiClick();
        this.hoveredId = null;
        this.pendingConfirmNodeId = null;
        this.previewPath = [];
        this.hideTooltip();
        this.requestDraw();
        return;
      }
      if (!nodeId) return;
      const node = TALENT_TREE.byId.get(nodeId) ?? null;
      if (act === 'alloc' && this.engine.allocateTalentNode(nodeId)) {
        this.engine.sound.playUiUpgrade();
        this.pendingConfirmNodeId = null;
        this.invalidateNodeCache();
        this.syncHeaderMeta();
        if (node) this.updateHoverPreview(node, this.width * 0.5, this.height * 0.5);
        this.requestDraw();
      } else if (act === 'refund' && this.engine.refundTalentNode(nodeId)) {
        this.engine.sound.playUiClick();
        this.pendingConfirmNodeId = null;
        this.invalidateNodeCache();
        this.syncHeaderMeta();
        if (node) this.updateHoverPreview(node, this.width * 0.5, this.height * 0.5);
        this.requestDraw();
      } else if (act === 'refund-branch') {
        await this.promptBranchRefund(nodeId, this.width * 0.5, this.height * 0.5);
      }
    });

    this.bindCanvasEvents();
    this.requestDraw();
  }

  syncHeaderMeta(): void {
    if (!this.engine) return;
    const avail = getAvailableTalentPoints(this.engine.save);
    const spent = getSpentTalentPoints(this.engine.save);
    const nodeCnt = getAllocatedNodeCount(this.engine.save);
    const chaosLv = Math.max(0, Math.floor(this.engine.save.chaosInfusion ?? 0));
    const daoHeart = isValidDaoHeart(this.engine.save.daoHeart) ? this.engine.save.daoHeart : 'none';
    const metaSig = `${avail}:${spent}:${nodeCnt}:${chaosLv}:${daoHeart}:${this.engine.save.maxFloor}:${this.engine.save.ascensionCount ?? 0}:${this.engine.save.ascensionBestFloor ?? 0}:${this.engine.save.ascensionBracketUsed ?? 0}:${this.engine.save.ascensionBracketFloor ?? 0}`;
    if (metaSig === this.lastMetaSig) {
      if (this.needsRedraw || (this.searchMatches.length > 0 && this.rafId === null)) {
        this.requestDraw();
      }
      return;
    }
    this.lastMetaSig = metaSig;
    if (this.ptsBadgeEl) {
      this.ptsBadgeEl.innerHTML = `可用 <strong class="accent-jade">${avail}</strong> · 已耗 <span>${spent}</span>/${TALENT_TREE.totalCost}点 · ${nodeCnt}/${TALENT_TREE.nodes.length - 1}星`;
      setElementTooltip(
        this.ptsBadgeEl,
        '道果星图点数\n通过右上角「兵解飞升」获取\n首次最高层达第 50 层即可开启飞升'
      );
    }
    if (this.resetBtnEl) {
      this.resetBtnEl.disabled = spent <= 0;
    }
    if (this.autoAllocBtnEl) {
      const plan = this.engine.previewAutoAllocateTalents();
      this.autoAllocBtnEl.disabled = plan.count === 0;
      this.autoAllocBtnEl.classList.toggle('ready', plan.count > 0);
      this.autoAllocBtnEl.textContent = plan.count > 0 ? `一键加点 (+${plan.count}星)` : '一键加点';
      setElementTooltip(
        this.autoAllocBtnEl,
        plan.count > 0
          ? `一键星图加点\n按从内到外自动点亮 ${plan.count} 颗星辰\n预计消耗 ${plan.cost} 点道果`
          : '一键星图加点\n可用道果不足，请先通过「兵解飞升」获取'
      );
    }
    if (this.ascBtnEl) {
      const pv = calcAscensionPreview(this.engine.save);
      const noGainBlocked = pv.canAscend && pv.pointsGain <= 0;
      const actionable = pv.canAscend && pv.pointsGain > 0;
      this.ascBtnEl.disabled = !actionable;
      this.ascBtnEl.classList.toggle('ready', actionable);
      this.ascBtnEl.classList.toggle('quota-exhausted', noGainBlocked);
      if (!pv.canAscend) {
        this.ascBtnEl.textContent = `飞升(${this.engine.save.maxFloor}/${pv.minFloorRequired}层)`;
        setElementTooltip(
          this.ascBtnEl,
          `兵解飞升门槛\n本轮需达第 ${pv.minFloorRequired} 层（历史最高 50%，最低 50 层）\n当前本轮最高：第 ${this.engine.save.maxFloor} 层`
        );
      } else if (noGainBlocked) {
        this.ascBtnEl.textContent = `轮回已满 · 冲${pv.bracketResetTarget}层`;
        setElementTooltip(
          this.ascBtnEl,
          `本层段圆满轮回已领满 (${pv.bracketUsed}/${pv.bracketQuota})\n继续冲至第 ${pv.bracketResetTarget} 层\n解锁下一阶满额轮回与巨额破纪录道果`
        );
      } else {
        this.ascBtnEl.textContent =
          pv.recordPointsGain > 0
            ? `兵解飞升 +${pv.pointsGain}点(首通)`
            : `兵解飞升 +${pv.pointsGain}点`;
        const gainLine =
          pv.recordPointsGain > 0
            ? `破纪录首通 +${pv.recordPointsGain} · 轮回 +${pv.repeatPointsGain}`
            : `轮回道果 +${pv.repeatPointsGain}（深潜 ${pv.depthPct}%）`;
        const bracketLine = pv.willRefreshBracket
          ? `突破新阶：飞升后刷新 ${pv.bracketQuota}/${pv.bracketQuota} 次圆满轮回`
          : `圆满轮回：余 ${pv.bracketRemaining}/${pv.bracketQuota} 次（冲 ${pv.bracketResetTarget} 层刷新）`;
        setElementTooltip(
          this.ascBtnEl,
          `兵解飞升 · 预计 +${pv.pointsGain} 道果\n${gainLine}\n轮回乘区：${formatMult(pv.nextAscensionMult)}\n${bracketLine}`
        );
      }
    }
    this.renderStatsSummary();
    this.requestDraw();
  }

  private renderStatsSummary(): void {
    if (!this.engine || !this.statsBodyEl) return;
    const b = computeTalentBonuses(this.engine.save);
    const pct = (v: number): string => {
      const n = v * 100;
      return `+${Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : n.toFixed(1)}%`;
    };

    const multRows: Array<[string, string]> = [];
    if (b.dmgMult.gt(1.0001)) multRows.push(['总攻乘区', formatMult(b.dmgMult)]);
    if (b.dmgMoreMult > 1.0001) multRows.push(['基石真攻', formatMult(b.dmgMoreMult)]);
    if (b.hpMult.gt(1.0001)) multRows.push(['气血乘区', formatMult(b.hpMult)]);
    if (b.skillMult.gt(1.0001)) multRows.push(['神通乘区', formatMult(b.skillMult)]);
    if (b.petMult.gt(1.0001)) multRows.push(['灵兽乘区', formatMult(b.petMult)]);
    if (b.resMult > 1.0001) multRows.push(['修为灵石', pct(b.resMult - 1)]);
    if (b.finalDmgPct > 0) multRows.push(['最终伤害', pct(b.finalDmgPct)]);

    const statRows: Array<[string, string]> = [];
    if (b.critChance > 0) statRows.push(['会心率', pct(b.critChance)]);
    if (b.critMult > 0) statRows.push(['会心伤害', pct(b.critMult)]);
    if (b.atkSpeed > 0) statRows.push(['攻速', pct(b.atkSpeed)]);
    if (b.comboChance > 0) statRows.push(['飞剑连击', pct(b.comboChance)]);
    if (b.penetration > 0) statRows.push(['破甲穿透', pct(b.penetration)]);
    if (b.cdReduce > 0) statRows.push(['冷却缩减', `-${(b.cdReduce * 100).toFixed(1).replace(/\.0$/, '')}%`]);
    if (b.dmgReduce > 0) statRows.push(['御伤减免', pct(b.dmgReduce)]);
    if (b.dodgeChance > 0) statRows.push(['身法闪避', pct(b.dodgeChance)]);
    if (b.lifesteal > 0) statRows.push(['气血吸取', pct(b.lifesteal)]);
    if (b.petSpeedBoost > 0) statRows.push(['灵兽攻速', pct(b.petSpeedBoost)]);
    if (b.dropLuck > 0) statRows.push(['气运掉宝', pct(b.dropLuck)]);

    const C = TALENT_MECHANIC_CAPS;
    const mechRows: Array<[string, string]> = [];
    if (b.maxSkillsBonus > 0) mechRows.push(['主动神通槽', `+${b.maxSkillsBonus} 槽`]);
    if (b.maxPetsBonus > 0) mechRows.push(['灵兽出战位', `+${b.maxPetsBonus} 兽`]);
    if (b.pctHpDmg > 0) mechRows.push(['斩神真伤', `${(b.pctHpDmg * 100).toFixed(1).replace(/\.0$/, '')}% (限${Math.round(C.pctHpDmg * 100)}%)`]);
    if (b.swordIntentPerStack > 0) mechRows.push(['剑意叠层(10层爆发)', `+${(b.swordIntentPerStack * 100).toFixed(1).replace(/\.0$/, '')}%/层 (限${Math.round(C.swordIntentPerStack * 100)}%)`]);
    if (b.bossDmgBonus > 0) mechRows.push(['妖王专属增伤', `${pct(b.bossDmgBonus)} (限${Math.round(C.bossDmgBonus * 100)}%)`]);
    if (b.bossExecutePct > 0) mechRows.push(['妖王斩杀血线', `<${Math.round(b.bossExecutePct * 100)}%血 (限${Math.round(C.bossExecutePct * 100)}%)`]);
    if (b.petCdHaste > 0) mechRows.push(['灵兽出手减冷', `-${b.petCdHaste.toFixed(2).replace(/\.?0+$/, '')}s (限${C.petCdHaste}s)`]);
    if (b.skillPetFollowupChance > 0) mechRows.push(['神通触发灵兽协战', `${Math.round(b.skillPetFollowupChance * 100)}% (限${Math.round(C.skillPetFollowupChance * 100)}%)`]);
    if (b.overhealShieldRatio > 0) mechRows.push(['溢出回血化盾', `${Math.round(b.overhealShieldRatio * 100)}% (限${Math.round(C.overhealShieldRatio * 100)}%)`]);
    if (b.shieldDmgBonus > 0) mechRows.push(['持盾全伤害增幅', `${pct(b.shieldDmgBonus)} (限${Math.round(C.shieldDmgBonus * 100)}%)`]);
    if (b.thornsReflectPct > 0) mechRows.push(['受击金刚反震', `${(b.thornsReflectPct * 100).toFixed(1).replace(/\.0$/, '')}%气血 (限${Math.round(C.thornsReflectPct * 100)}%)`]);
    if (b.critLightningChance > 0) mechRows.push(['会心引落连锁天雷', `${Math.round(b.critLightningChance * 100)}% (限${Math.round(C.critLightningChance * 100)}%)`]);
    if (b.skillEchoChance > 0) mechRows.push(['神通重鸣连发', `${Math.round(b.skillEchoChance * 100)}% (限${Math.round(C.skillEchoChance * 100)}%)`]);
    if (b.bossDoubleLootChance > 0) mechRows.push(['妖王天机双宝', `${Math.round(b.bossDoubleLootChance * 100)}% (限${Math.round(C.bossDoubleLootChance * 100)}%)`]);
    if (b.setEffectMult > 0) mechRows.push(['套装共鸣增幅', `${pct(b.setEffectMult)} (限+${Math.round(C.setEffectMult * 100)}%)`]);
    if (b.extraSlashChance > 0) mechRows.push(['普攻追击剑影', `${Math.round(b.extraSlashChance * 100)}% (限${Math.round(C.extraSlashChance * 100)}%)`]);
    if (b.skillCdRefundChance > 0) mechRows.push(['神通返还45%冷却', `${Math.round(b.skillCdRefundChance * 100)}% (限${Math.round(C.skillCdRefundChance * 100)}%)`]);
    if (b.hpToAtkRatio > 0) mechRows.push(['气血转化攻击', `${(b.hpToAtkRatio * 100).toFixed(1).replace(/\.0$/, '')}% (限${Math.round(C.hpToAtkRatio * 100)}%)`]);
    if (b.offlineMult > 1.0001) mechRows.push(['离线收益倍率', pct(b.offlineMult - 1)]);
    if (b.extraOfflineHours > 0) mechRows.push(['离线时长上限', `+${b.extraOfflineHours} 小时`]);

    const renderPairs = (rows: Array<[string, string]>, tone: string): string =>
      rows
        .map(
          ([k, v]) =>
            `<div class="tstat-row"><span class="tstat-k">${k}</span><strong class="tstat-v mono ${tone}">${v}</strong></div>`
        )
        .join('');

    const sections: string[] = [];
    const daoHeart = isValidDaoHeart(this.engine.save.daoHeart) ? this.engine.save.daoHeart : 'none';
    if (daoHeart !== 'none') {
      const dh = DAO_HEARTS[daoHeart];
      const dhTip = `${dh.name}（${dh.tag}）\n${dh.summary}\n代价：${dh.cons}`.replace(/"/g, '&quot;');
      sections.push(`
        <div class="tstat-sec dao-heart-overview" style="border-color:${dh.color}55" data-tip="${dhTip}">
          <div class="tstat-row">
            <span class="tstat-k">当前道心：<strong style="color:${dh.color}">${dh.name}</strong></span>
            <strong class="tstat-v" style="color:${dh.color}">${dh.tag}</strong>
          </div>
          <div class="tstat-dh-desc">${dh.pros}</div>
        </div>
      `);
    }
    const avail = getAvailableTalentPoints(this.engine.save);
    const chaosLv = b.chaosInfusionLevel;
    const nextChaosCost = getChaosInfusionCost(chaosLv);
    const chaosPlan = planChaosInfusion(avail, chaosLv, 10000);
    const nodeCnt = getAllocatedNodeCount(this.engine.save);
    const treeComplete = nodeCnt >= TALENT_TREE.nodes.length - 1;
    if (chaosLv > 0 || treeComplete || avail >= nextChaosCost) {
      sections.push(`
        <div class="tstat-sec chaos-infusion-box">
          <div class="tstat-sec-title">混沌道果</div>
          <div class="tstat-row">
            <span class="tstat-k">当前阶数</span>
            <strong class="tstat-v mono gold">Lv.${chaosLv}（攻血 ${formatMult(b.chaosInfusionMult)}）</strong>
          </div>
          <div class="chaos-infusion-actions">
            <button class="talent-mini-btn ${avail >= nextChaosCost ? 'auto-alloc ready' : ''}" type="button" data-chaos-act="one" ${avail < nextChaosCost ? 'disabled' : ''}>
              +1阶 · ${nextChaosCost}点
            </button>
            <button class="talent-mini-btn ${chaosPlan.levels > 0 ? 'auto-alloc ready' : ''}" type="button" data-chaos-act="all" ${chaosPlan.levels <= 0 ? 'disabled' : ''}>
              全注入${chaosPlan.levels > 0 ? `(+${chaosPlan.levels})` : ''}
            </button>
          </div>
        </div>
      `);
    }
    if (multRows.length > 0) {
      sections.push(
        `<div class="tstat-sec"><div class="tstat-sec-title">核心独立乘区</div><div class="tstat-grid">${renderPairs(multRows, 'gold')}</div></div>`
      );
    }
    if (statRows.length > 0) {
      sections.push(
        `<div class="tstat-sec"><div class="tstat-sec-title">战斗与掉宝属性</div><div class="tstat-grid">${renderPairs(statRows, 'jade')}</div></div>`
      );
    }
    if (mechRows.length > 0) {
      sections.push(
        `<div class="tstat-sec"><div class="tstat-sec-title">已激活基石机制</div><div class="tstat-mech-list">${renderPairs(mechRows, 'violet')}</div></div>`
      );
    }
    const prevStatsScroll = this.statsBodyEl.scrollTop;
    this.statsBodyEl.innerHTML =
      sections.length > 0
        ? sections.join('')
        : '<div class="tstat-empty">暂未点亮外围星点</div>';
    if (prevStatsScroll > 0) {
      this.statsBodyEl.scrollTop = prevStatsScroll;
    }
  }

  private setStatsCollapsed(collapsed: boolean): void {
    this.statsCollapsed = collapsed;
    this.statsPanelEl?.classList.toggle('collapsed', collapsed);
    if (this.statsToggleBtnEl) {
      this.statsToggleBtnEl.textContent = collapsed ? '展开' : '收起';
    }
  }

  private resizeCanvas(stage: HTMLElement): void {
    if (!this.canvas || !this.ctx) return;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    const rect = stage.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.max(240, Math.floor(rect.width));
    this.height = Math.max(160, Math.floor(rect.height));
    const isCompactViewport =
      window.innerWidth <= 960 ||
      window.innerHeight <= 540 ||
      this.width <= 960 ||
      this.height <= 540;
    if (isCompactViewport && !this.statsCollapsed) {
      this.setStatsCollapsed(true);
    }
    const maxDpr = isCompactViewport ? 1.5 : this.width > 1100 ? 1.75 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.requestDraw();
  }

  private getVisibleCenterOffsetX(): number {
    return !this.statsCollapsed && this.width > 960 && this.height > 540 ? 135 : 0;
  }

  private fitOverview(): void {
    const panelOpen = !this.statsCollapsed && this.width > 960 && this.height > 540;
    const effectiveW = panelOpen ? Math.max(240, this.width - 270) : this.width;
    const minSide = Math.min(effectiveW, this.height);
    this.zoom = Math.max(0.08, Math.min(0.85, (minSide - 56) / 6960));
    this.panX = panelOpen ? 135 : 0;
    this.panY = 0;
    this.requestDraw();
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.width / 2 - this.panX) / this.zoom,
      y: (sy - this.height / 2 - this.panY) / this.zoom,
    };
  }

  private hitTestNode(wx: number, wy: number, isTouch = false): TalentNodeDef | null {
    let best: TalentNodeDef | null = null;
    let bestDist = Infinity;
    const extraPad = isTouch ? 14 / this.zoom : 4 / this.zoom;
    for (const n of TALENT_TREE.nodes) {
      const r =
        n.tier === 'origin' || n.tier === 'keystone'
          ? 26
          : n.tier === 'notable'
            ? 19
            : 14;
      const d = Math.hypot(wx - n.x, wy - n.y);
      if (d <= r + extraPad && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  private zoomAroundCenter(factor: number): void {
    this.cancelFocusAnimation();
    const offsetX = this.getVisibleCenterOffsetX();
    const cx = this.width * 0.5 + offsetX;
    const cy = this.height * 0.5;
    const before = this.screenToWorld(cx, cy);
    this.zoom = Math.max(0.08, Math.min(1.85, this.zoom * factor));
    this.panX = offsetX - before.x * this.zoom;
    this.panY = -before.y * this.zoom;
    this.requestDraw();
  }

  private cancelFocusAnimation(): void {
    if (this.focusAnimId !== null) {
      window.cancelAnimationFrame(this.focusAnimId);
      this.focusAnimId = null;
    }
  }

  private focusNodeSmooth(node: TalentNodeDef): void {
    this.cancelFocusAnimation();
    const startPanX = this.panX;
    const startPanY = this.panY;
    const startZoom = this.zoom;
    const targetZoom = Math.max(this.zoom, 0.85);
    const targetPanX = -node.x * targetZoom + this.getVisibleCenterOffsetX();
    const targetPanY = -node.y * targetZoom;
    const startTime = performance.now();
    const duration = 220;

    const step = (now: number): void => {
      const progress = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - progress, 3);
      this.zoom = startZoom + (targetZoom - startZoom) * ease;
      this.panX = startPanX + (targetPanX - startPanX) * ease;
      this.panY = startPanY + (targetPanY - startPanY) * ease;
      this.requestDraw();
      if (progress < 1) {
        this.focusAnimId = window.requestAnimationFrame(step);
      } else {
        this.focusAnimId = null;
      }
    };
    this.focusAnimId = window.requestAnimationFrame(step);
  }

  private updateSearch(raw: string): void {
    const q = raw.trim().toLowerCase();
    this.searchMatchIndex = -1;
    if (!q) {
      this.searchMatches = [];
      if (this.searchCountEl) {
        this.searchCountEl.textContent = '';
        this.searchCountEl.classList.add('hidden');
      }
      this.searchNextBtnEl?.classList.add('hidden');
      this.requestDraw();
      return;
    }
    this.searchMatches = TALENT_TREE.nodes.filter((n) => {
      if (q.startsWith('#')) {
        return `#${n.num}` === q || `${n.num}`.startsWith(q.slice(1));
      }
      return (
        n.name.toLowerCase().includes(q) ||
        n.desc.toLowerCase().includes(q) ||
        SECTOR_META[n.sector].name.toLowerCase().includes(q)
      );
    });
    // 保持当前视角不动，直接以动态框选标注全部命中星点；点「下一个」再依次聚焦
    if (this.searchCountEl) {
      this.searchCountEl.textContent =
        this.searchMatches.length > 0 ? `0/${this.searchMatches.length}` : '0/0';
      this.searchCountEl.classList.remove('hidden');
      this.searchCountEl.classList.toggle('empty', this.searchMatches.length === 0);
    }
    if (this.searchNextBtnEl) {
      this.searchNextBtnEl.classList.toggle('hidden', this.searchMatches.length === 0);
    }
    this.requestDraw();
  }

  private cycleSearchMatch(): void {
    if (this.searchMatches.length === 0) return;
    this.searchMatchIndex = (this.searchMatchIndex + 1) % this.searchMatches.length;
    if (this.searchCountEl) {
      this.searchCountEl.textContent = `${this.searchMatchIndex + 1}/${this.searchMatches.length}`;
    }
    const target = this.searchMatches[this.searchMatchIndex];
    if (target) {
      this.focusNodeSmooth(target);
    }
  }

  private async promptBranchRefund(nodeId: string, sx: number, sy: number): Promise<void> {
    if (!this.engine) return;
    const branchNodes = getBranchRefundNodes(this.engine.save.talentNodes ?? ['origin'], nodeId);
    if (branchNodes.length <= 1) return;
    const refundPts = getPathTalentCost(branchNodes);
    const ok = await showConfirmModal({
      title: '退回整条星脉',
      message: `退回整条星脉？将退回 ${branchNodes.length} 颗星点并返还 ${refundPts} 道果`,
      confirmText: '确认退回',
      cancelText: '取消',
      danger: true,
    });
    if (!ok || !this.engine) return;
    this.pendingConfirmNodeId = null;
    const refunded = this.engine.refundTalentBranch(nodeId);
    if (refunded > 0) {
      this.invalidateNodeCache();
      this.previewPath = [];
      this.syncHeaderMeta();
      const node = TALENT_TREE.byId.get(nodeId) ?? null;
      this.updateHoverPreview(node, sx, sy);
      this.requestDraw();
    }
  }

  private bindCanvasEvents(): void {
    const canvas = this.canvas;
    if (!canvas) return;

    canvas.addEventListener('mousedown', (ev) => {
      if (ev.button === 0) {
        this.cancelFocusAnimation();
        this.dragging = true;
        this.dragMoved = false;
        this.dragStartX = ev.clientX;
        this.dragStartY = ev.clientY;
        this.panStartX = this.panX;
        this.panStartY = this.panY;
      }
    });

    window.addEventListener('mouseup', this.handleWindowMouseUp);

    canvas.addEventListener('mousemove', (ev) => {
      const rect = canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;

      if (this.dragging) {
        const dx = ev.clientX - this.dragStartX;
        const dy = ev.clientY - this.dragStartY;
        if (Math.hypot(dx, dy) > 4) {
          this.dragMoved = true;
          this.pendingConfirmNodeId = null;
        }
        this.panX = this.panStartX + dx;
        this.panY = this.panStartY + dy;
        this.hideTooltip();
        this.requestDraw();
        return;
      }

      const w = this.screenToWorld(sx, sy);
      const hit = this.hitTestNode(w.x, w.y);
      const nextId = hit?.id ?? null;
      const hoverChanged = nextId !== this.hoveredId;
      this.hoveredId = nextId;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (hoverChanged) {
        this.updateHoverPreview(hit, sx, sy);
        this.requestDraw();
      } else if (hit) {
        this.positionTooltip(sx, sy);
      }
    });

    canvas.addEventListener('mouseleave', () => {
      const hadHover = this.hoveredId !== null || (this.previewPath.length > 0 && !this.pendingConfirmNodeId);
      this.hoveredId = null;
      if (!this.pendingConfirmNodeId) {
        this.previewPath = [];
      }
      this.hideTooltip();
      if (hadHover) this.requestDraw();
    });

    canvas.addEventListener('click', (ev) => {
      if (Date.now() - this.lastTouchEndAt < 450) return;
      if (this.dragMoved || !this.engine) return;
      const rect = canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const w = this.screenToWorld(sx, sy);
      const isCompact = window.innerWidth <= 960;
      const hit = this.hitTestNode(w.x, w.y, isCompact);
      if (!hit) {
        const hadPending = this.pendingConfirmNodeId !== null;
        this.pendingConfirmNodeId = null;
        if (isCompact || hadPending) {
          this.hoveredId = null;
          this.previewPath = [];
          this.hideTooltip();
          this.requestDraw();
        }
        return;
      }
      if (isCompact && this.hoveredId !== hit.id) {
        this.hoveredId = hit.id;
        this.updateHoverPreview(hit, sx, sy);
        this.requestDraw();
        return;
      }
      if (!isCompact) {
        const { allocated } = this.getAllocatedAndReachable();
        if (allocated.has(hit.id)) {
          if (this.pendingConfirmNodeId) {
            this.pendingConfirmNodeId = null;
            this.updateHoverPreview(hit, sx, sy);
            this.requestDraw();
          }
          return;
        }
        const path = findShortestPathToNode(allocated, hit.id);
        const avail = getAvailableTalentPoints(this.engine.save);
        const pathCost = path ? getPathTalentCost(path) : 0;
        if (!path || pathCost > avail) {
          this.pendingConfirmNodeId = null;
          this.updateHoverPreview(hit, sx, sy);
          this.requestDraw();
          return;
        }
        if (path.length > 1) {
          if (this.pendingConfirmNodeId !== hit.id) {
            this.pendingConfirmNodeId = hit.id;
            this.hoveredId = hit.id;
            this.updateHoverPreview(hit, sx, sy);
            this.requestDraw();
            return;
          }
        }
        this.pendingConfirmNodeId = null;
      }
      if (this.engine.allocateTalentNode(hit.id)) {
        this.engine.sound.playUiUpgrade();
        this.pendingConfirmNodeId = null;
        this.invalidateNodeCache();
        this.syncHeaderMeta();
        this.updateHoverPreview(hit, sx, sy);
        this.requestDraw();
      }
    });

    canvas.addEventListener('contextmenu', async (ev) => {
      ev.preventDefault();
      if (!this.engine) return;
      this.pendingConfirmNodeId = null;
      const rect = canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const w = this.screenToWorld(sx, sy);
      const hit = this.hitTestNode(w.x, w.y);
      if (!hit || hit.id === 'origin') return;
      const { allocated } = this.getAllocatedAndReachable();
      if (!allocated.has(hit.id)) return;
      if (canRefundTalentNode(allocated, hit.id)) {
        if (this.engine.refundTalentNode(hit.id)) {
          this.engine.sound.playUiClick();
          this.invalidateNodeCache();
          this.syncHeaderMeta();
          this.updateHoverPreview(hit, sx, sy);
          this.requestDraw();
        }
        return;
      }
      await this.promptBranchRefund(hit.id, sx, sy);
    });

    canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        this.cancelFocusAnimation();
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const before = this.screenToWorld(sx, sy);
        const factor = ev.deltaY < 0 ? 1.12 : 0.89;
        this.zoom = Math.max(0.08, Math.min(1.85, this.zoom * factor));
        this.panX = sx - this.width / 2 - before.x * this.zoom;
        this.panY = sy - this.height / 2 - before.y * this.zoom;
        this.requestDraw();
      },
      { passive: false }
    );

    // 移动端触控单指拖动 + 双指捏合缩放 + 轻触点亮
    let pinchDist = 0;
    let touchMoved = false;
    let touchStartX = 0;
    let touchStartY = 0;
    canvas.addEventListener(
      'touchstart',
      (ev) => {
        this.cancelFocusAnimation();
        if (ev.touches.length === 1) {
          const t = ev.touches[0];
          this.dragging = true;
          touchMoved = false;
          touchStartX = t.clientX;
          touchStartY = t.clientY;
          this.dragStartX = t.clientX;
          this.dragStartY = t.clientY;
          this.panStartX = this.panX;
          this.panStartY = this.panY;
          pinchDist = 0;
        } else if (ev.touches.length === 2) {
          this.dragging = false;
          touchMoved = true;
          const [t0, t1] = [ev.touches[0], ev.touches[1]];
          pinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        }
      },
      { passive: true }
    );
    canvas.addEventListener(
      'touchmove',
      (ev) => {
        ev.preventDefault();
        if (ev.touches.length === 1 && this.dragging) {
          const t = ev.touches[0];
          const dx = t.clientX - this.dragStartX;
          const dy = t.clientY - this.dragStartY;
          if (Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 6) touchMoved = true;
          this.panX = this.panStartX + dx;
          this.panY = this.panStartY + dy;
          this.hideTooltip();
          this.requestDraw();
        } else if (ev.touches.length === 2 && pinchDist > 0) {
          const [t0, t1] = [ev.touches[0], ev.touches[1]];
          const nextDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
          const rect = canvas.getBoundingClientRect();
          const cx = (t0.clientX + t1.clientX) * 0.5 - rect.left;
          const cy = (t0.clientY + t1.clientY) * 0.5 - rect.top;
          const before = this.screenToWorld(cx, cy);
          const scaleFactor = nextDist / pinchDist;
          pinchDist = nextDist;
          this.zoom = Math.max(0.08, Math.min(1.85, this.zoom * scaleFactor));
          this.panX = cx - this.width / 2 - before.x * this.zoom;
          this.panY = cy - this.height / 2 - before.y * this.zoom;
          this.requestDraw();
        }
      },
      { passive: false }
    );
    canvas.addEventListener('touchend', (ev) => {
      this.lastTouchEndAt = Date.now();
      if (!touchMoved && ev.changedTouches.length === 1 && this.engine) {
        const t = ev.changedTouches[0];
        const rect = canvas.getBoundingClientRect();
        const sx = t.clientX - rect.left;
        const sy = t.clientY - rect.top;
        const w = this.screenToWorld(sx, sy);
        const hit = this.hitTestNode(w.x, w.y, true);
        if (hit) {
          if (this.hoveredId === hit.id && this.engine.allocateTalentNode(hit.id)) {
            this.engine.sound.playUiUpgrade();
            this.invalidateNodeCache();
            this.syncHeaderMeta();
          }
          this.hoveredId = hit.id;
          this.updateHoverPreview(hit, sx, sy);
          this.requestDraw();
        } else {
          this.hoveredId = null;
          this.previewPath = [];
          this.hideTooltip();
          this.requestDraw();
        }
      }
      if (ev.touches.length === 0) {
        this.dragging = false;
        pinchDist = 0;
      }
    });
  }

  private handleWindowMouseUp = (): void => {
    this.dragging = false;
  };

  private invalidateNodeCache(): void {
    this.cachedNodesRef = null;
    this.cachedNodesLen = -1;
    this.cachedLastNodeId = '';
  }

  private getAllocatedAndReachable(): { allocated: Set<string>; reachable: Set<string> } {
    const nodes = this.engine?.save.talentNodes ?? null;
    const len = nodes?.length ?? 0;
    const lastId = len > 0 && nodes ? nodes[len - 1] : '';
    if (nodes !== this.cachedNodesRef || len !== this.cachedNodesLen || lastId !== this.cachedLastNodeId) {
      this.cachedNodesRef = nodes;
      this.cachedNodesLen = len;
      this.cachedLastNodeId = lastId;
      const alloc = new Set<string>(nodes ?? ['origin']);
      alloc.add('origin');
      const reach = new Set<string>();
      for (const id of alloc) {
        for (const nb of TALENT_TREE.adj.get(id) ?? []) {
          if (!alloc.has(nb)) reach.add(nb);
        }
      }
      this.cachedAllocatedSet = alloc;
      this.cachedReachableSet = reach;
    }
    return { allocated: this.cachedAllocatedSet, reachable: this.cachedReachableSet };
  }

  private positionTooltip(sx: number, sy: number): void {
    if (!this.tooltipEl) return;
    if (window.innerWidth <= 960) {
      this.tooltipEl.classList.add('mobile-sheet');
      this.tooltipEl.style.left = '';
      this.tooltipEl.style.top = '';
      return;
    }
    this.tooltipEl.classList.remove('mobile-sheet');
    const tipW = this.tooltipEl.offsetWidth || 330;
    const tipH = this.tooltipEl.offsetHeight || 175;
    const rawLeft = sx + 18 + tipW > this.width - 10 ? sx - tipW - 14 : sx + 18;
    const rawTop = sy + 18 + tipH > this.height - 10 ? sy - tipH - 12 : sy + 18;
    const left = Math.max(10, Math.min(this.width - tipW - 10, rawLeft));
    const top = Math.max(10, Math.min(this.height - tipH - 10, rawTop));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private updateHoverPreview(hit: TalentNodeDef | null, sx: number, sy: number): void {
    if (!hit || !this.engine || !this.tooltipEl) {
      if (this.pendingConfirmNodeId && this.engine) {
        const { allocated } = this.getAllocatedAndReachable();
        this.previewPath = findShortestPathToNode(allocated, this.pendingConfirmNodeId) ?? [];
      } else {
        this.previewPath = [];
      }
      this.hideTooltip();
      return;
    }
    const { allocated } = this.getAllocatedAndReachable();
    const isAlloc = allocated.has(hit.id);
    const avail = getAvailableTalentPoints(this.engine.save);
    const path = isAlloc ? null : findShortestPathToNode(allocated, hit.id);
    this.previewPath = path ?? [];
    const pathCost = path ? getPathTalentCost(path) : 0;
    const isMobile = window.innerWidth <= 960;

    const ringNames = [
      '原点',
      '内环',
      '中环',
      '外环',
      '天冠环',
      '星宿域',
      '太初穹顶',
      '鸿蒙星海',
      '混沌星宙',
      '永恒大道穹',
    ];
    const tierLabel =
      hit.tier === 'origin'
        ? '星图原点'
        : hit.tier === 'keystone'
          ? '天道基石'
          : hit.tier === 'notable'
            ? '星宿名宿'
            : '星点';
    const sector = SECTOR_META[hit.sector];

    let statusHtml = '';
    let mobileActionsHtml = '';
    if (hit.id === 'origin') {
      statusHtml = `<div class="tip-status ok">原点常驻激活</div>`;
    } else if (isAlloc) {
      const canRef = canRefundTalentNode(allocated, hit.id);
      if (canRef) {
        statusHtml = `<div class="tip-status ok">${isMobile ? `已激活 · 可退回 ${hit.cost} 点` : `已激活 · 右键可退回 ${hit.cost} 点`}</div>`;
        if (isMobile) {
          mobileActionsHtml = `<button class="talent-mini-btn close-x" type="button" data-tip-act="refund" data-node-id="${hit.id}">退回此点 (+${hit.cost}点)</button>`;
        }
      } else {
        const branchNodes = getBranchRefundNodes(this.engine.save.talentNodes ?? ['origin'], hit.id);
        const branchPts = getPathTalentCost(branchNodes);
        if (branchNodes.length > 1) {
          statusHtml = `<div class="tip-status warn">${isMobile ? `已激活 · 可退回整条星脉（${branchNodes.length}星 · +${branchPts}点）` : `已激活 · 右键可退回整条星脉（${branchNodes.length}星 · +${branchPts}点）`}</div>`;
          if (isMobile) {
            mobileActionsHtml = `<button class="talent-mini-btn close-x" type="button" data-tip-act="refund-branch" data-node-id="${hit.id}">退回整脉 (+${branchPts}点)</button>`;
          }
        } else {
          statusHtml = `<div class="tip-status warn">已激活（被外层星点依赖，请先退外层）</div>`;
        }
      }
    } else if (path && pathCost <= avail) {
      const isPendingConfirm = !isMobile && path.length > 1 && this.pendingConfirmNodeId === hit.id;
      const allocLabel =
        path.length > 1
          ? `连点路径（${path.length}星 · ${pathCost}点）`
          : `点亮此星（${hit.cost}点）`;
      if (isPendingConfirm) {
        statusHtml = `<div class="tip-status confirm-pending">再次点击确认连点 ${path.length} 星（消耗 ${pathCost} 点）</div>`;
      } else if (!isMobile && path.length > 1) {
        statusHtml = `<div class="tip-status ready">左键选中路径（${path.length}星 · ${pathCost}点，二次点击确认）</div>`;
      } else {
        statusHtml = `<div class="tip-status ready">${isMobile ? `可${allocLabel}` : `左键${allocLabel}`}</div>`;
      }
      if (isMobile) {
        mobileActionsHtml = `<button class="talent-mini-btn auto-alloc ready" type="button" data-tip-act="alloc" data-node-id="${hit.id}">${allocLabel}</button>`;
      }
    } else if (path) {
      statusHtml = `<div class="tip-status lack">道果不足（需 ${pathCost} 点，当前可用 ${avail} 点 · 兵解飞升获取）</div>`;
    }

    const mobileFoot = isMobile
      ? `<div class="tip-mobile-actions">${mobileActionsHtml}<button class="talent-mini-btn" type="button" data-tip-act="close">关闭</button></div>`
      : '';

    this.tooltipEl.innerHTML = `
      <div class="tip-head">
        <strong style="color:${sector.color}">${hit.name}</strong>
        <span class="mono tip-id">#${hit.num} · ${tierLabel}</span>
      </div>
      <div class="tip-sector">${sector.name} · ${ringNames[hit.ringTier] ?? ''}${hit.cost > 0 ? ` · 单点 ${hit.cost} 道果` : ''}</div>
      <div class="tip-desc">${hit.desc}</div>
      ${statusHtml}
      ${mobileFoot}
    `;
    this.tooltipEl.classList.remove('hidden');
    this.positionTooltip(sx, sy);
  }

  private hideTooltip(): void {
    this.tooltipEl?.classList.add('hidden');
  }

  resumeIfVisible(): void {
    if (!this.engine || !this.ctx) return;
    if (this.needsRedraw || (this.searchMatches.length > 0 && this.rafId === null)) {
      this.requestDraw();
    }
  }

  private lastSearchPulseDrawAt = 0;

  private requestDraw(): void {
    if (!this.ctx || !this.engine) return;
    if (this.engine.isDisguised()) {
      this.needsRedraw = true;
      return;
    }
    if (this.rafId !== null) return;
    this.needsRedraw = false;
    const tick = (now: number, isPulseLoop: boolean): void => {
      this.rafId = null;
      if (!this.ctx || !this.engine) return;
      if (this.engine.isDisguised()) {
        this.needsRedraw = true;
        return;
      }
      const pulseInterval = this.engine.save.powerSaver ? 100 : 42;
      if (!isPulseLoop || now - this.lastSearchPulseDrawAt >= pulseInterval) {
        this.lastSearchPulseDrawAt = now;
        this.draw(now * 0.001);
      }
      if (this.searchMatches.length > 0 && !this.engine.isDisguised()) {
        this.rafId = window.requestAnimationFrame((nextNow) => tick(nextNow, true));
      }
    };
    this.rafId = window.requestAnimationFrame((now) => tick(now, false));
  }

  private draw(t: number): void {
    const ctx = this.ctx;
    const engine = this.engine;
    if (!ctx || !engine) return;

    const w = this.width;
    const h = this.height;
    const { allocated, reachable } = this.getAllocatedAndReachable();
    const previewSet = new Set<string>(this.previewPath);
    const avail = getAvailableTalentPoints(engine.save);
    const previewCost = getPathTalentCost(this.previewPath);
    const previewAffordable = this.previewPath.length > 0 && previewCost <= avail;

    ctx.save();
    // 深邃星空底
    ctx.fillStyle = '#090e16';
    ctx.fillRect(0, 0, w, h);

    // 微弱静态星尘点缀
    ctx.fillStyle = 'rgba(180, 210, 235, 0.16)';
    for (let i = 0; i < 60; i += 1) {
      const sx = ((i * 197.3) % w);
      const sy = ((i * 131.7) % h);
      ctx.fillRect(Math.floor(sx), Math.floor(sy), i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
    }

    ctx.translate(w / 2 + this.panX, h / 2 + this.panY);
    ctx.scale(this.zoom, this.zoom);

    // 0a. 太虚水墨星云晕光（柔和星宿浑天仪底蕴，不抢星点对比度）
    const nebulaGrad = ctx.createRadialGradient(0, 0, 60, 0, 0, 1780);
    nebulaGrad.addColorStop(0, 'rgba(66, 132, 146, 0.14)');
    nebulaGrad.addColorStop(0.28, 'rgba(84, 72, 144, 0.085)');
    nebulaGrad.addColorStop(0.65, 'rgba(24, 44, 68, 0.05)');
    nebulaGrad.addColorStop(1, 'rgba(9, 14, 22, 0)');
    ctx.fillStyle = nebulaGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 1780, 0, Math.PI * 2);
    ctx.fill();

    const originAura = ctx.createRadialGradient(0, 0, 10, 0, 0, 380);
    originAura.addColorStop(0, 'rgba(242, 193, 90, 0.095)');
    originAura.addColorStop(0.45, 'rgba(104, 240, 207, 0.04)');
    originAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = originAura;
    ctx.beginPath();
    ctx.arc(0, 0, 380, 0, Math.PI * 2);
    ctx.fill();

    // 0. 五大星域背景扇区渐变色块与边界星线（总览一眼区分五大流派方位）
    const sectorWedges: Array<{
      id: 'sword' | 'pet' | 'body' | 'fortune' | 'thunder';
      deg: number;
      rgb: string;
    }> = [
      { id: 'sword', deg: -90, rgb: '88, 224, 186' },
      { id: 'pet', deg: -18, rgb: '120, 224, 143' },
      { id: 'body', deg: 54, rgb: '240, 134, 101' },
      { id: 'fortune', deg: 126, rgb: '242, 193, 90' },
      { id: 'thunder', deg: 198, rgb: '182, 132, 232' },
    ];
    for (const sw of sectorWedges) {
      const startRad = ((sw.deg - 36) * Math.PI) / 180;
      const endRad = ((sw.deg + 36) * Math.PI) / 180;
      const grad = ctx.createRadialGradient(0, 0, 100, 0, 0, 3480);
      grad.addColorStop(0, `rgba(${sw.rgb}, 0.03)`);
      grad.addColorStop(0.24, `rgba(${sw.rgb}, 0.11)`);
      grad.addColorStop(0.76, `rgba(${sw.rgb}, 0.15)`);
      grad.addColorStop(0.95, `rgba(${sw.rgb}, 0.08)`);
      grad.addColorStop(1, `rgba(${sw.rgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 3480, startRad, endRad);
      ctx.closePath();
      ctx.fill();

      // 扇区分界细线
      ctx.strokeStyle = 'rgba(180, 206, 232, 0.15)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(startRad) * 95, Math.sin(startRad) * 95);
      ctx.lineTo(Math.cos(startRad) * 3340, Math.sin(startRad) * 3340);
      ctx.stroke();
    }

    // 1. 九环星盘装饰圆环
    const rings = [268, 425, 620, 875, 1215, 1555, 1910, 2300, 2720, 3180];
    ctx.lineWidth = 1.5;
    for (let i = 0; i < rings.length; i += 1) {
      ctx.strokeStyle =
        i === 9
          ? 'rgba(104, 240, 207, 0.34)'
          : i === 6 || i === 8
            ? 'rgba(242, 193, 90, 0.28)'
            : i === 1 || i === 3 || i === 4 || i === 5 || i === 7
              ? 'rgba(182, 132, 232, 0.24)'
              : 'rgba(120, 165, 195, 0.13)';
      ctx.beginPath();
      ctx.arc(0, 0, rings[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // 1b. 星宿浑天仪虚线星轨与外盘二十四节气细刻度（极低透明度，纯装饰无文字干扰）
    const astrolabeRings = [345, 745, 1385, 2105, 2950];
    ctx.save();
    ctx.lineWidth = 1.25;
    ctx.setLineDash([14, 18]);
    for (let i = 0; i < astrolabeRings.length; i += 1) {
      ctx.strokeStyle =
        i % 2 === 0 ? 'rgba(216, 234, 248, 0.075)' : 'rgba(242, 193, 90, 0.068)';
      ctx.beginPath();
      ctx.arc(0, 0, astrolabeRings[i], 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(216, 232, 248, 0.08)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 24; i += 1) {
      const a = (i * Math.PI) / 12;
      const innerR = i % 2 === 0 ? 3202 : 3218;
      const outerR = 3254;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
      ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
      ctx.stroke();
    }
    ctx.restore();

    const sectorAngles = [
      { id: 'sword' as const, deg: -90 },
      { id: 'pet' as const, deg: -18 },
      { id: 'body' as const, deg: 54 },
      { id: 'fortune' as const, deg: 126 },
      { id: 'thunder' as const, deg: 198 },
    ];
    for (const sa of sectorAngles) {
      const rad = (sa.deg * Math.PI) / 180;
      ctx.strokeStyle = 'rgba(120, 165, 195, 0.09)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(rad) * 3240, Math.sin(rad) * 3240);
      ctx.stroke();

      // 星域外环水印标题（九环总览下醒目清晰）
      const lx = Math.cos(rad) * 3365;
      const ly = Math.sin(rad) * 3365;
      ctx.font = '700 72px "Noto Serif SC", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 9;
      ctx.strokeStyle = 'rgba(6, 10, 16, 0.9)';
      ctx.strokeText(SECTOR_META[sa.id].name, lx, ly);
      ctx.fillStyle = `${SECTOR_META[sa.id].color}dd`;
      ctx.fillText(SECTOR_META[sa.id].name, lx, ly);
    }

    // 计算当前世界视口包围盒（视口裁剪，保证 60fps 丝滑缩放拖拽）
    const padWorld = 60 / this.zoom;
    const minWX = (-w / 2 - this.panX) / this.zoom - padWorld;
    const maxWX = (w / 2 - this.panX) / this.zoom + padWorld;
    const minWY = (-h / 2 - this.panY) / this.zoom - padWorld;
    const maxWY = (h / 2 - this.panY) / this.zoom + padWorld;

    // 2. 绘制星轨连线
    for (const e of TALENT_TREE.edges) {
      const na = TALENT_TREE.byId.get(e.a);
      const nb = TALENT_TREE.byId.get(e.b);
      if (!na || !nb) continue;
      if (
        (na.x < minWX && nb.x < minWX) ||
        (na.x > maxWX && nb.x > maxWX) ||
        (na.y < minWY && nb.y < minWY) ||
        (na.y > maxWY && nb.y > maxWY)
      ) {
        continue;
      }
      const bothAlloc = allocated.has(e.a) && allocated.has(e.b);
      const inPreview =
        (previewSet.has(e.a) || allocated.has(e.a)) &&
        (previewSet.has(e.b) || allocated.has(e.b)) &&
        (previewSet.has(e.a) || previewSet.has(e.b));

      ctx.beginPath();
      ctx.moveTo(na.x, na.y);
      ctx.lineTo(nb.x, nb.y);

      if (bothAlloc) {
        ctx.strokeStyle = '#68f0cf';
        ctx.lineWidth = 2.6;
      } else if (inPreview) {
        ctx.strokeStyle = previewAffordable ? '#f2c15a' : '#e06b65';
        ctx.lineWidth = 2.4;
      } else {
        ctx.strokeStyle = 'rgba(116, 146, 176, 0.28)';
        ctx.lineWidth = 1.25;
      }
      ctx.stroke();
    }

    // 3. 绘制星辰节点（原点 / 小星 / 金色名宿 / 紫色六边形天道基石）
    for (const n of TALENT_TREE.nodes) {
      if (n.x < minWX || n.x > maxWX || n.y < minWY || n.y > maxWY) continue;
      const isAlloc = allocated.has(n.id);
      const isReach = reachable.has(n.id);
      const isPrev = previewSet.has(n.id);
      const isHover = this.hoveredId === n.id;
      const secColor = SECTOR_META[n.sector].color;

      ctx.save();
      ctx.translate(n.x, n.y);

      const canAffordSingle = avail >= n.cost;
      if (n.tier === 'origin') {
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
        g.addColorStop(0, 'rgba(242, 193, 90, 0.5)');
        g.addColorStop(1, 'rgba(242, 193, 90, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#1b1610';
        ctx.strokeStyle = '#f2c15a';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffe599';
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (n.tier === 'keystone') {
        // 复刻参考图招牌紫色/鎏金双环六边形天道基石
        const stroke = isAlloc
          ? '#ffd26b'
          : isPrev
            ? previewAffordable
              ? '#f2c15a'
              : '#eb7365'
            : '#b684e8';
        if (isAlloc || isHover || isPrev) {
          if (this.zoom >= 0.34) {
            const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 34);
            halo.addColorStop(0, isAlloc ? 'rgba(255, 210, 107, 0.45)' : 'rgba(182, 132, 232, 0.35)');
            halo.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = halo;
          } else {
            ctx.fillStyle = isAlloc ? 'rgba(255, 210, 107, 0.22)' : 'rgba(182, 132, 232, 0.18)';
          }
          ctx.beginPath();
          ctx.arc(0, 0, 32, 0, Math.PI * 2);
          ctx.fill();
        }
        this.drawHexagon(ctx, 21, isAlloc ? '#2c1f3d' : '#131626', stroke, 2.4);
        this.drawHexagon(ctx, 14, isAlloc ? secColor : '#1c2038', stroke, 1.4);
      } else if (n.tier === 'notable') {
        const stroke = isAlloc
          ? '#f2c15a'
          : isPrev
            ? previewAffordable
              ? '#f2c15a'
              : '#eb7365'
            : isReach && canAffordSingle
              ? '#68f0cf'
              : '#d9a441';
        ctx.fillStyle = isAlloc ? '#2e2414' : '#121926';
        ctx.strokeStyle = stroke;
        ctx.lineWidth = isAlloc || isHover ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isAlloc ? '#ffd778' : `${secColor}99`;
        ctx.fillRect(-4, -4, 8, 8);
      } else {
        // 普通星点
        const r = isHover ? 9.5 : 7.5;
        ctx.fillStyle = isAlloc
          ? secColor
          : isPrev
            ? previewAffordable
              ? '#f2c15a'
              : '#eb7365'
            : isReach && canAffordSingle
              ? '#1e4240'
              : '#131c2b';
        ctx.strokeStyle = isAlloc
          ? '#ffffff'
          : isPrev
            ? previewAffordable
              ? '#ffe082'
              : '#ff968a'
            : isReach && canAffordSingle
              ? '#58e0ba'
              : 'rgba(148, 178, 210, 0.55)';
        ctx.lineWidth = isAlloc || isHover || isPrev ? 2 : 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 缩放较大或关键节点显示清晰加粗中文名与单点消耗标记（+25% 可读规格）
      if (this.zoom >= 0.62 || isHover || (this.zoom >= 0.22 && (n.tier === 'keystone' || n.tier === 'origin'))) {
        ctx.font = `${n.tier === 'keystone' || n.tier === 'origin' ? '700 15px' : '600 13px'} "PingFang SC", "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const ty = n.tier === 'keystone' || n.tier === 'origin' ? 26 : n.tier === 'notable' ? 19 : 12;
        const label =
          !isAlloc && n.cost > 1 && (n.tier === 'keystone' || n.tier === 'notable' || isHover || this.zoom >= 0.85)
            ? `${n.name} (${n.cost})`
            : n.name;
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(7, 11, 18, 0.92)';
        ctx.strokeText(label, 0, ty);
        ctx.fillStyle = isAlloc ? '#ffe9a8' : isHover ? '#ffffff' : 'rgba(222, 234, 245, 0.92)';
        ctx.fillText(label, 0, ty);
      }

      ctx.restore();
    }

    // 4. 搜索命中节点动态框选覆盖层（不移动视角，按屏幕像素自适应保证总览下同样一眼醒目）
    if (this.searchMatches.length > 0) {
      const invZ = 1 / Math.max(0.08, this.zoom);
      const breath = Math.sin(t * 5.2) * (3.5 * invZ);
      const ripplePhase = (t * 0.85) % 1;
      const lw = Math.max(2.2, 2.4 * invZ);
      const showMatchLabels = this.searchMatches.length <= 16;

      const focusedSearchId =
        this.searchMatchIndex >= 0 ? this.searchMatches[this.searchMatchIndex]?.id ?? null : null;

      for (const n of this.searchMatches) {
        if (n.x < minWX || n.x > maxWX || n.y < minWY || n.y > maxWY) continue;
        const isFocusedMatch = n.id === focusedSearchId;
        const baseHalf = Math.max(
          n.tier === 'keystone' ? 32 : n.tier === 'notable' ? 24 : 18,
          17 * invZ
        );
        const boxR = baseHalf + breath + (isFocusedMatch ? 3 * invZ : 0);
        const arm = boxR * 0.44;

        ctx.save();
        ctx.translate(n.x, n.y);

        // 柔和扩散雷达波纹
        const rippleR = baseHalf * (0.9 + ripplePhase * 1.15);
        ctx.strokeStyle = isFocusedMatch
          ? `rgba(104, 240, 207, ${(1 - ripplePhase) * 0.9})`
          : `rgba(255, 224, 102, ${(1 - ripplePhase) * 0.7})`;
        ctx.lineWidth = Math.max(1.5, (isFocusedMatch ? 2.4 : 1.8) * invZ);
        ctx.beginPath();
        ctx.arc(0, 0, rippleR, 0, Math.PI * 2);
        ctx.stroke();

        // 框内暖金聚光底
        ctx.fillStyle = isFocusedMatch ? 'rgba(104, 240, 207, 0.2)' : 'rgba(255, 214, 102, 0.15)';
        ctx.fillRect(-boxR, -boxR, boxR * 2, boxR * 2);

        // 四角动态狙击框选（先深色描边再鎏金/碧玉亮边）
        const drawBrackets = (color: string, width: number) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = 'square';
          ctx.beginPath();
          // 左上
          ctx.moveTo(-boxR, -boxR + arm);
          ctx.lineTo(-boxR, -boxR);
          ctx.lineTo(-boxR + arm, -boxR);
          // 右上
          ctx.moveTo(boxR - arm, -boxR);
          ctx.lineTo(boxR, -boxR);
          ctx.lineTo(boxR, -boxR + arm);
          // 右下
          ctx.moveTo(boxR, boxR - arm);
          ctx.lineTo(boxR, boxR);
          ctx.lineTo(boxR - arm, boxR);
          // 左下
          ctx.moveTo(-boxR + arm, boxR);
          ctx.lineTo(-boxR, boxR);
          ctx.lineTo(-boxR, boxR - arm);
          ctx.stroke();
        };
        drawBrackets('rgba(6, 10, 16, 0.9)', lw + 2.4 * invZ);
        drawBrackets(isFocusedMatch ? '#68f0cf' : '#ffe066', isFocusedMatch ? lw * 1.25 : lw);

        // 命中数量较少时，直接在框选下方以屏幕自适应清晰字号标出星名
        if (showMatchLabels && this.zoom < 0.62) {
          const fs = Math.round(13.5 * invZ);
          ctx.font = `700 ${fs}px "PingFang SC", "Microsoft YaHei", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 3.2 * invZ;
          ctx.strokeStyle = 'rgba(6, 10, 16, 0.94)';
          const ly = boxR + 4 * invZ;
          ctx.strokeText(n.name, 0, ly);
          ctx.fillStyle = '#fff0a6';
          ctx.fillText(n.name, 0, ly);
        }

        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawHexagon(
    ctx: CanvasRenderingContext2D,
    r: number,
    fill: string,
    stroke: string,
    lineWidth: number
  ): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(a) * r;
      const hy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  unmount(): void {
    dismissConfirmModal();
    this.cancelFocusAnimation();
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.orientationRafId !== null) {
      window.cancelAnimationFrame(this.orientationRafId);
      this.orientationRafId = null;
    }
    this.needsRedraw = false;
    this.pendingConfirmNodeId = null;
    this.searchMatchIndex = -1;
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    this.stageEl = null;
    this.canvas = null;
    this.ctx = null;
    this.tooltipEl = null;
    this.ptsBadgeEl = null;
    this.ascBtnEl = null;
    this.autoAllocBtnEl = null;
    this.resetBtnEl = null;
    this.statsBodyEl = null;
    this.statsPanelEl = null;
    this.statsToggleBtnEl = null;
    this.searchInputEl = null;
    this.searchCountEl = null;
    this.searchNextBtnEl = null;
    this.engine = null;
    this.invalidateNodeCache();
  }
}
