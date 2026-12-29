/**
 * 1:1 对齐角色 64×64 美术像素密度的精修像素特效绘制库
 * 所有特效均基于统一美术像素单位 u（= 角色精灵在画布上的单像素物理宽度）绘制，
 * 带深色/亮色分层明暗与 1u 锐利尖端，彻底消除粗块违和感。
 */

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

export function getSoftGlowStamp(color: string): HTMLCanvasElement {
  const cached = glowStampCache.get(color);
  if (cached) return cached;
  if (glowStampCache.size >= 48) {
    const firstKey = glowStampCache.keys().next().value;
    if (firstKey !== undefined) glowStampCache.delete(firstKey);
  }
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
  glowStampCache.set(color, c);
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
    for (let y = 0; y < h; y += 1) {
      const row = rows[y];
      for (let x = 0; x < w; x += 1) {
        const ch = row[x];
        const col = palette[ch];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
  stampCache.set(key, c);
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
  ctx.fillStyle = color;
  ctx.fillRect(x - arm, y, (armUnits * 2 + 1) * u, u);
  ctx.fillRect(x, y - arm, u, (armUnits * 2 + 1) * u);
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
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / u));
  const sz = Math.max(1, thicknessUnits) * u;
  const half = Math.floor(thicknessUnits / 2) * u;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const sx = snapU(x0 + (x1 - x0) * t, u);
    const sy = snapU(y0 + (y1 - y0) * t, u);
    ctx.fillRect(sx - half, sy - half, sz, sz);
  }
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
    ctx.fillRect(sx, sy, u, u);
  }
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
  const arcLen = Math.max(8, radius * halfSpan * 2);
  const steps = Math.max(16, Math.ceil(arcLen / (u * 0.9)));
  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps; // 0..1
    const bell = Math.sin(f * Math.PI); // 0 -> 1 -> 0
    const a = centerAngle + (f * 2 - 1) * halfSpan;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const bx = snapU(cx + nx * radius, u);
    const by = snapU(cy + ny * radius, u);

    // 外层主色刃体（随 bell 从 1u 到 3u）
    ctx.fillStyle = outerColor;
    ctx.fillRect(bx, by, u, u);
    if (bell > 0.35) {
      ctx.fillRect(snapU(cx + nx * (radius - u), u), snapU(cy + ny * (radius - u), u), u, u);
    }
    if (bell > 0.7) {
      ctx.fillRect(snapU(cx + nx * (radius + u), u), snapU(cy + ny * (radius + u), u), u, u);
    }
    // 内层锋芒白脊
    if (bell > 0.45) {
      ctx.fillStyle = coreColor;
      ctx.fillRect(bx, by, u, u);
    }
  }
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
  const halfSpan = 0.92;
  const steps = Math.max(22, Math.ceil((radius * halfSpan * 2) / (u * 0.85)));
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const ox = cx - dx * radius * 0.35;
  const oy = cy - dy * radius * 0.35;

  for (let i = 0; i <= steps; i += 1) {
    const f = i / steps;
    const bell = Math.sin(f * Math.PI);
    const a = angle + (f * 2 - 1) * halfSpan;
    const rx = Math.cos(a);
    const ry = Math.sin(a);

    // 外沿暗青轮廓 + 主体剑气 + 锐白剑锋 + 后曳抖动像素尾
    const thickness = Math.max(1, Math.round(bell * 4));
    for (let k = -thickness; k <= 1; k += 1) {
      // 尾端做棋盘抖动（dithering）让剑气轻盈通透
      if (k <= -thickness + 1 && (i + k) % 2 === 0 && bell < 0.85) continue;
      const rCur = radius + k * u;
      const px = snapU(ox + rx * rCur, u);
      const py = snapU(oy + ry * rCur, u);
      if (k === 1 && bell > 0.3) {
        ctx.fillStyle = '#ffffff';
      } else if (k === 0) {
        ctx.fillStyle = '#d8fff4';
      } else if (k >= -2) {
        ctx.fillStyle = mainColor;
      } else {
        ctx.fillStyle = '#1f6e5c';
      }
      ctx.fillRect(px, py, u, u);
    }
  }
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
  const dirs: Array<[number, number]> = [
    [1, 1],
    [1, -1],
  ];
  const steps = Math.max(18, Math.ceil((halfLen * 2.8) / u));
  for (const [sx, sy] of dirs) {
    const pxDir = -sy;
    const pyDir = sx;
    for (let i = 0; i <= steps; i += 1) {
      const f = i / steps;
      const bell = Math.sin(f * Math.PI);
      const t = (f * 2 - 1) * halfLen;
      const bx = cx + sx * t;
      const by = cy + sy * t;
      const halfThick = Math.floor(bell * 2.4);

      for (let k = -halfThick - 1; k <= halfThick + 1; k += 1) {
        if (Math.abs(k) === halfThick + 1 && bell < 0.35) continue;
        const x = snapU(bx + pxDir * k * u * 0.72, u);
        const y = snapU(by + pyDir * k * u * 0.72, u);
        if (k === 0 && bell > 0.25) {
          ctx.fillStyle = '#ffe8ee';
        } else if (Math.abs(k) <= halfThick) {
          ctx.fillStyle = mainColor;
        } else {
          ctx.fillStyle = '#5e0d20';
        }
        ctx.fillRect(x, y, u, u);
      }
    }
  }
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
  const tongues = [
    { ox: -10 * u, hMult: 0.68, maxW: 5, phase: 0 },
    { ox: 0, hMult: 1.0, maxW: 7, phase: 2.1 },
    { ox: 10 * u, hMult: 0.72, maxW: 5, phase: 4.2 },
  ];

  for (const tg of tongues) {
    const rows = Math.max(6, Math.round((height * tg.hMult) / u));
    for (let r = 0; r < rows; r += 1) {
      const frac = r / rows; // 0 = 底部, 1 = 焰尖
      const sway = Math.round(Math.sin(elapsed * 20 + tg.phase + frac * 5.2) * (1.8 * frac + 0.4)) * u;
      // 火焰水滴轮廓：底部略圆润，中段饱满，顶部细尖摇曳
      const profile = frac < 0.18 ? 0.7 + (frac / 0.18) * 0.3 : Math.pow(1 - (frac - 0.18) / 0.82, 0.85);
      const halfCols = Math.max(0, Math.round(profile * tg.maxW));
      const fx = snapU(cx + tg.ox, u) + sway;
      const fy = snapU(baseY, u) - r * u;

      for (let col = -halfCols; col <= halfCols; col += 1) {
        const edgeDist = halfCols - Math.abs(col);
        if (edgeDist === 0) {
          ctx.fillStyle = frac < 0.65 ? '#7c1824' : '#c9382b';
        } else if (edgeDist === 1 || frac > 0.72) {
          ctx.fillStyle = '#e84b2c';
        } else if (edgeDist <= 3 || frac > 0.48) {
          ctx.fillStyle = '#ff9c38';
        } else {
          ctx.fillStyle = '#fff3a8';
        }
        ctx.fillRect(fx + col * u, fy, u, u);
      }
    }
    // 焰尖跃出的 1u 独立火星
    const emberY = snapU(baseY - height * tg.hMult - ((elapsed * 45 + tg.phase * 12) % 18) * (u * 0.5), u);
    const emberX = snapU(cx + tg.ox + Math.sin(elapsed * 14 + tg.phase) * 4 * u, u);
    ctx.fillStyle = '#ffe885';
    ctx.fillRect(emberX, emberY, u, u);
  }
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
  const spikes = [
    { ox: -13 * st, h: 32 * st, halfW: 4, tilt: -0.22 },
    { ox: 0, h: 48 * st, halfW: 6, tilt: 0 },
    { ox: 13 * st, h: 34 * st, halfW: 4, tilt: 0.22 },
  ];

  for (const sp of spikes) {
    const rows = Math.max(4, Math.round((sp.h * rise) / u));
    for (let r = 0; r < rows; r += 1) {
      const frac = r / rows;
      const halfCols = Math.max(0, Math.round((1 - frac) * sp.halfW));
      const tiltShift = Math.round(r * sp.tilt) * u;
      const ix = snapU(cx + sp.ox, u) + tiltShift;
      const iy = snapU(baseY, u) - r * u;

      for (let col = -halfCols; col <= halfCols; col += 1) {
        if (Math.abs(col) === halfCols || r === rows - 1) {
          ctx.fillStyle = '#12334d'; // 1u 寒冰轮廓描边
        } else if (col === -halfCols + 1) {
          ctx.fillStyle = '#ebfcff'; // 左侧纯白晶棱高光
        } else if (col < 0) {
          ctx.fillStyle = '#7ce2ff'; // 受光亮面
        } else if (col === 0) {
          ctx.fillStyle = '#4bb8e8'; // 晶脊分界
        } else {
          ctx.fillStyle = '#2976ad'; // 右侧背光暗面
        }
        ctx.fillRect(ix + col * u, iy, u, u);
      }
    }
  }
}

