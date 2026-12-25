const SHOW_DELAY_MS = 160;
const FAST_SWITCH_DELAY_MS = 45;
const FAST_SWITCH_WINDOW_MS = 140;
const VIEWPORT_PAD = 10;
const ANCHOR_GAP = 9;
const WIDE_TARGET_THRESHOLD = 240;

const BOSS_OVERLAY_SELECTOR = '.boss-screen, .boss-overlay';

let initialized = false;
let tooltipEl: HTMLDivElement | null = null;
let activeTarget: HTMLElement | null = null;
let pendingTarget: HTMLElement | null = null;
let showTimer: number | null = null;
let visible = false;
let lastHideAt = 0;
let lastPointerX = 0;
let lastPointerY = 0;
let lastTriggerMode: 'pointer' | 'focus' = 'pointer';
let disabledProbeRaf: number | null = null;
let lastMoveRawTarget: Element | null = null;

function isInsideBossOverlay(el: Element): boolean {
  return Boolean(el.closest(BOSS_OVERLAY_SELECTOR));
}

function liftSingleTitle(el: HTMLElement): string {
  if (el.hasAttribute('title')) {
    const raw = el.getAttribute('title') ?? '';
    el.removeAttribute('title');
    const trimmed = raw.trim();
    if (trimmed) {
      el.setAttribute('data-tip', trimmed);
    } else {
      el.removeAttribute('data-tip');
    }
    return trimmed;
  }
  return (el.getAttribute('data-tip') ?? '').trim();
}

/**
 * 向上查找最近的提示宿主，同时沿祖先链把原生 title 统一提升为 data-tip，
 * 避免剥离内层 title 后浏览器回退展示外层祖先的原生悬浮窗。
 */
function findTipTarget(start: EventTarget | null): { target: HTMLElement; text: string } | null {
  let node: Node | null = start instanceof Node ? start : null;
  if (node && !(node instanceof Element)) {
    node = node.parentElement;
  }
  if (!(node instanceof Element)) return null;
  if (isInsideBossOverlay(node)) return null;

  let cur: Element | null = node;
  let found: { target: HTMLElement; text: string } | null = null;

  while (cur && cur !== document.documentElement) {
    if (cur.matches(BOSS_OVERLAY_SELECTOR)) {
      return null;
    }
    if (cur instanceof HTMLElement && (cur.hasAttribute('title') || cur.hasAttribute('data-tip'))) {
      const text = liftSingleTitle(cur);
      if (!found && text) {
        found = { target: cur, text };
      }
    }
    cur = cur.parentElement;
  }

  return found;
}

function ensureTooltipEl(): HTMLDivElement {
  if (tooltipEl && tooltipEl.isConnected) {
    return tooltipEl;
  }
  const el = document.createElement('div');
  el.className = 'game-tooltip';
  el.setAttribute('role', 'tooltip');
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  tooltipEl = el;
  return el;
}

function clearShowTimer(): void {
  if (showTimer !== null) {
    window.clearTimeout(showTimer);
    showTimer = null;
  }
  pendingTarget = null;
}

function positionTooltip(target: HTMLElement, mode: 'pointer' | 'focus'): void {
  const el = tooltipEl;
  if (!el) return;

  const rect = target.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    hideGameTooltip();
    return;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const tipW = el.offsetWidth;
  const tipH = el.offsetHeight;

  const rawAnchorX =
    mode === 'pointer' && rect.width > WIDE_TARGET_THRESHOLD
      ? Math.max(rect.left + 16, Math.min(rect.right - 16, lastPointerX))
      : rect.left + rect.width / 2;

  const maxLeft = Math.max(VIEWPORT_PAD, vw - tipW - VIEWPORT_PAD);
  const left = Math.round(Math.max(VIEWPORT_PAD, Math.min(maxLeft, rawAnchorX - tipW / 2)));

  const topAbove = rect.top - tipH - ANCHOR_GAP;
  const topBelow = rect.bottom + ANCHOR_GAP;

  let placement: 'top' | 'bottom';
  let top: number;

  if (topAbove >= VIEWPORT_PAD) {
    placement = 'top';
    top = topAbove;
  } else if (topBelow + tipH <= vh - VIEWPORT_PAD) {
    placement = 'bottom';
    top = topBelow;
  } else if (rect.top >= vh - rect.bottom) {
    placement = 'top';
    top = topAbove;
  } else {
    placement = 'bottom';
    top = topBelow;
  }

  const maxTop = Math.max(VIEWPORT_PAD, vh - tipH - VIEWPORT_PAD);
  const clampedTop = Math.round(Math.max(VIEWPORT_PAD, Math.min(maxTop, top)));

  el.dataset.placement = placement;
  el.style.left = `${left}px`;
  el.style.top = `${clampedTop}px`;
}

