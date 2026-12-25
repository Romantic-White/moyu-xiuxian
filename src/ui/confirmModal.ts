export type ConfirmSectionTone = 'reset' | 'keep' | 'info';

export interface ConfirmModalSection {
  heading: string;
  tone?: ConfirmSectionTone;
  items: string[];
}

export interface ConfirmModalOptions {
  title: string;
  message?: string;
  sections?: ConfirmModalSection[];
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  confirmTone?: 'primary' | 'gold' | 'danger';
}

let activeDismiss: (() => void) | null = null;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 统一修仙风格确认弹窗（挂在 document.body 顶层，支持 Esc / 点击遮罩 / 按钮确认与取消）
 */
export function showConfirmModal(opts: ConfirmModalOptions): Promise<boolean> {
  if (activeDismiss) {
    activeDismiss();
    activeDismiss = null;
  }

  return new Promise<boolean>((resolve) => {
    const confirmText = opts.confirmText ?? '确认';
    const cancelText = opts.cancelText ?? '取消';
    const confirmBtnClass = opts.danger
      ? 'danger-btn'
      : opts.confirmTone === 'danger'
        ? 'danger-btn'
        : opts.confirmTone === 'gold'
          ? 'gold'
          : 'primary';

    const sectionsHtml =
      opts.sections && opts.sections.length > 0
        ? `<div class="confirm-sections">${opts.sections
            .map((sec) => {
              const tone: ConfirmSectionTone = sec.tone ?? 'info';
              const itemsHtml = sec.items
                .map((item) => `<li>${escapeHtml(item)}</li>`)
                .join('');
              return `
                <section class="confirm-section tone-${tone}">
                  <div class="confirm-section-head">${escapeHtml(sec.heading)}</div>
                  <ul class="confirm-list">${itemsHtml}</ul>
                </section>
              `;
            })
            .join('')}</div>`
        : '';

    const messageHtml = opts.message
      ? `<p class="confirm-message">${escapeHtml(opts.message)}</p>`
      : '';

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop confirm-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card confirm-modal ${opts.danger ? 'is-danger' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(opts.title)}">
        <div class="modal-head-row confirm-head">
          <h2 class="serif">${escapeHtml(opts.title)}</h2>
        </div>
        ${messageHtml}
        ${sectionsHtml}
        <div class="modal-actions confirm-actions">
          <button class="act-btn" type="button" data-confirm-cancel>${escapeHtml(cancelText)}</button>
          <button class="act-btn ${confirmBtnClass}" type="button" data-confirm-ok>${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;

    let settled = false;
    const finish = (result: boolean): void => {
      if (settled) return;
      settled = true;
      window.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      if (activeDismiss === dismissAsCancel) {
        activeDismiss = null;
      }
      resolve(result);
    };

    const dismissAsCancel = (): void => finish(false);
    activeDismiss = dismissAsCancel;

    const onKeyDown = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        finish(false);
      }
    };

    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        finish(false);
      }
    });

    const cancelBtn = backdrop.querySelector<HTMLButtonElement>('[data-confirm-cancel]');
    const okBtn = backdrop.querySelector<HTMLButtonElement>('[data-confirm-ok]');

    cancelBtn?.addEventListener('click', () => finish(false));
    okBtn?.addEventListener('click', () => finish(true));

    window.addEventListener('keydown', onKeyDown, true);
    document.body.appendChild(backdrop);

    // 危险操作默认聚焦取消，常规操作聚焦确认，防止误触回车
    if (opts.danger) {
      cancelBtn?.focus();
    } else {
      okBtn?.focus();
    }
  });
}
