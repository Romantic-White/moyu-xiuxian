import { SECRET_REALMS } from '../game/data';

function clampFloor(value: number, maxFloor: number): number {
  const n = Math.floor(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(maxFloor, n));
}

export class FloorJumpModal {
  private keyHandler: ((ev: KeyboardEvent) => void) | null = null;

  unmount(): void {
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler, true);
      this.keyHandler = null;
    }
  }

  render(
    host: HTMLElement,
    currentFloor: number,
    maxFloor: number,
    onJump: (floor: number) => void,
    onClose: () => void
  ): void {
    this.unmount();

    const safeMax = Math.max(1, Math.floor(maxFloor));
    const safeCurrent = clampFloor(currentFloor, safeMax);
    const realmCount = SECRET_REALMS.length;
    const cycleSpan = realmCount * 10;
    const currentRealmIdx = Math.floor((safeCurrent - 1) / 10) % realmCount;

    const close = (): void => {
      this.unmount();
      onClose();
    };

    const jumpTo = (floor: number): void => {
      const target = clampFloor(floor, safeMax);
      this.unmount();
      onJump(target);
      onClose();
    };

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

    const quickBtnsHtml = quickSteps
      .map(
        (step) => `
        <button class="act-btn floor-step-btn ${step.tone ?? ''}" type="button" data-fj-target="${step.target}" ${step.disabled ? 'disabled' : ''}>
          ${step.label}
        </button>
      `
      )
      .join('');

    const realmsHtml = SECRET_REALMS.map((realm, idx) => {
      const baseFloor = idx * 10 + 1;
      const unlocked = baseFloor <= safeMax;
      const cycle = unlocked && safeMax > cycleSpan ? Math.floor((safeMax - baseFloor) / cycleSpan) : 0;
      const targetFloor = unlocked ? baseFloor + cycle * cycleSpan : baseFloor;
      const isCurrent = idx === currentRealmIdx;
      const floorLabel = cycle > 0 ? `第 ${targetFloor} 层 · ${cycle + 1}轮` : `第 ${targetFloor} 层`;
      const tooltip = unlocked
        ? `${realm.name}（第 ${targetFloor}-${targetFloor + 9} 层）`
        : `需最高抵达第 ${baseFloor} 层解锁`;

      return `
        <button
          class="floor-realm-btn ${isCurrent ? 'current' : ''} ${unlocked ? '' : 'locked'}"
          type="button"
          data-fj-target="${targetFloor}"
          style="--realm-accent:${realm.accent}"
          title="${tooltip}"
          ${unlocked ? '' : 'disabled'}
        >
          <span class="floor-realm-name">${realm.name}</span>
          <span class="floor-realm-floor mono">${floorLabel}</span>
        </button>
      `;
    }).join('');

    host.innerHTML = `
      <div class="modal-backdrop floor-jump-backdrop" data-fj-backdrop>
        <div class="modal-card floor-jump-modal" role="dialog" aria-modal="true" aria-label="快速选层与秘境直达">
          <div class="modal-head-row">
            <div class="floor-jump-title-wrap">
              <h2 class="serif">秘境选层</h2>
              <span class="version-tag mono">当前第 ${safeCurrent} 层 / 最高已达第 ${safeMax} 层</span>
            </div>
            <button class="act-btn" type="button" data-fj-close>关闭</button>
          </div>

          <div class="floor-jump-quick">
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
              <strong>二十四大秘境直达</strong>
              <span class="mono">${safeMax > cycleSpan ? '已自动定位各秘境最高已解锁轮回层' : '每 10 层切换一处秘境'}</span>
            </div>
            <div class="floor-realm-grid">
              ${realmsHtml}
            </div>
          </div>
        </div>
      </div>
    `;

    const backdrop = host.querySelector<HTMLElement>('[data-fj-backdrop]');
    backdrop?.addEventListener('click', (ev) => {
      if (ev.target === backdrop) close();
    });

    host.querySelector('[data-fj-close]')?.addEventListener('click', close);

    host.querySelectorAll<HTMLButtonElement>('[data-fj-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const target = Number(btn.dataset.fjTarget);
        if (Number.isFinite(target) && target >= 1) {
          jumpTo(target);
        }
      });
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

    this.keyHandler = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        close();
      }
    };
    window.addEventListener('keydown', this.keyHandler, true);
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