/** 冰封状态：切角六边形像素冰晶牢（非粗糙方框） */
export function drawPixelIceCage(
  ctx: CanvasRenderingContext2D,
  u: number
): void {
  const rx = 24;
  const ry = 30;
  const bevel = 8;
  // 半透明切角冰体填充
  ctx.fillStyle = 'rgba(110, 218, 255, 0.24)';
  for (let y = -ry; y <= ry; y += u) {
    const edgeCut = Math.max(0, Math.abs(y) - (ry - bevel));
    const hw = Math.max(u, rx - edgeCut);
    const sx = snapU(-hw, u);
    const w = snapU(hw * 2, u);
    ctx.fillRect(sx, snapU(y, u), w, u);
    // 1u 晶莹边框
    ctx.fillStyle = '#b8f3ff';
    ctx.fillRect(sx, snapU(y, u), u, u);
    ctx.fillRect(sx + w - u, snapU(y, u), u, u);
    ctx.fillStyle = 'rgba(110, 218, 255, 0.24)';
  }
  // 顶底横棱与斜向冰面反光条
  ctx.fillStyle = '#e8fbff';
  ctx.fillRect(snapU(-(rx - bevel), u), snapU(-ry, u), snapU((rx - bevel) * 2, u), u);
  ctx.fillRect(snapU(-(rx - bevel), u), snapU(ry, u), snapU((rx - bevel) * 2, u), u);
  drawPixelLineU(ctx, -14, -18, -4, -26, u, 1, '#f0fdff');
  drawPixelLineU(ctx, -14, -6, 6, -24, u, 1, '#c8f5ff');
}

