import { ACHIEVEMENTS, getPlayerSkin } from '../game/achievements';
import { computeBestiarySummary } from '../game/bestiary';
import { DAO_HEARTS, getActiveSkillCombos, isValidDaoHeart } from '../game/builds';
import { getRealmDisplay } from '../game/data';
import type { GameEngine } from '../game/engine';
import { getAllocatedNodeCount } from '../game/talents';
import {
  getArtifactRealmTier,
  HEAVENLY_VOW_ORDER,
  isValidNatalArtifactId,
  NATAL_ARTIFACTS,
  SECT_LAW_ORDER,
} from '../game/worldSystems';
import { spriteBank, type SpriteKey } from '../render/spriteBank';
import { formatNum } from './format';

const CARD_WIDTH = 880;
const CARD_HEIGHT = 500;
const SPRITE_LOAD_TIMEOUT_MS = 2200;
const FONT_READY_TIMEOUT_MS = 250;

const FONT_SERIF = "'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, serif";
const FONT_SANS = "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', system-ui, sans-serif";

const FOOTER_TEXT = 'https://romantic-white.github.io/moyu-xiuxian/ · 摸鱼问道，带薪飞升';
const CARD_VERSION_STAMP = 'V1.0';

interface MetricPlaque {
  label: string;
  value: string;
  sub?: string;
  accent: string;
  valueColor?: string;
}

/** 轻量等待已加载字体就绪，超时直接继续，绝不阻塞离线生成 */
async function waitFontsBriefly(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, FONT_READY_TIMEOUT_MS);
      }),
    ]);
  } catch {
    // 忽略字体 API 异常
  }
}

/** 带超时的安全图片加载，避免离线或断链导致名片生成永久挂起 */
function loadImageWithTimeout(src: string, timeoutMs = SPRITE_LOAD_TIMEOUT_MS): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: HTMLImageElement | null): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const timer = window.setTimeout(() => finish(null), timeoutMs);

    img.onload = () => {
      finish(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    };
    img.onerror = () => finish(null);
    img.src = src;

    if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      finish(img);
    }
  });
}

async function resolveCultivatorSprite(spriteKey: string): Promise<HTMLImageElement | null> {
  const cached = spriteBank.get(spriteKey as SpriteKey);
  if (cached && cached.naturalWidth > 0 && cached.naturalHeight > 0) {
    return cached;
  }

  const base = import.meta.env.BASE_URL || './';
  const primary = await loadImageWithTimeout(`${base}sprites/${spriteKey}.png`);
  if (primary) return primary;

  if (spriteKey !== 'player') {
    const fallbackCached = spriteBank.get('player');
    if (fallbackCached && fallbackCached.naturalWidth > 0 && fallbackCached.naturalHeight > 0) {
      return fallbackCached;
    }
    return loadImageWithTimeout(`${base}sprites/player.png`);
  }

  return null;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** 根据目标宽度自适应截断字符串，避免长文本溢出 */
function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let end = text.length;
  while (end > 1 && ctx.measureText(text.slice(0, end) + ellipsis).width > maxWidth) {
    end -= 1;
  }
  return text.slice(0, Math.max(1, end)) + ellipsis;
}

/** 绘制自适应字号的单行主数值，大数或超长境界名永不裁切 */
function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxFontSize: number,
  minFontSize: number,
  fontWeight: string,
  fontFamily: string
): void {
  let size = maxFontSize;
  ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
  while (size > minFontSize && ctx.measureText(text).width > maxWidth) {
    size -= 1;
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
  }
  ctx.fillText(truncateText(ctx, text, maxWidth), x, y);
}