function renderTooltipText(el: HTMLDivElement, text: string): void {
  if (el.dataset.lastTipText === text) return;
  el.dataset.lastTipText = text;
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  el.textContent = '';
  if (lines.length <= 1) {
    el.classList.remove('multi');
    el.textContent = lines[0] ?? text;
    return;
  }
  el.classList.add('multi');
  lines.forEach((line, idx) => {
    const row = document.createElement('div');
    row.className = idx === 0 ? 'gtip-head' : 'gtip-line';
    row.textContent = line;
    el.appendChild(row);
  });
}

function showTooltipNow(target: HTMLElement, text: string, mode: 'pointer' | 'focus'): void {
  if (!target.isConnected || isInsideBossOverlay(target)) {
    hideGameTooltip();
    return;
  }
  const latestText = liftSingleTitle(target) || text;
  if (!latestText) {
    hideGameTooltip();
    return;
  }

  const el = ensureTooltipEl();
  renderTooltipText(el, latestText);

  activeTarget = target;
  lastTriggerMode = mode;
  visible = true;

  positionTooltip(target, mode);
  el.classList.add('visible');
  el.setAttribute('aria-hidden', 'false');
}

function scheduleTooltip(target: HTMLElement, text: string, mode: 'pointer' | 'focus'): void {
  if (activeTarget === target && visible) {
    const el = tooltipEl;
    if (el && el.dataset.lastTipText !== text) {
      renderTooltipText(el, text);
      positionTooltip(target, lastTriggerMode);
    }
    return;
  }

  if (pendingTarget === target && showTimer !== null) {
    return;
  }

  clearShowTimer();
  pendingTarget = target;

  const now = performance.now();
  const delay =
    mode === 'focus'
      ? 60
      : visible || now - lastHideAt <= FAST_SWITCH_WINDOW_MS
        ? FAST_SWITCH_DELAY_MS
        : SHOW_DELAY_MS;

  showTimer = window.setTimeout(() => {
    showTimer = null;
    pendingTarget = null;
    showTooltipNow(target, text, mode);
  }, delay);
}

function clearDisabledProbe(): void {
  if (disabledProbeRaf !== null) {
    window.cancelAnimationFrame(disabledProbeRaf);
    disabledProbeRaf = null;
  }
  lastMoveRawTarget = null;
}

/** 立即隐藏当前游戏悬浮提示窗并取消待触发计时器 */
export function hideGameTooltip(): void {
  clearShowTimer();
  clearDisabledProbe();
  if (visible) {
    lastHideAt = performance.now();
  }
  visible = false;
  activeTarget = null;
  if (tooltipEl) {
    tooltipEl.classList.remove('visible');
    tooltipEl.setAttribute('aria-hidden', 'true');
  }
}

/**
 * 供高频动态更新文案的元素写入提示（避免直接赋值 .title 触发浏览器原生悬浮窗，
 * 且文案无变化时不触碰 DOM，当前正悬浮时实时刷新内容）。
 */
export function setElementTooltip(el: HTMLElement | null | undefined, text: string): void {
  if (!el) return;
  const trimmed = text.trim();
  if (el.hasAttribute('title')) {
    el.removeAttribute('title');
  }
  const prev = el.getAttribute('data-tip') ?? '';
  if (prev === trimmed) return;

  if (trimmed) {
    el.setAttribute('data-tip', trimmed);
  } else {
    el.removeAttribute('data-tip');
  }

  if (activeTarget === el && visible) {
    if (trimmed) {
      const tip = ensureTooltipEl();
      renderTooltipText(tip, trimmed);
      positionTooltip(el, lastTriggerMode);
    } else {
      hideGameTooltip();
    }
  } else if (pendingTarget === el && !trimmed) {
    clearShowTimer();
  }
}

