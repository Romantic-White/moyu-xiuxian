/**
 * 1:1 对齐角色 64×64 美术像素密度的精修像素特效绘制库
 * 所有特效均基于统一美术像素单位 u（= 角色精灵在画布上的单像素物理宽度）绘制，
 * 带深色/亮色分层明暗与 1u 锐利尖端，彻底消除粗块违和感。
 *
 * 高帧率渲染策略：
 * 1. 基础图元（线段、椭圆环、圆环、渐变弧、十字星芒）按颜色合并为单次 beginPath/rect/fill；
 * 2. 复合特效跨子图元按颜色合批，将数十至数百次 fillRect 压至 2~6 次 fill；
 * 3. 高像素密度特效（火柱、冰刺、冰牢、月牙剑气、十字斩）预烘焙离屏像素图章，
 *    每帧以单次 nearest-neighbor drawImage 贴图。
 */

const STAMP_CACHE_LIMIT = 48;

interface AnchoredStamp {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
}

interface SizedStamp extends AnchoredStamp {
  bucketSize: number;
}

function setBoundedCache<T>(map: Map<string, T>, key: string, value: T, limit = STAMP_CACHE_LIMIT): void {
  if (map.size >= limit && !map.has(key)) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, value);
}

function drawStampCrisp(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const prevSmooth = ctx.imageSmoothingEnabled;
  if (prevSmooth) ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, dx, dy, dw, dh);
  if (prevSmooth) ctx.imageSmoothingEnabled = true;
}

export function getArtPixelSize(stageScale: number): number {
  // 角色精灵 160px PNG 中约含 64~72 个美术像素，88 * stageScale / 64 ≈ 1.375 * stageScale
  return Math.max(1, Math.round(1.38 * stageScale));
}

/** 对齐 160px 高精皮肤贴图与 64px 专属灵器贴图的细腻像素单位（避免普攻与符纹显粗） */
export function getFineArtPixelSize(stageScale: number): number {
  return Math.max(1, Math.round(0.95 * stageScale));
}

export function snapU(v: number, u: number): number {
  return Math.round(v / u) * u;
}

/** 缓存 1× 美术像素图章（绘制时按 u 倍 nearest-neighbor 放大，与角色像素严丝合缝） */
const stampCache = new Map<string, HTMLCanvasElement>();
/** 缓存 32×32 柔和发光晕图章（用于 additive 叠光、灵气微粒与掉落光球，零逐帧渐变分配） */
const glowStampCache = new Map<string, HTMLCanvasElement>();
/** 高频复杂像素特效离屏图章缓存（各表独立上限 48 项，显存占用极低） */
const flamePillarStampCache = new Map<string, AnchoredStamp>();
const iceSpikesStampCache = new Map<string, AnchoredStamp>();
const iceCageStampCache = new Map<string, AnchoredStamp>();
const crescentWaveStampCache = new Map<string, SizedStamp>();
const crossSlashStampCache = new Map<string, SizedStamp>();

export function getSoftGlowStamp(color: string): HTMLCanvasElement {
  const cached = glowStampCache.get(color);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, color);
    grad.addColorStop(0.65, color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    // 压低外圈不透明度，保留中心亮核与柔和漫射边缘
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.35, 'rgba(255,255,255,0.68)');
    mask.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 32, 32);
  }
  setBoundedCache(glowStampCache, color, c);
  return c;
}

function buildStampFromGrid(
  key: string,
  rows: string[],
  palette: Record<string, string>
): HTMLCanvasElement {
  const cached = stampCache.get(key);
  if (cached) return cached;

  const h = rows.length;
  const w = rows[0].length;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const entries = Object.entries(palette);
    for (let p = 0; p < entries.length; p += 1) {
      const [sym, col] = entries[p];
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let y = 0; y < h; y += 1) {
        const row = rows[y];
        for (let x = 0; x < w; x += 1) {
          if (row[x] === sym) {
            ctx.rect(x, y, 1, 1);
          }
        }
      }
      ctx.fill();
    }
  }
  setBoundedCache(stampCache, key, c);
  return c;
}

/** 精致像素飞剑图章（21×7 美术像素，朝右：金柄+护手+双色灵刃+白脊） */
export function getPixelSwordStamp(bladeColor: string): HTMLCanvasElement {
  return buildStampFromGrid(
    `sword:${bladeColor}`,
    [
      '.....o...............',
      '....ogoo.............',
      'o..ogbbbbbbbbbbbbbo..',
      'ogogwwwwwwwwwwwwwwbb.',
      'o..ogbbbbbbbbbbbbbo..',
      '....ogoo.............',
      '.....o...............',
    ],
    {
      o: '#0c141a',
      g: '#f2c15a',
      b: bladeColor,
      w: '#f4fffc',
    }
  );
}

/** 精致紫金星陨石图章（14×14 美术像素，带不规则岩石棱角、紫金裂纹与白热星核） */
export function getMeteorStamp(): HTMLCanvasElement {
  return buildStampFromGrid(
    'meteor',
    [
      '....ooooo.....',
      '..oopppppoo...',
      '.oppvvgvvppo..',
      '.opvggwggvpo..',
      'opvgwwwwwgvpo.',
      'opvgwwwwwggpo.',
      'opvggwwwggvpo.',
      'opvvgggggvvpo.',
      '.opvvgvgvvpo..',
      '.oppvvvvvppo..',
      '..oopppvpoo...',
      '....ooooo.....',
    ],
    {
      o: '#1a102e',
      p: '#6f48b8',
      v: '#b988ff',
      g: '#ffd26b',
      w: '#fffbe6',
    }
  );
}

