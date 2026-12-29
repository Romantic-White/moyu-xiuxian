const SHOW_DELAY_MS = 160;
const FAST_SWITCH_DELAY_MS = 45;
const FAST_SWITCH_WINDOW_MS = 140;
const TOUCH_LONG_PRESS_MS = 420;
const TOUCH_LONG_PRESS_MOVE_PX = 8;
const TOUCH_CLICK_SUPPRESS_MS = 650;
const VIEWPORT_PAD = 10;
const ANCHOR_GAP = 9;
const WIDE_TARGET_THRESHOLD = 240;

const BOSS_OVERLAY_SELECTOR = '.boss-screen, .boss-overlay';
const INTERACTIVE_TIP_SELECTOR =
  'button, a, input, select, textarea, [data-act], [data-action], [data-skill-cast], [data-enc-choice], [data-cave-tab], [data-trial-go]';

let initialized = false;
let tooltipEl: HTMLDivElement | null = null;
let activeTarget: HTMLElement | null = null;
let pendingTarget: HTMLElement | null = null;
let showTimer: number | null = null;
let visible = false;
let touchOpen = false;
let lastHideAt = 0;
let lastPointerX = 0;
let lastPointerY = 0;
let lastTriggerMode: 'pointer' | 'focus' = 'pointer';
let disabledProbeRaf: number | null = null;
let lastMoveRawTarget: Element | null = null;

let longPressTimer: number | null = null;
let longPressPointerId: number | null = null;
let longPressTarget: HTMLElement | null = null;
let longPressText = '';
let longPressStartX = 0;
let longPressStartY = 0;
let longPressTriggeredPointerId: number | null = null;
let suppressNextClickTarget: HTMLElement | null = null;
let suppressNextClickUntil = 0;

function isInsideBossOverlay(el: Element): boolean {
  return Boolean(el.closest(BOSS_OVERLAY_SELECTOR));
}

function isPureInfoTipTarget(el: HTMLElement): boolean {
  if (!el.hasAttribute('data-tip') && !el.hasAttribute('title')) {
    return false;
  }
  return !el.closest(INTERACTIVE_TIP_SELECTOR);
}

