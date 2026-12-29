import { getActiveSoundSynth } from '../game/audio';
import { getRealmEcologyBySlot } from '../game/builds';
import { roundToNiceStep } from '../game/combat';
import { ELEMENT_ROOTS, GEAR_SETS, SECRET_REALMS } from '../game/data';
import { setElementTooltip } from './tooltip';

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampFloor(value: number, maxFloor: number): number {
  const n = Math.floor(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(maxFloor, n));
}

function calcPctTargetFloor(pct: number, maxFloor: number): number {
  return clampFloor(Math.round((maxFloor * pct) / 100), maxFloor);
}

const PCT_PRESETS = [10, 25, 50, 75, 90, 95] as const;

export class FloorJumpModal {
  private mountedHost: HTMLElement | null = null;
  private onJumpCb: ((floor: number) => void) | null = null;
  private onCloseCb: (() => void) | null = null;
  private safeMax = 1;
  private lastCurrentFloor = 1;
  private selectedCycle: number | null = null;

  unmount(): void {
    this.mountedHost = null;
    this.onJumpCb = null;
    this.onCloseCb = null;
    this.selectedCycle = null;
  }

  render(
    host: HTMLElement,
    currentFloor: number,
    maxFloor: number,
    onJump: (floor: number) => void,
    onClose: () => void
  ): void {
    const safeMax = Math.max(1, Math.floor(maxFloor));
    const safeCurrent = clampFloor(currentFloor, safeMax);
    const realmCount = SECRET_REALMS.length;
    const cycleSpan = realmCount * 10;
    const currentRealmIdx = Math.floor((safeCurrent - 1) / 10) % realmCount;
    const maxCycleNum = Math.floor((safeMax - 1) / cycleSpan) + 1;
    const currentCycleNum = Math.floor((safeCurrent - 1) / cycleSpan) + 1;

    if (this.selectedCycle === null) {
      this.selectedCycle = currentCycleNum;
    } else {
      this.selectedCycle = Math.max(1, Math.min(maxCycleNum, this.selectedCycle));
    }
    const activeCycle = this.selectedCycle;

    this.safeMax = safeMax;
    this.lastCurrentFloor = safeCurrent;
    this.onJumpCb = onJump;
    this.onCloseCb = onClose;

    const atMin = safeCurrent <= 1;
    const atMax = safeCurrent >= safeMax;
    const usePctSteps = safeMax > 500;
    const smallStep = usePctSteps ? Math.max(10, roundToNiceStep(safeMax * 0.01)) : 10;
    const bigStep = usePctSteps ? Math.max(smallStep * 2, roundToNiceStep(safeMax * 0.1)) : 100;

    const quickSteps: Array<{ label: string; target: number; disabled: boolean; tone?: string; title: string }> = [
      { label: '回第1层', target: 1, disabled: atMin, title: '回到第 1 层' },
      {
        label: usePctSteps ? '-10%' : '-100',
        target: Math.max(1, safeCurrent - bigStep),
        disabled: atMin,
        title: `后退 ${bigStep} 层（至第 ${Math.max(1, safeCurrent - bigStep)} 层）`,
      },
      {
        label: usePctSteps ? '-1%' : '-10',
        target: Math.max(1, safeCurrent - smallStep),
        disabled: atMin,
        title: `后退 ${smallStep} 层（至第 ${Math.max(1, safeCurrent - smallStep)} 层）`,
      },
      {
        label: usePctSteps ? '+1%' : '+10',
        target: Math.min(safeMax, safeCurrent + smallStep),
        disabled: atMax,
        title: `前进 ${smallStep} 层（至第 ${Math.min(safeMax, safeCurrent + smallStep)} 层）`,
      },
      {
        label: usePctSteps ? '+10%' : '+100',
        target: Math.min(safeMax, safeCurrent + bigStep),
        disabled: atMax,
        title: `前进 ${bigStep} 层（至第 ${Math.min(safeMax, safeCurrent + bigStep)} 层）`,
      },
      { label: '直达最高层', target: safeMax, disabled: atMax, tone: 'gold', title: `直达第 ${safeMax} 层` },
    ];

    const pctButtons = PCT_PRESETS.map((pct) => {
      const target = calcPctTargetFloor(pct, safeMax);
      return {
        pct,
        target,
        isCurrent: target === safeCurrent,
        floorLabel: `第${target}层`,
      };
    });

    const curPct = Math.max(1, Math.min(100, Math.round((safeCurrent / safeMax) * 100)));

    const cycleOffset = (activeCycle - 1) * cycleSpan;
    const cycleStartFloor = cycleOffset + 1;
    const cycleEndFloor = Math.min(safeMax, activeCycle * cycleSpan);

    const realmStates = SECRET_REALMS.map((realm, idx) => {
      const targetFloor = cycleOffset + idx * 10 + 1;
      const unlocked = targetFloor <= safeMax;
      const isCurrent = activeCycle === currentCycleNum && idx === currentRealmIdx;
      const floorLabel = activeCycle > 1 ? `第 ${targetFloor} 层 · ${activeCycle}轮` : `第 ${targetFloor} 层`;
      const eco = getRealmEcologyBySlot(idx);
      const elemMeta = ELEMENT_ROOTS[eco.element];
      const setTags = eco.featuredSets.map((sid) => GEAR_SETS[sid].tag).join('/');
      const setNames = eco.featuredSets.map((sid) => GEAR_SETS[sid].name).join(' / ');
      const ecoShort = `${elemMeta.glyph} · ${setTags}UP`;
      const ecoTip = `${eco.realmName} · ${elemMeta.glyph}灵秘境\n${eco.bonusLabel}\n定向套装 UP：${setNames}`;
      const tooltip = unlocked
        ? `${realm.name}（第 ${targetFloor}-${Math.min(safeMax, targetFloor + 9)} 层）\n${eco.bonusLabel}\n定向套装 UP：${setNames}`
        : `抵达第 ${targetFloor} 层解锁\n${eco.bonusLabel}\n定向套装 UP：${setNames}`;
      return {
        realm,
        unlocked,
        targetFloor,
        isCurrent,
        floorLabel,
        tooltip,
        ecoShort,
        ecoTip,
        elemColor: elemMeta.color,
      };
    });

    const badgeText = `当前第 ${safeCurrent} 层 (${curPct}%) / 最高第 ${safeMax} 层`;
    const realmSubText =
      safeMax > cycleSpan
        ? `当前查看第 ${activeCycle}/${maxCycleNum} 轮回 (${cycleStartFloor}~${cycleEndFloor}层)`
        : '每 10 层切换一处秘境';

    const cycleBarHtml =
      safeMax > cycleSpan
        ? `
          <button class="floor-cycle-btn ${activeCycle === 1 ? 'active' : ''}" type="button" data-fj-cycle="1">第 1 轮回 (1~${cycleSpan})</button>
          <div class="floor-cycle-stepper">
            <button class="floor-cycle-step-btn" type="button" data-fj-cycle-step="-1" ${activeCycle <= 1 ? 'disabled' : ''} title="上一轮回">◀</button>
            <span class="floor-cycle-indicator mono">轮回 ${activeCycle} / ${maxCycleNum} (${cycleStartFloor}~${cycleEndFloor}层)</span>
            <button class="floor-cycle-step-btn" type="button" data-fj-cycle-step="1" ${activeCycle >= maxCycleNum ? 'disabled' : ''} title="下一轮回">▶</button>
          </div>
          <button class="floor-cycle-btn ${activeCycle === maxCycleNum ? 'active' : ''}" type="button" data-fj-cycle="${maxCycleNum}">最新轮回</button>
        `
        : '';

    const existingBackdrop = host.querySelector<HTMLElement>('[data-fj-backdrop]');
    if (this.mountedHost === host && existingBackdrop) {
      const badgeEl = existingBackdrop.querySelector<HTMLElement>('[data-fj-badge]');
      if (badgeEl && badgeEl.textContent !== badgeText) {
        badgeEl.textContent = badgeText;
      }

      const quickBtns = existingBackdrop.querySelectorAll<HTMLButtonElement>('[data-fj-quick] [data-fj-target]');
      quickSteps.forEach((step, idx) => {
        const btn = quickBtns[idx];
        if (!btn) return;
        const targetStr = String(step.target);
        if (btn.textContent?.trim() !== step.label) btn.textContent = step.label;
        if (btn.dataset.fjTarget !== targetStr) btn.dataset.fjTarget = targetStr;
        setElementTooltip(btn, step.title);
        if (btn.disabled !== step.disabled) btn.disabled = step.disabled;
      });

      const pctBtns = existingBackdrop.querySelectorAll<HTMLButtonElement>('[data-fj-pcts] [data-fj-target]');
      pctButtons.forEach((p, idx) => {
        const btn = pctBtns[idx];
        if (!btn) return;
        const targetStr = String(p.target);
        if (btn.dataset.fjTarget !== targetStr) btn.dataset.fjTarget = targetStr;
        btn.classList.toggle('current', p.isCurrent);
        if (btn.disabled !== p.isCurrent) btn.disabled = p.isCurrent;
        const flEl = btn.querySelector<HTMLElement>('.fj-pct-floor');
        if (flEl && flEl.textContent !== p.floorLabel) flEl.textContent = p.floorLabel;
      });

      const inputEl = existingBackdrop.querySelector<HTMLInputElement>('[data-fj-input]');
      const sliderEl = existingBackdrop.querySelector<HTMLInputElement>('[data-fj-slider]');
      const sliderValEl = existingBackdrop.querySelector<HTMLElement>('[data-fj-slider-val]');
      if (inputEl && document.activeElement !== inputEl && document.activeElement !== sliderEl) {
        const curStr = String(safeCurrent);
        if (inputEl.value !== curStr) inputEl.value = curStr;
        if (sliderEl && sliderEl.value !== String(curPct)) sliderEl.value = String(curPct);
        if (sliderValEl) sliderValEl.textContent = `${curPct}%`;
      }

      const realmSubEl = existingBackdrop.querySelector<HTMLElement>('[data-fj-realm-sub]');
      if (realmSubEl && realmSubEl.textContent !== realmSubText) {
        realmSubEl.textContent = realmSubText;
      }

      const cycleBarEl = existingBackdrop.querySelector<HTMLElement>('[data-fj-cycle-bar]');
      if (cycleBarEl) {
        cycleBarEl.classList.toggle('hidden', safeMax <= cycleSpan);
        if (cycleBarEl.innerHTML !== cycleBarHtml) {
          cycleBarEl.innerHTML = cycleBarHtml;
        }
      }

      const gridEl = existingBackdrop.querySelector<HTMLElement>('.floor-realm-grid');
      const prevScroll = gridEl?.scrollTop ?? 0;
      const realmBtns = existingBackdrop.querySelectorAll<HTMLButtonElement>('.floor-realm-grid .floor-realm-btn');
      realmStates.forEach((st, idx) => {
        const btn = realmBtns[idx];
        if (!btn) return;
        const targetStr = String(st.targetFloor);
        if (btn.dataset.fjTarget !== targetStr) btn.dataset.fjTarget = targetStr;
        btn.classList.toggle('current', st.isCurrent);
        btn.classList.toggle('locked', !st.unlocked);
        if (btn.disabled !== !st.unlocked) btn.disabled = !st.unlocked;
        setElementTooltip(btn, st.tooltip);
        const floorEl = btn.querySelector<HTMLElement>('.floor-realm-floor');
        if (floorEl && floorEl.textContent !== st.floorLabel) {
          floorEl.textContent = st.floorLabel;
        }
        const ecoEl = btn.querySelector<HTMLElement>('.fj-realm-eco');
        if (ecoEl) {
          if (ecoEl.textContent !== st.ecoShort) ecoEl.textContent = st.ecoShort;
          setElementTooltip(ecoEl, st.ecoTip);
        }
      });
      if (gridEl) {
        gridEl.scrollTop = prevScroll;
      }
      return;
    }

    const quickBtnsHtml = quickSteps
      .map(
        (step) => `
        <button class="act-btn floor-step-btn ${step.tone ?? ''}" type="button" data-fj-target="${step.target}" title="${step.title}" ${step.disabled ? 'disabled' : ''}>
          ${step.label}
        </button>
      `
      )
      .join('');

    const pctBtnsHtml = pctButtons
      .map(
        (p) => `
        <button class="floor-pct-btn ${p.isCurrent ? 'current' : ''}" type="button" data-fj-target="${p.target}" ${p.isCurrent ? 'disabled' : ''}>
          <strong class="mono">${p.pct}%</strong>
          <small class="fj-pct-floor mono">${p.floorLabel}</small>
        </button>
      `
      )
      .join('');

    const realmsHtml = realmStates
      .map(
        (st) => `
        <button
          class="floor-realm-btn ${st.isCurrent ? 'current' : ''} ${st.unlocked ? '' : 'locked'}"
          type="button"
          data-fj-target="${st.targetFloor}"
          style="--realm-accent:${st.realm.accent}"
          data-tip="${escapeAttr(st.tooltip)}"
          ${st.unlocked ? '' : 'disabled'}
        >
          <span class="floor-realm-name">${st.realm.name}</span>
          <span class="floor-realm-floor mono">${st.floorLabel}</span>
          <span class="fj-realm-eco" style="--eco-col:${st.elemColor};color:${st.elemColor}" data-tip="${escapeAttr(st.ecoTip)}">${st.ecoShort}</span>
        </button>
      `
      )
      .join('');

    host.innerHTML = `
      <div class="modal-backdrop floor-jump-backdrop" data-fj-backdrop>
        <div class="modal-card floor-jump-modal" role="dialog" aria-modal="true" aria-label="快速选层与秘境直达">
          <div class="modal-head-row">
            <div class="floor-jump-title-wrap">
              <h2 class="serif">秘境选层</h2>
              <span class="version-tag mono" data-fj-badge>${badgeText}</span>
            </div>
            <button class="act-btn" type="button" data-fj-close>关闭</button>
          </div>

          <div class="floor-jump-quick" data-fj-quick>
            ${quickBtnsHtml}
          </div>

          <div class="floor-jump-pct-grid" data-fj-pcts>
            ${pctBtnsHtml}
          </div>

          <form class="floor-jump-input-row" data-fj-form>
            <div class="floor-jump-slider-wrap">
              <span class="floor-jump-input-label">按比例</span>
              <input
                class="floor-jump-slider"
                type="range"
                min="1"
                max="100"
                step="1"
                value="${curPct}"
                data-fj-slider
                aria-label="按百分比选择层数"
              />
              <span class="floor-jump-slider-val mono" data-fj-slider-val>${curPct}%</span>
            </div>
            <div class="floor-jump-direct-wrap">
              <label class="floor-jump-input-label" for="floor-jump-number">直达</label>
              <input
                id="floor-jump-number"
                class="floor-jump-input mono"
                type="text"
                inputmode="decimal"
                placeholder="层数或如 60%"
                value="${safeCurrent}"
                data-fj-input
              />
              <button class="act-btn primary" type="submit" data-fj-submit>跳转</button>
            </div>
          </form>

          <div class="floor-realm-section">
            <div class="floor-realm-section-head">
              <strong>二十八大秘境直达</strong>
              <span class="mono" data-fj-realm-sub>${realmSubText}</span>
            </div>
            <div class="floor-cycle-bar ${safeMax <= cycleSpan ? 'hidden' : ''}" data-fj-cycle-bar>
              ${cycleBarHtml}
            </div>
            <div class="floor-realm-grid">
              ${realmsHtml}
            </div>
          </div>
        </div>
      </div>
    `;

    this.mountedHost = host;

    const close = (): void => {
      getActiveSoundSynth()?.playUiClick();
      const cb = this.onCloseCb;
      this.unmount();
      cb?.();
    };

    const jumpTo = (floor: number): void => {
      getActiveSoundSynth()?.playUiClick();
      const target = clampFloor(floor, this.safeMax);
      const cb = this.onJumpCb;
      this.unmount();
      cb?.(target);
    };

    const backdrop = host.querySelector<HTMLElement>('[data-fj-backdrop]');
    backdrop?.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        close();
        return;
      }
      const el = ev.target as HTMLElement;
      if (el.closest('[data-fj-close]')) {
        close();
        return;
      }
      const cycleBtn = el.closest<HTMLButtonElement>('[data-fj-cycle]');
      if (cycleBtn && !cycleBtn.disabled) {
        const nextCycle = Number(cycleBtn.dataset.fjCycle);
        if (Number.isFinite(nextCycle) && this.mountedHost && this.onJumpCb && this.onCloseCb) {
          getActiveSoundSynth()?.playUiTab();
          this.selectedCycle = nextCycle;
          this.render(this.mountedHost, this.lastCurrentFloor, this.safeMax, this.onJumpCb, this.onCloseCb);
        }
        return;
      }
      const cycleStepBtn = el.closest<HTMLButtonElement>('[data-fj-cycle-step]');
      if (cycleStepBtn && !cycleStepBtn.disabled) {
        const delta = Number(cycleStepBtn.dataset.fjCycleStep);
        if (Number.isFinite(delta) && this.mountedHost && this.onJumpCb && this.onCloseCb) {
          getActiveSoundSynth()?.playUiTab();
          this.selectedCycle = (this.selectedCycle ?? 1) + delta;
          this.render(this.mountedHost, this.lastCurrentFloor, this.safeMax, this.onJumpCb, this.onCloseCb);
        }
        return;
      }
      const targetBtn = el.closest<HTMLButtonElement>('[data-fj-target]');
      if (targetBtn && !targetBtn.disabled) {
        const target = Number(targetBtn.dataset.fjTarget);
        if (Number.isFinite(target) && target >= 1) {
          jumpTo(target);
        }
      }
    });

    const inputEl = host.querySelector<HTMLInputElement>('[data-fj-input]');
    const sliderEl = host.querySelector<HTMLInputElement>('[data-fj-slider]');
    const sliderValEl = host.querySelector<HTMLElement>('[data-fj-slider-val]');

    sliderEl?.addEventListener('input', () => {
      const pct = Math.max(1, Math.min(100, Number(sliderEl.value) || 1));
      const target = calcPctTargetFloor(pct, this.safeMax);
      if (sliderValEl) sliderValEl.textContent = `${pct}%`;
      if (inputEl) inputEl.value = String(target);
    });

    inputEl?.addEventListener('input', () => {
      const rawText = inputEl.value.trim();
      let target = NaN;
      if (rawText.endsWith('%')) {
        const p = Number(rawText.slice(0, -1));
        if (Number.isFinite(p)) target = calcPctTargetFloor(Math.max(1, Math.min(100, p)), this.safeMax);
      } else {
        target = Number(rawText);
      }
      if (Number.isFinite(target) && target >= 1) {
        const pct = Math.max(1, Math.min(100, Math.round((clampFloor(target, this.safeMax) / this.safeMax) * 100)));
        if (sliderEl) sliderEl.value = String(pct);
        if (sliderValEl) sliderValEl.textContent = `${pct}%`;
      }
    });

    const formEl = host.querySelector<HTMLFormElement>('[data-fj-form]');
    formEl?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const rawText = (inputEl?.value ?? '').trim();
      if (rawText.endsWith('%')) {
        const p = Number(rawText.slice(0, -1));
        if (Number.isFinite(p)) {
          jumpTo(calcPctTargetFloor(Math.max(0, Math.min(100, p)), this.safeMax));
          return;
        }
      }
      const raw = Number(rawText);
      if (!Number.isFinite(raw) || raw < 1) {
        jumpTo(1);
        return;
      }
      jumpTo(raw);
    });
  }
}

export function showFloorJumpModal(
  host: HTMLElement,
  currentFloor: number,
  maxFloor: number,
  onJump: (floor: number) => void,
  onClose: () => void
): FloorJumpModal {
  const modal = new FloorJumpModal();
  modal.render(host, currentFloor, maxFloor, onJump, onClose);
  return modal;
}