/** 精致嗜血灵珠图章（6×6 美术像素，带暗红描边与高光点） */
export function getBloodOrbStamp(): HTMLCanvasElement {
  return buildStampFromGrid(
    'blood_orb',
    [
      '.oooo.',
      'orwwro',
      'orwcro',
      'orccro',
      'orccro',
      '.oooo.',
    ],
    {
      o: '#4d0b1a',
      c: '#d92b4b',
      r: '#ff5c77',
      w: '#ffe6ec',
    }
  );
}

// ============================================================================
// 内部合批路径构建辅助（向当前已开启的 path 追加 rect，供单图元与复合特效共享）
// ============================================================================

function appendPixelSparkArmsRects(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  armUnits: number,
  u: number
): void {
  const x = snapU(cx, u);
  const y = snapU(cy, u);
  const arm = armUnits * u;
  const len = (armUnits * 2 + 1) * u;
  ctx.rect(x - arm, y, len, u);
  ctx.rect(x, y - arm, u, len);
}

function appendPixelLineRects(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  u: number,
  thicknessUnits: number
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / u));
  const sz = Math.max(1, thicknessUnits) * u;
  const half = Math.floor(thicknessUnits / 2) * u;
  let prevX = NaN;
  let prevY = NaN;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const sx = snapU(x0 + (x1 - x0) * t, u);
    const sy = snapU(y0 + (y1 - y0) * t, u);
    if (sx === prevX && sy === prevY) continue;
    prevX = sx;
    prevY = sy;
    ctx.rect(sx - half, sy - half, sz, sz);
  }
}

function appendPixelEllipseRingRects(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  u: number,
  rot: number,
  dashed: boolean
): void {
  const perim = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const count = Math.max(20, Math.round(perim / (u * 1.15)));
  let prevX = NaN;
  let prevY = NaN;
  for (let i = 0; i < count; i += 1) {
    if (dashed && Math.floor(i / 3) % 2 === 1) continue;
    const a = (i / count) * Math.PI * 2 + rot;
    const sx = snapU(cx + Math.cos(a) * rx, u);
    const sy = snapU(cy + Math.sin(a) * ry, u);
    if (sx === prevX && sy === prevY) continue;
    prevX = sx;
    prevY = sy;
    ctx.rect(sx, sy, u, u);
  }
}

function appendTaperedArcOuterRects(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  centerAngle: number,
  halfSpan: number,
  u: number
): void {
  const arcLen = Math.max(8, radius * halfSpan * 2);
  const steps = Math.max(16, Math.ceil(arcLen / (u * 0.9)));
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const bell = Math.sin(f * Math.PI);
    const a = centerAngle + (f * 2 - 1) * halfSpan;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const bx = snapU(cx + nx * radius, u);
    const by = snapU(cy + ny * radius, u);

    ctx.rect(bx, by, u, u);
    if (bell > 0.35) {
      ctx.rect(snapU(cx + nx * (radius - u), u), snapU(cy + ny * (radius - u), u), u, u);
    }
    if (bell > 0.7) {
      ctx.rect(snapU(cx + nx * (radius + u), u), snapU(cy + ny * (radius + u), u), u, u);
    }
  }
}

function appendTaperedArcCoreRects(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  centerAngle: number,
  halfSpan: number,
  u: number
): void {
  const arcLen = Math.max(8, radius * halfSpan * 2);
  const steps = Math.max(16, Math.ceil(arcLen / (u * 0.9)));
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const bell = Math.sin(f * Math.PI);
    if (bell <= 0.45) continue;
    const a = centerAngle + (f * 2 - 1) * halfSpan;
    const bx = snapU(cx + Math.cos(a) * radius, u);
    const by = snapU(cy + Math.sin(a) * radius, u);
    ctx.rect(bx, by, u, u);
  }
}

// ============================================================================
// 基础像素图元（全部路径合批）
// ============================================================================

/** 精致 1u 像素十字星芒 */
export function drawPixelSparkU(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  armUnits: number,
  u: number,
  color: string,
  coreColor = '#ffffff'
): void {
  const x = snapU(cx, u);
  const y = snapU(cy, u);
  const arm = armUnits * u;
  const len = (armUnits * 2 + 1) * u;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(x - arm, y, len, u);
  ctx.rect(x, y - arm, u, len);
  ctx.fill();
  ctx.fillStyle = coreColor;
  ctx.fillRect(x, y, u, u);
}

/** 1u 对齐阶梯像素线段 */
export function drawPixelLineU(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  u: number,
  thicknessUnits: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  appendPixelLineRects(ctx, x0, y0, x1, y1, u, thicknessUnits);
  ctx.fill();
}

/** 1u 精细像素椭圆环（用于脚下灵阵、锁定圈、天空法阵） */
export function drawPixelEllipseRingU(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  u: number,
  color: string,
  rot = 0,
  dashed = false
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  appendPixelEllipseRingRects(ctx, cx, cy, rx, ry, u, rot, dashed);
  ctx.fill();
}

/** 1u 精细像素正圆环（用于护盾与冲击波） */
export function drawPixelCircleU(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  u: number,
  color: string,
  dashed = false
): void {
  if (r <= u) return;
  drawPixelEllipseRingU(ctx, cx, cy, r, r, u, color, 0, dashed);
}

