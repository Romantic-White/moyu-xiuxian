import type { MonsterSpriteId, PetId } from '../game/types';

export type SpriteKey = 'player' | `pet_${PetId}` | MonsterSpriteId;

const ALL_SPRITE_KEYS: SpriteKey[] = [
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
];

const REALM_BG_COUNT = 10;

interface LoadedSprite {
  img: HTMLImageElement;
  ready: boolean;
  flashCanvas: HTMLCanvasElement | null;
}

class SpriteBank {
  private entries = new Map<SpriteKey, LoadedSprite>();
  private backgrounds: Array<{ img: HTMLImageElement; ready: boolean }> = [];
  private initialized = false;

  preloadAll(): void {
    if (this.initialized) return;
    this.initialized = true;
    const base = import.meta.env.BASE_URL || './';

    for (const key of ALL_SPRITE_KEYS) {
      const img = new Image();
      img.decoding = 'async';
      const entry: LoadedSprite = { img, ready: false, flashCanvas: null };
      img.onload = () => {
        entry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
      };
      img.src = `${base}sprites/${key}.png`;
      this.entries.set(key, entry);
    }

    for (let i = 0; i < REALM_BG_COUNT; i += 1) {
      const img = new Image();
      img.decoding = 'async';
      const bgEntry = { img, ready: false };
      img.onload = () => {
        bgEntry.ready = img.naturalWidth > 0 && img.naturalHeight > 0;
      };
      img.src = `${base}backgrounds/realm_${i}.png`;
      this.backgrounds.push(bgEntry);
    }
  }

  get(key: SpriteKey): HTMLImageElement | null {
    const entry = this.entries.get(key);
    if (!entry || !entry.ready) return null;
    return entry.img;
  }

  getBackground(realmIndex: number): HTMLImageElement | null {
    const idx = ((realmIndex % REALM_BG_COUNT) + REALM_BG_COUNT) % REALM_BG_COUNT;
    const entry = this.backgrounds[idx];
    if (!entry || !entry.ready) return null;
    return entry.img;
  }

  /** 缓存受击纯白像素剪影，避免每帧分配离屏画布 */
  getFlashSilhouette(key: SpriteKey): HTMLCanvasElement | null {
    const entry = this.entries.get(key);
    if (!entry || !entry.ready) return null;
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