/** 九霄引雷 / 渡劫天雷：1u 白热电芯 + 3u 青蓝电晕 + 1u 微细分支电弧 */
export function drawPixelLightning(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  u: number,
  color: string
): void {
  for (let idx = 0; idx + 1 < points.length; idx += 1) {
    const a = points[idx];
    const b = points[idx + 1];
    drawPixelLineU(ctx, a.x, a.y, b.x, b.y, u, 3, color);
    // 每隔一段画一根 1u 细微闪电分叉
    if (idx % 2 === 1) {
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dir = idx % 4 === 1 ? 1 : -1;
      drawPixelLineU(ctx, mx, my, mx + dir * 10 * u, my + 8 * u, u, 1, color);
    }
  }
  for (let idx = 0; idx + 1 < points.length; idx += 1) {
    const a = points[idx];
    const b = points[idx + 1];
    drawPixelLineU(ctx, a.x, a.y, b.x, b.y, u, 1, '#ffffff');
  }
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

  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + progress * 1.4;
    const tipX = cx + Math.cos(a) * rad;
    const tipY = cy + Math.sin(a) * rad * 0.4;
    const midX = cx + Math.cos(a) * rad * 0.52;
    const midY = cy + Math.sin(a) * rad * 0.22;
    drawPixelLineU(ctx, midX, midY, tipX, tipY, u, 2, '#5ecfa8');
    drawPixelLineU(ctx, midX, midY, tipX, tipY, u, 1, '#d4fff0');
  }

  for (let i = 0; i < 3; i += 1) {
    const hx = cx + (i - 1) * 16 * st;
    const hy = cy - (18 + progress * 44 + i * 7) * st;
    drawPixelSparkU(ctx, hx, hy, 2, u, '#6de0a8', '#e6fff5');
  }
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
  const verts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 8; i += 1) {
    const a = rot + (i * Math.PI) / 4;
    verts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  for (let i = 0; i < 8; i += 1) {
    const a = verts[i];
    const b = verts[(i + 1) % 8];
    drawPixelLineU(ctx, a.x, a.y, b.x, b.y, u, 2, glowColor);
    drawPixelLineU(ctx, a.x, a.y, b.x, b.y, u, 1, mainColor);
  }
  drawPixelCircleU(ctx, cx, cy, radius * 0.52, u, mainColor, true);
  drawPixelSparkU(ctx, cx, cy, Math.max(3, Math.round(radius / (u * 3.4))), u, mainColor, '#fffbe6');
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
  // 宽厚重刃斩痕（暗红边 + 猩红主体 + 炽白刀锋）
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
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 + 0.25;
    const len = i % 2 === 0 ? r : r * 0.68;
    const tx = cx + Math.cos(a) * len;
    const ty = cy + Math.sin(a) * len;
    drawPixelLineU(ctx, cx, cy, tx, ty, u, 2, glowColor);
    drawPixelLineU(ctx, cx, cy, tx, ty, u, 1, '#ecfbff');
  }
  drawPixelCircleU(ctx, cx, cy, r * 0.45, u, mainColor, true);
  drawPixelSparkU(ctx, cx, cy, 3, u, mainColor, '#ffffff');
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
  drawTaperedPixelArc(ctx, cx, cy, size * 0.88, angle, 1.05, u, glowColor, mainColor);
  drawTaperedPixelArc(ctx, cx, cy, size * 0.72, angle, 0.85, u, mainColor, '#fff6cc');
  // 戟锋外沿飞溅熔火像素星
  for (let i = -2; i <= 2; i += 1) {
    const a = angle + i * 0.42;
    const sx = cx + Math.cos(a) * (size * 1.02);
    const sy = cy + Math.sin(a) * (size * 1.02);
    drawPixelSparkU(ctx, sx, sy, 1, u, mainColor, '#fff4b8');
  }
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

  for (let c = -1; c <= 1; c += 1) {
    const lenMult = c === 0 ? 1.08 : 0.86;
    const ox = cx + px * c * spacing;
    const oy = cy + py * c * spacing;
    const x0 = ox - cos * half * lenMult;
    const y0 = oy - sin * half * lenMult;
    const x1 = ox + cos * half * lenMult;
    const y1 = oy + sin * half * lenMult;
    drawPixelLineU(ctx, x0, y0, x1, y1, u, 3, glowColor);
    drawPixelLineU(ctx, x0, y0, x1, y1, u, 2, mainColor);
    drawPixelLineU(
      ctx,
      ox - cos * half * lenMult * 0.55,
      oy - sin * half * lenMult * 0.55,
      ox + cos * half * lenMult * 0.55,
      oy + sin * half * lenMult * 0.55,
      u,
      1,
      '#ecfff4'
    );
  }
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
  // 横纵主星芒
  drawPixelLineU(ctx, cx - longArm, cy, cx + longArm, cy, u, 3, glowColor);
  drawPixelLineU(ctx, cx - longArm, cy, cx + longArm, cy, u, 1, '#fff6d6');
  drawPixelLineU(ctx, cx, cy - longArm * 0.82, cx, cy + longArm * 0.82, u, 2, mainColor);
  drawPixelLineU(ctx, cx, cy - longArm * 0.82, cx, cy + longArm * 0.82, u, 1, '#ffffff');
  // 斜向星菱
  const d = shortArm * 0.78;
  drawPixelLineU(ctx, cx - d, cy - d, cx + d, cy + d, u, 1, mainColor);
  drawPixelLineU(ctx, cx - d, cy + d, cx + d, cy - d, u, 1, mainColor);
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
  drawPixelCircleU(ctx, cx, cy, radius, u, mainColor, false);
  drawPixelCircleU(ctx, cx, cy, radius * 0.64, u, '#ffe9a8', true);
  // 太极双鱼旋点
  for (let i = 0; i < 4; i += 1) {
    const a = rot + (i * Math.PI) / 2;
    const sx = cx + Math.cos(a) * radius * 0.82;
    const sy = cy + Math.sin(a) * radius * 0.82;
    drawPixelSparkU(ctx, sx, sy, 2, u, i % 2 === 0 ? mainColor : '#ffe599', '#ffffff');
  }
  drawPixelCircleU(ctx, cx, cy, radius * 0.28, u, glowColor, false);
}