/** 普攻/连击：1u 精细尖端渐变弧斩（中间 3u 厚 + 白色锋刃，两端平滑收窄至 1u） */
export function drawTaperedPixelArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  centerAngle: number,
  halfSpan: number,
  u: number,
  outerColor: string,
  coreColor = '#ffffff'
): void {
  ctx.fillStyle = outerColor;
  ctx.beginPath();
  appendTaperedArcOuterRects(ctx, cx, cy, radius, centerAngle, halfSpan, u);
  ctx.fill();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  appendTaperedArcCoreRects(ctx, cx, cy, radius, centerAngle, halfSpan, u);
  ctx.fill();
}

// ============================================================================
// 预烘焙离屏像素图章特效（高频重型特效：每帧仅 1 次 drawImage）
// ============================================================================

function getCrescentWaveStamp(mainColor: string, rBucket: number): SizedStamp {
  const key = `crescent:${mainColor}:${rBucket}`;
  const cached = crescentWaveStampCache.get(key);
  if (cached) return cached;

  const halfSpan = 0.92;
  const steps = Math.max(22, Math.ceil((rBucket * halfSpan * 2) / 0.85));
  const ox = -rBucket * 0.35;

  // 4 阶明暗分层坐标缓冲：暗青轮廓 -> 主体剑气 -> 浅青刃缘 -> 锐白剑锋
  const layers: number[][] = [[], [], [], []];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const bell = Math.sin(f * Math.PI);
    const a = (f * 2 - 1) * halfSpan;
    const rx = Math.cos(a);
    const ry = Math.sin(a);
    const thickness = Math.max(1, Math.round(bell * 4));

    for (let k = -thickness; k <= 1; k += 1) {
      // 尾端做棋盘抖动（dithering）让剑气轻盈通透
      if (k <= -thickness + 1 && (i + k) % 2 === 0 && bell < 0.85) continue;
      const rCur = rBucket + k;
      const px = Math.round(ox + rx * rCur);
      const py = Math.round(ry * rCur);
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;

      const layerIdx = k === 1 && bell > 0.3 ? 3 : k === 0 ? 2 : k >= -2 ? 1 : 0;
      layers[layerIdx].push(px, py);
    }
  }

  const anchorX = -minX;
  const anchorY = -minY;
  const c = document.createElement('canvas');
  c.width = Math.max(1, maxX - minX + 1);
  c.height = Math.max(1, maxY - minY + 1);
  const ctx = c.getContext('2d');
  if (ctx) {
    const colors = ['#1f6e5c', mainColor, '#d8fff4', '#ffffff'];
    for (let l = 0; l < 4; l += 1) {
      const pts = layers[l];
      if (pts.length === 0) continue;
      ctx.fillStyle = colors[l];
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        ctx.rect(pts[i] + anchorX, pts[i + 1] + anchorY, 1, 1);
      }
      ctx.fill();
    }
  }

  const stamp: SizedStamp = { canvas: c, anchorX, anchorY, bucketSize: rBucket };
  setBoundedCache(crescentWaveStampCache, key, stamp);
  return stamp;
}

/** 青莲剑诀：精细像素月牙剑气波（4 阶明暗 + 尾焰像素抖动粒子） */
export function drawPixelCrescentWave(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  u: number,
  mainColor: string
): void {
  if (radius <= 0 || u <= 0) return;
  const rU = Math.round(radius / u);
  const rBucket = Math.max(8, Math.min(64, Math.round(rU / 4) * 4));
  const stamp = getCrescentWaveStamp(mainColor, rBucket);
  const scale = radius / stamp.bucketSize;

  ctx.save();
  ctx.translate(cx, cy);
  if (angle !== 0) ctx.rotate(angle);
  drawStampCrisp(
    ctx,
    stamp.canvas,
    -stamp.anchorX * scale,
    -stamp.anchorY * scale,
    stamp.canvas.width * scale,
    stamp.canvas.height * scale
  );
  ctx.restore();
}

function getCrossSlashStamp(mainColor: string, halfLenBucket: number): SizedStamp {
  const key = `cross:${mainColor}:${halfLenBucket}`;
  const cached = crossSlashStampCache.get(key);
  if (cached) return cached;

  const dirs: Array<[number, number]> = [
    [1, 1],
    [1, -1],
  ];
  const steps = Math.max(18, Math.ceil(halfLenBucket * 2.8));
  // 3 阶分层：暗红轮廓 -> 主体猩红 -> 粉白锋脊
  const layers: number[][] = [[], [], []];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [sx, sy] of dirs) {
    const pxDir = -sy;
    const pyDir = sx;
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps;
      const bell = Math.sin(f * Math.PI);
      const t = (f * 2 - 1) * halfLenBucket;
      const bx = sx * t;
      const by = sy * t;
      const halfThick = Math.floor(bell * 2.4);

      for (let k = -halfThick - 1; k <= halfThick + 1; k += 1) {
        if (Math.abs(k) === halfThick + 1 && bell < 0.35) continue;
        const px = Math.round(bx + pxDir * k * 0.72);
        const py = Math.round(by + pyDir * k * 0.72);
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;

        const layerIdx = k === 0 && bell > 0.25 ? 2 : Math.abs(k) <= halfThick ? 1 : 0;
        layers[layerIdx].push(px, py);
      }
    }
  }

  const anchorX = -minX;
  const anchorY = -minY;
  const c = document.createElement('canvas');
  c.width = Math.max(1, maxX - minX + 1);
  c.height = Math.max(1, maxY - minY + 1);
  const ctx = c.getContext('2d');
  if (ctx) {
    const colors = ['#5e0d20', mainColor, '#ffe8ee'];
    for (let l = 0; l < 3; l += 1) {
      const pts = layers[l];
      if (pts.length === 0) continue;
      ctx.fillStyle = colors[l];
      ctx.beginPath();
      for (let i = 0; i < pts.length; i += 2) {
        ctx.rect(pts[i] + anchorX, pts[i + 1] + anchorY, 1, 1);
      }
      ctx.fill();
    }
  }

  const stamp: SizedStamp = { canvas: c, anchorX, anchorY, bucketSize: halfLenBucket };
  setBoundedCache(crossSlashStampCache, key, stamp);
  return stamp;
}