function handlePointerOver(ev: PointerEvent): void {
  if (ev.pointerType === 'touch') return;
  lastPointerX = ev.clientX;
  lastPointerY = ev.clientY;

  const found = findTipTarget(ev.target);
  if (found) {
    scheduleTooltip(found.target, found.text, 'pointer');
  } else if (activeTarget || pendingTarget) {
    const current = activeTarget ?? pendingTarget;
    if (current && !current.matches(':disabled')) {
      hideGameTooltip();
    }
  }
}

function runDisabledProbe(): void {
  disabledProbeRaf = null;
  const rawEl = lastMoveRawTarget;
  if (!rawEl || !rawEl.isConnected || isInsideBossOverlay(rawEl)) {
    return;
  }

  const hit = document.elementFromPoint(lastPointerX, lastPointerY);
  if (hit && hit !== rawEl && hit.matches(':disabled')) {
    const found = findTipTarget(hit);
    if (found) {
      scheduleTooltip(found.target, found.text, 'pointer');
    } else if (activeTarget || pendingTarget) {
      hideGameTooltip();
    }
  } else if (activeTarget && activeTarget.matches(':disabled')) {
    if (!hit || (hit !== activeTarget && !activeTarget.contains(hit))) {
      hideGameTooltip();
    }
  } else if (pendingTarget && pendingTarget.matches(':disabled')) {
    if (!hit || (hit !== pendingTarget && !pendingTarget.contains(hit))) {
      clearShowTimer();
    }
  }
}

function handlePointerMove(ev: PointerEvent): void {
  if (ev.pointerType === 'touch') return;
  lastPointerX = ev.clientX;
  lastPointerY = ev.clientY;

  if (activeTarget && !activeTarget.isConnected) {
    hideGameTooltip();
    return;
  }

  // Chromium 等浏览器不会在 disabled 按钮自身派发 pointerover，但仍会弹出原生 title；
  // 仅在指针移动且非画布区域时合并到单帧 rAF 探测最终落点，即时剥离 title 并展示修仙风提示窗。
  const rawEl = ev.target instanceof Element ? ev.target : null;
  if (!rawEl || rawEl.tagName === 'CANVAS' || isInsideBossOverlay(rawEl)) {
    return;
  }

  lastMoveRawTarget = rawEl;
  if (disabledProbeRaf === null) {
    disabledProbeRaf = window.requestAnimationFrame(runDisabledProbe);
  }
}

function handlePointerOut(ev: PointerEvent): void {
  if (ev.pointerType === 'touch') return;
  const current = activeTarget ?? pendingTarget;
  if (!current) return;

  const related = ev.relatedTarget instanceof Node ? ev.relatedTarget : null;
  if (related && current.contains(related)) return;

  hideGameTooltip();
}

function handleFocusIn(ev: FocusEvent): void {
  const target = ev.target instanceof HTMLElement ? ev.target : null;
  if (!target) return;
  try {
    if (!target.matches(':focus-visible')) return;
  } catch {
    return;
  }
  const found = findTipTarget(target);
  if (found) {
    scheduleTooltip(found.target, found.text, 'focus');
  }
}

function handleFocusOut(ev: FocusEvent): void {
  const current = activeTarget ?? pendingTarget;
  if (!current) return;
  const nextFocused = ev.relatedTarget instanceof Node ? ev.relatedTarget : null;
  if (nextFocused && current.contains(nextFocused)) return;
  hideGameTooltip();
}

/** 初始化全局事件委托式修仙悬浮提示窗（应用启动时调用一次） */
export function initGameTooltip(): void {
  if (initialized) return;
  initialized = true;

  document.addEventListener('pointerover', handlePointerOver, { passive: true });
  document.addEventListener('pointermove', handlePointerMove, { passive: true });
  document.addEventListener('pointerout', handlePointerOut, { passive: true });
  document.addEventListener('focusin', handleFocusIn, { passive: true });
  document.addEventListener('focusout', handleFocusOut, { passive: true });
  document.addEventListener('pointerdown', hideGameTooltip, { capture: true, passive: true });
  document.addEventListener('scroll', hideGameTooltip, { capture: true, passive: true });
  document.addEventListener('keydown', hideGameTooltip, { capture: true, passive: true });
  window.addEventListener('blur', hideGameTooltip, { passive: true });
  window.addEventListener('resize', hideGameTooltip, { passive: true });
}