/** 将十六进制色转换为带透明度的 rgba */
function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(104, 240, 207, ${alpha})`;
}

/** 背景层：玄墨玉雕水墨山影 + 青瓷灵光 + 星尘 */
function drawInkJadeBackground(ctx: CanvasRenderingContext2D, accentGlow: string): void {
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  bgGrad.addColorStop(0, '#071115');
  bgGrad.addColorStop(0.46, '#0b1c21');
  bgGrad.addColorStop(1, '#060e12');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 左侧玉台青瓷光晕
  const leftAura = ctx.createRadialGradient(168, 232, 16, 168, 232, 240);
  leftAura.addColorStop(0, hexToRgba(accentGlow, 0.22));
  leftAura.addColorStop(0.45, 'rgba(56, 152, 132, 0.11)');
  leftAura.addColorStop(1, 'rgba(7, 17, 21, 0)');
  ctx.fillStyle = leftAura;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 右上暖金仙卷微光
  const goldAura = ctx.createRadialGradient(740, 74, 10, 740, 74, 270);
  goldAura.addColorStop(0, 'rgba(224, 178, 92, 0.13)');
  goldAura.addColorStop(0.55, 'rgba(224, 178, 92, 0.03)');
  goldAura.addColorStop(1, 'rgba(7, 17, 21, 0)');
  ctx.fillStyle = goldAura;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // 远景水墨山影（双层）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, CARD_HEIGHT);
  ctx.lineTo(0, 392);
  ctx.bezierCurveTo(130, 344, 240, 412, 395, 368);
  ctx.bezierCurveTo(530, 330, 660, 405, 880, 348);
  ctx.lineTo(CARD_WIDTH, CARD_HEIGHT);
  ctx.closePath();
  ctx.fillStyle = 'rgba(18, 43, 47, 0.42)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, CARD_HEIGHT);
  ctx.lineTo(0, 436);
  ctx.bezierCurveTo(160, 398, 320, 452, 510, 416);
  ctx.bezierCurveTo(660, 388, 770, 442, 880, 410);
  ctx.lineTo(CARD_WIDTH, CARD_HEIGHT);
  ctx.closePath();
  ctx.fillStyle = 'rgba(10, 26, 30, 0.65)';
  ctx.fill();

  // 背景淡墨道纹阵环
  ctx.strokeStyle = 'rgba(116, 224, 198, 0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(695, 275, 195, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.setLineDash([5, 7]);
  ctx.arc(695, 275, 152, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 固定分布灵气浮尘
  const motes: Array<[number, number, number, number]> = [
    [92, 132, 1.4, 0.35],
    [244, 126, 1.8, 0.42],
    [118, 258, 1.2, 0.28],
    [260, 274, 1.5, 0.36],
    [358, 72, 1.4, 0.28],
    [542, 56, 1.6, 0.32],
    [684, 96, 1.3, 0.26],
    [812, 136, 1.7, 0.34],
    [474, 398, 1.2, 0.24],
    [768, 418, 1.5, 0.3],
  ];
  for (const [mx, my, mr, ma] of motes) {
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(243, 212, 144, ${ma})`;
    ctx.fill();
  }
  ctx.restore();
}

/** 烫金双线画框 + 四角雕花 L 纹 */
function drawCarvedFrame(ctx: CanvasRenderingContext2D): void {
  ctx.save();

  // 外层金线
  drawRoundedRectPath(ctx, 14, 14, CARD_WIDTH - 28, CARD_HEIGHT - 28, 10);
  ctx.strokeStyle = 'rgba(217, 169, 89, 0.56)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 内层细金线
  drawRoundedRectPath(ctx, 21, 21, CARD_WIDTH - 42, CARD_HEIGHT - 42, 7);
  ctx.strokeStyle = 'rgba(217, 169, 89, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 四角 L 形雕花云纹
  const corners: Array<{ x: number; y: number; sx: number; sy: number }> = [
    { x: 14, y: 14, sx: 1, sy: 1 },
    { x: CARD_WIDTH - 14, y: 14, sx: -1, sy: 1 },
    { x: 14, y: CARD_HEIGHT - 14, sx: 1, sy: -1 },
    { x: CARD_WIDTH - 14, y: CARD_HEIGHT - 14, sx: -1, sy: -1 },
  ];

  for (const c of corners) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.sx, c.sy);

    // 主 L 雕边
    ctx.strokeStyle = '#e5bd73';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.lineTo(0, 6);
    ctx.quadraticCurveTo(0, 0, 6, 0);
    ctx.lineTo(28, 0);
    ctx.stroke();

    // 内回纹
    ctx.strokeStyle = 'rgba(104, 240, 207, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(8, 22);
    ctx.lineTo(8, 8);
    ctx.lineTo(22, 8);
    ctx.stroke();

    // 角落菱形金钉
    ctx.fillStyle = '#f3cf86';
    ctx.beginPath();
    ctx.moveTo(14, 10.5);
    ctx.lineTo(17.5, 14);
    ctx.lineTo(14, 17.5);
    ctx.lineTo(10.5, 14);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  ctx.restore();
}