/** 嗜血魔剑：两端收尖的 1u 精细猩红十字斩 */
export function drawTaperedPixelCrossSlash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfLen: number,
  u: number,
  mainColor: string
): void {
  if (halfLen <= 0 || u <= 0) return;
  const lenU = Math.round(halfLen / u);
  const halfLenBucket = Math.max(8, Math.min(48, Math.round(lenU / 6) * 6));
  const stamp = getCrossSlashStamp(mainColor, halfLenBucket);
  const scale = halfLen / stamp.bucketSize;

  drawStampCrisp(
    ctx,
    stamp.canvas,
    snapU(cx, u) - stamp.anchorX * scale,
    snapU(cy, u) - stamp.anchorY * scale,
    stamp.canvas.width * scale,
    stamp.canvas.height * scale
  );
}

const FLAME_CANONICAL_ROWS = 48;
const FLAME_PAD_TOP = 12;
const FLAME_ANCHOR_X = 18;
const FLAME_BASE_ROW = FLAME_CANONICAL_ROWS + FLAME_PAD_TOP;
const FLAME_FRAME_COUNT = 6;

const FLAME_TONGUES = [
  { ox: -10, hMult: 0.68, maxW: 5, phase: 0 },
  { ox: 0, hMult: 1.0, maxW: 7, phase: 2.1 },
  { ox: 10, hMult: 0.72, maxW: 5, phase: 4.2 },
];

const FLAME_COLORS = ['#7c1824', '#c9382b', '#e84b2c', '#ff9c38', '#fff3a8'];

function getFlamePillarStamp(frameIdx: number): AnchoredStamp {
  const key = `flame:${frameIdx}`;
  const cached = flamePillarStampCache.get(key);
  if (cached) return cached;

  const c = document.createElement('canvas');
  c.width = FLAME_ANCHOR_X * 2 + 1;
  c.height = FLAME_BASE_ROW + 1;
  const ctx = c.getContext('2d');
  if (ctx) {
    const frameFrac = frameIdx / FLAME_FRAME_COUNT;
    const phaseAngle = frameFrac * Math.PI * 2;
    const embers: number[] = [];

    for (let tIdx = 0; tIdx < FLAME_TONGUES.length; tIdx += 1) {
      const tg = FLAME_TONGUES[tIdx];
      const rows = Math.max(6, Math.round(FLAME_CANONICAL_ROWS * tg.hMult));
      const colorBuckets: number[][] = [[], [], [], [], []];

      for (let r = 0; r < rows; r += 1) {
        const frac = r / rows; // 0 = 底部, 1 = 焰尖
        const sway = Math.round(Math.sin(phaseAngle + tg.phase + frac * 5.2) * (1.8 * frac + 0.4));
        // 火焰水滴轮廓：底部略圆润，中段饱满，顶部细尖摇曳
        const profile = frac < 0.18 ? 0.7 + (frac / 0.18) * 0.3 : Math.pow(1 - (frac - 0.18) / 0.82, 0.85);
        const halfCols = Math.max(0, Math.round(profile * tg.maxW));
        const fx = FLAME_ANCHOR_X + tg.ox + sway;
        const fy = FLAME_BASE_ROW - r;

        for (let col = -halfCols; col <= halfCols; col += 1) {
          const edgeDist = halfCols - Math.abs(col);
          let cIdx: number;
          if (edgeDist === 0) {
            cIdx = frac < 0.65 ? 0 : 1;
          } else if (edgeDist === 1 || frac > 0.72) {
            cIdx = 2;
          } else if (edgeDist <= 3 || frac > 0.48) {
            cIdx = 3;
          } else {
            cIdx = 4;
          }
          colorBuckets[cIdx].push(fx + col, fy);
        }
      }

      for (let cIdx = 0; cIdx < FLAME_COLORS.length; cIdx += 1) {
        const pts = colorBuckets[cIdx];
        if (pts.length === 0) continue;
        ctx.fillStyle = FLAME_COLORS[cIdx];
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 2) {
          ctx.rect(pts[i], pts[i + 1], 1, 1);
        }
        ctx.fill();
      }

      // 焰尖跃出的 1u 独立火星
      const emberRise = Math.round(((frameFrac * 18 + tg.phase * 3) % 18) * 0.5);
      const emberY = FLAME_BASE_ROW - Math.round(FLAME_CANONICAL_ROWS * tg.hMult) - emberRise;
      const emberX = FLAME_ANCHOR_X + tg.ox + Math.round(Math.sin(phaseAngle + tg.phase) * 4);
      embers.push(emberX, emberY);
    }

    ctx.fillStyle = '#ffe885';
    ctx.beginPath();
    for (let i = 0; i < embers.length; i += 2) {
      ctx.rect(embers[i], embers[i + 1], 1, 1);
    }
    ctx.fill();
  }

  const stamp: AnchoredStamp = { canvas: c, anchorX: FLAME_ANCHOR_X, anchorY: FLAME_BASE_ROW };
  setBoundedCache(flamePillarStampCache, key, stamp);
  return stamp;
}

