import type { GameEngine } from '../game/engine';
import {
  calcAscensionPreview,
  canRefundTalentNode,
  findShortestPathToNode,
  getAllocatedNodeCount,
  getAvailableTalentPoints,
  getPathTalentCost,
  getSpentTalentPoints,
  SECTOR_META,
  TALENT_TREE,
  type TalentNodeDef,
} from '../game/talents';

export class TalentTreeModal {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private tooltipEl: HTMLElement | null = null;
  private ptsBadgeEl: HTMLElement | null = null;
  private ascBtnEl: HTMLButtonElement | null = null;
  private searchInputEl: HTMLInputElement | null = null;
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
  private previewPath: string[] = [];
  private searchMatches: TalentNodeDef[] = [];
  private searchCursor = 0;
  private rafId: number | null = null;
  private resizeObs: ResizeObserver | null = null;
  private width = 960;
  private height = 600;
  private dpr = 1;

  mount(host: HTMLElement, engine: GameEngine, onClose: () => void): void {
    this.unmount();
    this.engine = engine;
    this.hoveredId = null;
    this.previewPath = [];
    this.searchMatches = [];
    this.searchCursor = 0;

    host.innerHTML = `
      <div class="modal-backdrop talent-backdrop">
        <div class="talent-shell">
          <header class="talent-topbar">
            <div class="talent-left-meta">
              <strong class="serif talent-title">道果星图</strong>
              <span class="talent-pts-badge mono" data-t-pts></span>
            </div>

            <div class="talent-search-wrap">
              <input class="talent-search-input" type="text" placeholder="搜索名称、效果 或 #编号（如：出战槽、出战位、会心、#15）" data-t-search />
              <button class="talent-mini-btn" type="button" data-t-prev title="上一个匹配">‹</button>
              <button class="talent-mini-btn" type="button" data-t-next title="下一个匹配">›</button>
            </div>

            <div class="talent-tools">
              <button class="talent-mini-btn" type="button" data-t-overview>总览</button>
              <button class="talent-mini-btn" type="button" data-t-center>起点</button>
              <button class="talent-mini-btn" type="button" data-t-reset>洗点</button>
              <button class="talent-asc-btn" type="button" data-t-ascend></button>
              <button class="talent-mini-btn close-x" type="button" data-t-close>关闭</button>
            </div>
          </header>

          <div class="talent-stage" data-t-stage>
            <canvas class="talent-canvas" data-t-canvas></canvas>
            <div class="talent-tooltip hidden" data-t-tip></div>
            <div class="talent-hint-bar">
              <span><kbd>悬停</kbd> 预览效果与路径</span>
              <span><kbd>左键</kbd> 加点 / 连点路径</span>
              <span><kbd>右键</kbd> 退回节点</span>
              <span><kbd>拖动 / 滚轮</kbd> 移动缩放</span>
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
    this.searchInputEl = host.querySelector<HTMLInputElement>('[data-t-search]');

    const stage = host.querySelector<HTMLElement>('[data-t-stage]');
    if (stage) {
      this.resizeCanvas(stage);
      // 默认聚焦太初原点附近（清晰展示内/中环星点与中文名，避免一进门缩太小看不清）
      this.panX = 0;
      this.panY = 0;
      this.zoom = 0.96;
      this.resizeObs = new ResizeObserver(() => this.resizeCanvas(stage));
      this.resizeObs.observe(stage);
    }

    this.syncHeaderMeta();

    host.querySelector('[data-t-close]')?.addEventListener('click', onClose);
    host.querySelector('[data-t-overview]')?.addEventListener('click', () => this.fitOverview());
    host.querySelector('[data-t-center]')?.addEventListener('click', () => {
      this.panX = 0;
      this.panY = 0;
      this.zoom = 1.08;
    });
    host.querySelector('[data-t-reset]')?.addEventListener('click', () => {
      if (!this.engine) return;
      if (getSpentTalentPoints(this.engine.save) <= 0) return;
      if (window.confirm('确认重置道果星图并返还全部已分配点数？')) {
        this.engine.resetTalentTree();
        this.syncHeaderMeta();
      }
    });
    this.ascBtnEl?.addEventListener('click', () => {
      if (!this.engine) return;
      const pv = calcAscensionPreview(this.engine.save);
      if (!pv.canAscend) return;
      const msg =
        `确认进行第 ${this.engine.save.ascensionCount + 1} 次【兵解飞升】？\n\n` +
        `• 永久获得 +${pv.pointsGain} 点道果天赋点\n` +
        `• 轮回独立乘区提升至 ×${pv.nextAscensionMult.toFixed(2)}\n` +
        `• 保留：道行境界、全部装备/功法/灵兽/灵根/丹药、妖兽图鉴与已点星图\n` +
        `• 重置：当前爬塔层数回到第 1 层重新爽快横推`;
      if (window.confirm(msg)) {
        this.engine.performAscension();
        this.syncHeaderMeta();
      }
    });

    this.searchInputEl?.addEventListener('input', () => {
      this.updateSearch(this.searchInputEl?.value ?? '');
    });
    host.querySelector('[data-t-prev]')?.addEventListener('click', () => this.jumpSearch(-1));
    host.querySelector('[data-t-next]')?.addEventListener('click', () => this.jumpSearch(1));

    this.bindCanvasEvents();
    this.startLoop();
  }

  syncHeaderMeta(): void {
    if (!this.engine) return;
    const avail = getAvailableTalentPoints(this.engine.save);
    const spent = getSpentTalentPoints(this.engine.save);
    const nodeCnt = getAllocatedNodeCount(this.engine.save);
    if (this.ptsBadgeEl) {
      this.ptsBadgeEl.innerHTML = `可用 <strong class="accent-jade">${avail}</strong> · 已耗 <span>${spent}</span>/${TALENT_TREE.totalCost}点 · ${nodeCnt}/${TALENT_TREE.nodes.length - 1}星`;
    }
    if (this.ascBtnEl) {
      const pv = calcAscensionPreview(this.engine.save);
      this.ascBtnEl.disabled = !pv.canAscend;
      this.ascBtnEl.classList.toggle('ready', pv.canAscend);
      this.ascBtnEl.textContent = pv.canAscend
        ? `兵解飞升 +${pv.pointsGain}点`
        : `飞升(${this.engine.save.maxFloor}/${pv.minFloorRequired}层)`;
      this.ascBtnEl.title = pv.canAscend
        ? `保留境界/装备/图鉴，重置层数并永久获 +${pv.pointsGain} 道果与轮回乘区 ×${pv.nextAscensionMult.toFixed(2)}`
        : `最高层数达到第 ${pv.minFloorRequired} 层即可兵解飞升`;
    }
  }

  private resizeCanvas(stage: HTMLElement): void {
    if (!this.canvas || !this.ctx) return;
    const rect = stage.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(240, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private fitOverview(): void {
    const minSide = Math.min(this.width, this.height);
    this.zoom = Math.max(0.14, Math.min(0.65, (minSide - 64) / 3680));
    this.panX = 0;
    this.panY = 0;
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.width / 2 - this.panX) / this.zoom,
      y: (sy - this.height / 2 - this.panY) / this.zoom,
    };
  }

  private hitTestNode(wx: number, wy: number): TalentNodeDef | null {
    let best: TalentNodeDef | null = null;
    let bestDist = Infinity;
    for (const n of TALENT_TREE.nodes) {
      const r =
        n.tier === 'origin' || n.tier === 'keystone'
          ? 26
          : n.tier === 'notable'
            ? 19
            : 14;
      const d = Math.hypot(wx - n.x, wy - n.y);
      if (d <= r + 4 / this.zoom && d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  private updateSearch(raw: string): void {
    const q = raw.trim().toLowerCase();
    if (!q) {
      this.searchMatches = [];
      this.searchCursor = 0;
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
    this.searchCursor = 0;
    if (this.searchMatches.length > 0) {
      this.focusNode(this.searchMatches[0]);
    }
  }

  private jumpSearch(delta: number): void {
    if (this.searchMatches.length === 0) return;
    this.searchCursor =
      (this.searchCursor + delta + this.searchMatches.length) % this.searchMatches.length;
    this.focusNode(this.searchMatches[this.searchCursor]);
  }

  private focusNode(node: TalentNodeDef): void {
    this.zoom = Math.max(1.08, this.zoom);
    this.panX = -node.x * this.zoom;
    this.panY = -node.y * this.zoom;
  }

  private bindCanvasEvents(): void {
    const canvas = this.canvas;
    if (!canvas) return;

    canvas.addEventListener('mousedown', (ev) => {
      if (ev.button === 0) {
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
        if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
        this.panX = this.panStartX + dx;
        this.panY = this.panStartY + dy;
        this.hideTooltip();
        return;
      }

      const w = this.screenToWorld(sx, sy);
      const hit = this.hitTestNode(w.x, w.y);
      this.hoveredId = hit?.id ?? null;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      this.updateHoverPreview(hit, sx, sy);
    });

    canvas.addEventListener('mouseleave', () => {
      this.hoveredId = null;
      this.previewPath = [];
      this.hideTooltip();
    });

    canvas.addEventListener('click', (ev) => {
      if (this.dragMoved || !this.engine) return;
      const rect = canvas.getBoundingClientRect();
      const w = this.screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
      const hit = this.hitTestNode(w.x, w.y);
      if (!hit) return;
      if (this.engine.allocateTalentNode(hit.id)) {
        this.syncHeaderMeta();
        this.updateHoverPreview(hit, ev.clientX - rect.left, ev.clientY - rect.top);
      }
    });

    canvas.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (!this.engine) return;
      const rect = canvas.getBoundingClientRect();
      const w = this.screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top);
      const hit = this.hitTestNode(w.x, w.y);
      if (!hit) return;
      if (this.engine.refundTalentNode(hit.id)) {
        this.syncHeaderMeta();
        this.updateHoverPreview(hit, ev.clientX - rect.left, ev.clientY - rect.top);
      }
    });

    canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const before = this.screenToWorld(sx, sy);
        const factor = ev.deltaY < 0 ? 1.12 : 0.89;
        this.zoom = Math.max(0.12, Math.min(1.85, this.zoom * factor));
        this.panX = sx - this.width / 2 - before.x * this.zoom;
        this.panY = sy - this.height / 2 - before.y * this.zoom;
      },
      { passive: false }
    );
  }

  private handleWindowMouseUp = (): void => {
    this.dragging = false;
  };

  private updateHoverPreview(hit: TalentNodeDef | null, sx: number, sy: number): void {
    if (!hit || !this.engine || !this.tooltipEl) {
      this.previewPath = [];
      this.hideTooltip();
      return;
    }
    const allocated = new Set<string>(this.engine.save.talentNodes ?? ['origin']);
    allocated.add('origin');
    const isAlloc = allocated.has(hit.id);
    const avail = getAvailableTalentPoints(this.engine.save);
    const path = isAlloc ? null : findShortestPathToNode(allocated, hit.id);
    this.previewPath = path ?? [];
    const pathCost = path ? getPathTalentCost(path) : 0;

    const ringNames = ['原点', '内环', '中环', '外环', '天冠环', '星宿域', '太初穹顶'];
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
    if (hit.id === 'origin') {
      statusHtml = `<div class="tip-status ok">原点常驻激活</div>`;
    } else if (isAlloc) {
      const canRef = canRefundTalentNode(allocated, hit.id);
      statusHtml = canRef
        ? `<div class="tip-status ok">已激活 · 右键可退回 ${hit.cost} 点</div>`
        : `<div class="tip-status warn">已激活（被外层星点依赖，请先退外层）</div>`;
    } else if (path && pathCost <= avail) {
      statusHtml = `<div class="tip-status ready">左键点亮${path.length > 1 ? `最省路径（${path.length} 星，共耗 ${pathCost} 点）` : `（消耗 ${hit.cost} 点）`}</div>`;
    } else if (path) {
      statusHtml = `<div class="tip-status lack">道果不足（需 ${pathCost} 点，当前可用 ${avail} 点）</div>`;
    }

    this.tooltipEl.innerHTML = `
      <div class="tip-head">
        <strong style="color:${sector.color}">${hit.name}</strong>
        <span class="mono tip-id">#${hit.num} · ${tierLabel}</span>
      </div>
      <div class="tip-sector">${sector.name} · ${ringNames[hit.ringTier] ?? ''}${hit.cost > 0 ? ` · 单点 ${hit.cost} 道果` : ''}</div>
      <div class="tip-desc">${hit.desc}</div>
      ${statusHtml}
    `;
    this.tooltipEl.classList.remove('hidden');

    const tipW = 270;
    const tipH = 120;
    const left = sx + 18 + tipW > this.width ? Math.max(10, sx - tipW - 14) : sx + 18;
    const top = sy + 18 + tipH > this.height ? Math.max(10, sy - tipH - 12) : sy + 18;
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private hideTooltip(): void {
    this.tooltipEl?.classList.add('hidden');
  }

  private startLoop(): void {
    const tick = (now: number): void => {
      this.draw(now * 0.001);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private draw(t: number): void {
    const ctx = this.ctx;
    const engine = this.engine;
    if (!ctx || !engine) return;

    const w = this.width;
    const h = this.height;
    const allocated = new Set<string>(engine.save.talentNodes ?? ['origin']);
    allocated.add('origin');
    const previewSet = new Set<string>(this.previewPath);
    const searchSet = new Set<string>(this.searchMatches.map((n) => n.id));
    const avail = getAvailableTalentPoints(engine.save);
    const previewCost = getPathTalentCost(this.previewPath);
    const previewAffordable = this.previewPath.length > 0 && previewCost <= avail;

    // 找出所有相邻可点亮节点（用于浅青高亮呼吸环）
    const reachable = new Set<string>();
    for (const id of allocated) {
      for (const nb of TALENT_TREE.adj.get(id) ?? []) {
        if (!allocated.has(nb)) reachable.add(nb);
      }
    }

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

    // 1. 12 层同心星盘装饰圆环与 POE 阶梯环域标注（600 星巨型星座盘，离原点越远消耗越高）
    const rings = [125, 248, 355, 485, 605, 775, 925, 1045, 1262, 1368, 1595, 1720];
    ctx.lineWidth = 1.1;
    for (let i = 0; i < rings.length; i += 1) {
      ctx.strokeStyle =
        i === 2 || i === 4 || i === 6 || i === 8 || i === 10
          ? 'rgba(182, 132, 232, 0.20)'
          : i === 7 || i === 11
            ? 'rgba(242, 193, 90, 0.18)'
            : 'rgba(120, 165, 195, 0.10)';
      ctx.beginPath();
      ctx.arc(0, 0, rings[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // 环域费用刻度水印（沿左上角对角线轻轻标出）
    const zoneLabels = [
      { r: 225, txt: '内环 · 1-2点' },
      { r: 440, txt: '中环 · 2-5点' },
      { r: 695, txt: '外环 · 3-8点' },
      { r: 965, txt: '天冠环 · 4-10点' },
      { r: 1265, txt: '星宿域 · 6-15点' },
      { r: 1560, txt: '太初穹顶 · 9-22点' },
    ];
    ctx.font = '600 18px "JetBrains Mono", "PingFang SC", sans-serif';
    ctx.fillStyle = 'rgba(170, 196, 224, 0.44)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelAng = (-126 * Math.PI) / 180;
    for (const zl of zoneLabels) {
      ctx.fillText(zl.txt, Math.cos(labelAng) * zl.r, Math.sin(labelAng) * zl.r);
    }

    const sectorAngles = [
      { id: 'sword' as const, deg: -90 },
      { id: 'pet' as const, deg: -18 },
      { id: 'body' as const, deg: 54 },
      { id: 'fortune' as const, deg: 126 },
      { id: 'thunder' as const, deg: 198 },
    ];
    for (const sa of sectorAngles) {
      const rad = (sa.deg * Math.PI) / 180;
      ctx.strokeStyle = 'rgba(120, 165, 195, 0.08)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(rad) * 1745, Math.sin(rad) * 1745);
      ctx.stroke();

      // 星域外环水印标题
      const lx = Math.cos(rad) * 1815;
      const ly = Math.sin(rad) * 1815;
      ctx.font = '700 28px "Noto Serif SC", "PingFang SC", sans-serif';
      ctx.fillStyle = `${SECTOR_META[sa.id].color}bb`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(SECTOR_META[sa.id].name, lx, ly);
    }

    // 计算当前世界视口包围盒（601 节点视口裁剪，保证 60fps 丝滑缩放拖拽）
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
    const pulse = 0.5 + 0.5 * Math.sin(t * 4);
    for (const n of TALENT_TREE.nodes) {
      if (n.x < minWX || n.x > maxWX || n.y < minWY || n.y > maxWY) continue;
      const isAlloc = allocated.has(n.id);
      const isReach = reachable.has(n.id);
      const isPrev = previewSet.has(n.id);
      const isHover = this.hoveredId === n.id;
      const isMatch = searchSet.has(n.id);
      const secColor = SECTOR_META[n.sector].color;

      ctx.save();
      ctx.translate(n.x, n.y);

      if (isMatch) {
        ctx.strokeStyle = `rgba(242, 193, 90, ${0.55 + pulse * 0.45})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, (n.tier === 'keystone' ? 30 : 20) + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
      }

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
          const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 34);
          halo.addColorStop(0, isAlloc ? 'rgba(255, 210, 107, 0.45)' : 'rgba(182, 132, 232, 0.35)');
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, 34, 0, Math.PI * 2);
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
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('mouseup', this.handleWindowMouseUp);
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    this.canvas = null;
    this.ctx = null;
    this.tooltipEl = null;
    this.ptsBadgeEl = null;
    this.ascBtnEl = null;
    this.searchInputEl = null;
    this.engine = null;
  }
}
