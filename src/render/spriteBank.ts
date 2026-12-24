import type { MonsterSpriteId, PetId } from '../game/types';

export type SpriteKey = 'player' | `pet_${PetId}` | MonsterSpriteId;

/** 全部需预加载的精灵资产（含 1 主角 + 4 灵兽 + 43 现有妖兽 + 本轮扩展物种） */
const BASE_SPRITE_KEYS: string[] = [
  'player',
  'pet_crane',
  'pet_fox',
  'pet_turtle',
  'pet_dragon',
  'monster_fox',
  'monster_wisp',
  'monster_ape',
  'monster_spider',
  'monster_fox_king',
  'monster_ape_king',
  'monster_serpent',
  'monster_golem',
  'monster_bat',
  'monster_poison_spider',
  'monster_ice_serpent',
  'monster_bat_king',
  'monster_bird',
  'monster_lava_golem',
  'monster_scorpion',
  'monster_fire_fox',
  'monster_phoenix',
  'monster_scorpion_king',
  'monster_swordspirit',
  'monster_demon',
  'monster_thunder_bat',
  'monster_sword_golem',
  'monster_sword_lord',
  'monster_dragon',
  'monster_star_wisp',
  'monster_sky_demon',
  'monster_star_sword',
  'monster_void_serpent',
  'monster_astral_dragon',
  'monster_chaos_lord',
  'monster_frost_wolf',
  'monster_snow_spirit',
  'monster_ice_bear',
  'monster_ice_phoenix',
  'monster_bone_knight',
  'monster_soul_lantern',
  'monster_nether_king',
  'monster_bronze_guard',
  'monster_golden_roc',
  'monster_thunder_bull',
  'monster_thunder_lord',
  'monster_chaos_beast',
  'monster_primordial_god',
  'monster_white_tiger',
  'monster_qilin',
  'monster_treant',
];

const AVAILABLE_BG_INDICES: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

interface LoadedSprite {
  img: HTMLImageElement;
  ready: boolean;
  flashCanvas: HTMLCanvasElement | null;
  variants: Map<string, HTMLCanvasElement>;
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
  private backgrounds = new Map<number, { img: HTMLImageElement; ready: boolean }>();
  private initialized = false;

  preloadAll(): void {
    if (this.initialized) return;
    this.initialized = true;
    const base = import.meta.env.BASE_URL || './';

    for (const key of BASE_SPRITE_KEYS) {
      this.ensureLoaded(key, base);
    }

    for (const i of AVAILABLE_BG_INDICES) {
      const img = new Image();
      img.decoding = 'async';
      const bgEntry = { img, ready: false };
      img.onload = () => {
        bgEntry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
      };
      img.src = `${base}backgrounds/realm_${i}.png`;
      this.backgrounds.set(i, bgEntry);
    }
  }

  private ensureLoaded(key: string, base?: string): LoadedSprite {
    const existing = this.entries.get(key);
    if (existing) return existing;
    const prefix = base ?? (import.meta.env.BASE_URL || './');
    const img = new Image();
    img.decoding = 'async';
    const entry: LoadedSprite = { img, ready: false, flashCanvas: null, variants: new Map() };
    img.onload = () => {
      entry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
    };
    img.src = `${prefix}sprites/${key}.png`;
    this.entries.set(key, entry);
    return entry;
  }

  get(key: string): HTMLImageElement | null {
    const entry = this.ensureLoaded(key);
    if (!entry.ready) return null;
    return entry.img;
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
    const direct = this.backgrounds.get(realmIndex);
    return Boolean(direct && direct.ready);
  }

  getBackground(realmIndex: number): HTMLImageElement | null {
    const direct = this.backgrounds.get(realmIndex);
    if (direct && direct.ready) return direct.img;
    const fallback = this.backgrounds.get(realmIndex % 12);
    if (fallback && fallback.ready) return fallback.img;
    const fallback10 = this.backgrounds.get(realmIndex % 10);
    if (fallback10 && fallback10.ready) return fallback10.img;
    return null;
  }

  /** 缓存受击纯白像素剪影 */
  getFlashSilhouette(key: string): HTMLCanvasElement | null {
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