/** 红莲业火：4 阶明暗雕塑感像素火舌（1u 逐行轮廓+内焰+火星） */
export function drawPixelFlamePillar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  height: number,
  elapsed: number,
  u: number
): void {
  if (u <= 0) return;
  const rawFrame = Math.floor(elapsed * 12);
  const frameIdx = ((rawFrame % FLAME_FRAME_COUNT) + FLAME_FRAME_COUNT) % FLAME_FRAME_COUNT;
  const stamp = getFlamePillarStamp(frameIdx);

  const targetRows = Math.max(6, Math.round(height / u));
  const scaleY = (targetRows / FLAME_CANONICAL_ROWS) * u;
  const anchorX = snapU(cx, u);
  const anchorY = snapU(baseY, u);

  drawStampCrisp(
    ctx,
    stamp.canvas,
    anchorX - stamp.anchorX * u,
    anchorY - stamp.anchorY * scaleY,
    stamp.canvas.width * u,
    stamp.canvas.height * scaleY
  );
}

const ICE_SPIKE_SPECS = [
  { oxBase: -13, hBase: 32, halfW: 4, tilt: -0.22 },
  { oxBase: 0, hBase: 48, halfW: 6, tilt: 0 },
  { oxBase: 13, hBase: 34, halfW: 4, tilt: 0.22 },
];

const ICE_SPIKE_COLORS = ['#12334d', '#ebfcff', '#7ce2ff', '#4bb8e8', '#2976ad'];

function getIceSpikesStamp(unitRatioBucket: number, riseBucket: number): AnchoredStamp {
  const key = `ice_spikes:${unitRatioBucket}:${riseBucket}`;
  const cached = iceSpikesStampCache.get(key);
  if (cached) return cached;

  const riseVal = riseBucket / 8;
  const spikeData: Array<{ oxU: number; rows: number; halfW: number; tilt: number }> = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let maxRow = 0;

  for (let s = 0; s < ICE_SPIKE_SPECS.length; s += 1) {
    const sp = ICE_SPIKE_SPECS[s];
    const oxU = Math.round(sp.oxBase * unitRatioBucket);
    const rows = Math.max(4, Math.round(sp.hBase * unitRatioBucket * riseVal));
    spikeData.push({ oxU, rows, halfW: sp.halfW, tilt: sp.tilt });
    if (rows - 1 > maxRow) maxRow = rows - 1;
    for (let r = 0; r < rows; r += 1) {
      const frac = r / rows;
      const halfCols = Math.max(0, Math.round((1 - frac) * sp.halfW));
      const tiltShift = Math.round(r * sp.tilt);
      const left = oxU + tiltShift - halfCols;
      const right = oxU + tiltShift + halfCols;
      if (left < minX) minX = left;
      if (right > maxX) maxX = right;
    }
  }

  const anchorX = -minX;
  const baseRow = maxRow;
  const c = document.createElement('canvas');
  c.width = Math.max(1, maxX - minX + 1);
  c.height = Math.max(1, baseRow + 1);
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let s = 0; s < spikeData.length; s += 1) {
      const sp = spikeData[s];
      const colorBuckets: number[][] = [[], [], [], [], []];

      for (let r = 0; r < sp.rows; r += 1) {
        const frac = r / sp.rows;
        const halfCols = Math.max(0, Math.round((1 - frac) * sp.halfW));
        const tiltShift = Math.round(r * sp.tilt);
        const ix = anchorX + sp.oxU + tiltShift;
        const iy = baseRow - r;

        for (let col = -halfCols; col <= halfCols; col += 1) {
          let cIdx: number;
          if (Math.abs(col) === halfCols || r === sp.rows - 1) {
            cIdx = 0; // 1u 寒冰轮廓描边
          } else if (col === -halfCols + 1) {
            cIdx = 1; // 左侧纯白晶棱高光
          } else if (col < 0) {
            cIdx = 2; // 受光亮面
          } else if (col === 0) {
            cIdx = 3; // 晶脊分界
          } else {
            cIdx = 4; // 右侧背光暗面
          }
          colorBuckets[cIdx].push(ix + col, iy);
        }
      }

      for (let cIdx = 0; cIdx < ICE_SPIKE_COLORS.length; cIdx += 1) {
        const pts = colorBuckets[cIdx];
        if (pts.length === 0) continue;
        ctx.fillStyle = ICE_SPIKE_COLORS[cIdx];
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 2) {
          ctx.rect(pts[i], pts[i + 1], 1, 1);
        }
        ctx.fill();
      }
    }
  }

  const stamp: AnchoredStamp = { canvas: c, anchorX, anchorY: baseRow };
  setBoundedCache(iceSpikesStampCache, key, stamp);
  return stamp;
}

/** 玄冰镇狱：4 阶棱面像素冰晶锥（暗蓝描边+深蓝背光面+天蓝受光面+纯白晶棱） */
export function drawPixelIceSpikes(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  rise: number,
  st: number,
  u: number
): void {
  if (u <= 0) return;
  const unitRatioBucket = Math.max(0.375, Math.min(2.0, Math.round((st / u) * 8) / 8));
  const riseBucket = Math.max(1, Math.min(8, Math.round(rise * 8)));
  const stamp = getIceSpikesStamp(unitRatioBucket, riseBucket);

  const anchorX = snapU(cx, u);
  const anchorY = snapU(baseY, u);
  drawStampCrisp(
    ctx,
    stamp.canvas,
    anchorX - stamp.anchorX * u,
    anchorY - stamp.anchorY * u,
    stamp.canvas.width * u,
    stamp.canvas.height * u
  );
}

