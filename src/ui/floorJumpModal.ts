import { SECRET_REALMS } from '../game/data';

function clampFloor(value: number, maxFloor: number): number {
  const n = Math.floor(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(maxFloor, n));
}

export class FloorJumpModal {
  private mountedHost: HTMLElement | null = null;
  private onJumpCb: ((floor: number) => void) | null = null;
  private onCloseCb: (() => void) | null = null;
  private safeMax = 1;

  unmount(): void {
    this.mountedHost = null;
    this.onJumpCb = null;
    this.onCloseCb = null;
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

    this.safeMax = safeMax;
    this.onJumpCb = onJump;
    this.onCloseCb = onClose;

    const atMin = safeCurrent <= 1;
    const atMax = safeCurrent >= safeMax;

    const quickSteps: Array<{ label: string; target: number; disabled: boolean; tone?: string }> = [
      { label: '回第1层', target: 1, disabled: atMin },
      { label: '-100', target: Math.max(1, safeCurrent - 100), disabled: atMin },
      { label: '-10', target: Math.max(1, safeCurrent - 10), disabled: atMin },
      { label: '+10', target: Math.min(safeMax, safeCurrent + 10), disabled: atMax },
      { label: '+100', target: Math.min(safeMax, safeCurrent + 100), disabled: atMax },
      { label: '直达最高层', target: safeMax, disabled: atMax, tone: 'gold' },
    ];

    const realmStates = SECRET_REALMS.map((realm, idx) => {
      const baseFloor = idx * 10 + 1;
      const unlocked = baseFloor <= safeMax;
      const cycle = unlocked && safeMax > cycleSpan ? Math.floor((safeMax - baseFloor) / cycleSpan) : 0;
      const targetFloor = unlocked ? baseFloor + cycle * cycleSpan : baseFloor;
      const isCurrent = idx === currentRealmIdx;
      const floorLabel = cycle > 0 ? `第 ${targetFloor} 层 · ${cycle + 1}轮` : `第 ${targetFloor} 层`;
      const tooltip = unlocked
        ? `${realm.name}（第 ${targetFloor}-${targetFloor + 9} 层）`
        : `抵达第 ${baseFloor} 层解锁`;
      return { realm, unlocked, targetFloor, isCurrent, floorLabel, tooltip };
    });

    const badgeText = `当前第 ${safeCurrent} 层 / 最高已达第 ${safeMax} 层`;
    const realmSubText =
      safeMax > cycleSpan ? '已自动定位各秘境最高已解锁轮回层' : '每 10 层切换一处秘境';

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
        if (btn.dataset.fjTarget !== targetStr) btn.dataset.fjTarget = targetStr;
        if (btn.disabled !== step.disabled) btn.disabled = step.disabled;
      });

      const inputEl = existingBackdrop.querySelector<HTMLInputElement>('[data-fj-input]');
      if (inputEl) {
        const maxStr = String(safeMax);
        if (inputEl.max !== maxStr) inputEl.max = maxStr;
        if (document.activeElement !== inputEl) {
          const curStr = String(safeCurrent);
          if (inputEl.value !== curStr) inputEl.value = curStr;
        }
      }

      const realmSubEl = existingBackdrop.querySelector<HTMLElement>('[data-fj-realm-sub]');
      if (realmSubEl && realmSubEl.textContent !== realmSubText) {
        realmSubEl.textContent = realmSubText;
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
        if (btn.title !== st.tooltip) btn.title = st.tooltip;
        const floorEl = btn.querySelector<HTMLElement>('.floor-realm-floor');
        if (floorEl && floorEl.textContent !== st.floorLabel) {
          floorEl.textContent = st.floorLabel;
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
        <button class="act-btn floor-step-btn ${step.tone ?? ''}" type="button" data-fj-target="${step.target}" ${step.disabled ? 'disabled' : ''}>
          ${step.label}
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
          title="${st.tooltip}"
          ${st.unlocked ? '' : 'disabled'}
        >
          <span class="floor-realm-name">${st.realm.name}</span>
          <span class="floor-realm-floor mono">${st.floorLabel}</span>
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

          <form class="floor-jump-input-row" data-fj-form>
            <label class="floor-jump-input-label" for="floor-jump-number">直达层数</label>
            <input
              id="floor-jump-number"
              class="floor-jump-input mono"
              type="number"
              inputmode="numeric"
              min="1"
              max="${safeMax}"
              value="${safeCurrent}"
              data-fj-input
            />
            <button class="act-btn primary" type="submit" data-fj-submit>跳转</button>
          </form>

          <div class="floor-realm-section">
            <div class="floor-realm-section-head">
              <strong>二十八大秘境直达</strong>
              <span class="mono" data-fj-realm-sub>${realmSubText}</span>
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
      const cb = this.onCloseCb;
      this.unmount();
      cb?.();
    };

    const jumpTo = (floor: number): void => {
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
      const targetBtn = el.closest<HTMLButtonElement>('[data-fj-target]');
      if (targetBtn && !targetBtn.disabled) {
        const target = Number(targetBtn.dataset.fjTarget);
        if (Number.isFinite(target) && target >= 1) {
          jumpTo(target);
        }
      }
    });

    const inputEl = host.querySelector<HTMLInputElement>('[data-fj-input]');
    const formEl = host.querySelector<HTMLFormElement>('[data-fj-form]');
    formEl?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const raw = Number(inputEl?.value);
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