function clearTouchLongPress(): void {
  if (longPressTimer !== null) {
    window.clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  longPressPointerId = null;
  longPressTarget = null;
  longPressText = '';
}

function clearClickSuppression(): void {
  longPressTriggeredPointerId = null;
  suppressNextClickTarget = null;
  suppressNextClickUntil = 0;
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

  const vv = window.visualViewport;
  const vw = vv ? vv.width : window.innerWidth;
  const vh = vv ? vv.height : window.innerHeight;
  const vLeft = vv ? vv.offsetLeft : 0;
  const vTop = vv ? vv.offsetTop : 0;
  const tipW = el.offsetWidth;
  const tipH = el.offsetHeight;

  const rawAnchorX =
    mode === 'pointer' && rect.width > WIDE_TARGET_THRESHOLD
      ? Math.max(rect.left + 16, Math.min(rect.right - 16, lastPointerX))
      : rect.left + rect.width / 2;

  const minLeft = vLeft + VIEWPORT_PAD;
  const maxLeft = Math.max(minLeft, vLeft + vw - tipW - VIEWPORT_PAD);
  const left = Math.round(Math.max(minLeft, Math.min(maxLeft, rawAnchorX - tipW / 2)));

  const minTop = vTop + VIEWPORT_PAD;
  const viewBottom = vTop + vh - VIEWPORT_PAD;
  const topAbove = rect.top - tipH - ANCHOR_GAP;
  const topBelow = rect.bottom + ANCHOR_GAP;

  let placement: 'top' | 'bottom';
  let top: number;

  if (topAbove >= minTop) {
    placement = 'top';
    top = topAbove;
  } else if (topBelow + tipH <= viewBottom) {
    placement = 'bottom';
    top = topBelow;
  } else if (rect.top - vTop >= vTop + vh - rect.bottom) {
    placement = 'top';
    top = topAbove;
  } else {
    placement = 'bottom';
    top = topBelow;
  }

  const maxTop = Math.max(minTop, viewBottom - tipH);
  const clampedTop = Math.round(Math.max(minTop, Math.min(maxTop, top)));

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

function showTooltipNow(
  target: HTMLElement,
  text: string,
  mode: 'pointer' | 'focus',
  isTouch = false
): void {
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
  touchOpen = isTouch;

  // 先标记 touch-open 解除粗指针隐藏，确保 offsetWidth/offsetHeight 按真实尺寸钳制视口
  el.classList.toggle('touch-open', isTouch);
  positionTooltip(target, mode);
  if (!visible) return;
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
  clearTouchLongPress();
  if (visible) {
    lastHideAt = performance.now();
  }
  visible = false;
  touchOpen = false;
  activeTarget = null;
  if (tooltipEl) {
    tooltipEl.classList.remove('visible', 'touch-open');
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
  if (ev.pointerType === 'touch') {
    if (longPressTimer !== null && ev.pointerId === longPressPointerId) {
      const dx = ev.clientX - longPressStartX;
      const dy = ev.clientY - longPressStartY;
      if (dx * dx + dy * dy > TOUCH_LONG_PRESS_MOVE_PX * TOUCH_LONG_PRESS_MOVE_PX) {
        clearTouchLongPress();
      }
    }
    return;
  }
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

function handlePointerDown(ev: PointerEvent): void {
  clearClickSuppression();

  if (ev.pointerType !== 'touch') {
    hideGameTooltip();
    return;
  }

  if (!ev.isPrimary) {
    hideGameTooltip();
    return;
  }

  clearTouchLongPress();

  if (tooltipEl && ev.target instanceof Node && tooltipEl.contains(ev.target)) {
    hideGameTooltip();
    return;
  }

  let found = findTipTarget(ev.target);
  if (!found) {
    const hit = document.elementFromPoint(ev.clientX, ev.clientY);
    if (hit && hit.matches(':disabled')) {
      found = findTipTarget(hit);
    }
  }

  if (!found) {
    hideGameTooltip();
    return;
  }

  if (isPureInfoTipTarget(found.target)) {
    if (visible && touchOpen && activeTarget === found.target) {
      hideGameTooltip();
    } else {
      clearShowTimer();
      clearDisabledProbe();
      showTooltipNow(found.target, found.text, 'focus', true);
    }
    return;
  }

  if (visible || activeTarget || pendingTarget) {
    hideGameTooltip();
  }

  const capturedPointerId = ev.pointerId;
  longPressPointerId = capturedPointerId;
  longPressTarget = found.target;
  longPressText = found.text;
  longPressStartX = ev.clientX;
  longPressStartY = ev.clientY;
  longPressTimer = window.setTimeout(() => {
    const target = longPressTarget;
    const text = longPressText;
    longPressTimer = null;
    longPressPointerId = null;
    longPressTarget = null;
    longPressText = '';
    if (!target || !target.isConnected || isInsideBossOverlay(target)) return;
    showTooltipNow(target, text, 'focus', true);
    if (visible) {
      longPressTriggeredPointerId = capturedPointerId;
      suppressNextClickTarget = target;
      suppressNextClickUntil = Number.POSITIVE_INFINITY;
    }
  }, TOUCH_LONG_PRESS_MS);
}

function handlePointerUpOrCancel(ev: PointerEvent): void {
  if (ev.pointerType !== 'touch') return;
  if (longPressPointerId !== null && ev.pointerId === longPressPointerId) {
    clearTouchLongPress();
  }
  if (longPressTriggeredPointerId !== null && ev.pointerId === longPressTriggeredPointerId) {
    longPressTriggeredPointerId = null;
    suppressNextClickUntil = performance.now() + TOUCH_CLICK_SUPPRESS_MS;
  }
}

function handleCaptureClick(ev: MouseEvent): void {
  if (!suppressNextClickTarget) return;
  if (performance.now() > suppressNextClickUntil) {
    clearClickSuppression();
    return;
  }
  const clickedNode = ev.target instanceof Node ? ev.target : null;
  const sameChain =
    !suppressNextClickTarget.isConnected ||
    !clickedNode ||
    suppressNextClickTarget === clickedNode ||
    suppressNextClickTarget.contains(clickedNode) ||
    clickedNode.contains(suppressNextClickTarget);
  if (sameChain) {
    clearClickSuppression();
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
  }
}

function handleContextMenu(ev: MouseEvent): void {
  if (suppressNextClickTarget && performance.now() <= suppressNextClickUntil) {
    ev.preventDefault();
  }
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
  document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
  document.addEventListener('pointerup', handlePointerUpOrCancel, { capture: true, passive: true });
  document.addEventListener('pointercancel', handlePointerUpOrCancel, { capture: true, passive: true });
  document.addEventListener('click', handleCaptureClick, { capture: true });
  document.addEventListener('contextmenu', handleContextMenu, { capture: true });
  document.addEventListener('scroll', hideGameTooltip, { capture: true, passive: true });
  document.addEventListener('keydown', hideGameTooltip, { capture: true, passive: true });
  window.addEventListener('blur', hideGameTooltip, { passive: true });
  window.addEventListener('resize', hideGameTooltip, { passive: true });
  window.addEventListener('orientationchange', hideGameTooltip, { passive: true });
  window.visualViewport?.addEventListener('resize', hideGameTooltip, { passive: true });
}