function getIceCageStamp(u: number): AnchoredStamp {
  const key = `ice_cage:${u.toFixed(2)}`;
  const cached = iceCageStampCache.get(key);
  if (cached) return cached;

  const rx = 24;
  const ry = 30;
  const bevel = 8;
  const minGX = Math.round(-rx / u) - 1;
  const maxGX = Math.round(rx / u) + 1;
  const minGY = Math.round(-ry / u) - 1;
  const maxGY = Math.round(ry / u) + 1;
  const originX = -minGX;
  const originY = -minGY;

  const c = document.createElement('canvas');
  c.width = maxGX - minGX + 1;
  c.height = maxGY - minGY + 1;
  const ctx = c.getContext('2d');
  if (ctx) {
    // 1. 半透明切角冰体填充
    ctx.fillStyle = 'rgba(110, 218, 255, 0.24)';
    ctx.beginPath();
    for (let y = -ry; y <= ry; y += u) {
      const edgeCut = Math.max(0, Math.abs(y) - (ry - bevel));
      const hw = Math.max(u, rx - edgeCut);
      const gx = Math.round(-hw / u);
      const gw = Math.max(1, Math.round((hw * 2) / u));
      const gy = Math.round(y / u);
      ctx.rect(originX + gx, originY + gy, gw, 1);
    }
    ctx.fill();

    // 2. 1u 晶莹边框
    ctx.fillStyle = '#b8f3ff';
    ctx.beginPath();
    for (let y = -ry; y <= ry; y += u) {
      const edgeCut = Math.max(0, Math.abs(y) - (ry - bevel));
      const hw = Math.max(u, rx - edgeCut);
      const gx = Math.round(-hw / u);
      const gw = Math.max(1, Math.round((hw * 2) / u));
      const gy = Math.round(y / u);
      ctx.rect(originX + gx, originY + gy, 1, 1);
      ctx.rect(originX + gx + gw - 1, originY + gy, 1, 1);
    }
    ctx.fill();

    // 3. 顶底横棱
    const rimX = Math.round(-(rx - bevel) / u);
    const rimW = Math.max(1, Math.round(((rx - bevel) * 2) / u));
    ctx.fillStyle = '#e8fbff';
    ctx.beginPath();
    ctx.rect(originX + rimX, originY + Math.round(-ry / u), rimW, 1);
    ctx.rect(originX + rimX, originY + Math.round(ry / u), rimW, 1);
    ctx.fill();

    // 4. 斜向冰面反光条
    ctx.fillStyle = '#f0fdff';
    ctx.beginPath();
    appendPixelLineRects(ctx, originX - 14 / u, originY - 18 / u, originX - 4 / u, originY - 26 / u, 1, 1);
    ctx.fill();

    ctx.fillStyle = '#c8f5ff';
    ctx.beginPath();
    appendPixelLineRects(ctx, originX - 14 / u, originY - 6 / u, originX + 6 / u, originY - 24 / u, 1, 1);
    ctx.fill();
  }

  const stamp: AnchoredStamp = { canvas: c, anchorX: originX, anchorY: originY };
  setBoundedCache(iceCageStampCache, key, stamp);
  return stamp;
}

/** 冰封状态：切角六边形像素冰晶牢（非粗糙方框） */
export function drawPixelIceCage(
  ctx: CanvasRenderingContext2D,
  u: number
): void {
  if (u <= 0) return;
  const stamp = getIceCageStamp(u);
  drawStampCrisp(
    ctx,
    stamp.canvas,
    -stamp.anchorX * u,
    -stamp.anchorY * u,
    stamp.canvas.width * u,
    stamp.canvas.height * u
  );
}

// ============================================================================
// 复合像素特效（跨子图元按颜色合批：每次调用仅 2~6 次绘制）
// ============================================================================

/** 九霄引雷 / 渡劫天雷：1u 白热电芯 + 3u 青蓝电晕 + 1u 微细分支电弧 */
export function drawPixelLightning(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  u: number,
  color: string
): void {
  if (points.length < 2) return;

  // 外层青蓝电晕 + 分叉电弧合批
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let idx = 0; idx + 1 < points.length; idx += 1) {
    const a = points[idx];
    const b = points[idx + 1];
    appendPixelLineRects(ctx, a.x, a.y, b.x, b.y, u, 3);
    if (idx % 2 === 1) {
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dir = idx % 4 === 1 ? 1 : -1;
      appendPixelLineRects(ctx, mx, my, mx + dir * 10 * u, my + 8 * u, u, 1);
    }
  }
  ctx.fill();

  // 内层白热电芯合批
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let idx = 0; idx + 1 < points.length; idx += 1) {
    const a = points[idx];
    const b = points[idx + 1];
    appendPixelLineRects(ctx, a.x, a.y, b.x, b.y, u, 1);
  }
  ctx.fill();
}