/** 顶部卷首：朱砂「道」印 + 卷名 + 版本印章 */
function drawHeader(ctx: CanvasRenderingContext2D, achievementText: string): void {
  ctx.save();

  // 朱砂方印「道」
  const sealX = 38;
  const sealY = 32;
  const sealSize = 44;
  const sealGrad = ctx.createLinearGradient(sealX, sealY, sealX + sealSize, sealY + sealSize);
  sealGrad.addColorStop(0, '#cf4034');
  sealGrad.addColorStop(1, '#921f19');
  drawRoundedRectPath(ctx, sealX, sealY, sealSize, sealSize, 6);
  ctx.fillStyle = sealGrad;
  ctx.fill();

  drawRoundedRectPath(ctx, sealX + 3, sealY + 3, sealSize - 6, sealSize - 6, 4);
  ctx.strokeStyle = 'rgba(255, 227, 206, 0.62)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#fff3e4';
  ctx.font = `900 26px ${FONT_SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('道', sealX + sealSize / 2, sealY + sealSize / 2 + 1);

  // 主标题与副标题
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const titleX = 96;
  const mainTitle = '《摸鱼问道 · Slack to Immortality》';
  ctx.font = `900 22px ${FONT_SERIF}`;
  ctx.fillStyle = '#f6e7c8';
  ctx.fillText(mainTitle, titleX, 55);

  ctx.font = `500 12px ${FONT_SANS}`;
  ctx.fillStyle = '#7bb8a8';
  ctx.fillText(`道尊战报名片 · 玄墨玉雕 · ${achievementText}`, titleX + 4, 74);

  // 右上角 V0.9 印章
  const badgeW = 72;
  const badgeH = 28;
  const badgeX = CARD_WIDTH - 38 - badgeW;
  const badgeY = 39;
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 14);
  ctx.fillStyle = 'rgba(18, 38, 43, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(224, 178, 92, 0.72)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#f4cf82';
  ctx.font = `700 13px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CARD_VERSION_STAMP, badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);

  // 卷首金色分隔线 + 中央玉菱
  const divY = 89;
  const divGrad = ctx.createLinearGradient(38, divY, CARD_WIDTH - 38, divY);
  divGrad.addColorStop(0, 'rgba(217, 169, 89, 0.08)');
  divGrad.addColorStop(0.25, 'rgba(217, 169, 89, 0.45)');
  divGrad.addColorStop(0.5, 'rgba(104, 240, 207, 0.52)');
  divGrad.addColorStop(0.75, 'rgba(217, 169, 89, 0.45)');
  divGrad.addColorStop(1, 'rgba(217, 169, 89, 0.08)');
  ctx.strokeStyle = divGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(38, divY);
  ctx.lineTo(CARD_WIDTH - 38, divY);
  ctx.stroke();

  ctx.fillStyle = '#e8c47a';
  ctx.beginPath();
  ctx.moveTo(CARD_WIDTH / 2, divY - 3.5);
  ctx.lineTo(CARD_WIDTH / 2 + 5, divY);
  ctx.lineTo(CARD_WIDTH / 2, divY + 3.5);
  ctx.lineTo(CARD_WIDTH / 2 - 5, divY);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/** 左侧法相玉台：道尊像素立绘 + 灵阵光环 + 道号 + 法相称号 + 本命法宝徽章 */
