import type { MonsterSpriteId, PetId } from '../game/types';

export type SpriteKey = 'player' | `player_${string}` | `weapon_${string}` | `pet_${PetId}` | MonsterSpriteId;

/** 启动必载核心精灵（仅预载主角、默认灵器与基础灵兽，其余妖兽与背景图按需懒加载，大幅降低手机首屏内存与解码卡顿） */
const ESSENTIAL_SPRITE_KEYS: string[] = [
  'player',
  'weapon_default',
  'pet_crane',
  'pet_fox',
  'pet_turtle',
  'pet_dragon',
];

const BG_COUNT = 12;
const RETRY_COOLDOWN_MS = 30_000;
const MAX_LOAD_RETRIES = 2;

interface LoadedSprite {
  img: HTMLImageElement;
  ready: boolean;
  failed: boolean;
  retries: number;
  retryAfter: number;
  flashCanvas: HTMLCanvasElement | null;
  variants: Map<string, HTMLCanvasElement>;
}

interface LoadedBackground {
  img: HTMLImageElement;
  ready: boolean;
  failed: boolean;
  retries: number;
  retryAfter: number;
}

/** 保持黑墨描边与纯白高光不变的像素级色相/饱和度偏移 */
function shiftPixelHsl(
  r: number,
  g: number,
  b: number,
  hueDeg: number,
  satMult: number
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;

  // 保护深色墨线描边和极亮高光，保证像素变体边缘锐利干净
  if (l < 0.13 || l > 0.9 || max - min < 0.04) {
    return [r, g, b];
  }

  const d = max - min;
  let s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h /= 6;

  h = (h + hueDeg / 360) % 1;
  if (h < 0) h += 1;
  s = Math.max(0, Math.min(1, s * satMult));

  const hue2rgb = (p: number, q: number, tIn: number): number => {
    let t = tIn;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

class SpriteBank {
  private entries = new Map<string, LoadedSprite>();
  private backgrounds = new Map<number, LoadedBackground>();
  private initialized = false;

  preloadAll(): void {
    if (this.initialized) return;
    this.initialized = true;
    const base = import.meta.env.BASE_URL || './';

    for (const key of ESSENTIAL_SPRITE_KEYS) {
      this.ensureLoaded(key, base);
    }
    this.ensureBackground(0, base);
  }

  private ensureBackground(idx: number, base?: string): LoadedBackground {
    const slot = ((idx % BG_COUNT) + BG_COUNT) % BG_COUNT;
    const existing = this.backgrounds.get(slot);
    if (existing) {
      if (existing.failed && existing.retries < MAX_LOAD_RETRIES && Date.now() >= existing.retryAfter) {
        const prefix = base ?? (import.meta.env.BASE_URL || './');
        existing.failed = false;
        existing.retries += 1;
        existing.img.src = `${prefix}backgrounds/realm_${slot}.png`;
      }
      return existing;
    }
    const prefix = base ?? (import.meta.env.BASE_URL || './');
    const img = new Image();
    img.decoding = 'async';
    const bgEntry: LoadedBackground = { img, ready: false, failed: false, retries: 0, retryAfter: 0 };
    img.onload = () => {
      bgEntry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
      bgEntry.failed = false;
    };
    img.onerror = () => {
      bgEntry.ready = false;
      bgEntry.failed = true;
      bgEntry.retryAfter = Date.now() + RETRY_COOLDOWN_MS;
    };
    img.src = `${prefix}backgrounds/realm_${slot}.png`;
    this.backgrounds.set(slot, bgEntry);
    return bgEntry;
  }

  private ensureLoaded(key: string, base?: string): LoadedSprite {
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.failed && existing.retries < MAX_LOAD_RETRIES && Date.now() >= existing.retryAfter) {
        const prefix = base ?? (import.meta.env.BASE_URL || './');
        existing.failed = false;
        existing.retries += 1;
        existing.img.src = `${prefix}sprites/${key}.png`;
      }
      return existing;
    }
    const prefix = base ?? (import.meta.env.BASE_URL || './');
    const img = new Image();
    img.decoding = 'async';
    const entry: LoadedSprite = {
      img,
      ready: false,
      failed: false,
      retries: 0,
      retryAfter: 0,
      flashCanvas: null,
      variants: new Map(),
    };
    img.onload = () => {
      entry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
      entry.failed = false;
    };
    img.onerror = () => {
      entry.ready = false;
      entry.failed = true;
      entry.retryAfter = Date.now() + RETRY_COOLDOWN_MS;
    };
    img.src = `${prefix}sprites/${key}.png`;
    this.entries.set(key, entry);
    return entry;
  }

  get(key: SpriteKey): HTMLImageElement | null {
    const entry = this.ensureLoaded(key);
    if (!entry.ready) return null;
    return entry.img;
  }

  getSprite(key: SpriteKey): HTMLImageElement | null {
    return this.get(key);
  }

  /** 获取原图或保描边像素级配色变体（每物种最多 2~3 套配色，零模糊、零额外包体） */
  getVariant(key: string, hueDeg = 0, satMult = 1): HTMLImageElement | HTMLCanvasElement | null {
    const entry = this.ensureLoaded(key);
    if (!entry.ready) return null;
    if (!hueDeg && satMult === 1) return entry.img;

    const cacheKey = `${hueDeg}:${satMult.toFixed(2)}`;
    const cached = entry.variants.get(cacheKey);
    if (cached) return cached;

    const w = entry.img.naturalWidth;
    const h = entry.img.naturalHeight;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (!octx) return entry.img;
    octx.imageSmoothingEnabled = false;
    octx.drawImage(entry.img, 0, 0);
    const imgData = octx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue;
      const [nr, ng, nb] = shiftPixelHsl(d[i], d[i + 1], d[i + 2], hueDeg, satMult);
      d[i] = nr;
      d[i + 1] = ng;
      d[i + 2] = nb;
    }
    octx.putImageData(imgData, 0, 0);
    entry.variants.set(cacheKey, off);
    return off;
  }

  hasDirectBackground(realmIndex: number): boolean {
    if (realmIndex < 0 || realmIndex >= BG_COUNT) return false;
    const direct = this.ensureBackground(realmIndex);
    return direct.ready;
  }

  getBackground(realmIndex: number): HTMLImageElement | null {
    const direct = this.ensureBackground(realmIndex);
    if (direct.ready) return direct.img;
    const fallback0 = this.backgrounds.get(0);
    if (fallback0 && fallback0.ready) return fallback0.img;
    return null;
  }

  /** 缓存受击纯白像素剪影 */
  getFlashSilhouette(key: SpriteKey): HTMLCanvasElement | null {
    const entry = this.ensureLoaded(key);
    if (!entry.ready) return null;
    if (entry.flashCanvas) return entry.flashCanvas;

    const w = entry.img.naturalWidth;
    const h = entry.img.naturalHeight;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (!octx) return null;
    octx.imageSmoothingEnabled = false;
    octx.drawImage(entry.img, 0, 0);
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = '#fff3dc';
    octx.fillRect(0, 0, w, h);
    entry.flashCanvas = off;
    return off;
  }
}

export const spriteBank = new SpriteBank();