/** 太虚吐纳：1u 精修八瓣青莲法阵 + 细巧像素回血十字 */
export function drawPixelLotus(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
  st: number,
  u: number
): void {
  const rad = (20 + progress * 30) * st;
  drawPixelEllipseRingU(ctx, cx, cy, rad, rad * 0.4, u, '#3fa88d', progress * 1.4, false);
  drawPixelEllipseRingU(ctx, cx, cy, rad * 0.62, rad * 0.25, u, '#a8ffe0', -progress * 1.8, true);

  // 八瓣莲叶外层合批
  ctx.fillStyle = '#5ecfa8';
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + progress * 1.4;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    appendPixelLineRects(ctx, cx + cos * rad * 0.52, cy + sin * rad * 0.22, cx + cos * rad, cy + sin * rad * 0.4, u, 2);
  }
  ctx.fill();

  // 八瓣莲叶内层高光合批
  ctx.fillStyle = '#d4fff0';
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + progress * 1.4;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    appendPixelLineRects(ctx, cx + cos * rad * 0.52, cy + sin * rad * 0.22, cx + cos * rad, cy + sin * rad * 0.4, u, 1);
  }
  ctx.fill();

  // 三枚升腾回血十字合批
  ctx.fillStyle = '#6de0a8';
  ctx.beginPath();
  for (let i = 0; i < 3; i += 1) {
    const hx = cx + (i - 1) * 16 * st;
    const hy = cy - (18 + progress * 44 + i * 7) * st;
    appendPixelSparkArmsRects(ctx, hx, hy, 2, u);
  }
  ctx.fill();

  ctx.fillStyle = '#e6fff5';
  ctx.beginPath();
  for (let i = 0; i < 3; i += 1) {
    const hx = cx + (i - 1) * 16 * st;
    const hy = cy - (18 + progress * 44 + i * 7) * st;
    ctx.rect(snapU(hx, u), snapU(hy, u), u, u);
  }
  ctx.fill();
}

/** 金丹道尊普攻：八角金丹八卦符印展开 + 丹火十字星芒 */
export function drawPixelOctagonSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rot: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  const vx: number[] = [];
  const vy: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const a = rot + (i * Math.PI) / 4;
    vx.push(cx + Math.cos(a) * radius);
    vy.push(cy + Math.sin(a) * radius);
  }

  // 外层丹火光晕八角边合批
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const j = (i + 1) & 7;
    appendPixelLineRects(ctx, vx[i], vy[i], vx[j], vy[j], u, 2);
  }
  ctx.fill();

  // 主色八角边 + 内虚线圆 + 中心星芒十字臂合批
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const j = (i + 1) & 7;
    appendPixelLineRects(ctx, vx[i], vy[i], vx[j], vy[j], u, 1);
  }
  const innerR = radius * 0.52;
  if (innerR > u) {
    appendPixelEllipseRingRects(ctx, cx, cy, innerR, innerR, u, 0, true);
  }
  appendPixelSparkArmsRects(ctx, cx, cy, Math.max(3, Math.round(radius / (u * 3.4))), u);
  ctx.fill();

  ctx.fillStyle = '#fffbe6';
  ctx.fillRect(snapU(cx, u), snapU(cy, u), u, u);
}

/** 镇魔剑仙普攻：重刃纵劈裂地斩波 */
export function drawHeavyCleaveSlash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  const half = size * 0.72;
  const x0 = cx - half * 0.55;
  const y0 = cy - half;
  const x1 = cx + half * 0.55;
  const y1 = cy + half;
  // 宽厚重刃斩痕（暗红边 + 猩红主体 + 炽白刀锋），每层单次 path 合批
  drawPixelLineU(ctx, x0, y0, x1, y1, u, 5, '#4a0d1c');
  drawPixelLineU(ctx, x0, y0, x1, y1, u, 3, glowColor);
  drawPixelLineU(ctx, x0, y0, x1, y1, u, 2, mainColor);
  drawPixelLineU(ctx, x0, y0, x1, y1, u, 1, '#fff3e8');
  // 底部震荡裂地横波
  drawPixelLineU(ctx, cx - half * 0.9, y1, cx + half * 0.9, y1, u, 2, glowColor);
  drawPixelLineU(ctx, cx - half * 0.6, y1, cx + half * 0.6, y1, u, 1, '#ffd9a8');
}

/** 太虚剑祖普攻：六棱冰晶剑芒碎裂 */
export function drawCrystalShatterImpact(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  const r = size * 0.68;

  // 六棱外辉合批
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + 0.25;
    const len = i % 2 === 0 ? r : r * 0.68;
    appendPixelLineRects(ctx, cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len, u, 2);
  }
  ctx.fill();

  // 六棱冰白晶芯合批
  ctx.fillStyle = '#ecfbff';
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + 0.25;
    const len = i % 2 === 0 ? r : r * 0.68;
    appendPixelLineRects(ctx, cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len, u, 1);
  }
  ctx.fill();

  // 内虚线晶环 + 中心星芒臂合批
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  const ringR = r * 0.45;
  if (ringR > u) {
    appendPixelEllipseRingRects(ctx, cx, cy, ringR, ringR, u, 0, true);
  }
  appendPixelSparkArmsRects(ctx, cx, cy, 3, u);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(snapU(cx, u), snapU(cy, u), u, u);
}

/** 洪荒战尊普攻：烈焰龙戟弧劈与熔岩火花 */
export function drawFlameHalberdWave(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  angle: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  // 外弧外辉
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  appendTaperedArcOuterRects(ctx, cx, cy, size * 0.88, angle, 1.05, u);
  ctx.fill();

  // 外弧芯 + 内弧外层 + 5 枚熔火星芒臂合批（同为 mainColor）
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  appendTaperedArcCoreRects(ctx, cx, cy, size * 0.88, angle, 1.05, u);
  appendTaperedArcOuterRects(ctx, cx, cy, size * 0.72, angle, 0.85, u);
  for (let i = -2; i <= 2; i += 1) {
    const a = angle + i * 0.42;
    appendPixelSparkArmsRects(ctx, cx + Math.cos(a) * (size * 1.02), cy + Math.sin(a) * (size * 1.02), 1, u);
  }
  ctx.fill();

  // 内弧炽白锋刃
  ctx.fillStyle = '#fff6cc';
  ctx.beginPath();
  appendTaperedArcCoreRects(ctx, cx, cy, size * 0.72, angle, 0.85, u);
  ctx.fill();

  // 5 枚熔火像素星核合批
  ctx.fillStyle = '#fff4b8';
  ctx.beginPath();
  for (let i = -2; i <= 2; i += 1) {
    const a = angle + i * 0.42;
    ctx.rect(snapU(cx + Math.cos(a) * (size * 1.02), u), snapU(cy + Math.sin(a) * (size * 1.02), u), u, u);
  }
  ctx.fill();
}