function drawPortraitPedestal(
  ctx: CanvasRenderingContext2D,
  spriteImg: HTMLImageElement | null,
  params: {
    daoName: string;
    skinName: string;
    skinTitle: string;
    skinColor: string;
    skinGlow: string;
    artifactIcon: string;
    artifactName: string;
    artifactLevel: number;
    artifactColor: string;
    tierName: string;
    tierColor: string;
  }
): void {
  const x = 38;
  const y = 102;
  const w = 256;
  const h = 296;
  const cx = x + w / 2;

  ctx.save();

  // 玉台底板
  const panelGrad = ctx.createLinearGradient(x, y, x, y + h);
  panelGrad.addColorStop(0, 'rgba(13, 30, 35, 0.88)');
  panelGrad.addColorStop(1, 'rgba(8, 19, 24, 0.92)');
  drawRoundedRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(78, 184, 157, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 顶部鎏金眉线
  const topLineGrad = ctx.createLinearGradient(x + 28, y, x + w - 28, y);
  topLineGrad.addColorStop(0, 'rgba(217, 169, 89, 0)');
  topLineGrad.addColorStop(0.5, 'rgba(235, 195, 118, 0.72)');
  topLineGrad.addColorStop(1, 'rgba(217, 169, 89, 0)');
  ctx.strokeStyle = topLineGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 28, y + 1);
  ctx.lineTo(x + w - 28, y + 1);
  ctx.stroke();

  // 背景护道圆阵光环
  const haloCy = y + 92;
  const backGlow = ctx.createRadialGradient(cx, haloCy, 8, cx, haloCy, 76);
  backGlow.addColorStop(0, hexToRgba(params.skinColor, 0.25));
  backGlow.addColorStop(0.6, hexToRgba(params.skinGlow, 0.08));
  backGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = backGlow;
  ctx.beginPath();
  ctx.arc(cx, haloCy, 76, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = hexToRgba(params.skinColor, 0.28);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, haloCy, 60, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(217, 169, 89, 0.32)';
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.arc(cx, haloCy, 52, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 八卦方位星点
  for (let i = 0; i < 8; i += 1) {
    const angle = (Math.PI * 2 * i) / 8;
    const px = cx + Math.cos(angle) * 60;
    const py = haloCy + Math.sin(angle) * 60;
    ctx.beginPath();
    ctx.arc(px, py, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? '#f0ca7d' : hexToRgba(params.skinColor, 0.78);
    ctx.fill();
  }

  // 脚下青玉聚灵阵盘（椭圆透视）
  const ringCy = y + 148;
  const ringGlow = ctx.createRadialGradient(cx, ringCy, 4, cx, ringCy, 74);
  ringGlow.addColorStop(0, hexToRgba(params.skinColor, 0.34));
  ringGlow.addColorStop(0.55, hexToRgba(params.skinGlow, 0.14));
  ringGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.translate(cx, ringCy);
  ctx.scale(1, 0.31);
  ctx.fillStyle = ringGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 74, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = hexToRgba(params.skinColor, 0.65);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(240, 202, 125, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 像素法相立绘（关闭平滑插值，锐利放大）
  if (spriteImg && spriteImg.naturalWidth > 0 && spriteImg.naturalHeight > 0) {
    const maxW = 114;
    const maxH = 114;
    const rawScale = Math.min(maxW / spriteImg.naturalWidth, maxH / spriteImg.naturalHeight);
    const scale = rawScale >= 1 ? Math.max(1, Math.floor(rawScale * 2) / 2) : rawScale;
    const drawW = Math.round(spriteImg.naturalWidth * scale);
    const drawH = Math.round(spriteImg.naturalHeight * scale);
    const drawX = Math.round(cx - drawW / 2);
    const drawY = Math.round(ringCy - drawH + 14);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spriteImg, drawX, drawY, drawW, drawH);
    ctx.restore();
  } else {
    // 极端离线未缓存时的矢量剑修徽章兜底
    ctx.save();
    ctx.fillStyle = hexToRgba(params.skinColor, 0.85);
    ctx.beginPath();
    ctx.moveTo(cx, y + 48);
    ctx.lineTo(cx + 18, y + 106);
    ctx.lineTo(cx, y + 136);
    ctx.lineTo(cx - 18, y + 106);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f3cf86';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // 道号
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f8eed8';
  drawFittedText(ctx, params.daoName || '无名散修', cx, y + 190, w - 28, 21, 14, '900', FONT_SERIF);

  // 法相称号
  ctx.fillStyle = params.skinColor;
  ctx.font = `600 12.5px ${FONT_SANS}`;
  const skinLabel = `— ${params.skinName} · ${params.skinTitle} —`;
  ctx.fillText(truncateText(ctx, skinLabel, w - 24), cx, y + 212);

  // 本命法宝 + 器灵品阶铭牌
  const artX = x + 14;
  const artY = y + 226;
  const artW = w - 28;
  const artH = 56;
  drawRoundedRectPath(ctx, artX, artY, artW, artH, 8);
  ctx.fillStyle = 'rgba(13, 30, 36, 0.94)';
  ctx.fill();
  ctx.strokeStyle = hexToRgba(params.artifactColor, 0.45);
  ctx.lineWidth = 1;
  ctx.stroke();

  // 顶部小标 + 器灵境界徽章
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#89b3a9';
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillText('本命法宝', artX + 10, artY + 16);

  ctx.font = `700 11px ${FONT_SANS}`;
  const tierText = params.tierName;
  const tierPillW = Math.min(92, Math.max(46, ctx.measureText(tierText).width + 16));
  const tierPillX = artX + artW - 10 - tierPillW;
  const tierPillY = artY + 7;
  drawRoundedRectPath(ctx, tierPillX, tierPillY, tierPillW, 18, 9);
  ctx.fillStyle = hexToRgba(params.tierColor, 0.16);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(params.tierColor, 0.62);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = params.tierColor;
  ctx.textAlign = 'center';
  ctx.fillText(truncateText(ctx, tierText, tierPillW - 10), tierPillX + tierPillW / 2, tierPillY + 9.5);

  // 法宝名称与等级
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3e8d2';
  const artLine = `${params.artifactIcon} ${params.artifactName}  Lv.${params.artifactLevel}`;
  drawFittedText(ctx, artLine, artX + 10, artY + 41, artW - 20, 14, 11, '700', FONT_SANS);

  ctx.restore();
}

/** 右侧 2×3 雕玉数据铭牌网格 */
function drawTelemetryGrid(ctx: CanvasRenderingContext2D, plaques: MetricPlaque[]): void {
  const startX = 310;
  const startY = 102;
  const gridW = 532;
  const gapX = 14;
  const gapY = 13;
  const cols = 2;
  const cardW = (gridW - gapX) / cols; // 259
  const cardH = 90;

  ctx.save();
  for (let i = 0; i < plaques.length; i += 1) {
    const item = plaques[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    // 深墨玉底板
    const grad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
    grad.addColorStop(0, 'rgba(13, 30, 35, 0.88)');
    grad.addColorStop(1, 'rgba(8, 20, 25, 0.94)');
    drawRoundedRectPath(ctx, x, y, cardW, cardH, 9);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(78, 184, 157, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 左侧色条雕饰
    drawRoundedRectPath(ctx, x + 1, y + 14, 3.5, cardH - 28, 2);
    ctx.fillStyle = item.accent;
    ctx.fill();

    // 右上极细金角标
    ctx.strokeStyle = 'rgba(217, 169, 89, 0.36)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + cardW - 14, y + 6);
    ctx.lineTo(x + cardW - 6, y + 6);
    ctx.lineTo(x + cardW - 6, y + 14);
    ctx.stroke();

    // 指标名称
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#89b4aa';
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.fillText(item.label, x + 16, y + 25);

    // 核心数值
    ctx.fillStyle = item.valueColor ?? '#f7ecd4';
    drawFittedText(ctx, item.value, x + 16, y + 57, cardW - 28, 21, 13, '800', FONT_SANS);

    // 补充小字
    if (item.sub) {
      ctx.fillStyle = '#6c958d';
      ctx.font = `500 11px ${FONT_SANS}`;
      ctx.fillText(truncateText(ctx, item.sub, cardW - 28), x + 16, y + 77);
    }
  }
  ctx.restore();
}

/** 底部构筑铭文带 + 页脚网址 */
function drawBuildStripAndFooter(
  ctx: CanvasRenderingContext2D,
  daoHeartName: string,
  daoHeartColor: string,
  comboNames: Array<{ name: string; color: string }>,
  sectInfo?: { name: string; lawsCount: number; lawsTotal: number } | null
): void {
  const x = 38;
  const y = 410;
  const w = CARD_WIDTH - 76;
  const h = 38;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 8);
  ctx.fillStyle = 'rgba(11, 25, 30, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(217, 169, 89, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let cursorX = x + 12;
  const centerY = y + h / 2;

  // 本命道心徽章
  const heartText = `道心·${daoHeartName}`;
  ctx.font = `700 12.5px ${FONT_SANS}`;
  const heartPillW = ctx.measureText(heartText).width + 20;
  drawRoundedRectPath(ctx, cursorX, y + 7, heartPillW, 24, 12);
  ctx.fillStyle = hexToRgba(daoHeartColor, 0.16);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(daoHeartColor, 0.65);
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = daoHeartColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(heartText, cursorX + heartPillW / 2, centerY + 0.5);
  cursorX += heartPillW + 10;

  // V1.0 宗门印记徽章（开宗立派后展示宗门名与参悟法则数）
  if (sectInfo) {
    const sectColor = '#d2a6ff';
    ctx.font = `700 12px ${FONT_SANS}`;
    const rawSectText = `宗·${sectInfo.name} ${sectInfo.lawsCount}/${sectInfo.lawsTotal}法则`;
    const fittedSectText = truncateText(ctx, rawSectText, 210);
    const sectPillW = ctx.measureText(fittedSectText).width + 18;
    drawRoundedRectPath(ctx, cursorX, y + 7, sectPillW, 24, 12);
    ctx.fillStyle = 'rgba(156, 108, 224, 0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(214, 172, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = sectColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fittedSectText, cursorX + sectPillW / 2, centerY + 0.5);
    cursorX += sectPillW + 10;
  }

  cursorX += 4;

  // 竖隔线
  ctx.strokeStyle = 'rgba(217, 169, 89, 0.28)';
  ctx.beginPath();
  ctx.moveTo(cursorX - 7, y + 10);
  ctx.lineTo(cursorX - 7, y + h - 10);
  ctx.stroke();

  // 神通连携标签
  ctx.textAlign = 'left';
  ctx.fillStyle = '#87b1a7';
  ctx.font = `600 12px ${FONT_SANS}`;
  const comboPrefix = '神通连携：';
  ctx.fillText(comboPrefix, cursorX, centerY + 0.5);
  cursorX += ctx.measureText(comboPrefix).width + 2;

  const rightLimit = x + w - 12;
  if (comboNames.length === 0) {
    ctx.fillStyle = '#6f928b';
    ctx.font = `500 12px ${FONT_SANS}`;
    ctx.fillText('自在散修（暂未激活神通连携）', cursorX, centerY + 0.5);
  } else {
    ctx.font = `700 12px ${FONT_SANS}`;
    for (let i = 0; i < comboNames.length; i += 1) {
      const combo = comboNames[i];
      const pillW = ctx.measureText(combo.name).width + 16;
      if (cursorX + pillW > rightLimit) {
        const rest = comboNames.length - i;
        if (rightLimit - cursorX >= 36) {
          ctx.fillStyle = '#d9b97a';
          ctx.fillText(`+${rest}`, cursorX + 2, centerY + 0.5);
        }
        break;
      }
      drawRoundedRectPath(ctx, cursorX, y + 8, pillW, 22, 11);
      ctx.fillStyle = hexToRgba(combo.color, 0.14);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(combo.color, 0.52);
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = combo.color;
      ctx.textAlign = 'center';
      ctx.fillText(combo.name, cursorX + pillW / 2, centerY + 0.5);
      ctx.textAlign = 'left';
      cursorX += pillW + 8;
    }
  }

  // 底部网址铭文
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(182, 206, 198, 0.72)';
  ctx.font = `500 11.5px ${FONT_SANS}`;
  ctx.fillText(FOOTER_TEXT, CARD_WIDTH / 2, 466);

  ctx.restore();
}

async function renderDaoCardCanvas(engine: GameEngine): Promise<HTMLCanvasElement> {
  const { save, stats } = engine;
  const skin = getPlayerSkin(save.activeSkin);

  const [, spriteImg] = await Promise.all([
    waitFontsBriefly(),
    resolveCultivatorSprite(skin.spriteKey),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法初始化 2D 画布上下文');
  }

  const allocatedStars = getAllocatedNodeCount(save);
  const bestiarySummary = computeBestiarySummary(save);
  const completedVows = Array.isArray(save.completedVows) ? save.completedVows.length : 0;
  const totalEncounters = Math.max(0, Math.floor(save.totalEncounters ?? 0));
  const bestFloor = Math.max(save.maxFloor, save.ascensionBestFloor ?? 0);
  const achUnlocked = Array.isArray(save.achievements) ? save.achievements.length : 0;

  const artifactId = isValidNatalArtifactId(save.natalArtifact?.id)
    ? save.natalArtifact.id
    : 'bamboo_swords';
  const artifactDef = NATAL_ARTIFACTS[artifactId];
  const artifactLevel = Math.max(0, Math.floor(save.natalArtifact?.level ?? 0));
  const artifactTier = getArtifactRealmTier(artifactLevel);

  const daoHeartId = isValidDaoHeart(save.daoHeart) ? save.daoHeart : 'none';
  const daoHeartDef = DAO_HEARTS[daoHeartId];
  const activeCombos = getActiveSkillCombos(save.equippedSkills ?? []);

  drawInkJadeBackground(ctx, skin.swordGlow);
  drawCarvedFrame(ctx);
  drawHeader(ctx, `成就 ${achUnlocked}/${ACHIEVEMENTS.length}`);

  drawPortraitPedestal(ctx, spriteImg, {
    daoName: save.daoName || '无名散修',
    skinName: skin.name,
    skinTitle: skin.title,
    skinColor: skin.swordColor,
    skinGlow: skin.swordGlow,
    artifactIcon: artifactDef.icon,
    artifactName: artifactDef.name,
    artifactLevel,
    artifactColor: artifactDef.color,
    tierName: artifactTier.name,
    tierColor: artifactTier.color,
  });

  const plaques: MetricPlaque[] = [
    {
      label: '道行境界',
      value: getRealmDisplay(save.playerLevel),
      sub: `渡劫 ${Math.max(save.tribulationStage ?? 0, save.highestTribulationStage ?? 0)} 次`,
      accent: '#68f0cf',
    },
    {
      label: '道果战力',
      value: formatNum(stats.combatPower),
      sub: `攻 ${formatNum(stats.atk)} · 血 ${formatNum(stats.maxHp)}`,
      accent: '#f5c85c',
      valueColor: '#ffe39a',
    },
    {
      label: '历史最高',
      value: `第 ${bestFloor} 层`,
      sub: bestFloor !== save.maxFloor ? `本世最高第 ${save.maxFloor} 层` : `当前第 ${save.floor} 层`,
      accent: '#78d8ff',
    },
    {
      label: '兵解飞升',
      value: `${save.ascensionCount ?? 0} 次 · ${allocatedStars} 星`,
      sub: `镇妖 ${save.towerCleared ?? 0} · 古剑 ${save.swordCleared ?? 0} · 洪荒 ${save.huntCleared ?? 0}`,
      accent: '#c49eff',
    },
    {
      label: '天道誓约',
      value: `${completedVows}/${HEAVENLY_VOW_ORDER.length} · 奇遇 ${totalEncounters} 次`,
      sub: `洞府灵脉 Lv.${save.cave?.veinLevel ?? 0}`,
      accent: '#ff9359',
    },
    {
      label: '万妖图鉴',
      value: `${bestiarySummary.unlockedCount}/${bestiarySummary.totalUnique} · 斩妖 ${formatNum(save.totalKills)}`,
      sub: `妖王斩杀 ${formatNum(save.totalBossKills)} · 星级 ${bestiarySummary.totalStars}`,
      accent: '#7ef5a8',
    },
  ];

  const sectInfo = save.sect?.founded
    ? {
        name: save.sect.name?.trim() || '青云摸鱼宗',
        lawsCount: Array.isArray(save.sect.laws) ? save.sect.laws.length : 0,
        lawsTotal: SECT_LAW_ORDER.length,
      }
    : null;

  drawTelemetryGrid(ctx, plaques);
  drawBuildStripAndFooter(
    ctx,
    daoHeartDef.name,
    daoHeartDef.color,
    activeCombos.map((c) => ({ name: c.name, color: c.color })),
    sectInfo
  );

  return canvas;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('生成战报名片 PNG 失败'));
      }
    }, 'image/png');
  });
}