/** 万妖共主普攻：三道并行青灵妖爪撕裂 */
export function drawTripleClawSlash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  angle: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const px = -sin;
  const py = cos;
  const half = size * 0.72;
  const spacing = Math.max(u * 4, size * 0.24);

  // 三道爪痕外辉合批
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  for (let c = -1; c <= 1; c += 1) {
    const hLen = half * (c === 0 ? 1.08 : 0.86);
    const ox = cx + px * c * spacing;
    const oy = cy + py * c * spacing;
    appendPixelLineRects(ctx, ox - cos * hLen, oy - sin * hLen, ox + cos * hLen, oy + sin * hLen, u, 3);
  }
  ctx.fill();

  // 三道爪痕主色合批
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  for (let c = -1; c <= 1; c += 1) {
    const hLen = half * (c === 0 ? 1.08 : 0.86);
    const ox = cx + px * c * spacing;
    const oy = cy + py * c * spacing;
    appendPixelLineRects(ctx, ox - cos * hLen, oy - sin * hLen, ox + cos * hLen, oy + sin * hLen, u, 2);
  }
  ctx.fill();

  // 三道爪痕锋芯合批
  ctx.fillStyle = '#ecfff4';
  ctx.beginPath();
  for (let c = -1; c <= 1; c += 1) {
    const hCore = half * (c === 0 ? 1.08 : 0.86) * 0.55;
    const ox = cx + px * c * spacing;
    const oy = cy + py * c * spacing;
    appendPixelLineRects(ctx, ox - cos * hCore, oy - sin * hCore, ox + cos * hCore, oy + sin * hCore, u, 1);
  }
  ctx.fill();
}

/** 周天星君普攻：星矛贯虹直线 + 四角菱形星芒爆裂 */
export function drawAstralStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  rot: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  const longArm = size * 0.92;
  const shortArm = size * 0.44;
  const d = shortArm * 0.78;

  // 横向主星芒外辉 + 亮芯
  drawPixelLineU(ctx, cx - longArm, cy, cx + longArm, cy, u, 3, glowColor);
  drawPixelLineU(ctx, cx - longArm, cy, cx + longArm, cy, u, 1, '#fff6d6');

  // 纵向星芒 + 斜向星菱合批（同为 mainColor）
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  appendPixelLineRects(ctx, cx, cy - longArm * 0.82, cx, cy + longArm * 0.82, u, 2);
  appendPixelLineRects(ctx, cx - d, cy - d, cx + d, cy + d, u, 1);
  appendPixelLineRects(ctx, cx - d, cy + d, cx + d, cy - d, u, 1);
  ctx.fill();

  drawPixelLineU(ctx, cx, cy - longArm * 0.82, cx, cy + longArm * 0.82, u, 1, '#ffffff');
  drawPixelEllipseRingU(ctx, cx, cy, size * 0.54, size * 0.24, u, '#ffe699', rot, true);
}

/** 血海修罗普攻：血镰双弧交错斩 */
export function drawBloodScytheRend(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  drawTaperedPixelCrossSlash(ctx, cx, cy, size * 0.58, u, mainColor);
  drawTaperedPixelArc(ctx, cx, cy, size * 0.78, -0.35, 0.9, u, glowColor, '#ffd6dc');
}

/** 鸿蒙道主普攻：青金太极道轮展开 + 阴阳四象星点 */
export function drawTaijiVoidImpact(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rot: number,
  u: number,
  mainColor: string,
  glowColor: string
): void {
  // 外圆 + 偶数象限青色星芒臂合批
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  if (radius > u) {
    appendPixelEllipseRingRects(ctx, cx, cy, radius, radius, u, 0, false);
  }
  for (let i = 0; i < 4; i += 2) {
    const a = rot + (i * Math.PI) / 2;
    appendPixelSparkArmsRects(ctx, cx + Math.cos(a) * radius * 0.82, cy + Math.sin(a) * radius * 0.82, 2, u);
  }
  ctx.fill();

  // 中虚线金环
  drawPixelCircleU(ctx, cx, cy, radius * 0.64, u, '#ffe9a8', true);

  // 奇数象限金色星芒臂合批
  ctx.fillStyle = '#ffe599';
  ctx.beginPath();
  for (let i = 1; i < 4; i += 2) {
    const a = rot + (i * Math.PI) / 2;
    appendPixelSparkArmsRects(ctx, cx + Math.cos(a) * radius * 0.82, cy + Math.sin(a) * radius * 0.82, 2, u);
  }
  ctx.fill();

  // 四象白核合批
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i < 4; i += 1) {
    const a = rot + (i * Math.PI) / 2;
    ctx.rect(snapU(cx + Math.cos(a) * radius * 0.82, u), snapU(cy + Math.sin(a) * radius * 0.82, u), u, u);
  }
  ctx.fill();

  // 内核光环
  drawPixelCircleU(ctx, cx, cy, radius * 0.28, u, glowColor, false);
}