function buildShareFilename(engine: GameEngine): string {
  const rawName = (engine.save.daoName || '无名散修').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 16) || '道尊';
  const bestFloor = Math.max(engine.save.maxFloor, engine.save.ascensionBestFloor ?? 0);
  return `摸鱼问道-${rawName}-F${bestFloor}.png`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/** 渲染「摸鱼问道 · 道尊战报名片」并返回 PNG Data URL */
export async function renderDaoCardDataUrl(engine: GameEngine): Promise<string> {
  const canvas = await renderDaoCardCanvas(engine);
  return canvas.toDataURL('image/png');
}

/** 生成并触发下载「道尊战报名片」PNG */
export async function downloadDaoShareCard(engine: GameEngine): Promise<boolean> {
  try {
    const canvas = await renderDaoCardCanvas(engine);
    const blob = await canvasToPngBlob(canvas);
    triggerBlobDownload(blob, buildShareFilename(engine));
    return true;
  } catch {
    return false;
  }
}

/** 优先将战报名片 PNG 复制到剪贴板；若浏览器不支持图像写入则自动降级为下载 PNG */
export async function copyDaoShareCard(engine: GameEngine): Promise<'copied' | 'downloaded'> {
  const canvas = await renderDaoCardCanvas(engine);
  const blob = await canvasToPngBlob(canvas);

  const canWriteClipboardImage =
    typeof navigator !== 'undefined' &&
    typeof navigator.clipboard?.write === 'function' &&
    typeof ClipboardItem !== 'undefined';

  if (canWriteClipboardImage) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    } catch {
      // 剪贴板权限受限或浏览器不支持 image/png 写入，降级为下载
    }
  }

  triggerBlobDownload(blob, buildShareFilename(engine));
  return 'downloaded';
}
