import { getPlayerSkin, type PlayerSkinDef, type SkinAttackStyle } from '../game/achievements';
import { getPrimaryEnemy } from '../game/combat';
import {
  getHerbTrialConfig,
  getHuntTrialConfig,
  getRealmMajorIndexByLevel,
  getSecretRealmByIndex,
  getSecretRealmTheme,
  getSwordTrialConfig,
  getTowerStageConfig,
  MONSTER_RARITIES,
  PETS,
  RARITIES,
} from '../game/data';
import type { GameEngine } from '../game/engine';
import { D, decRatio } from '../game/mathSafe';
import type { EnemyState, NatalArtifactId, VisualEvent } from '../game/types';
import {
  getArtifactRealmTier,
  isValidNatalArtifactId,
  NATAL_ARTIFACTS,
} from '../game/worldSystems';
import { formatNum } from '../ui/format';
import {
  drawAstralStarburst,
  drawBloodScytheRend,
  drawCrystalShatterImpact,
  drawFlameHalberdWave,
  drawHeavyCleaveSlash,
  drawPixelCircleU,
  drawPixelCrescentWave,
  drawPixelEllipseRingU,
  drawPixelFlamePillar,
  drawPixelIceCage,
  drawPixelIceSpikes,
  drawPixelLightning,
  drawPixelLineU,
  drawPixelLotus,
  drawPixelOctagonSeal,
  drawPixelSparkU,
  drawTaijiVoidImpact,
  drawTaperedPixelArc,
  drawTaperedPixelCrossSlash,
  drawTripleClawSlash,
  getArtPixelSize,
  getBloodOrbStamp,
  getFineArtPixelSize,
  getMeteorStamp,
  getPixelSwordStamp,
  getSoftGlowStamp,
  snapU,
} from './pixelVfx';
import { spriteBank } from './spriteBank';

type FloatingTextLane = 'damage' | 'reward' | 'status';

interface FloatingText {
  lane: FloatingTextLane;
  x: number;
  y: number;
  targetY?: number;
  ribbonW?: number;
  vx: number;
  vy: number;
  gravity: number;
  text: string;
  color: string;
  size: number;
  isCrit: boolean;
  isTitle: boolean;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  additive?: boolean;
}

interface SlashArc {
  x: number;
  y: number;
  radius: number;
  angle: number;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

interface LightningBolt {
  points: Array<{ x: number; y: number }>;
  color: string;
  life: number;
  maxLife: number;
}

interface RainSword {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  isGround?: boolean;
}

/** 短暂炽亮叠光闪爆（破盾碎裂 / 神通连携 / 妖王词缀触发） */
interface FlashBurst {
  x: number;
  y: number;
  radius: number;
  color: string;
  coreColor: string;
  kind: 'shatter' | 'combo' | 'trait';
  life: number;
  maxLife: number;
}

/** 1. 青莲剑诀：飞掠月牙剑气波 */
interface CrescentWave {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

/** 3. 太虚吐纳：脚下旋转展开的八瓣青莲 */
interface LotusBloom {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

/** 4. 红莲业火：升腾火柱 */
interface FlamePillar {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

/** 5. 万剑归宗：天空金色剑阵门 */
interface SkyPortal {
  x: number;
  y: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

/** 6. 嗜血魔剑：猩红十字重斩 + 回飞吸血灵珠 */
interface CrossSlash {
  x: number;
  y: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface HomingOrb {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  ctrlY: number;
  color: string;
  life: number;
  maxLife: number;
}

/** 7. 玄冰镇狱：破土冰锥 */
interface IceSpikeBurst {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

/** 8. 太虚星陨：紫金拖尾陨星 */
interface StarMeteor {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  life: number;
  maxLife: number;
}

/** 普攻 / 连击：皮肤专属高清像素灵器飞射投射物 */
interface WeaponProjectile {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  ctrlY: number;
  weaponKey: `weapon_${string}`;
  orientation: 'diag45' | 'round' | 'upright';
  style: SkinAttackStyle;
  color: string;
  glow: string;
  scale: number;
  spinSpeed: number;
  life: number;
  maxLife: number;
}

/** 普攻 / 连击：9 套皮肤独立命中特效 */
interface BasicImpact {
  x: number;
  y: number;
  style: SkinAttackStyle;
  color: string;
  glow: string;
  size: number;
  angle: number;
  isCrit?: boolean;
  life: number;
  maxLife: number;
}

/** 妖兽阵亡残影消散（避免 1 帧突兀消失） */
interface DeathGhost {
  x: number;
  y: number;
  scale: number;
  spriteId: string;
  paletteHue: number;
  paletteSat: number;
  shape: EnemyState['shape'];
  color: string;
  isBoss: boolean;
  monsterRarity: EnemyState['monsterRarity'];
  life: number;
  maxLife: number;
}

/** 战利品实体光球 + 高阶通天光柱 */
interface LootOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  groundY: number;
  bounced: boolean;
  rarity: number;
  color: string;
  life: number;
  maxLife: number;
  pillarLife: number;
  pillarMaxLife: number;
}

/** 秘境柔和灵气浮尘（环境纵深与氛围光点） */
interface SpiritMote {
  x: number;
  y: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  radius: number;
  phase: number;
  warm: boolean;
}

/** 妖王 / 古神 / 镇妖至尊降临书法卷轴横幅 */
interface BossEntranceBanner {
  title: string;
  subtitle: string;
  color: string;
  isSovereign: boolean;
  life: number;
  maxLife: number;
}

interface EnemySlotSnapshot {
  id: number;
  spriteId: string;
  paletteHue: number;
  paletteSat: number;
  shape: EnemyState['shape'];
  color: string;
  isBoss: boolean;
  monsterRarity: EnemyState['monsterRarity'];
  name: string;
}

/** V0.8 本命法宝器灵爆发：从法宝锚点扫向目标妖兽的弧光灵束 */
interface ArtifactBeam {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  ctrlX: number;
  ctrlY: number;
  color: string;
  glow: string;
  life: number;
  maxLife: number;
}

interface AmbientMote {
  x: number;
  y: number;
  speedY: number;
  drift: number;
  size: number;
  phase: number;
  layer: 0 | 1;
}

const FONT_SERIF = '"Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
const FONT_NUM = '"PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif';

const ENEMY_COORDS_NARROW: ReadonlyArray<readonly [number, number]> = [
  [0.66, 0.78],
  [0.76, 0.71],
  [0.78, 0.85],
  [0.86, 0.77],
];

const ENEMY_COORDS_WIDE: ReadonlyArray<readonly [number, number]> = [
  [0.64, 0.78],
  [0.77, 0.71],
  [0.78, 0.85],
  [0.89, 0.77],
];

const DRAW_SLOT_ORDER = [1, 3, 0, 2] as const;

const CAP_BOLTS = 8;
const CAP_FLAME_PILLARS = 4;
const CAP_ICE_SPIKES = 4;
const CAP_CRESCENT_WAVES = 4;
const CAP_CROSS_SLASHES = 4;
const CAP_METEORS = 6;
const CAP_HOMING_ORBS = 8;
const CAP_SKY_PORTALS = 2;
const CAP_LOTUS_BLOOMS = 2;
const CAP_SLASHES = 14;
const CAP_BASIC_IMPACTS = 14;
const CAP_RINGS = 12;
const CAP_WEAPON_PROJECTILES = 16;

export class BattleCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: GameEngine;
  private width = 800;
  private height = 280;
  private dpr = 1;
  private isMobile = false;
  private drawAccum = 0;
  private rafId: number | null = null;
  private paused = false;
  private lastTime = 0;
  private elapsed = 0;
  private unsubVisual: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private orientationRafId: number | null = null;
  private readonly handleOrientationChange = (): void => {
    this.resize();
    if (this.orientationRafId !== null) {
      window.cancelAnimationFrame(this.orientationRafId);
    }
    this.orientationRafId = window.requestAnimationFrame(() => {
      this.orientationRafId = null;
      this.resize();
    });
  };

  private hitStopTimer = 0;
  private hitStopCooldown = 0;
  private shakeClock = 0;
  private shakeTrauma = 0;
  private impactKickX = 0;
  private impactKickY = 0;
  private enemyFlash = [0, 0, 0, 0];
  private enemyRecoil = [0, 0, 0, 0];
  private enemyLunge = [0, 0, 0, 0];
  private playerLunge = 0;
  private playerFlash = 0;
  private petLunge = 0;
  private breakthroughFlash = 0;
  private mythicFlash = 0;
  private artifactBurstFlash = 0;
  private immortalPillarTimer = 0;
  private encounterGlintTimer = 0;
  private tribulationStormTimer = 0;
  private tribulationStormDuration = 2.2;
  private tribulationBoltAccum = 0;
  private tribulationLabel = '';
  private feverMaxDuration = 10;
  private feverSwordAccum = 0;
  private feverBanner: { text: string; life: number; maxLife: number } | null = null;
  private lastBossId: number | null = null;
  private bossBanner: BossEntranceBanner | null = null;
  private slotSnapshots: Array<EnemySlotSnapshot | null> = [null, null, null, null];
  private bgCacheCanvas: HTMLCanvasElement | null = null;
  private bgCacheKey = '';
  private heartDemonSpriteCache = new Map<string, HTMLCanvasElement>();

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    if (this.paused || this.engine.isDisguised()) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const cx = ((ev.clientX - rect.left) / rect.width) * this.width;
    const cy = ((ev.clientY - rect.top) / rect.height) * this.height;

    // 优先级 1：聚灵金珠命中检测
    const orb = this.engine.runtime.goldenOrb;
    if (orb?.active) {
      const ox = orb.x * this.width;
      const oy = (orb.y + Math.sin(orb.age * 2.4 + orb.phase) * 0.045) * this.height;
      const hitR = this.isMobile ? 42 : 34;
      if (Math.hypot(cx - ox, cy - oy) <= hitR) {
        this.engine.claimGoldenOrb();
        return;
      }
    }

    // 优先级 2：指尖剑气锁定最近存活妖兽
    let nearestSlot: number | undefined;
    let bestDist = Infinity;
    const enemies = this.engine.runtime.enemies;
    for (let i = 0; i < enemies.length; i += 1) {
      const en = enemies[i];
      if (!en.hp.gt(0)) continue;
      const slot = Math.max(0, Math.min(3, en.slotIndex));
      const anchor = this.getEnemyAnchor(slot);
      const dist = Math.hypot(cx - anchor.x, cy - (anchor.y - 20));
      if (dist < bestDist) {
        bestDist = dist;
        nearestSlot = slot;
      }
    }
    this.engine.triggerFingerSword(nearestSlot, cx, cy);
  };

  private texts: FloatingText[] = [];
  private particles: Particle[] = [];
  private slashes: SlashArc[] = [];
  private weaponProjectiles: WeaponProjectile[] = [];
  private basicImpacts: BasicImpact[] = [];
  private bolts: LightningBolt[] = [];
  private rainSwords: RainSword[] = [];
  private rings: ShockRing[] = [];
  private flashBursts: FlashBurst[] = [];
  private crescentWaves: CrescentWave[] = [];
  private lotusBlooms: LotusBloom[] = [];
  private flamePillars: FlamePillar[] = [];
  private skyPortals: SkyPortal[] = [];
  private crossSlashes: CrossSlash[] = [];
  private homingOrbs: HomingOrb[] = [];
  private iceSpikes: IceSpikeBurst[] = [];
  private meteors: StarMeteor[] = [];
  private motes: AmbientMote[] = [];
  private spiritMotes: SpiritMote[] = [];
  private deathGhosts: DeathGhost[] = [];
  private lootOrbs: LootOrb[] = [];
  private artifactBeams: ArtifactBeam[] = [];

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('无法初始化 2D 画布上下文');
    }
    this.ctx = context;
    this.engine = engine;
    this.isMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 960 || window.matchMedia?.('(pointer: coarse)').matches === true);
    spriteBank.preloadAll();

    const moteCount = this.isMobile ? 14 : 28;
    for (let i = 0; i < moteCount; i += 1) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        speedY: 0.015 + Math.random() * 0.03,
        drift: 0.5 + Math.random() * 1.2,
        size: 1.2 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
        layer: (i % 2) as 0 | 1,
      });
    }

    // 18~26 枚柔和上浮的秘境灵气微粒，提供层次感与仙侠纵深氛围
    const spiritCount = this.isMobile ? 18 : 26;
    for (let i = 0; i < spiritCount; i += 1) {
      this.spiritMotes.push({
        x: Math.random(),
        y: Math.random(),
        speedY: 0.018 + Math.random() * 0.034,
        driftAmp: 10 + Math.random() * 18,
        driftFreq: 0.45 + Math.random() * 0.9,
        radius: 3 + Math.random() * 6.5,
        phase: Math.random() * Math.PI * 2,
        warm: i % 4 === 0,
      });
    }

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    if (canvas.parentElement) {
      this.resizeObserver.observe(canvas.parentElement);
    }
    window.addEventListener('orientationchange', this.handleOrientationChange);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);

    this.unsubVisual = engine.onVisualEvent((ev) => this.handleVisualEvent(ev));
  }

  private resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    // 用 CSS 100% 跟随父容器宽度，避免缩小视口或切到手机端时被旧内联 px 撑出横向滚动条
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    const rect = parent.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.width = Math.max(220, Math.floor(rect.width));
    this.height = Math.max(96, Math.floor(rect.height));
    this.isMobile =
      window.innerWidth <= 960 || window.matchMedia?.('(pointer: coarse)').matches === true;
    // 移动端封顶 1.5x 降发热，宽屏 2K/4K 封顶 1.75x 稳 60fps，常规桌面 2x 保清晰
    const maxDpr = this.isMobile ? 1.5 : this.width > 1100 ? 1.75 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.bgCacheKey = '';
    this.drawAccum = 1;
    // 修改 canvas.width 会立即清空像素缓冲，当场补绘一帧避免切屏/缩放后出现短暂黑屏
    if (!this.engine.isDisguised()) {
      this.drawAccum = 0;
      this.draw();
    }
  }

  private isPowerSaver(): boolean {
    return Boolean(this.engine.save.powerSaver);
  }

  start(): void {
    if (this.paused || this.rafId !== null) return;
    this.lastTime = performance.now();
    this.drawAccum = 1;
    const loop = (now: number): void => {
      if (this.paused) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
      this.lastTime = now;
      if (!this.engine.isDisguised()) {
        const powerSaver = this.isPowerSaver();
        this.update(dt, powerSaver);
        if (powerSaver) {
          // 省电模式稳定 15fps 重绘，大幅降低长挂机 GPU 与电量消耗
          this.drawAccum += dt;
          if (this.drawAccum >= 0.066) {
            this.drawAccum = 0;
            this.draw();
          }
        } else if (this.isMobile) {
          // 手机端稳定 30fps 重绘，大幅降低发热与掉帧卡顿
          this.drawAccum += dt;
          if (this.drawAccum >= 0.032) {
            this.drawAccum = 0;
            this.draw();
          }
        } else {
          this.draw();
        }
      }
      this.rafId = window.requestAnimationFrame(loop);
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.lastTime = performance.now();
      this.start();
    }
  }

  destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.orientationRafId !== null) {
      window.cancelAnimationFrame(this.orientationRafId);
      this.orientationRafId = null;
    }
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.unsubVisual?.();
    this.resizeObserver?.disconnect();
    this.bgCacheCanvas = null;
    this.bgCacheKey = '';
  }

  /** 画布自适应缩放因子（矮横屏平滑下探至 0.46 防裁顶，移动 0.62，桌面 0.92~1.80，2K/4K 大屏可达 1.95） */
  private getStageScale(): number {
    if (this.height < 165) {
      return Math.max(0.46, Math.min(1.8, Math.min(this.width / 540, this.height / 290)));
    }
    const minScale = this.isMobile ? 0.62 : 0.92;
    const maxScale = this.width > 1000 && this.height > 460 ? 1.95 : 1.8;
    return Math.max(minScale, Math.min(maxScale, Math.min(this.width / 540, this.height / 310)));
  }

  private getPlayerAnchor(): { x: number; y: number } {
    const rx = this.width < 340 ? 0.22 : 0.24;
    return { x: this.width * rx, y: this.height * 0.77 };
  }

  /** V0.8 本命法宝前上方独立灵位锚点（与修士头部、背后法阵、灵兽站位彻底错开，零堆叠且无对象分配） */
  private getNatalArtifactX(px: number, s: number): number {
    return px + 36 * s;
  }

  private getNatalArtifactY(py: number, s: number): number {
    return Math.max(24, py - 52 * s + Math.sin(this.elapsed * 2.5 + 0.6) * 3.4 * s);
  }

  /** 1vN 右侧妖兽编队 4 站位（稳落石台，极窄竖屏收紧后排防右侧裁切） */
  private getEnemyAnchor(slotIndex: number): { x: number; y: number } {
    const coords = this.width < 340 ? ENEMY_COORDS_NARROW : ENEMY_COORDS_WIDE;
    const [rx, ry] = coords[Math.max(0, Math.min(3, slotIndex))];
    return { x: this.width * rx, y: this.height * ry };
  }

  private pushCapped<T>(arr: T[], item: T, cap: number): void {
    if (cap <= 0) return;
    if (arr.length >= cap) {
      arr.shift();
    }
    arr.push(item);
  }

  private getMaxSlashes(powerSaver: boolean): number {
    return powerSaver ? 4 : this.isMobile ? 10 : CAP_SLASHES;
  }

  private getMaxBasicImpacts(powerSaver: boolean): number {
    return powerSaver ? 4 : this.isMobile ? 10 : CAP_BASIC_IMPACTS;
  }

  private getMaxRings(): number {
    return this.isMobile ? 8 : CAP_RINGS;
  }

  private getMaxBolts(): number {
    return this.isMobile ? 6 : CAP_BOLTS;
  }

  private getMaxProjectiles(): number {
    return this.isMobile ? 8 : CAP_WEAPON_PROJECTILES;
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed = 110): void {
    if (this.isPowerSaver()) return;
    const maxParticles = this.isMobile ? 36 : 85;
    const effCount = this.isMobile ? Math.max(2, Math.round(count * 0.5)) : count;
    const room = maxParticles - this.particles.length;
    if (room <= 0) return;
    const actual = Math.min(effCount, room);
    for (let i = 0; i < actual; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 20,
        size: 1.6 + Math.random() * 2.8,
        color,
        life: 0,
        maxLife: 0.36 + Math.random() * 0.32,
      });
    }
  }

  /** V0.8 叠光星火花爆发（法宝器灵爆发 / 不灭金身 / 机缘玉简 / 聚灵金珠 / 鸿蒙光柱） */
  private spawnAdditiveSparks(
    x: number,
    y: number,
    color: string,
    count: number,
    speed = 145,
    vyBias = -24,
    allowPowerSaver = false
  ): void {
    const powerSaver = this.isPowerSaver();
    if (powerSaver && !allowPowerSaver) return;
    const maxParticles = powerSaver ? 16 : this.isMobile ? 48 : 112;
    const effCount = powerSaver
      ? count
      : this.isMobile
        ? Math.max(4, Math.round(count * 0.55))
        : count;
    const overflow = this.particles.length + effCount - maxParticles;
    if (overflow > 0) {
      this.particles.splice(0, Math.min(overflow, this.particles.length));
    }
    for (let i = 0; i < effCount; i += 1) {
      const angle = (i / effCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.42 + Math.random() * 0.78);
      this.particles.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd + vyBias,
        size: 2.4 + Math.random() * 2.1,
        color,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.34,
        additive: true,
      });
    }
  }

  private isShakeDisabled(): boolean {
    return this.isPowerSaver() || Boolean(this.engine.save.disableShake);
  }

  private isFloatingTextDisabled(): boolean {
    return Boolean(this.engine.save.disableFloatingText);
  }

  private isBannersDisabled(): boolean {
    return Boolean(this.engine.save.disableBanners);
  }

  private triggerHitStop(duration: number, bypassCooldown = false): void {
    if (this.isShakeDisabled()) return;
    if (!bypassCooldown && this.hitStopCooldown > 0) return;
    this.hitStopTimer = Math.min(0.065, Math.max(this.hitStopTimer, duration));
    this.hitStopCooldown = Math.max(this.hitStopCooldown, 0.65);
  }

  private addCameraKick(traumaDelta: number, kickX = 0, kickY = 0, floorTrauma = 0): void {
    if (this.isShakeDisabled()) return;
    this.shakeTrauma = Math.min(1, Math.max(floorTrauma, this.shakeTrauma + traumaDelta));
    if (kickX !== 0) {
      this.impactKickX = Math.max(-10, Math.min(10, this.impactKickX + kickX));
    }
    if (kickY !== 0) {
      this.impactKickY = Math.max(-8, Math.min(8, this.impactKickY + kickY));
    }
  }

  private addText(
    x: number,
    y: number,
    text: string,
    color: string,
    size = 15,
    opts?: {
      lane?: FloatingTextLane;
      isCrit?: boolean;
      isTitle?: boolean;
      maxLife?: number;
    }
  ): void {
    if (this.isFloatingTextDisabled()) return;
    const lane: FloatingTextLane = opts?.lane ?? 'damage';
    const isCrit = Boolean(opts?.isCrit);
    const isTitle = Boolean(opts?.isTitle);
    const powerSaver = this.isPowerSaver();

    if (lane === 'reward') {
      const maxRewards = powerSaver ? 3 : this.isMobile ? 3 : 4;
      const existingIndices: number[] = [];
      for (let i = 0; i < this.texts.length; i += 1) {
        if (this.texts[i].lane === 'reward') existingIndices.push(i);
      }
      while (existingIndices.length >= maxRewards) {
        const dropIdx = existingIndices.shift()!;
        this.texts.splice(dropIdx, 1);
        for (let k = 0; k < existingIndices.length; k += 1) {
          existingIndices[k] -= 1;
        }
      }

      const isShort = this.height < 165;
      const bottomY = isShort
        ? Math.max(36, Math.min(58, this.height * 0.42))
        : Math.max(76, Math.min(96, this.height * 0.36));
      const spacing = isShort ? 16 : 20;
      const rx = this.width - 12;
      const textScale = Math.min(1.28, 0.84 + this.getStageScale() * 0.28);
      const fontSize = Math.round(size * Math.min(1.1, textScale));
      this.ctx.font = `${isCrit ? '800' : '700'} ${fontSize}px ${FONT_SERIF}`;
      const ribbonW = this.ctx.measureText(text).width + 20;
      this.texts.push({
        lane: 'reward',
        x: rx,
        y: bottomY + 12,
        targetY: bottomY,
        ribbonW,
        vx: 0,
        vy: 0,
        gravity: 0,
        text,
        color,
        size,
        isCrit,
        isTitle: true,
        life: 0,
        maxLife: opts?.maxLife ?? 1.65,
      });

      // 由最新（最下）向最旧（最上）固定 20px 间距平滑上推，绝不与伤害数字冲突
      let slotFromNewest = 0;
      for (let i = this.texts.length - 1; i >= 0; i -= 1) {
        const item = this.texts[i];
        if (item.lane !== 'reward') continue;
        item.targetY = Math.max(16, bottomY - slotFromNewest * spacing);
        slotFromNewest += 1;
      }
      return;
    }

    if (lane === 'damage') {
      const maxDmg = powerSaver ? 6 : this.isMobile ? 10 : 18;
      let dmgCount = 0;
      for (let i = 0; i < this.texts.length; i += 1) {
        if (this.texts[i].lane === 'damage') dmgCount += 1;
      }
      while (dmgCount >= maxDmg) {
        // 优先淘汰最早的非会心普通伤害，尽量保留大额会心
        let dropIdx = this.texts.findIndex((t) => t.lane === 'damage' && !t.isCrit);
        if (dropIdx < 0) dropIdx = this.texts.findIndex((t) => t.lane === 'damage');
        if (dropIdx < 0) break;
        this.texts.splice(dropIdx, 1);
        dmgCount -= 1;
      }

      const spreadX = (Math.random() - 0.5) * 34;
      let tx = Math.max(36, Math.min(this.width - 36, x + spreadX));
      let ty = y + (Math.random() - 0.5) * 10;

      // 自动错位避让：同车道 18px 纵向区间内已有飘字时上移错开
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const overlap = this.texts.some(
          (other) =>
            other.lane === 'damage' &&
            Math.abs(other.x - tx) < 46 &&
            Math.abs(other.y - ty) < 18
        );
        if (!overlap) break;
        ty -= 19;
        tx = Math.max(36, Math.min(this.width - 36, tx + (attempt % 2 === 0 ? 14 : -14)));
      }
      ty = Math.max(24, ty);

      this.texts.push({
        lane: 'damage',
        x: tx,
        y: ty,
        vx: (Math.random() - 0.5) * (isCrit ? 76 : 62),
        vy: isCrit ? -86 - Math.random() * 16 : -64 - Math.random() * 14,
        gravity: 138,
        text,
        color,
        size,
        isCrit,
        isTitle,
        life: 0,
        maxLife: opts?.maxLife ?? (isCrit ? 0.96 : 0.82),
      });
      return;
    }

    // status 车道（闪避、调息、吸血、受击、突破横幅）
    const maxStatus = powerSaver ? 4 : 8;
    let statusCount = 0;
    for (let i = 0; i < this.texts.length; i += 1) {
      if (this.texts[i].lane === 'status') statusCount += 1;
    }
    while (statusCount >= maxStatus) {
      const dropIdx = this.texts.findIndex((t) => t.lane === 'status');
      if (dropIdx < 0) break;
      this.texts.splice(dropIdx, 1);
      statusCount -= 1;
    }

    const sx = Math.max(44, Math.min(this.width - 44, x));
    let sy = y;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const overlap = this.texts.some(
        (other) =>
          other.lane === 'status' &&
          Math.abs(other.x - sx) < 68 &&
          Math.abs(other.y - sy) < 18
      );
      if (!overlap) break;
      sy -= 19;
    }
    sy = Math.max(24, sy);

    this.texts.push({
      lane: 'status',
      x: sx,
      y: sy,
      vx: 0,
      vy: isTitle && size >= 20 ? -18 : -34,
      gravity: 0,
      text,
      color,
      size,
      isCrit,
      isTitle: true,
      life: 0,
      maxLife: opts?.maxLife ?? 0.96,
    });
  }

  private spawnDeathGhost(slot: number): EnemySlotSnapshot | null {
    const liveEnemy = this.engine.runtime.enemies.find((en) => en.slotIndex === slot);
    const snap: EnemySlotSnapshot | null = liveEnemy
      ? {
          id: liveEnemy.id,
          spriteId: liveEnemy.spriteId,
          paletteHue: liveEnemy.paletteHue ?? 0,
          paletteSat: liveEnemy.paletteSat ?? 1,
          shape: liveEnemy.shape,
          color: liveEnemy.color,
          isBoss: liveEnemy.isBoss,
          monsterRarity: liveEnemy.monsterRarity,
          name: liveEnemy.name,
        }
      : this.slotSnapshots[slot];

    if (!snap) return null;
    if (!this.isPowerSaver()) {
      const anchor = this.getEnemyAnchor(slot);
      const st = this.getStageScale();
      const maxGhosts = this.isMobile ? 4 : 6;
      while (this.deathGhosts.length >= maxGhosts) {
        this.deathGhosts.shift();
      }
      this.deathGhosts.push({
        x: anchor.x + Math.min(1.4, this.enemyRecoil[slot]) * 14 * st,
        y: anchor.y,
        scale: (snap.isBoss ? 1.28 : 0.88) * st,
        spriteId: snap.spriteId,
        paletteHue: snap.paletteHue,
        paletteSat: snap.paletteSat,
        shape: snap.shape,
        color: snap.color,
        isBoss: snap.isBoss,
        monsterRarity: snap.monsterRarity,
        life: 0,
        maxLife: snap.isBoss ? 0.38 : 0.28,
      });
    }
    return snap;
  }

  private spawnLootOrb(x: number, y: number, rarity: number, color: string): void {
    const powerSaver = this.isPowerSaver();
    const isMythic = rarity >= 8;
    if (powerSaver && !isMythic) return;
    if (isMythic) {
      const sparkCount = powerSaver ? 4 : 14;
      const goldHalf = Math.ceil(sparkCount * 0.5);
      const prismHalf = sparkCount - goldHalf;
      this.spawnAdditiveSparks(x, y - 16, '#ffe588', goldHalf, 168, -46, powerSaver);
      if (prismHalf > 0) {
        this.spawnAdditiveSparks(x, y - 16, color, prismHalf, 152, -34, powerSaver);
      }
      this.mythicFlash = Math.max(this.mythicFlash, powerSaver ? 0.42 : 0.72);
    }
    if (powerSaver) return;
    while (this.lootOrbs.length >= 12) {
      this.lootOrbs.shift();
    }
    const isHigh = rarity >= 3;
    this.lootOrbs.push({
      x: x + (Math.random() - 0.5) * 18,
      y: y - 16,
      vx: (Math.random() - 0.35) * 105,
      vy: -160 - Math.random() * 60,
      groundY: Math.min(this.height - 16, y + 12 + (Math.random() - 0.5) * 8),
      bounced: false,
      rarity,
      color,
      life: 0,
      maxLife: isMythic ? 2.8 : isHigh ? 1.55 : 1.15,
      pillarLife: 0,
      pillarMaxLife: isMythic ? 2.2 : isHigh ? 0.95 : 0,
    });
  }

  private createBolt(x: number, targetY: number, color: string): void {
    if (this.isPowerSaver()) return;
    const pts: Array<{ x: number; y: number }> = [];
    const segs = 7;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 30;
      pts.push({ x: x + jitter, y: t * targetY });
    }
    this.pushCapped(this.bolts, { points: pts, color, life: 0, maxLife: 0.34 }, this.getMaxBolts());
  }

  private createChainBolt(x1: number, y1: number, x2: number, y2: number, color: string): void {
    if (this.isPowerSaver()) return;
    const pts: Array<{ x: number; y: number }> = [];
    const segs = 6;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 26;
      pts.push({
        x: x1 + (x2 - x1) * t + jitter,
        y: y1 + (y2 - y1) * t + jitter * 0.6,
      });
    }
    this.pushCapped(this.bolts, { points: pts, color, life: 0, maxLife: 0.36 }, this.getMaxBolts());
  }

  private hasTribulationWard(): boolean {
    return (this.engine.save.tempBuffs ?? []).some((b) => (b.tribulationRateBonus ?? 0) > 0);
  }

  private createTribulationBolt(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    jitterScale = 34,
    maxLife = 0.34
  ): void {
    if (this.isPowerSaver()) return;
    const pts: Array<{ x: number; y: number }> = [];
    const segs = 8;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const envelope = Math.sin(t * Math.PI);
      const jitter = i === 0 || i === segs ? 0 : (Math.random() - 0.5) * jitterScale * (0.45 + envelope * 0.75);
      pts.push({
        x: x1 + (x2 - x1) * t + jitter,
        y: y1 + (y2 - y1) * t + (i === 0 || i === segs ? 0 : (Math.random() - 0.5) * 6),
      });
    }
    this.pushCapped(this.bolts, { points: pts, color, life: 0, maxLife }, this.getMaxBolts());
  }

  /** V0.9 九重紫霄天劫单道落雷：紫金双股雷龙自劫云门轰落（持渡劫符时触发八卦太极盾偏折） */
  private spawnTribulationStrike(): void {
    if (this.isPowerSaver()) return;
    const p = this.getPlayerAnchor();
    const st = this.getStageScale();
    const hasWard = this.hasTribulationWard();
    const skyY = Math.max(12, this.height * 0.11);
    const startX = p.x + (Math.random() - 0.5) * 46 * st;
    const strikeX = p.x + (Math.random() - 0.5) * 14 * st;
    const shieldY = Math.max(36, p.y - 68 * st);
    const strikeY = hasWard ? shieldY : p.y - 24 * st;

    // 紫霄主雷 + 鎏金炽芯双雷并落
    this.createTribulationBolt(startX, skyY, strikeX, strikeY, '#d89cff', 38 * st, 0.36);
    this.createTribulationBolt(
      startX + (Math.random() - 0.5) * 16 * st,
      skyY,
      strikeX + (Math.random() - 0.5) * 8 * st,
      strikeY,
      '#ffe48a',
      24 * st,
      0.3
    );

    if (hasWard) {
      // 八卦太极盾偏折：向左右上方弹开两道碎金雷弧
      this.createTribulationBolt(
        strikeX,
        shieldY,
        p.x - (56 + Math.random() * 28) * st,
        shieldY + (16 + Math.random() * 22) * st,
        '#ffe48a',
        18 * st,
        0.24
      );
      this.createTribulationBolt(
        strikeX,
        shieldY,
        p.x + (56 + Math.random() * 28) * st,
        shieldY + (14 + Math.random() * 20) * st,
        '#d89cff',
        18 * st,
        0.24
      );
    }

    this.addCameraKick(0.22, (Math.random() - 0.5) * 3.8, 2.4, 0.32);

    const maxRings = this.getMaxRings();
    this.pushCapped(
      this.rings,
      {
        x: strikeX,
        y: strikeY,
        radius: 6,
        maxRadius: (hasWard ? 68 : 94) * st,
        color: '#ffe48a',
        life: 0,
        maxLife: 0.44,
        isGround: hasWard,
      },
      maxRings
    );
    this.pushCapped(
      this.rings,
      {
        x: strikeX,
        y: hasWard ? shieldY : p.y + 14 * st,
        radius: 8,
        maxRadius: (hasWard ? 84 : 108) * st,
        color: '#d89cff',
        life: 0,
        maxLife: 0.52,
        isGround: true,
      },
      maxRings
    );

    this.spawnAdditiveSparks(strikeX, strikeY, '#ffe48a', 9, 160, hasWard ? -40 : -26);
    this.spawnAdditiveSparks(strikeX, strikeY, '#d89cff', 7, 140, -18);
  }

  private handleVisualEvent(ev: VisualEvent): void {
    if (this.paused || this.engine.isDisguised()) return;
    const powerSaver = this.isPowerSaver();
    const isProc = Boolean(ev.isProc);
    // 严格封顶全部特效队列长度，防止高攻速与高频触发导致帧率雪崩
    const maxSlashes = this.getMaxSlashes(powerSaver);
    const maxImpacts = this.getMaxBasicImpacts(powerSaver);
    const maxProj = this.getMaxProjectiles();
    const maxRings = this.getMaxRings();
    const maxFlashes = this.isMobile ? 4 : 8;
    const maxSwords = this.isMobile ? 16 : 36;
    if (this.slashes.length > maxSlashes) this.slashes.splice(0, this.slashes.length - maxSlashes);
    if (this.basicImpacts.length > maxImpacts) {
      this.basicImpacts.splice(0, this.basicImpacts.length - maxImpacts);
    }
    if (!powerSaver) {
      if (this.weaponProjectiles.length > maxProj) {
        this.weaponProjectiles.splice(0, this.weaponProjectiles.length - maxProj);
      }
      if (this.rings.length > maxRings) this.rings.splice(0, this.rings.length - maxRings);
      if (this.flashBursts.length > maxFlashes) {
        this.flashBursts.splice(0, this.flashBursts.length - maxFlashes);
      }
      if (this.rainSwords.length > maxSwords) this.rainSwords.splice(0, this.rainSwords.length - maxSwords);
      if (this.bolts.length > CAP_BOLTS) this.bolts.splice(0, this.bolts.length - CAP_BOLTS);
      if (this.flamePillars.length > CAP_FLAME_PILLARS) {
        this.flamePillars.splice(0, this.flamePillars.length - CAP_FLAME_PILLARS);
      }
      if (this.iceSpikes.length > CAP_ICE_SPIKES) {
        this.iceSpikes.splice(0, this.iceSpikes.length - CAP_ICE_SPIKES);
      }
      if (this.crescentWaves.length > CAP_CRESCENT_WAVES) {
        this.crescentWaves.splice(0, this.crescentWaves.length - CAP_CRESCENT_WAVES);
      }
      if (this.crossSlashes.length > CAP_CROSS_SLASHES) {
        this.crossSlashes.splice(0, this.crossSlashes.length - CAP_CROSS_SLASHES);
      }
      if (this.meteors.length > CAP_METEORS) {
        this.meteors.splice(0, this.meteors.length - CAP_METEORS);
      }
      if (this.homingOrbs.length > CAP_HOMING_ORBS) {
        this.homingOrbs.splice(0, this.homingOrbs.length - CAP_HOMING_ORBS);
      }
      if (this.skyPortals.length > CAP_SKY_PORTALS) {
        this.skyPortals.splice(0, this.skyPortals.length - CAP_SKY_PORTALS);
      }
      if (this.lotusBlooms.length > CAP_LOTUS_BLOOMS) {
        this.lotusBlooms.splice(0, this.lotusBlooms.length - CAP_LOTUS_BLOOMS);
      }
      if (this.artifactBeams.length > 6) {
        this.artifactBeams.splice(0, this.artifactBeams.length - 6);
      }
    }
    const p = this.getPlayerAnchor();
    const slot = Math.max(0, Math.min(3, ev.targetSlot ?? 0));
    const e = this.getEnemyAnchor(slot);
    const skin = getPlayerSkin(this.engine.save.activeSkin);
    const isDefaultSwordColor = !ev.color || ev.color === '#68f0cf' || ev.color === '#58e0ba';
    const swordColor = isDefaultSwordColor ? skin.swordColor : ev.color!;
    const slashColor =
      ev.isCrit && skin.id === 'default' && isDefaultSwordColor ? '#f2c15a' : swordColor;

    switch (ev.type) {
      case 'damage_pop': {
        this.enemyFlash[slot] = 0.95;
        this.enemyRecoil[slot] = Math.max(this.enemyRecoil[slot], ev.isCrit ? 1.25 : 0.72);
        if (ev.isCrit && !isProc) {
          this.addCameraKick(0.18, 2.6);
        }
        if (ev.label) {
          this.addText(e.x, e.y - 54, ev.label, ev.color ?? '#e8e2d5', ev.isCrit ? 17.5 : 14.5, {
            lane: 'damage',
            isCrit: Boolean(ev.isCrit),
            isTitle: true,
          });
        } else if (ev.value !== undefined) {
          const valText = formatNum(ev.value);
          this.addText(
            e.x,
            e.y - 46,
            ev.isCrit ? `会心 ${valText}` : valText,
            ev.color ?? (ev.isCrit ? '#ffd466' : '#f0ece2'),
            ev.isCrit ? 17.5 : 13.5,
            { lane: 'damage', isCrit: Boolean(ev.isCrit) }
          );
        }
        break;
      }
      case 'player_slash': {
        this.playerLunge = 1;
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = ev.isCrit ? 1.35 : 0.82;
        if (!isProc) {
          this.addCameraKick(ev.isCrit ? 0.34 : 0.14, ev.isCrit ? 4.8 : 2.4);
          if (ev.isCrit) {
            this.triggerHitStop(0.024, false);
          }
        }
        this.spawnBasicAttackVfx(skin, p, e, Boolean(ev.isCrit), false, powerSaver, slashColor);
        this.spawnBurst(e.x, e.y - 20, slashColor, ev.isCrit ? 12 : 5, ev.isCrit ? 135 : 110);
        if (ev.label) {
          this.addText(e.x, e.y - 54, ev.label, ev.color ?? '#ffd26b', 15.5, {
            lane: 'damage',
            isCrit: Boolean(ev.isCrit),
            isTitle: true,
          });
        } else if (ev.value !== undefined) {
          const valText = formatNum(ev.value);
          this.addText(
            e.x,
            e.y - 46,
            ev.isCrit ? `会心 ${valText}` : valText,
            ev.isCrit ? '#ffd466' : '#f0ece2',
            ev.isCrit ? 17.5 : 13.5,
            { lane: 'damage', isCrit: Boolean(ev.isCrit) }
          );
        }
        break;
      }
      case 'player_combo': {
        this.playerLunge = 1.25;
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = ev.isCrit ? 1.35 : 1.12;
        const comboPrimary = swordColor;
        if (!isProc) {
          this.addCameraKick(ev.isCrit ? 0.34 : 0.22, ev.isCrit ? 4.6 : 3.2);
          if (ev.isCrit) {
            this.triggerHitStop(0.024, false);
          }
        }
        if (!powerSaver) {
          this.spawnBurst(e.x, e.y - 20, comboPrimary, 9, 125);
        }
        this.spawnBasicAttackVfx(skin, p, e, true, true, powerSaver, comboPrimary);
        this.addText(
          e.x + 10,
          e.y - 58,
          ev.label ?? (ev.value !== undefined ? `连击 ${formatNum(ev.value)}` : '连击'),
          comboPrimary,
          ev.isCrit ? 16.5 : 15,
          { lane: 'damage', isCrit: Boolean(ev.isCrit), isTitle: true }
        );
        break;
      }
      case 'pet_attack': {
        const col = ev.color ?? '#67d9b8';
        this.petLunge = 1;
        this.enemyFlash[slot] = 0.85;
        this.enemyRecoil[slot] = 0.82;
        if (!isProc) {
          this.addCameraKick(0.12, 1.8);
        }
        this.pushCapped(
          this.slashes,
          {
            x: e.x,
            y: e.y - 22,
            radius: 32,
            angle: 0.2,
            color: col,
            life: 0,
            maxLife: 0.24,
            width: 3,
          },
          maxSlashes
        );
        this.spawnBurst(e.x, e.y - 20, col, 8, 120);
        this.addText(
          e.x - 8,
          e.y - 54,
          ev.label ?? (ev.value !== undefined ? formatNum(ev.value) : ''),
          col,
          14,
          { lane: 'damage', isCrit: Boolean(ev.isCrit) }
        );
        break;
      }
      case 'skill_sword': {
        // 1. 青莲剑诀：双道高速月牙剑气波从修士斩向敌阵（随当前道尊法相剑气配色）
        this.playerLunge = 1.4;
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        const lead = this.getEnemyAnchor(targets[0]);
        const wavePrimary = skin.swordColor;
        const waveSecondary = skin.id !== 'default' ? skin.swordGlow : '#f2c15a';
        if (powerSaver) {
          this.pushCapped(
            this.slashes,
            { x: lead.x, y: lead.y - 20, radius: 36, angle: -0.4, color: wavePrimary, life: 0, maxLife: 0.22, width: 3.2 },
            maxSlashes
          );
          break;
        }
        if (!isProc) {
          this.addCameraKick(0.36, 4.2);
        }
        const dx = lead.x - p.x;
        const dy = lead.y - p.y;
        this.pushCapped(
          this.crescentWaves,
          { x: p.x + 26, y: p.y - 28, vx: dx * 2.9, vy: dy * 2.9 - 18, size: 42, color: wavePrimary, life: 0, maxLife: 0.34 },
          CAP_CRESCENT_WAVES
        );
        this.pushCapped(
          this.crescentWaves,
          { x: p.x + 12, y: p.y - 16, vx: dx * 2.5, vy: dy * 2.5 + 14, size: 34, color: waveSecondary, life: 0, maxLife: 0.38 },
          CAP_CRESCENT_WAVES
        );
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.spawnBurst(anchor.x, anchor.y - 22, wavePrimary, isProc ? 5 : 10, 140);
        });
        break;
      }
      case 'skill_thunder': {
        // 2. 九霄引雷：天穹主雷劈落 + 妖兽间连锁锯齿电弧
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        const first = this.getEnemyAnchor(targets[0]);
        if (powerSaver) {
          this.pushCapped(
            this.slashes,
            { x: first.x, y: first.y - 20, radius: 36, angle: 0.6, color: '#a8dcff', life: 0, maxLife: 0.22, width: 3.2 },
            maxSlashes
          );
          break;
        }
        if (!isProc) {
          this.triggerHitStop(0.036, false);
          this.addCameraKick(0.48, 3.8, 3.2);
        } else {
          // 被动会心引雷触发：跳过顿帧与重震，高负载时限量生成电弧
          if (this.bolts.length >= this.getMaxBolts()) break;
        }
        this.createBolt(first.x - 6, first.y - 10, '#a8dcff');
        if (!isProc) {
          this.createBolt(first.x + 8, first.y - 4, '#fff0a6');
        }
        for (let i = 0; i < targets.length; i += 1) {
          const cur = this.getEnemyAnchor(targets[i]);
          if (!isProc || i === 0) {
            this.pushCapped(
              this.rings,
              { x: cur.x, y: cur.y + 4, radius: 8, maxRadius: 56, color: '#8ac8ff', life: 0, maxLife: 0.38 },
              maxRings
            );
          }
          this.spawnBurst(cur.x, cur.y - 16, '#9ed4ff', isProc ? 5 : 12, 155);
          if (i + 1 < targets.length) {
            const nxt = this.getEnemyAnchor(targets[i + 1]);
            this.createChainBolt(cur.x, cur.y - 18, nxt.x, nxt.y - 18, '#8fd0ff');
          }
        }
        break;
      }
      case 'skill_lotus': {
        // 3. 太虚吐纳：脚下绽放八瓣青莲法阵 + 上升灵光羽
        if (!powerSaver) {
          this.pushCapped(this.lotusBlooms, { x: p.x, y: p.y + 10, life: 0, maxLife: 0.95 }, CAP_LOTUS_BLOOMS);
          this.pushCapped(
            this.rings,
            { x: p.x, y: p.y - 18, radius: 12, maxRadius: 72, color: '#5ec28f', life: 0, maxLife: 0.55 },
            maxRings
          );
          this.spawnBurst(p.x, p.y - 22, '#78f0ba', 16, 85);
        }
        this.addText(p.x, p.y - 68, ev.label ?? '太虚吐纳', '#6de0a8', 14.5, {
          lane: 'status',
          isTitle: true,
        });
        break;
      }
      case 'skill_flame': {
        // 4. 红莲业火：每只妖兽脚下燃起红莲业火柱与火星
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.pushCapped(
            this.slashes,
            { x: lead.x, y: lead.y - 20, radius: 36, angle: -0.3, color: '#ff7043', life: 0, maxLife: 0.22, width: 3.2 },
            maxSlashes
          );
          break;
        }
        if (!isProc) {
          this.addCameraKick(0.42, 4.0, -2.0);
        }
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.pushCapped(this.flamePillars, { x: anchor.x, y: anchor.y + 12, life: 0, maxLife: 0.62 }, CAP_FLAME_PILLARS);
          this.pushCapped(
            this.rings,
            { x: anchor.x, y: anchor.y + 6, radius: 6, maxRadius: 54, color: '#ff7043', life: 0, maxLife: 0.44 },
            maxRings
          );
          this.spawnBurst(anchor.x, anchor.y - 16, '#ff8552', isProc ? 6 : 14, 145);
        });
        break;
      }
      case 'skill_myriad': {
        // 5. 万剑归宗：天空开启金色剑阵光门 + 密集飞剑暴雨
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.pushCapped(
            this.slashes,
            { x: lead.x, y: lead.y - 20, radius: 40, angle: -0.5, color: '#f2c15a', life: 0, maxLife: 0.22, width: 3.4 },
            maxSlashes
          );
          break;
        }
        if (!isProc) {
          this.triggerHitStop(0.036, false);
          this.addCameraKick(0.52, 5.2, 2.8);
        }
        this.pushCapped(
          this.skyPortals,
          { x: this.width * 0.58, y: 26, radius: 44, color: '#f2c15a', life: 0, maxLife: 0.72 },
          CAP_SKY_PORTALS
        );
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          const swordCount = isProc ? 3 : 5;
          for (let i = 0; i < swordCount; i += 1) {
            this.pushCapped(
              this.rainSwords,
              {
                x: anchor.x - 105 + i * 22 + (Math.random() - 0.5) * 14,
                y: 12 - i * 16,
                vx: 195,
                vy: 440,
                color: i % 2 === 0 ? '#f2c15a' : skin.swordColor,
                life: 0,
                maxLife: 0.46,
              },
              maxSwords
            );
          }
          this.pushCapped(
            this.rings,
            { x: anchor.x, y: anchor.y - 6, radius: 8, maxRadius: 62, color: '#f2c15a', life: 0, maxLife: 0.42 },
            maxRings
          );
          this.spawnBurst(anchor.x, anchor.y - 20, '#ffd26b', isProc ? 6 : 12, 160);
        });
        break;
      }
      case 'skill_blood': {
        // 6. 嗜血魔剑：猩红巨型十字魔斩 + 4 颗吸血灵珠沿弧线飞回修士体内
        this.playerLunge = 1.45;
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = 1.6;
        if (powerSaver) {
          this.pushCapped(
            this.slashes,
            { x: e.x, y: e.y - 20, radius: 38, angle: -0.55, color: '#f04a62', life: 0, maxLife: 0.24, width: 3.4 },
            maxSlashes
          );
        } else {
          if (!isProc) {
            this.triggerHitStop(0.036, false);
            this.addCameraKick(0.48, 5.4);
          }
          this.pushCapped(
            this.crossSlashes,
            { x: e.x, y: e.y - 20, size: 48, color: '#f04a62', life: 0, maxLife: 0.38 },
            CAP_CROSS_SLASHES
          );
          for (let i = 0; i < 4; i += 1) {
            this.pushCapped(
              this.homingOrbs,
              {
                sx: e.x + (Math.random() - 0.5) * 20,
                sy: e.y - 20 + (Math.random() - 0.5) * 20,
                tx: p.x,
                ty: p.y - 22,
                ctrlY: Math.min(e.y, p.y) - 65 - i * 16,
                color: '#ff5c77',
                life: -i * 0.04,
                maxLife: 0.48,
              },
              CAP_HOMING_ORBS
            );
          }
          this.spawnBurst(e.x, e.y - 22, '#f05668', isProc ? 8 : 16, 160);
        }
        if (ev.label) {
          this.addText(e.x, e.y - 62, ev.label, '#ff7a8a', 17.5, {
            lane: 'damage',
            isCrit: true,
            isTitle: true,
          });
        }
        if (ev.value !== undefined && D(ev.value).gt(0)) {
          this.addText(p.x, p.y - 66, `+${formatNum(ev.value)}气血`, '#ff8fa0', 13.5, {
            lane: 'status',
          });
        }
        break;
      }
      case 'skill_frost': {
        // 7. 玄冰镇狱：妖兽脚下破土刺出尖锐冰锥 + 六角霜环
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.pushCapped(
            this.slashes,
            { x: lead.x, y: lead.y - 20, radius: 36, angle: 0.3, color: '#78dcff', life: 0, maxLife: 0.22, width: 3.2 },
            maxSlashes
          );
          break;
        }
        if (!isProc) {
          this.addCameraKick(0.4, 3.5);
        }
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.pushCapped(this.iceSpikes, { x: anchor.x, y: anchor.y + 14, life: 0, maxLife: 0.72 }, CAP_ICE_SPIKES);
          this.pushCapped(
            this.rings,
            { x: anchor.x, y: anchor.y - 6, radius: 6, maxRadius: 56, color: '#78dcff', life: 0, maxLife: 0.5 },
            maxRings
          );
          this.spawnBurst(anchor.x, anchor.y - 18, '#c2f2ff', isProc ? 6 : 14, 120);
        });
        break;
      }
      case 'skill_star': {
        // 8. 太虚星陨：高空紫金星阵 + 巨型炽尾陨星坠落砸击
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.pushCapped(
            this.slashes,
            { x: lead.x, y: lead.y - 20, radius: 42, angle: -0.45, color: '#c79eff', life: 0, maxLife: 0.24, width: 3.5 },
            maxSlashes
          );
          break;
        }
        if (!isProc) {
          this.triggerHitStop(0.036, false);
          this.addCameraKick(0.62, 5.8, 4.5);
        }
        this.pushCapped(
          this.skyPortals,
          { x: this.width * 0.55, y: 24, radius: 54, color: '#c79eff', life: 0, maxLife: 0.78 },
          CAP_SKY_PORTALS
        );
        targets.forEach((s, idx) => {
          const anchor = this.getEnemyAnchor(s);
          this.pushCapped(
            this.meteors,
            {
              sx: anchor.x - 135 - idx * 14,
              sy: -24 - idx * 16,
              tx: anchor.x,
              ty: anchor.y - 12,
              life: -idx * 0.04,
              maxLife: 0.36,
            },
            CAP_METEORS
          );
          this.pushCapped(
            this.rings,
            { x: anchor.x, y: anchor.y - 8, radius: 8, maxRadius: 78, color: '#c79eff', life: 0, maxLife: 0.55 },
            maxRings
          );
          this.pushCapped(
            this.rings,
            { x: anchor.x, y: anchor.y - 8, radius: 4, maxRadius: 50, color: '#ffd778', life: 0, maxLife: 0.46 },
            maxRings
          );
          this.spawnBurst(anchor.x, anchor.y - 18, '#e1c4ff', isProc ? 8 : 18, 190);
        });
        break;
      }
      case 'player_dodge': {
        this.enemyLunge[slot] = 1;
        if (!powerSaver) {
          this.pushCapped(
            this.rings,
            { x: p.x, y: p.y - 22, radius: 8, maxRadius: 46, color: '#8fd0ff', life: 0, maxLife: 0.35 },
            maxRings
          );
        }
        this.addText(p.x, p.y - 60, ev.label ?? '身法闪避', '#9ed6ff', 14, {
          lane: 'status',
          isTitle: true,
        });
        break;
      }
      case 'enemy_hit': {
        this.enemyLunge[slot] = 1;
        this.playerFlash = 1;
        this.addCameraKick(ev.label ? 0.32 : 0.18, -3.2);
        if (ev.label) {
          this.addText(p.x, p.y - 58, ev.label, '#ff5c77', 15.5, {
            lane: 'status',
            isTitle: true,
          });
        } else if (ev.value !== undefined) {
          this.addText(p.x, p.y - 54, `-${formatNum(ev.value)}`, '#eb7365', 13.5, {
            lane: 'status',
          });
        }
        break;
      }
      case 'enemy_death': {
        const deadSnap = this.spawnDeathGhost(slot);
        const wasBoss = Boolean(deadSnap?.isBoss);
        if (wasBoss) {
          this.triggerHitStop(0.02, false);
          this.addCameraKick(0.55, 7.5, 2.5, 0.88);
          if (!powerSaver) {
            this.spawnBurst(e.x, e.y - 24, '#ffd778', 32, 185);
            this.spawnBurst(e.x, e.y - 18, '#fff6d6', 14, 140);
            this.pushCapped(
              this.rings,
              { x: e.x, y: e.y - 16, radius: 10, maxRadius: 104, color: '#ffd778', life: 0, maxLife: 0.56 },
              maxRings
            );
            this.pushCapped(
              this.rings,
              { x: e.x, y: e.y - 16, radius: 6, maxRadius: 68, color: '#ff8a6b', life: 0, maxLife: 0.44 },
              maxRings
            );
          }
        } else if (!powerSaver) {
          this.spawnBurst(e.x, e.y - 20, '#e6dfd1', 16, 135);
          this.pushCapped(
            this.rings,
            { x: e.x, y: e.y - 14, radius: 8, maxRadius: 52, color: '#4eb89d', life: 0, maxLife: 0.38 },
            maxRings
          );
        }
        if (ev.label) {
          this.addText(this.width - 12, 30, ev.label, '#7ee8c6', 12, {
            lane: 'reward',
            isTitle: true,
          });
        }
        break;
      }
      case 'loot_drop': {
        const rarity = ev.rarity ?? 0;
        const col = RARITIES[rarity].color;
        if (!powerSaver) {
          this.pushCapped(
            this.rings,
            { x: e.x, y: e.y + 2, radius: 8, maxRadius: rarity >= 8 ? 84 : rarity >= 3 ? 64 : 46, color: col, life: 0, maxLife: 0.48 },
            maxRings
          );
          this.spawnBurst(e.x, e.y - 10, col, rarity >= 3 ? 16 : 10, 118);
          this.spawnLootOrb(e.x, e.y, rarity, col);
        } else if (rarity >= 8) {
          this.spawnLootOrb(e.x, e.y, rarity, col);
        }
        if (ev.label) {
          this.addText(this.width - 12, 30, `✦ ${ev.label}`, col, rarity >= 3 ? 13 : 12, {
            lane: 'reward',
            isCrit: rarity >= 4,
            isTitle: true,
            maxLife: rarity >= 8 ? 2.2 : rarity >= 3 ? 1.9 : 1.6,
          });
        }
        break;
      }
      case 'breakthrough': {
        this.breakthroughFlash = powerSaver ? 0.6 : 1;
        this.triggerHitStop(0.055, true);
        this.addCameraKick(0.55, 0, -4.0, 0.88);
        if (!powerSaver) {
          this.createBolt(p.x, p.y - 24, '#ffd778');
          this.pushCapped(
            this.rings,
            { x: p.x, y: p.y - 20, radius: 10, maxRadius: 124, color: '#ffd778', life: 0, maxLife: 0.72 },
            maxRings
          );
          this.pushCapped(
            this.rings,
            { x: p.x, y: p.y - 20, radius: 6, maxRadius: 88, color: '#58e0ba', life: 0, maxLife: 0.6 },
            maxRings
          );
          this.spawnBurst(p.x, p.y - 30, '#ffd778', 34, 210);
        }
        this.addText(this.width * 0.5, this.height * 0.31, ev.label ?? '境界突破！', '#ffe082', 23, {
          lane: 'status',
          isCrit: true,
          isTitle: true,
          maxLife: 1.45,
        });
        break;
      }
      case 'breakthrough_fail': {
        this.playerFlash = 1;
        this.triggerHitStop(0.042, false);
        this.addCameraKick(0.45, -4.5, 2.5, 0.78);
        if (!powerSaver) {
          this.createBolt(p.x, p.y - 24, '#ff6b5e');
          this.pushCapped(
            this.rings,
            { x: p.x, y: p.y - 20, radius: 8, maxRadius: 92, color: '#de6352', life: 0, maxLife: 0.55 },
            maxRings
          );
          this.spawnBurst(p.x, p.y - 26, '#eb7365', 22, 175);
        }
        this.addText(this.width * 0.5, this.height * 0.31, ev.label ?? '渡劫失败', '#ff8c80', 20, {
          lane: 'status',
          isCrit: true,
          isTitle: true,
          maxLife: 1.35,
        });
        break;
      }
      case 'player_recover': {
        if (!powerSaver) {
          this.pushCapped(
            this.rings,
            { x: p.x, y: p.y - 18, radius: 10, maxRadius: 60, color: '#58e0ba', life: 0, maxLife: 0.45 },
            maxRings
          );
        }
        this.addText(p.x, p.y - 56, '调息圆满', '#6de0a8', 14.5, {
          lane: 'status',
          isTitle: true,
        });
        break;
      }
      case 'combo_proc': {
        const targets =
          ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [slot];
        const primarySlot = Math.max(0, Math.min(3, targets[0]));
        const focus = this.getEnemyAnchor(primarySlot);
        const jadeAccent = ev.color ?? '#68f0cf';
        if (!isProc) {
          this.triggerHitStop(0.026, false);
          this.addCameraKick(0.32, 4.4, -1.6);
        }
        this.enemyFlash[primarySlot] = Math.max(this.enemyFlash[primarySlot], 0.85);
        if (powerSaver) {
          this.pushCapped(
            this.slashes,
            {
              x: focus.x,
              y: focus.y - 22,
              radius: 40,
              angle: -0.35,
              color: '#ffe88a',
              life: 0,
              maxLife: 0.24,
              width: 3.2,
            },
            maxSlashes
          );
        } else {
          this.pushCapped(
            this.rings,
            {
              x: focus.x,
              y: focus.y - 18,
              radius: 10,
              maxRadius: 92,
              color: '#ffe88a',
              life: 0,
              maxLife: 0.46,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: focus.x,
              y: focus.y - 18,
              radius: 6,
              maxRadius: 64,
              color: jadeAccent,
              life: 0,
              maxLife: 0.38,
            },
            maxRings
          );
          this.pushCapped(
            this.flashBursts,
            {
              x: focus.x,
              y: focus.y - 20,
              radius: 54,
              color: '#ffe88a',
              coreColor: jadeAccent,
              kind: 'combo',
              life: 0,
              maxLife: 0.3,
            },
            maxFlashes
          );
          this.spawnBurst(focus.x, focus.y - 22, '#ffe88a', 14, 165);
          this.spawnBurst(focus.x, focus.y - 20, jadeAccent, 10, 135);
          for (let i = 1; i < targets.length; i += 1) {
            const sec = this.getEnemyAnchor(Math.max(0, Math.min(3, targets[i])));
            this.pushCapped(
              this.rings,
              {
                x: sec.x,
                y: sec.y - 16,
                radius: 6,
                maxRadius: 52,
                color: jadeAccent,
                life: 0,
                maxLife: 0.36,
              },
              maxRings
            );
          }
        }
        const comboRaw = ev.label ?? '神通连携！';
        const comboText = comboRaw.startsWith('✦') ? comboRaw : `✦ ${comboRaw}`;
        const calloutX = Math.max(96, Math.min(this.width - 96, (p.x + focus.x) * 0.5 + 24));
        const calloutY = Math.max(44, Math.min(focus.y - 70, this.height * 0.36));
        this.addText(calloutX, calloutY, comboText, '#ffe88a', 17, {
          lane: 'status',
          isCrit: true,
          isTitle: true,
          maxLife: 1.2,
        });
        break;
      }
      case 'shield_break': {
        if (!isProc) {
          this.triggerHitStop(0.042, false);
          this.addCameraKick(0.52, 6.2, 2.2, 0.52);
        }
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = Math.max(this.enemyRecoil[slot], 1.45);
        if (powerSaver) {
          this.pushCapped(
            this.slashes,
            {
              x: e.x,
              y: e.y - 22,
              radius: 42,
              angle: -0.25,
              color: '#7cf7ff',
              life: 0,
              maxLife: 0.26,
              width: 3.4,
            },
            maxSlashes
          );
        } else {
          this.spawnBurst(e.x, e.y - 22, '#7cf7ff', 14, 185);
          this.spawnBurst(e.x, e.y - 22, '#ffe072', 10, 160);
          this.pushCapped(
            this.rings,
            {
              x: e.x,
              y: e.y - 20,
              radius: 12,
              maxRadius: 104,
              color: '#7cf7ff',
              life: 0,
              maxLife: 0.48,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: e.x,
              y: e.y - 20,
              radius: 6,
              maxRadius: 72,
              color: '#ffe072',
              life: 0,
              maxLife: 0.38,
            },
            maxRings
          );
          this.pushCapped(
            this.flashBursts,
            {
              x: e.x,
              y: e.y - 22,
              radius: 66,
              color: '#7cf7ff',
              coreColor: '#ffffff',
              kind: 'shatter',
              life: 0,
              maxLife: 0.28,
            },
            maxFlashes
          );
        }
        const breakRaw = ev.label ?? '破盾瘫痪！';
        const breakText = breakRaw.includes('⚡') ? breakRaw : `⚡ ${breakRaw}`;
        const breakX = Math.max(84, Math.min(this.width - 84, e.x));
        this.addText(breakX, Math.max(44, e.y - 78), breakText, '#7cf7ff', 18, {
          lane: 'status',
          isCrit: true,
          isTitle: true,
          maxLife: 1.28,
        });
        break;
      }
      case 'boss_trait_proc': {
        const traitColor = ev.color ?? '#ff8b7b';
        if (!isProc) {
          this.addCameraKick(0.26, -2.8, 1.4, 0.26);
        }
        this.enemyLunge[slot] = Math.max(this.enemyLunge[slot], 0.72);
        if (!powerSaver) {
          this.pushCapped(
            this.rings,
            {
              x: e.x,
              y: e.y + 8,
              radius: 12,
              maxRadius: 88,
              color: traitColor,
              life: 0,
              maxLife: 0.52,
              isGround: true,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: e.x,
              y: e.y + 8,
              radius: 6,
              maxRadius: 58,
              color: '#c084fc',
              life: 0,
              maxLife: 0.42,
              isGround: true,
            },
            maxRings
          );
          this.pushCapped(
            this.flashBursts,
            {
              x: e.x,
              y: e.y - 12,
              radius: 48,
              color: traitColor,
              coreColor: '#c084fc',
              kind: 'trait',
              life: 0,
              maxLife: 0.32,
            },
            maxFlashes
          );
          this.spawnBurst(e.x, e.y - 14, traitColor, 10, 125);
        }
        if (ev.label) {
          const traitX = Math.max(80, Math.min(this.width - 80, e.x));
          this.addText(traitX, Math.max(44, e.y - 74), ev.label, traitColor, 15, {
            lane: 'status',
            isTitle: true,
            maxLife: 1.15,
          });
        }
        break;
      }
      case 'artifact_burst': {
        const natal = this.engine.save.natalArtifact;
        const artId: NatalArtifactId =
          natal && isValidNatalArtifactId(natal.id) ? natal.id : 'bamboo_swords';
        const artDef = NATAL_ARTIFACTS[artId];
        const artColor = ev.color ?? artDef.color;
        const st = this.getStageScale();
        const artX = this.getNatalArtifactX(p.x, st);
        const artY = this.getNatalArtifactY(p.y, st);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [slot];
        const primarySlot = Math.max(0, Math.min(3, targets[0]));
        const focus = this.getEnemyAnchor(primarySlot);

        this.artifactBurstFlash = 1;
        if (!isProc) {
          this.triggerHitStop(0.032, false);
          this.addCameraKick(0.38, 4.6, -1.8, 0.38);
        }
        this.enemyFlash[primarySlot] = Math.max(this.enemyFlash[primarySlot], 0.95);
        this.enemyRecoil[primarySlot] = Math.max(this.enemyRecoil[primarySlot], 1.15);

        if (powerSaver) {
          this.pushCapped(
            this.slashes,
            {
              x: focus.x,
              y: focus.y - 22,
              radius: 40,
              angle: -0.35,
              color: artColor,
              life: 0,
              maxLife: 0.24,
              width: 3.4,
            },
            maxSlashes
          );
        } else {
          // 法宝本位径向金辉 + 法宝本色双冲击波
          this.pushCapped(
            this.rings,
            {
              x: artX,
              y: artY,
              radius: 6,
              maxRadius: 84,
              color: artColor,
              life: 0,
              maxLife: 0.46,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: artX,
              y: artY,
              radius: 4,
              maxRadius: 58,
              color: '#ffe588',
              life: 0,
              maxLife: 0.36,
            },
            maxRings
          );

          // 自法宝锚点扫向目标妖兽的弧光灵束（支持多目标并发，最多 3 道）
          const beamCount = Math.min(targets.length, 3);
          for (let i = 0; i < beamCount; i += 1) {
            const tSlot = Math.max(0, Math.min(3, targets[i]));
            const tAnchor = this.getEnemyAnchor(tSlot);
            const tx = tAnchor.x;
            const ty = tAnchor.y - 20 * st;
            const arcLift = (i === 0 ? 44 : 24 + i * 26) * st;
            this.pushCapped(
              this.artifactBeams,
              {
                sx: artX,
                sy: artY,
                tx,
                ty,
                ctrlX: (artX + tx) * 0.5 + (i - 0.5) * 14 * st,
                ctrlY: Math.min(artY, ty) - arcLift,
                color: artColor,
                glow: artDef.glow,
                life: -i * 0.03,
                maxLife: 0.38,
              },
              6
            );
            this.pushCapped(
              this.rings,
              {
                x: tx,
                y: ty,
                radius: 8,
                maxRadius: i === 0 ? 68 : 48,
                color: i === 0 ? artColor : '#ffe588',
                life: 0,
                maxLife: 0.4,
              },
              maxRings
            );
          }

          this.pushCapped(
            this.flashBursts,
            {
              x: artX,
              y: artY,
              radius: 48,
              color: artColor,
              coreColor: '#ffe588',
              kind: 'combo',
              life: 0,
              maxLife: 0.28,
            },
            maxFlashes
          );
          // 22 枚叠光星火花（14 枚自法宝灵位炸裂 + 8 枚于目标处迸发）
          this.spawnAdditiveSparks(artX, artY, artColor, 14, 155, -18);
          this.spawnAdditiveSparks(focus.x, focus.y - 20 * st, '#ffe588', 8, 140, -24);
        }

        const rawArtLabel = ev.label ?? artDef.burstName;
        const artCallout = rawArtLabel.startsWith('✦') ? rawArtLabel : `✦ ${rawArtLabel}`;
        const artLabelX = Math.max(92, Math.min(this.width - 92, artX + 34));
        const artLabelY = Math.max(42, Math.min(artY - 26, this.height * 0.36));
        this.addText(artLabelX, artLabelY, artCallout, artColor, 17.5, {
          lane: 'status',
          isCrit: true,
          isTitle: true,
          maxLife: 1.28,
        });
        break;
      }
      case 'immortal_trigger': {
        this.triggerHitStop(0.05, true);
        this.addCameraKick(0.62, 0, -4.4, 0.62);
        if (!powerSaver) {
          this.immortalPillarTimer = 0.85;
          // 修士周身双层璀璨金莲冲击波 + 脚下金莲阵环
          this.pushCapped(
            this.rings,
            {
              x: p.x,
              y: p.y - 22,
              radius: 10,
              maxRadius: 118,
              color: '#ffe588',
              life: 0,
              maxLife: 0.68,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: p.x,
              y: p.y - 22,
              radius: 6,
              maxRadius: 82,
              color: '#ffb838',
              life: 0,
              maxLife: 0.56,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: p.x,
              y: p.y + 14,
              radius: 10,
              maxRadius: 96,
              color: '#ffe588',
              life: 0,
              maxLife: 0.62,
              isGround: true,
            },
            maxRings
          );
          this.pushCapped(
            this.flashBursts,
            {
              x: p.x,
              y: p.y - 22,
              radius: 68,
              color: '#ffe588',
              coreColor: '#ffffff',
              kind: 'combo',
              life: 0,
              maxLife: 0.34,
            },
            maxFlashes
          );
          this.spawnAdditiveSparks(p.x, p.y - 20, '#ffe588', 20, 165, -75);
        }
        const immRaw = ev.label ?? '不灭金身！';
        const immCallout = immRaw.includes('☀') ? immRaw : `☀ ${immRaw}`;
        this.addText(
          Math.max(96, Math.min(this.width - 96, p.x + 12)),
          Math.max(44, p.y - 84),
          immCallout,
          '#ffe588',
          19,
          {
            lane: 'status',
            isCrit: true,
            isTitle: true,
            maxLife: 1.48,
          }
        );
        break;
      }
      case 'encounter_ready': {
        const cx = this.width * 0.5;
        const cy = Math.max(38, this.height * 0.22);
        if (!powerSaver) {
          this.encounterGlintTimer = 1.45;
          this.pushCapped(
            this.rings,
            {
              x: cx,
              y: cy,
              radius: 4,
              maxRadius: 42,
              color: '#8cf7d4',
              life: 0,
              maxLife: 0.54,
            },
            maxRings
          );
          this.spawnAdditiveSparks(cx, cy, '#8cf7d4', 5, 62, -16);
          this.spawnAdditiveSparks(cx, cy, '#ffe588', 4, 54, -18);
        }
        const encRaw = ev.label ?? '机缘玉简已成';
        const encCallout = encRaw.startsWith('✦') ? encRaw : `✦ ${encRaw}`;
        this.addText(cx, cy + 16, encCallout, '#8cf7d4', 15, {
          lane: 'status',
          isTitle: true,
          maxLife: 1.4,
        });
        break;
      }
      case 'tribulation_storm': {
        const dur = powerSaver ? 0.9 : 2.2;
        this.tribulationStormTimer = dur;
        this.tribulationStormDuration = dur;
        this.tribulationBoltAccum = 0;
        this.tribulationLabel = ev.label ?? '大境突破';
        this.breakthroughFlash = 1;
        this.shakeTrauma = this.isShakeDisabled() ? 0 : 0.9;
        this.triggerHitStop(0.05, false);
        if (!powerSaver) {
          this.pushCapped(
            this.skyPortals,
            {
              x: p.x,
              y: Math.max(18, this.height * 0.11),
              radius: 56,
              color: '#d89cff',
              life: 0,
              maxLife: dur,
            },
            CAP_SKY_PORTALS
          );
          this.spawnTribulationStrike();
        }
        break;
      }
      case 'finger_sword': {
        this.enemyFlash[slot] = Math.max(this.enemyFlash[slot], 0.88);
        this.enemyRecoil[slot] = Math.max(this.enemyRecoil[slot], ev.isCrit ? 1.05 : 0.62);
        const targetY = e.y - 22;
        const clickX = ev.x;
        const clickY = ev.y;
        const sweepAngle =
          clickX !== undefined && clickY !== undefined
            ? Math.atan2(targetY - clickY, e.x - clickX)
            : -0.42 + (Math.random() - 0.5) * 0.45;
        this.pushCapped(
          this.slashes,
          {
            x: e.x,
            y: targetY,
            radius: ev.isCrit ? 40 : 34,
            angle: sweepAngle,
            color: ev.color ?? (ev.isCrit ? '#d8ffff' : '#78f5ff'),
            life: 0,
            maxLife: 0.22,
            width: 3.2,
          },
          maxSlashes
        );
        if (!powerSaver) {
          this.spawnAdditiveSparks(e.x, targetY, '#78f5ff', 6, 132, -16);
          if (clickX !== undefined && clickY !== undefined) {
            this.pushCapped(
              this.rings,
              {
                x: clickX,
                y: clickY,
                radius: 4,
                maxRadius: 22,
                color: '#d8ffff',
                life: 0,
                maxLife: 0.22,
              },
              maxRings
            );
          }
        }
        if (ev.label) {
          this.addText(e.x, e.y - 54, ev.label, ev.color ?? '#9ef8ff', ev.isCrit ? 16.5 : 14.5, {
            lane: 'damage',
            isCrit: Boolean(ev.isCrit),
            isTitle: true,
          });
        } else if (ev.value !== undefined) {
          const valText = formatNum(ev.value);
          this.addText(
            e.x,
            e.y - 46,
            ev.isCrit ? `剑指会心 ${valText}` : valText,
            ev.color ?? (ev.isCrit ? '#d8ffff' : '#78f5ff'),
            ev.isCrit ? 17 : 14,
            { lane: 'damage', isCrit: Boolean(ev.isCrit) }
          );
        }
        break;
      }
      case 'golden_orb_claim': {
        const rawX = ev.x;
        const rawY = ev.y;
        const ox =
          rawX !== undefined
            ? rawX >= 0 && rawX <= 1
              ? rawX * this.width
              : rawX
            : this.width * 0.5;
        const oy =
          rawY !== undefined
            ? rawY >= 0 && rawY <= 1
              ? rawY * this.height
              : rawY
            : this.height * 0.36;
        const orbColor = ev.color ?? '#ffd86b';
        this.pushCapped(
          this.rings,
          {
            x: ox,
            y: oy,
            radius: 6,
            maxRadius: powerSaver ? 52 : 76,
            color: orbColor,
            life: 0,
            maxLife: 0.46,
          },
          powerSaver ? 4 : maxRings
        );
        this.spawnAdditiveSparks(ox, oy, orbColor, powerSaver ? 6 : 16, 155, -24, powerSaver);
        const orbText = ev.label ?? '✦ 聚灵仙缘！';
        this.addText(ox, Math.max(28, oy - 14), orbText, '#ffe588', 16.5, {
          lane: 'status',
          isCrit: true,
          isTitle: true,
          maxLife: 1.35,
        });
        break;
      }
      case 'fever_erupt': {
        this.pushCapped(
          this.rings,
          {
            x: p.x,
            y: p.y - 18,
            radius: 10,
            maxRadius: 122,
            color: '#ffd86b',
            life: 0,
            maxLife: 0.62,
          },
          powerSaver ? 4 : maxRings
        );
        if (!powerSaver) {
          this.pushCapped(
            this.rings,
            {
              x: p.x,
              y: p.y - 18,
              radius: 6,
              maxRadius: 84,
              color: '#fff4c2',
              life: 0,
              maxLife: 0.5,
            },
            maxRings
          );
          this.spawnAdditiveSparks(p.x, p.y - 22, '#ffd86b', 16, 175, -36);
        }
        this.addCameraKick(0.28, 0, -2.5, 0.28);
        if (!this.isBannersDisabled()) {
          this.feverBanner = {
            text: ev.label || '万剑天威 · 暴走时刻',
            life: 0,
            maxLife: 1.2,
          };
        }
        break;
      }
      case 'bounty_claim': {
        if (ev.label) {
          this.addText(this.width - 12, 30, `✦ ${ev.label}`, ev.color ?? '#ffd86b', 12.5, {
            lane: 'reward',
            isCrit: true,
            isTitle: true,
            maxLife: 1.8,
          });
        }
        break;
      }
    }
  }

  /** 根据当前道尊法相派发专属普攻/连击投射物与命中特效（9 套完全区分） */
  private spawnBasicAttackVfx(
    skin: PlayerSkinDef,
    p: { x: number; y: number },
    e: { x: number; y: number },
    isCrit: boolean,
    isCombo: boolean,
    powerSaver: boolean,
    primaryColor: string
  ): void {
    const glowColor = isCombo && skin.id === 'default' ? '#f2c15a' : skin.swordGlow;
    const baseSize = isCrit ? 38 : 30;
    const impactAngle =
      skin.attackStyle === 'jade_claw'
        ? -0.58 + (Math.random() - 0.5) * 0.35
        : -0.55 + (Math.random() - 0.5) * 0.75;

    const maxImpacts = this.getMaxBasicImpacts(powerSaver);
    const maxProj = this.getMaxProjectiles();
    const maxRings = this.getMaxRings();

    // 命中表现（即便省电模式也保留一套简洁的专属命中，突出皮肤差异）
    this.pushCapped(
      this.basicImpacts,
      {
        x: e.x,
        y: e.y - 22,
        style: skin.attackStyle,
        color: primaryColor,
        glow: glowColor,
        size: baseSize,
        angle: impactAngle,
        isCrit,
        life: 0,
        maxLife: isCombo ? 0.26 : 0.23,
      },
      maxImpacts
    );

    if (powerSaver) return;

    if (isCombo) {
      this.pushCapped(
        this.basicImpacts,
        {
          x: e.x + (Math.random() - 0.5) * 14,
          y: e.y - 18,
          style: skin.attackStyle,
          color: glowColor,
          glow: primaryColor,
          size: baseSize * 0.88,
          angle: -impactAngle + 0.35,
          isCrit,
          life: -0.05,
          maxLife: 0.24,
        },
        maxImpacts
      );
    }

    // 专属灵器飞射 / 虚影投射物
    const startX = p.x + 16;
    const startY = p.y - 28;
    const targetX = e.x;
    const targetY = e.y - 22;
    const midY = (startY + targetY) * 0.5;

    switch (skin.attackStyle) {
      case 'ice_volley': {
        // 太虚剑祖：2~3 柄冰晶飞剑错落齐射
        const count = isCombo ? 3 : 2;
        for (let i = 0; i < count; i += 1) {
          const spread = (i - (count - 1) / 2) * 18;
          this.pushCapped(
            this.weaponProjectiles,
            {
              sx: startX - 10,
              sy: startY + spread * 0.65,
              tx: targetX,
              ty: targetY + spread * 0.35,
              ctrlY: midY + spread * 0.8,
              weaponKey: skin.weaponKey,
              orientation: skin.weaponOrientation,
              style: skin.attackStyle,
              color: primaryColor,
              glow: glowColor,
              scale: isCrit ? 0.92 : 0.82,
              spinSpeed: 0,
              life: -i * 0.03,
              maxLife: 0.16,
            },
            maxProj
          );
        }
        break;
      }
      case 'jindan_seal':
      case 'taiji_ring': {
        // 金丹八卦印 / 鸿蒙太极轮：高速自旋飞轮/法印弧线飞出
        const count = isCombo ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          this.pushCapped(
            this.weaponProjectiles,
            {
              sx: startX,
              sy: startY - i * 10,
              tx: targetX,
              ty: targetY,
              ctrlY: midY - 26 + i * 44,
              weaponKey: skin.weaponKey,
              orientation: 'round',
              style: skin.attackStyle,
              color: primaryColor,
              glow: glowColor,
              scale: isCrit ? 1.05 : 0.92,
              spinSpeed: (i % 2 === 0 ? 1 : -1) * 16,
              life: -i * 0.04,
              maxLife: 0.21,
            },
            maxProj
          );
        }
        break;
      }
      case 'blood_scythe': {
        // 血海修罗：回旋飞镰（上下双弧回旋斩击）
        const count = isCombo ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          this.pushCapped(
            this.weaponProjectiles,
            {
              sx: startX,
              sy: startY,
              tx: targetX,
              ty: targetY,
              ctrlY: midY + (i === 0 ? -38 : 34),
              weaponKey: skin.weaponKey,
              orientation: 'diag45',
              style: skin.attackStyle,
              color: primaryColor,
              glow: glowColor,
              scale: isCrit ? 1.08 : 0.96,
              spinSpeed: (i === 0 ? 1 : -1) * 24,
              life: -i * 0.04,
              maxLife: 0.2,
            },
            maxProj
          );
        }
        break;
      }
      case 'astral_spear': {
        // 周天星君：直线极速星矛贯虹
        const count = isCombo ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          this.pushCapped(
            this.weaponProjectiles,
            {
              sx: startX - 6,
              sy: startY - 8 + i * 16,
              tx: targetX,
              ty: targetY - 4 + i * 8,
              ctrlY: midY - 6 + i * 12,
              weaponKey: skin.weaponKey,
              orientation: 'diag45',
              style: skin.attackStyle,
              color: primaryColor,
              glow: glowColor,
              scale: isCrit ? 1.05 : 0.94,
              spinSpeed: 0,
              life: -i * 0.035,
              maxLife: 0.14,
            },
            maxProj
          );
        }
        break;
      }
      case 'flame_halberd':
      case 'demon_cleave': {
        // 洪荒战尊 / 镇魔剑仙：重兵破空虚影突进劈斩
        this.pushCapped(
          this.weaponProjectiles,
          {
            sx: startX,
            sy: startY - 12,
            tx: targetX,
            ty: targetY,
            ctrlY: midY - 22,
            weaponKey: skin.weaponKey,
            orientation: 'diag45',
            style: skin.attackStyle,
            color: primaryColor,
            glow: glowColor,
            scale: isCrit ? 1.12 : 1.0,
            spinSpeed: skin.attackStyle === 'flame_halberd' ? 14 : 5,
            life: 0,
            maxLife: 0.18,
          },
          maxProj
        );
        if (skin.attackStyle === 'demon_cleave') {
          this.pushCapped(
            this.rings,
            {
              x: targetX,
              y: targetY + 12,
              radius: 6,
              maxRadius: isCrit ? 42 : 30,
              color: glowColor,
              life: 0,
              maxLife: 0.28,
            },
            maxRings
          );
        }
        break;
      }
      case 'jade_claw': {
        // 万妖共主：青灵御兽铃声波脉冲扩散 + 妖爪突袭
        this.pushCapped(
          this.rings,
          {
            x: p.x + 8,
            y: p.y - 46,
            radius: 5,
            maxRadius: 34,
            color: primaryColor,
            life: 0,
            maxLife: 0.26,
          },
          maxRings
        );
        this.pushCapped(
          this.weaponProjectiles,
          {
            sx: startX,
            sy: startY - 6,
            tx: targetX,
            ty: targetY,
            ctrlY: midY - 18,
            weaponKey: skin.weaponKey,
            orientation: 'upright',
            style: skin.attackStyle,
            color: primaryColor,
            glow: glowColor,
            scale: isCrit ? 0.92 : 0.82,
            spinSpeed: 0,
            life: 0,
            maxLife: 0.18,
          },
          maxProj
        );
        break;
      }
      default: {
        // 青衫剑修：青莲飞剑破空直刺
        const count = isCombo ? 2 : 1;
        for (let i = 0; i < count; i += 1) {
          this.pushCapped(
            this.weaponProjectiles,
            {
              sx: startX - 8,
              sy: startY + (i === 0 ? -4 : 10),
              tx: targetX,
              ty: targetY + (i === 0 ? -2 : 6),
              ctrlY: midY + (i === 0 ? -12 : 10),
              weaponKey: skin.weaponKey,
              orientation: 'diag45',
              style: skin.attackStyle,
              color: primaryColor,
              glow: glowColor,
              scale: isCrit ? 0.98 : 0.88,
              spinSpeed: 0,
              life: -i * 0.04,
              maxLife: 0.16,
            },
            maxProj
          );
        }
        break;
      }
    }
  }

  private clearHeavyVfx(): void {
    if (this.particles.length > 16) this.particles.length = 16;
    if (this.weaponProjectiles.length > 0) this.weaponProjectiles.length = 0;
    if (this.bolts.length > 0) this.bolts.length = 0;
    if (this.rainSwords.length > 0) this.rainSwords.length = 0;
    if (this.rings.length > 4) this.rings.length = 4;
    if (this.flashBursts.length > 0) this.flashBursts.length = 0;
    if (this.crescentWaves.length > 0) this.crescentWaves.length = 0;
    if (this.lotusBlooms.length > 0) this.lotusBlooms.length = 0;
    if (this.flamePillars.length > 0) this.flamePillars.length = 0;
    if (this.skyPortals.length > 0) this.skyPortals.length = 0;
    if (this.crossSlashes.length > 0) this.crossSlashes.length = 0;
    if (this.homingOrbs.length > 0) this.homingOrbs.length = 0;
    if (this.iceSpikes.length > 0) this.iceSpikes.length = 0;
    if (this.meteors.length > 0) this.meteors.length = 0;
    if (this.deathGhosts.length > 0) this.deathGhosts.length = 0;
    if (this.lootOrbs.length > 0) this.lootOrbs.length = 0;
    if (this.artifactBeams.length > 0) this.artifactBeams.length = 0;
    this.immortalPillarTimer = 0;
    this.encounterGlintTimer = 0;
  }

  private checkBossEntrance(powerSaver: boolean): void {
    const primary = getPrimaryEnemy(this.engine.runtime.enemies);
    const isMajorBoss =
      primary !== null &&
      primary.hp.gt(0) &&
      (primary.isBoss || primary.monsterRarity === 'ancient' || primary.monsterRarity === 'sovereign');

    if (isMajorBoss && primary) {
      if (primary.id !== this.lastBossId) {
        this.lastBossId = primary.id;
        const isSovereign = primary.monsterRarity === 'sovereign';
        const isAncient = primary.monsterRarity === 'ancient';
        const prefix = isSovereign ? '镇妖至尊' : isAncient ? '上古妖尊' : '妖王降临';
        const color = isSovereign ? '#ffd778' : isAncient ? '#d6a4ff' : '#ff7b6b';
        this.bossBanner = {
          title: `${prefix} · ${primary.name}`,
          subtitle: primary.title,
          color,
          isSovereign,
          life: 0,
          maxLife: 1.6,
        };
        if (!powerSaver) {
          const bossAnchor = this.getEnemyAnchor(Math.max(0, Math.min(3, primary.slotIndex)));
          const maxRings = this.getMaxRings();
          this.addCameraKick(0.28, 3.2, 2.0, 0.34);
          this.pushCapped(
            this.rings,
            {
              x: bossAnchor.x,
              y: bossAnchor.y + 8,
              radius: 10,
              maxRadius: isSovereign ? 112 : 86,
              color,
              life: 0,
              maxLife: 0.56,
            },
            maxRings
          );
          this.pushCapped(
            this.rings,
            {
              x: bossAnchor.x,
              y: bossAnchor.y + 8,
              radius: 4,
              maxRadius: isSovereign ? 74 : 54,
              color: '#ffe5a3',
              life: 0,
              maxLife: 0.42,
            },
            maxRings
          );
          this.spawnBurst(bossAnchor.x, bossAnchor.y - 10, color, 16, 130);
        }
      }
    } else if (!primary || !isMajorBoss) {
      this.lastBossId = null;
    }
  }

  private update(dt: number, powerSaver: boolean): void {
    this.shakeClock += dt;
    this.hitStopCooldown = Math.max(0, this.hitStopCooldown - dt);
    this.checkBossEntrance(powerSaver);

    if (this.bossBanner) {
      this.bossBanner.life += dt;
      if (this.bossBanner.life >= this.bossBanner.maxLife) {
        this.bossBanner = null;
      }
    }

    if (this.feverBanner) {
      this.feverBanner.life += dt;
      if (this.feverBanner.life >= this.feverBanner.maxLife) {
        this.feverBanner = null;
      }
    }

    // 真实微定帧（hit-stop）：省电模式或关闭抖动时完全跳过定帧，保证极致流畅
    let simDt = dt;
    if (this.isShakeDisabled()) {
      this.hitStopTimer = 0;
      this.shakeTrauma = 0;
      this.impactKickX = 0;
      this.impactKickY = 0;
    } else if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      simDt = 0;
    }

    if (simDt <= 0) {
      return;
    }

    this.elapsed += simDt;
    this.shakeTrauma = Math.max(0, this.shakeTrauma - simDt * 2.35);
    const kickDamp = Math.exp(-simDt * 18);
    this.impactKickX *= kickDamp;
    this.impactKickY *= kickDamp;
    if (Math.abs(this.impactKickX) < 0.05) this.impactKickX = 0;
    if (Math.abs(this.impactKickY) < 0.05) this.impactKickY = 0;

    for (let i = 0; i < 4; i += 1) {
      this.enemyFlash[i] = Math.max(0, this.enemyFlash[i] - simDt * 5.2);
      this.enemyRecoil[i] = Math.max(0, this.enemyRecoil[i] - simDt * 6.2);
      this.enemyLunge[i] = Math.max(0, this.enemyLunge[i] - simDt * 5.5);
    }
    this.playerLunge = Math.max(0, this.playerLunge - simDt * 5.8);
    this.playerFlash = Math.max(0, this.playerFlash - simDt * 5.0);
    this.petLunge = Math.max(0, this.petLunge - simDt * 5.5);
    this.breakthroughFlash = Math.max(0, this.breakthroughFlash - simDt * 1.4);
    this.mythicFlash = Math.max(0, this.mythicFlash - simDt * 1.8);
    this.artifactBurstFlash = Math.max(0, this.artifactBurstFlash - simDt * 2.4);
    this.immortalPillarTimer = Math.max(0, this.immortalPillarTimer - simDt);
    this.encounterGlintTimer = Math.max(0, this.encounterGlintTimer - simDt);

    // V1.1 剑势狂热（万剑天威）：每 0.18s 降下一柄斜向金色飞剑雨
    const feverTimer = this.engine.runtime.feverTimer ?? 0;
    if (feverTimer > 0) {
      if (feverTimer > this.feverMaxDuration) {
        this.feverMaxDuration = feverTimer;
      }
      if (!powerSaver) {
        this.feverSwordAccum += simDt;
        const maxRain = this.isMobile ? 16 : 36;
        while (this.feverSwordAccum >= 0.18) {
          this.feverSwordAccum -= 0.18;
          const startX = this.width * (0.12 + Math.random() * 0.72);
          this.pushCapped(
            this.rainSwords,
            {
              x: startX,
              y: -14,
              vx: 165 + Math.random() * 65,
              vy: 380 + Math.random() * 90,
              color: Math.random() < 0.7 ? '#ffd86b' : '#fff2b0',
              life: 0,
              maxLife: 0.62,
            },
            maxRain
          );
        }
      }
    } else {
      this.feverSwordAccum = 0;
      this.feverMaxDuration = 10;
    }

    if (this.tribulationStormTimer > 0) {
      this.tribulationStormTimer = Math.max(0, this.tribulationStormTimer - simDt);
      if (!powerSaver && this.tribulationStormTimer > 0) {
        this.tribulationBoltAccum += simDt;
        while (this.tribulationBoltAccum >= 0.22) {
          this.tribulationBoltAccum -= 0.22;
          this.spawnTribulationStrike();
        }
      } else if (this.tribulationStormTimer <= 0) {
        this.tribulationBoltAccum = 0;
      }
    }

    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const t = this.texts[i];
      t.life += simDt;
      if (t.lane === 'reward') {
        t.x = this.width - 12;
        if (t.targetY !== undefined) {
          t.y += (t.targetY - t.y) * Math.min(1, simDt * 14);
        }
        const frac = t.life / t.maxLife;
        if (frac > 0.78) {
          t.y -= 22 * simDt;
        }
      } else if (t.lane === 'damage') {
        t.x += t.vx * simDt;
        t.y += t.vy * simDt;
        t.vy += t.gravity * simDt;
        t.vx *= Math.exp(-simDt * 3.2);
        t.x = Math.max(28, Math.min(this.width - 28, t.x));
      } else {
        t.y += t.vy * simDt;
        t.vy *= Math.exp(-simDt * 2.4);
      }
      if (t.life >= t.maxLife) this.texts.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i -= 1) {
      this.slashes[i].life += simDt;
      if (this.slashes[i].life >= this.slashes[i].maxLife) {
        const last = this.slashes.length - 1;
        if (i !== last) this.slashes[i] = this.slashes[last];
        this.slashes.pop();
      }
    }

    for (let i = this.basicImpacts.length - 1; i >= 0; i -= 1) {
      this.basicImpacts[i].life += simDt;
      if (this.basicImpacts[i].life >= this.basicImpacts[i].maxLife) {
        const last = this.basicImpacts.length - 1;
        if (i !== last) this.basicImpacts[i] = this.basicImpacts[last];
        this.basicImpacts.pop();
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life += simDt;
      pt.x += pt.vx * simDt;
      pt.y += pt.vy * simDt;
      pt.vy += 120 * simDt;
      if (pt.life >= pt.maxLife) {
        const last = this.particles.length - 1;
        if (i !== last) this.particles[i] = this.particles[last];
        this.particles.pop();
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i];
      r.life += simDt;
      r.radius = (r.life / r.maxLife) * r.maxRadius;
      if (r.life >= r.maxLife) {
        const last = this.rings.length - 1;
        if (i !== last) this.rings[i] = this.rings[last];
        this.rings.pop();
      }
    }

    if (powerSaver) {
      this.clearHeavyVfx();
      if (this.texts.length > 9) {
        this.texts.splice(0, this.texts.length - 9);
      }
      return;
    }

    for (let i = this.deathGhosts.length - 1; i >= 0; i -= 1) {
      this.deathGhosts[i].life += simDt;
      if (this.deathGhosts[i].life >= this.deathGhosts[i].maxLife) {
        this.deathGhosts.splice(i, 1);
      }
    }

    for (let i = this.lootOrbs.length - 1; i >= 0; i -= 1) {
      const orb = this.lootOrbs[i];
      orb.life += simDt;
      const glideStart = orb.maxLife * (orb.rarity >= 8 ? 0.78 : 0.62);
      if (orb.life < glideStart) {
        orb.vy += 520 * simDt;
        orb.x += orb.vx * simDt;
        orb.y += orb.vy * simDt;
        if (orb.y >= orb.groundY) {
          orb.y = orb.groundY;
          if (!orb.bounced) {
            orb.bounced = true;
            orb.vy = -Math.abs(orb.vy) * 0.42;
            orb.vx *= 0.55;
          } else {
            orb.vy = 0;
            orb.vx *= Math.exp(-simDt * 8);
          }
        }
        orb.x = Math.max(24, Math.min(this.width - 20, orb.x));
        if (orb.bounced && orb.pillarMaxLife > 0) {
          orb.pillarLife += simDt;
        }
      } else {
        const pullT = (orb.life - glideStart) / (orb.maxLife - glideStart);
        const targetX = this.width + 20;
        const targetY = this.height * 0.56;
        orb.x += (targetX - orb.x) * Math.min(1, simDt * (4.5 + pullT * 11));
        orb.y += (targetY - orb.y) * Math.min(1, simDt * (3.8 + pullT * 6));
        if (orb.pillarMaxLife > 0) {
          orb.pillarLife += simDt * 2.2;
        }
      }
      if (orb.life >= orb.maxLife) {
        this.lootOrbs.splice(i, 1);
      }
    }

    for (let i = this.weaponProjectiles.length - 1; i >= 0; i -= 1) {
      this.weaponProjectiles[i].life += simDt;
      if (this.weaponProjectiles[i].life >= this.weaponProjectiles[i].maxLife) {
        const last = this.weaponProjectiles.length - 1;
        if (i !== last) this.weaponProjectiles[i] = this.weaponProjectiles[last];
        this.weaponProjectiles.pop();
      }
    }

    for (const m of this.motes) {
      m.y -= m.speedY * simDt;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = Math.random();
      }
    }

    for (const sm of this.spiritMotes) {
      sm.y -= sm.speedY * simDt;
      if (sm.y < -0.08) {
        sm.y = 1.08;
        sm.x = Math.random();
      }
    }

    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      this.bolts[i].life += simDt;
      if (this.bolts[i].life >= this.bolts[i].maxLife) {
        const last = this.bolts.length - 1;
        if (i !== last) this.bolts[i] = this.bolts[last];
        this.bolts.pop();
      }
    }

    for (let i = this.rainSwords.length - 1; i >= 0; i -= 1) {
      const s = this.rainSwords[i];
      s.life += simDt;
      s.x += s.vx * simDt;
      s.y += s.vy * simDt;
      if (s.life >= s.maxLife) {
        const last = this.rainSwords.length - 1;
        if (i !== last) this.rainSwords[i] = this.rainSwords[last];
        this.rainSwords.pop();
      }
    }

    for (let i = this.flashBursts.length - 1; i >= 0; i -= 1) {
      this.flashBursts[i].life += simDt;
      if (this.flashBursts[i].life >= this.flashBursts[i].maxLife) {
        const last = this.flashBursts.length - 1;
        if (i !== last) this.flashBursts[i] = this.flashBursts[last];
        this.flashBursts.pop();
      }
    }

    for (let i = this.crescentWaves.length - 1; i >= 0; i -= 1) {
      const wv = this.crescentWaves[i];
      wv.life += simDt;
      wv.x += wv.vx * simDt;
      wv.y += wv.vy * simDt;
      if (wv.life >= wv.maxLife) {
        const last = this.crescentWaves.length - 1;
        if (i !== last) this.crescentWaves[i] = this.crescentWaves[last];
        this.crescentWaves.pop();
      }
    }

    for (let i = this.lotusBlooms.length - 1; i >= 0; i -= 1) {
      this.lotusBlooms[i].life += simDt;
      if (this.lotusBlooms[i].life >= this.lotusBlooms[i].maxLife) {
        const last = this.lotusBlooms.length - 1;
        if (i !== last) this.lotusBlooms[i] = this.lotusBlooms[last];
        this.lotusBlooms.pop();
      }
    }

    for (let i = this.flamePillars.length - 1; i >= 0; i -= 1) {
      this.flamePillars[i].life += simDt;
      if (this.flamePillars[i].life >= this.flamePillars[i].maxLife) {
        const last = this.flamePillars.length - 1;
        if (i !== last) this.flamePillars[i] = this.flamePillars[last];
        this.flamePillars.pop();
      }
    }

    for (let i = this.skyPortals.length - 1; i >= 0; i -= 1) {
      this.skyPortals[i].life += simDt;
      if (this.skyPortals[i].life >= this.skyPortals[i].maxLife) {
        const last = this.skyPortals.length - 1;
        if (i !== last) this.skyPortals[i] = this.skyPortals[last];
        this.skyPortals.pop();
      }
    }

    for (let i = this.crossSlashes.length - 1; i >= 0; i -= 1) {
      this.crossSlashes[i].life += simDt;
      if (this.crossSlashes[i].life >= this.crossSlashes[i].maxLife) {
        const last = this.crossSlashes.length - 1;
        if (i !== last) this.crossSlashes[i] = this.crossSlashes[last];
        this.crossSlashes.pop();
      }
    }

    for (let i = this.homingOrbs.length - 1; i >= 0; i -= 1) {
      this.homingOrbs[i].life += simDt;
      if (this.homingOrbs[i].life >= this.homingOrbs[i].maxLife) {
        const last = this.homingOrbs.length - 1;
        if (i !== last) this.homingOrbs[i] = this.homingOrbs[last];
        this.homingOrbs.pop();
      }
    }

    for (let i = this.iceSpikes.length - 1; i >= 0; i -= 1) {
      this.iceSpikes[i].life += simDt;
      if (this.iceSpikes[i].life >= this.iceSpikes[i].maxLife) {
        const last = this.iceSpikes.length - 1;
        if (i !== last) this.iceSpikes[i] = this.iceSpikes[last];
        this.iceSpikes.pop();
      }
    }

    for (let i = this.meteors.length - 1; i >= 0; i -= 1) {
      this.meteors[i].life += simDt;
      if (this.meteors[i].life >= this.meteors[i].maxLife) {
        const last = this.meteors.length - 1;
        if (i !== last) this.meteors[i] = this.meteors[last];
        this.meteors.pop();
      }
    }

    for (let i = this.artifactBeams.length - 1; i >= 0; i -= 1) {
      this.artifactBeams[i].life += simDt;
      if (this.artifactBeams[i].life >= this.artifactBeams[i].maxLife) {
        const last = this.artifactBeams.length - 1;
        if (i !== last) this.artifactBeams[i] = this.artifactBeams[last];
        this.artifactBeams.pop();
      }
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const powerSaver = this.isPowerSaver();
    const ch = this.engine.runtime.activeChallenge;
    const theme = ch
      ? getSecretRealmByIndex(
          ch.mode === 'tower'
            ? getTowerStageConfig(ch.stage).realmIndex
            : ch.mode === 'herb'
              ? getHerbTrialConfig(ch.stage).realmIndex
              : ch.mode === 'sword'
                ? getSwordTrialConfig(ch.stage).realmIndex
                : getHuntTrialConfig(ch.stage).realmIndex
        )
      : getSecretRealmTheme(this.engine.save.floor);

    const noShake = this.isShakeDisabled();
    const noText = this.isFloatingTextDisabled();
    const noBanners = this.isBannersDisabled();
    if (noShake) {
      this.shakeTrauma = 0;
      this.hitStopTimer = 0;
      this.impactKickX = 0;
      this.impactKickY = 0;
    }
    if (noText && this.texts.length > 0) {
      this.texts.length = 0;
    }

    ctx.save();
    // 多频衰减创伤震屏 + 轻微旋转 + 受击定向水平推冲（省电模式或关闭抖动时零抖动）
    if (
      !noShake &&
      (this.shakeTrauma > 0.004 || Math.abs(this.impactKickX) > 0.1 || Math.abs(this.impactKickY) > 0.1)
    ) {
      const t = this.shakeClock;
      const tr2 = this.shakeTrauma * this.shakeTrauma;
      const oscX = Math.sin(t * 58) * 0.62 + Math.cos(t * 83) * 0.38;
      const oscY = Math.cos(t * 64 + 1.1) * 0.58 + Math.sin(t * 91 + 0.4) * 0.42;
      const oscR = Math.sin(t * 49 + 0.7) * 0.65 + Math.cos(t * 77) * 0.35;
      const sx = oscX * tr2 * 10 + this.impactKickX;
      const sy = oscY * tr2 * 8 + this.impactKickY;
      const rot = oscR * tr2 * 0.014;
      ctx.translate(w * 0.5 + sx, h * 0.5 + sy);
      if (Math.abs(rot) > 0.0002) {
        ctx.rotate(rot);
        const pad = 1 + tr2 * 0.018;
        ctx.scale(pad, pad);
      }
      ctx.translate(-w * 0.5, -h * 0.5);
    }

    this.drawPixelBackground(theme, w, h, powerSaver);

    // 秘境专属像素天气 + 柔和上浮灵气微粒（省电模式跳过以极致降低每帧开销）
    if (!powerSaver) {
      this.drawSpiritMotes(theme, w, h);
      this.drawWeatherParticles(theme, w, h);
    }

    this.drawCultivator(powerSaver);
    this.drawActivePet();

    // 妖兽阵亡残影消散（紧贴妖兽层级）
    if (!powerSaver && this.deathGhosts.length > 0) {
      this.drawDeathGhosts();
    }

    // 按固定后排到前排槽位顺序绘制全部存活妖兽（零数组复制与排序），并刷新槽位精灵快照
    const enemies = this.engine.runtime.enemies;
    const primary = getPrimaryEnemy(enemies);
    for (let oi = 0; oi < DRAW_SLOT_ORDER.length; oi += 1) {
      const targetSlot = DRAW_SLOT_ORDER[oi];
      for (let ei = 0; ei < enemies.length; ei += 1) {
        const enemy = enemies[ei];
        if (!enemy.hp.gt(0)) continue;
        const slot = Math.max(0, Math.min(3, enemy.slotIndex));
        if (slot !== targetSlot) continue;
        this.slotSnapshots[slot] = {
          id: enemy.id,
          spriteId: enemy.spriteId,
          paletteHue: enemy.paletteHue ?? 0,
          paletteSat: enemy.paletteSat ?? 1,
          shape: enemy.shape,
          color: enemy.color,
          isBoss: enemy.isBoss,
          monsterRarity: enemy.monsterRarity,
          name: enemy.name,
        };
        this.drawEnemy(enemy, primary?.id === enemy.id, powerSaver);
      }
    }

    this.drawEffects(powerSaver);

    // V1.1 聚灵金珠交互浮球（特效层之上、飘字与横幅之下）
    this.drawGoldenOrb(w, h, powerSaver);

    if (this.breakthroughFlash > 0) {
      ctx.fillStyle = `rgba(242, 203, 107, ${this.breakthroughFlash * 0.24})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (this.mythicFlash > 0) {
      ctx.fillStyle = `rgba(255, 242, 198, ${(this.mythicFlash * 0.16).toFixed(4)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // V1.1 万剑天威边缘呼吸金辉 + 顶部墨金剑势槽
    const feverTimer = this.engine.runtime.feverTimer ?? 0;
    if (feverTimer > 0) {
      this.drawFeverEdgeGlow(w, h, feverTimer, powerSaver);
    }
    this.drawFeverGauge(w, h);

    // 历练循环 / 推图跨层水墨卷轴过渡横幅
    const transTimer = this.engine.runtime.floorTransitionTimer ?? 0;
    if (!noBanners && ch && (ch.respawnTimer ?? 0) > 0) {
      const rem = ch.respawnTimer ?? 0;
      const ratio = Math.max(0, Math.min(1, 1 - rem / 1.0));
      this.drawInkScrollBanner(
        w,
        h,
        ch.autoNext
          ? `即将踏入第 ${ch.stage} 阶 · ${rem.toFixed(1)}s`
          : `秘境妖王重塑中 · ${rem.toFixed(1)}s`,
        ch.autoNext ? '#f2c15a' : '#6de0a8',
        ratio,
        Boolean(ch.autoNext)
      );
    } else if (!noBanners && !ch && transTimer > 0 && this.engine.runtime.floorTransitionMode !== 'wave') {
      const transMode = this.engine.runtime.floorTransitionMode;
      const leapDelta = this.engine.runtime.lastLeapDelta ?? 0;
      const isLeap = transMode === 'leap' && leapDelta > 1;
      const isRepeat = transMode === 'repeat';
      const maxDur = isLeap ? 0.2 : 0.5;
      const ratio = Math.max(0, Math.min(1, 1 - transTimer / maxDur));
      this.drawInkScrollBanner(
        w,
        h,
        isLeap
          ? `碾压跃层 +${leapDelta} · 第 ${this.engine.save.floor} 层`
          : isRepeat
            ? `重整妖潮 · 第 ${this.engine.save.floor} 层`
            : `踏入第 ${this.engine.save.floor} 层`,
        isLeap ? '#ffd878' : isRepeat ? '#7fe8b4' : '#f2c15a',
        ratio,
        isLeap
      );
    }

    // V1.1 剑势狂热暴走卷轴横幅
    if (!noBanners && this.feverBanner) {
      const fb = this.feverBanner;
      const p = Math.max(0, Math.min(1, fb.life / fb.maxLife));
      const fadeEnv = p < 0.14 ? p / 0.14 : p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1;
      if (fadeEnv > 0.01) {
        ctx.save();
        ctx.globalAlpha = fadeEnv;
        this.drawInkScrollBanner(w, h, fb.text, '#ffe078', 1 - p, true);
        ctx.restore();
      }
    }

    // 妖王 / 古神 / 镇妖至尊降临书法卷轴横幅
    if (!noBanners && this.bossBanner) {
      this.drawBossEntranceBanner(w, h, powerSaver);
    }

    // V0.9 九重紫霄天劫书法卷轴横幅
    if (!noBanners && this.tribulationStormTimer > 0) {
      this.drawTribulationBanner(w, h, powerSaver);
    }

    // 分车道防重叠飘字（伤害弧线 / 右上角奖励带 / 状态提示）
    if (!noText) {
      this.drawFloatingTexts();
    }

    ctx.restore();
  }

  /** V1.1 聚灵金珠交互浮球（仙缘可点） */
  private drawGoldenOrb(w: number, h: number, powerSaver: boolean): void {
    const orb = this.engine.runtime.goldenOrb;
    if (!orb?.active) return;
    const ctx = this.ctx;
    const st = this.getStageScale();
    const u = this.getArtPx();
    const ox = orb.x * w;
    const oy = (orb.y + Math.sin(orb.age * 2.4 + orb.phase) * 0.045) * h;
    const isJade = orb.kind === 'jade';
    const mainColor = isJade ? '#5ef2c8' : '#ffd86b';
    const rimColor = isJade ? '#c8fff2' : '#fff4c2';
    const accentColor = isJade ? '#28c49a' : '#f2a93b';
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6.2 + orb.phase);
    const rem = Math.max(0, orb.duration - orb.age);
    const fadeIn = Math.min(1, orb.age / 0.28);
    const fadeOut = rem < 0.8 ? (rem / 0.8) * (0.65 + 0.35 * Math.sin(this.elapsed * 22)) : 1;
    const env = Math.max(0, Math.min(1, fadeIn * fadeOut));
    if (env <= 0.02) return;

    ctx.save();
    ctx.globalAlpha = env;

    if (powerSaver) {
      const r = (9 + pulse * 1.6) * Math.min(1.25, st);
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ox, oy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = mainColor;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ox - r * 0.28, oy - r * 0.28, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const glow = getSoftGlowStamp(mainColor);
      const gSz = (48 + pulse * 10) * Math.min(1.3, st);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = env * (0.58 + pulse * 0.24);
      ctx.drawImage(glow, ox - gSz * 0.5, oy - gSz * 0.5, gSz, gSz);

      const tailDir = orb.vx >= 0 ? -1 : 1;
      for (let i = 1; i <= 4; i += 1) {
        const tx = ox + tailDir * (i * 7.5 + Math.sin(this.elapsed * 7 + i * 1.8) * 2.5) * st;
        const ty = oy + Math.sin(this.elapsed * 5.2 + i * 2.1 + orb.phase) * 5 * st;
        ctx.globalAlpha = env * (0.68 - i * 0.13);
        if (i % 2 === 1) {
          drawPixelSparkU(ctx, tx, ty, 1, u, mainColor, '#ffffff');
        } else {
          ctx.fillStyle = rimColor;
          ctx.fillRect(snapU(tx, u), snapU(ty, u), u, u);
        }
      }
      ctx.restore();

      const ringR = (15.5 + pulse * 1.8) * Math.min(1.25, st);
      ctx.globalAlpha = env * (0.78 + pulse * 0.2);
      drawPixelEllipseRingU(ctx, ox, oy, ringR, ringR, u, mainColor, this.elapsed * 2.3, true);
      drawPixelEllipseRingU(ctx, ox, oy, ringR * 0.72, ringR * 0.72, u, rimColor, -this.elapsed * 3.1, true);

      const coreR = (8.5 + pulse * 1.1) * Math.min(1.25, st);
      ctx.globalAlpha = env;
      ctx.fillStyle = 'rgba(12, 10, 6, 0.72)';
      ctx.beginPath();
      ctx.arc(ox, oy, coreR + 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(ox, oy, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = mainColor;
      ctx.beginPath();
      ctx.arc(ox - coreR * 0.12, oy - coreR * 0.12, coreR * 0.76, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ox - coreR * 0.3, oy - coreR * 0.3, coreR * 0.32, 0, Math.PI * 2);
      ctx.fill();
      drawPixelSparkU(ctx, ox, oy, 2, u, rimColor, '#ffffff');
    }

    const labelY = Math.max(14, oy - (powerSaver ? 20 : 25) * Math.min(1.2, st));
    const fontSize = this.isMobile ? 10.5 : 11;
    ctx.globalAlpha = env * (0.86 + pulse * 0.14);
    ctx.font = `700 ${fontSize}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.94)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeText('点·仙缘', ox, labelY);
    ctx.fillStyle = rimColor;
    ctx.fillText('点·仙缘', ox, labelY);

    ctx.restore();
  }

  /** V1.1 剑势狂热边缘呼吸金光晕（零渐变分配） */
  private drawFeverEdgeGlow(w: number, h: number, feverTimer: number, powerSaver: boolean): void {
    const ctx = this.ctx;
    const fadeOut = feverTimer < 0.8 ? Math.max(0, feverTimer / 0.8) : 1;
    const pulse = powerSaver ? 0.65 : 0.55 + 0.45 * Math.sin(this.elapsed * 5.2);
    const alphaBase = (0.1 + pulse * 0.09) * fadeOut;
    const band1 = powerSaver ? 3 : 5;
    const band2 = powerSaver ? 0 : 12;

    ctx.save();
    ctx.fillStyle = `rgba(255, 214, 96, ${alphaBase.toFixed(4)})`;
    ctx.fillRect(0, 0, w, band1);
    ctx.fillRect(0, h - band1, w, band1);
    ctx.fillRect(0, band1, band1, h - band1 * 2);
    ctx.fillRect(w - band1, band1, band1, h - band1 * 2);

    if (band2 > 0) {
      ctx.fillStyle = `rgba(255, 196, 68, ${(alphaBase * 0.4).toFixed(4)})`;
      ctx.fillRect(band1, band1, w - band1 * 2, band2);
      ctx.fillRect(band1, h - band1 - band2, w - band1 * 2, band2);
      ctx.fillRect(band1, band1 + band2, band2, h - (band1 + band2) * 2);
      ctx.fillRect(w - band1 - band2, band1 + band2, band2, h - (band1 + band2) * 2);
    }

    ctx.strokeStyle = `rgba(255, 232, 138, ${(0.46 * fadeOut * (0.7 + pulse * 0.3)).toFixed(4)})`;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    ctx.restore();
  }

  /** V1.1 顶部居中墨金剑势槽（充能 / 万剑天威倒计时） */
  private drawFeverGauge(w: number, h: number): void {
    const feverTimer = this.engine.runtime.feverTimer ?? 0;
    const feverGauge = Math.max(0, Math.min(100, this.engine.runtime.feverGauge ?? 0));
    const hasEnemies = this.engine.runtime.enemies.length > 0;
    if (feverTimer <= 0 && feverGauge <= 0 && !hasEnemies) return;

    const ctx = this.ctx;
    const isNarrow = this.isMobile || w < 420 || h < 165;
    const gaugeW = Math.max(104, Math.min(184, Math.floor(w * 0.36)));
    const gaugeH = isNarrow ? 10 : 11;
    const gx = Math.round((w - gaugeW) * 0.5);
    const gy = 7;
    const isFever = feverTimer > 0;
    const fillRatio = isFever
      ? Math.max(0, Math.min(1, feverTimer / Math.max(1, this.feverMaxDuration)))
      : feverGauge / 100;
    const innerW = Math.max(0, gaugeW - 2);
    const fillW = Math.round(innerW * fillRatio);

    ctx.save();
    // 深墨槽底
    ctx.fillStyle = isFever ? 'rgba(28, 18, 6, 0.84)' : 'rgba(8, 13, 17, 0.72)';
    ctx.fillRect(gx, gy, gaugeW, gaugeH);

    // 填充条（零渐变分配：翡翠→暖金分段或炽金流光）
    if (fillW > 0) {
      if (isFever) {
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 9.5);
        ctx.fillStyle = '#e89b24';
        ctx.fillRect(gx + 1, gy + 1, fillW, gaugeH - 2);
        ctx.fillStyle = pulse > 0.5 ? '#ffe072' : '#ffcf54';
        ctx.fillRect(gx + 1, gy + 1, fillW, Math.max(2, gaugeH - 4));
        ctx.fillStyle = 'rgba(255, 252, 224, 0.65)';
        ctx.fillRect(gx + 1, gy + 1, fillW, 1.5);
      } else {
        const seg1 = Math.min(fillW, Math.round(innerW * 0.45));
        const seg2 = Math.min(Math.max(0, fillW - seg1), Math.round(innerW * 0.35));
        const seg3 = Math.max(0, fillW - seg1 - seg2);
        if (seg1 > 0) {
          ctx.fillStyle = '#3dc49e';
          ctx.fillRect(gx + 1, gy + 1, seg1, gaugeH - 2);
        }
        if (seg2 > 0) {
          ctx.fillStyle = '#8fd47e';
          ctx.fillRect(gx + 1 + seg1, gy + 1, seg2, gaugeH - 2);
        }
        if (seg3 > 0) {
          ctx.fillStyle = '#ecc056';
          ctx.fillRect(gx + 1 + seg1 + seg2, gy + 1, seg3, gaugeH - 2);
        }
        ctx.fillStyle = 'rgba(255, 250, 224, 0.28)';
        ctx.fillRect(gx + 1, gy + 1, fillW, 1.5);
      }
    }

    // 1px 古金外框 + 两端微金点
    ctx.strokeStyle = isFever ? 'rgba(255, 226, 128, 0.94)' : 'rgba(214, 178, 102, 0.64)';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx + 0.5, gy + 0.5, gaugeW - 1, gaugeH - 1);

    // 居中清晰小字标签
    const label = isFever
      ? `万剑天威 ${feverTimer.toFixed(1)}s`
      : `剑势 ${Math.floor(feverGauge)}%`;
    ctx.font = `700 ${isNarrow ? 8.5 : 9.5}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(6, 9, 12, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    const textY = gy + gaugeH * 0.5 + 0.5;
    ctx.strokeText(label, gx + gaugeW * 0.5, textY);
    ctx.fillStyle = isFever ? '#fff6cc' : '#e6dec8';
    ctx.fillText(label, gx + gaugeW * 0.5, textY);
    ctx.restore();
  }

  /** 柔和上浮的秘境灵气微粒（additive 浅晕 + 1u 亮核，增强仙侠画布空气透视） */
  private drawSpiritMotes(
    theme: ReturnType<typeof getSecretRealmTheme>,
    w: number,
    h: number
  ): void {
    const ctx = this.ctx;
    const accentGlow = getSoftGlowStamp(theme.accent);
    const warmGlow = getSoftGlowStamp('#ffd98c');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sm of this.spiritMotes) {
      const sx = ((sm.x * w + Math.sin(this.elapsed * sm.driftFreq + sm.phase) * sm.driftAmp) % w + w) % w;
      const sy = sm.y * h;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 2.1 + sm.phase);
      const edgeFade = Math.sin(Math.max(0, Math.min(1, sm.y)) * Math.PI);
      const alpha = (0.14 + pulse * 0.28) * edgeFade;
      if (alpha <= 0.02) continue;
      const drawSize = sm.radius * (2.2 + pulse * 0.6);
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        sm.warm ? warmGlow : accentGlow,
        sx - drawSize * 0.5,
        sy - drawSize * 0.5,
        drawSize,
        drawSize
      );
    }
    ctx.restore();
  }

  /** V0.9 七大秘境纵深像素天气微粒（复用预分配 motes 池，零逐帧数组分配） */
  private drawWeatherParticles(
    theme: ReturnType<typeof getSecretRealmTheme>,
    w: number,
    h: number
  ): void {
    const ctx = this.ctx;
    const u = this.getArtPx();
    const t = this.elapsed;
    const weather = theme.weather;

    ctx.save();

    if (weather === 'lightning') {
      // 远空紫蓝雷云微闪 + 节制柔和的远景云层片闪（alpha <= 0.08）
      const c1 = t % 4.6;
      const c2 = (t + 2.1) % 7.4;
      const f1 = c1 < 0.2 ? Math.max(0, Math.sin((c1 / 0.2) * Math.PI * 2)) : 0;
      const f2 = c2 < 0.16 ? Math.sin((c2 / 0.16) * Math.PI) * 0.85 : 0;
      const flashStrength = Math.max(f1, f2);
      if (flashStrength > 0.02) {
        const sheetAlpha = Math.min(0.08, flashStrength * 0.075);
        ctx.fillStyle = `rgba(148, 174, 255, ${sheetAlpha.toFixed(4)})`;
        ctx.fillRect(0, 0, w, h);
      }

      const cloudGlow = getSoftGlowStamp('#9eb8ff');
      const violetGlow = getSoftGlowStamp('#c79eff');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i += 1) {
        const glintPulse = 0.5 + 0.5 * Math.sin(t * (1.7 + i * 0.65) + i * 2.4);
        const boost = flashStrength * 0.22;
        const cx = w * (0.18 + i * 0.32) + Math.sin(t * 0.45 + i) * 14;
        const cy = h * (0.09 + (i % 2) * 0.07);
        const gw = (54 + i * 16) * (0.9 + glintPulse * 0.22);
        const gh = (22 + i * 5) * (0.9 + glintPulse * 0.18);
        ctx.globalAlpha = Math.min(0.32, 0.06 + glintPulse * 0.08 + boost);
        ctx.drawImage(i === 1 ? violetGlow : cloudGlow, cx - gw * 0.5, cy - gh * 0.5, gw, gh);
        if (flashStrength > 0.42 && (i === 1 || (i === 0 && f1 > 0.5))) {
          ctx.globalAlpha = Math.min(0.55, flashStrength * 0.52);
          const bx = snapU(cx, u);
          const by = snapU(cy, u);
          drawPixelLineU(ctx, bx, by, bx + 5 * u, by + 4 * u, u, 1, '#dbe8ff');
          drawPixelLineU(ctx, bx + 5 * u, by + 4 * u, bx + 2 * u, by + 9 * u, u, 1, '#c79eff');
        }
      }
      ctx.restore();
    }

    const emberGlow = weather === 'embers' ? getSoftGlowStamp('#ff8a3d') : null;
    if (weather === 'embers' && emberGlow) {
      // 合并全部近景余烬叠光到单次 lighter 批次，消除逐粒状态切换
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gSz = u * 7;
      for (let i = 0; i < this.motes.length; i += 1) {
        const m = this.motes[i];
        if (m.layer !== 1) continue;
        const prog = Math.max(0, Math.min(1, 1 - m.y));
        const easedY = 1 - (0.45 * prog + 0.55 * prog * prog);
        const curl = Math.sin(t * m.drift * 1.65 + m.phase) * (9 + prog * 17);
        const mx = snapU(((m.x * w + curl) % w + w) % w, u);
        const my = snapU(easedY * h, u);
        const fade = Math.sin(prog * Math.PI);
        const flicker = 0.7 + 0.3 * Math.sin(t * 9.5 + m.phase);
        const alpha = Math.max(0.08, fade * 0.92 * flicker);
        ctx.globalAlpha = alpha * 0.48;
        ctx.drawImage(emberGlow, mx - gSz * 0.5, my - gSz * 0.5, gSz, gSz);
      }
      ctx.restore();
    }

    for (let i = 0; i < this.motes.length; i += 1) {
      const m = this.motes[i];
      const near = m.layer === 1;

      if (weather === 'snow') {
        const yFrac = 1 - m.y;
        const swayAmp = near ? 24 : 13;
        const mx = snapU(((m.x * w + Math.sin(t * m.drift * 0.95 + m.phase) * swayAmp) % w + w) % w, u);
        const my = snapU(yFrac * h, u);
        const tw = 0.5 + 0.5 * Math.sin(t * 2.1 + m.phase);
        if (near) {
          ctx.globalAlpha = 0.44 + tw * 0.36;
          ctx.fillStyle = '#f2fbff';
          if (m.size > 2.4) {
            // 精致像素雪花十字
            ctx.fillRect(mx, my - u, u, u * 3);
            ctx.fillRect(mx - u, my, u * 3, u);
            ctx.fillStyle = '#bfe6ff';
            ctx.fillRect(mx, my, u, u);
          } else {
            ctx.fillRect(mx, my, u * 2, u * 2);
            ctx.fillStyle = '#d4f0ff';
            ctx.fillRect(mx + u, my + u, u, u);
          }
        } else {
          ctx.globalAlpha = 0.22 + tw * 0.24;
          ctx.fillStyle = '#a8dcff';
          ctx.fillRect(mx, my, u, u);
        }
      } else if (weather === 'embers') {
        // 缓起渐速上浮的炽橙鎏金余烬火星
        const prog = Math.max(0, Math.min(1, 1 - m.y));
        const easedY = 1 - (0.45 * prog + 0.55 * prog * prog);
        const curl = Math.sin(t * m.drift * 1.65 + m.phase) * (9 + prog * 17);
        const mx = snapU(((m.x * w + curl) % w + w) % w, u);
        const my = snapU(easedY * h, u);
        const fade = Math.sin(prog * Math.PI);
        const flicker = 0.7 + 0.3 * Math.sin(t * 9.5 + m.phase);
        const alpha = Math.max(0.08, fade * (near ? 0.92 : 0.58) * flicker);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = near ? '#ff9938' : '#e65a28';
        ctx.fillRect(mx, my + u, u, u);
        ctx.fillStyle = m.size > 2.2 ? '#fff0a6' : '#ffb84d';
        ctx.fillRect(mx, my, u, u);
      } else if (weather === 'blood') {
        // 细密斜落猩红血雾雨丝
        const yFrac = 1 - m.y;
        const slantSpan = near ? 92 : 58;
        const mx = snapU(((m.x * w - yFrac * slantSpan) % w + w) % w, u);
        const my = snapU(yFrac * h, u);
        ctx.globalAlpha = near ? 0.52 : 0.26;
        ctx.fillStyle = near ? '#b81a3e' : '#8a1430';
        ctx.fillRect(mx + u, my - u * 2, u, u);
        ctx.fillStyle = near ? '#e62e53' : '#b81d40';
        ctx.fillRect(mx + u, my - u, u, u);
        ctx.fillRect(mx, my, u, u * 2);
        if (near) {
          ctx.fillStyle = '#ff6b86';
          ctx.fillRect(mx, my + u * 2, u, u);
        }
      } else if (weather === 'bubbles') {
        // 轻盈上浮半透碧蓝水灵珠 + 左上高光点
        const yFrac = m.y;
        const swayAmp = near ? 15 : 9;
        const mx = snapU(((m.x * w + Math.sin(t * m.drift * 1.1 + m.phase) * swayAmp) % w + w) % w, u);
        const my = snapU(yFrac * h, u);
        const edgeFade = Math.sin(Math.max(0, Math.min(1, yFrac)) * Math.PI);
        const alpha = Math.max(0.08, edgeFade * (near ? 0.72 : 0.42));
        const r = (near ? 2.5 : 1.6) * u;
        ctx.globalAlpha = alpha * 0.34;
        ctx.fillStyle = '#70ebff';
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = near ? '#9ef6ff' : theme.accent;
        ctx.lineWidth = Math.max(1, u * 0.75);
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.stroke();
        // 左上角锐利纯白高光像素点
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(snapU(mx - r * 0.42, u), snapU(my - r * 0.42, u), u, u);
      } else if (weather === 'void') {
        // 缓慢漂移的紫青星尘拖痕与十字微星
        const driftX = t * (near ? 9 : 4.5);
        const mx = snapU(((m.x * w + driftX) % w + w) % w, u);
        const my = snapU(m.y * h, u);
        const tw = 0.5 + 0.5 * Math.sin(t * 2.6 + m.phase);
        const isCyan = i % 3 === 0;
        const col = isCyan ? '#6ef2ff' : '#c48cff';
        if (m.size > 2.2) {
          ctx.globalAlpha = 0.32 + tw * 0.56;
          drawPixelSparkU(ctx, mx, my, 1, u, col, '#ffffff');
        } else {
          ctx.globalAlpha = (near ? 0.46 : 0.26) * (0.6 + tw * 0.4);
          ctx.fillStyle = isCyan ? '#3cb8d4' : '#7b4cc4';
          ctx.fillRect(mx - u * 3, my, u * 2, u);
          ctx.fillStyle = col;
          ctx.fillRect(mx - u, my, u * 2, u);
          ctx.fillStyle = '#f5ecff';
          ctx.fillRect(mx + u, my, u, u);
        }
      } else if (weather === 'petals') {
        // 玫瑰粉与暖金双色轻舞落樱花瓣
        const yFrac = 1 - m.y;
        const flutterX =
          Math.sin(t * m.drift * 1.35 + m.phase) * (near ? 28 : 16) +
          Math.cos(t * 2.7 + m.phase) * (near ? 7 : 4);
        const mx = snapU(((m.x * w + flutterX) % w + w) % w, u);
        const my = snapU(yFrac * h, u);
        const tumble = Math.sin(t * 3.8 + m.phase);
        const isGold = i % 3 === 0;
        const bodyCol = isGold ? '#ffd678' : '#ff8fb8';
        const tipCol = isGold ? '#fff4cc' : '#ffe0ec';
        ctx.globalAlpha = (near ? 0.82 : 0.48) * (0.78 + 0.22 * Math.abs(tumble));
        if (tumble >= 0) {
          ctx.fillStyle = bodyCol;
          ctx.fillRect(mx, my, u * 2, u);
          ctx.fillStyle = tipCol;
          ctx.fillRect(mx + u, my + u, u, u);
        } else {
          ctx.fillStyle = bodyCol;
          ctx.fillRect(mx, my, u, u * 2);
          ctx.fillStyle = tipCol;
          ctx.fillRect(mx - u, my + u, u, u);
        }
      } else if (weather === 'lightning') {
        // 雷域浮空游离紫蓝电尘
        const mx = snapU(((m.x * w + Math.sin(t * m.drift * 1.5 + m.phase) * 16) % w + w) % w, u);
        const my = snapU(m.y * h, u);
        const tw = 0.5 + 0.5 * Math.sin(t * 5.2 + m.phase);
        ctx.globalAlpha = (near ? 0.56 : 0.3) * (0.55 + tw * 0.45);
        if (m.size > 2.5 && tw > 0.65) {
          drawPixelSparkU(ctx, mx, my, 1, u, '#a8c8ff', '#ffffff');
        } else {
          ctx.fillStyle = i % 2 === 0 ? '#a8dcff' : '#d0a8ff';
          ctx.fillRect(mx, my, u, u);
        }
      } else {
        // 默认秘境灵尘
        const mx = snapU(((m.x * w + Math.sin(t * m.drift + m.phase) * 14) % w + w) % w, u);
        const my = snapU(m.y * h, u);
        const alpha = 0.28 + 0.36 * Math.sin(t * 2 + m.phase);
        ctx.globalAlpha = Math.max(0.12, alpha);
        if (m.size > 2.7 && Math.sin(t * 3.5 + m.phase) > 0.35) {
          drawPixelSparkU(ctx, mx, my, 1, u, theme.accent, '#ffffff');
        } else {
          ctx.fillStyle = theme.accent;
          ctx.fillRect(mx, my, u, u);
        }
      }
    }

    ctx.restore();
  }

  /** 东方水墨渐变卷轴过渡横幅（替代生硬圆角弹窗） */
  private drawInkScrollBanner(
    w: number,
    h: number,
    text: string,
    accentColor: string,
    progressRatio: number,
    isHighlight: boolean
  ): void {
    const ctx = this.ctx;
    const isShort = h < 165;
    const bannerW = Math.min(isHighlight ? (isShort ? 280 : 340) : isShort ? 250 : 296, w * 0.84);
    const bannerH = isShort ? 30 : 38;
    const cx = w * 0.5;
    const cy = isShort ? Math.max(bannerH * 0.5 + 6, Math.min(h * 0.28, 34)) : h * 0.42;
    const left = cx - bannerW * 0.5;
    const top = cy - bannerH * 0.5;

    ctx.save();
    // 两端渐隐的水墨卷轴底带
    const bgGrad = ctx.createLinearGradient(left, cy, left + bannerW, cy);
    const centerInk = isHighlight ? 'rgba(26, 20, 11, 0.90)' : 'rgba(9, 15, 19, 0.86)';
    const midInk = isHighlight ? 'rgba(20, 15, 9, 0.72)' : 'rgba(9, 15, 19, 0.68)';
    bgGrad.addColorStop(0, 'rgba(8, 12, 16, 0)');
    bgGrad.addColorStop(0.16, midInk);
    bgGrad.addColorStop(0.5, centerInk);
    bgGrad.addColorStop(0.84, midInk);
    bgGrad.addColorStop(1, 'rgba(8, 12, 16, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(left, top, bannerW, bannerH);

    // 上下古金细笔描线（两端渐隐）
    const lineGrad = ctx.createLinearGradient(left, cy, left + bannerW, cy);
    const goldEdge = isHighlight ? 'rgba(255, 218, 122, 0.92)' : 'rgba(214, 178, 102, 0.72)';
    lineGrad.addColorStop(0, 'rgba(214, 178, 102, 0)');
    lineGrad.addColorStop(0.2, goldEdge);
    lineGrad.addColorStop(0.8, goldEdge);
    lineGrad.addColorStop(1, 'rgba(214, 178, 102, 0)');
    ctx.fillStyle = lineGrad;
    ctx.fillRect(left, top, bannerW, 1.2);
    ctx.fillRect(left, top + bannerH - 1.2, bannerW, 1.2);

    // 卷轴左右微菱饰点
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = 0.82;
    const capOffset = bannerW * 0.37;
    for (const sign of [-1, 1]) {
      const dx = cx + sign * capOffset;
      ctx.beginPath();
      ctx.moveTo(dx, cy - 3);
      ctx.lineTo(dx + 3, cy);
      ctx.lineTo(dx, cy + 3);
      ctx.lineTo(dx - 3, cy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 宋体书法标题文字
    const fontSize = isShort ? 12 : this.isMobile ? 13 : 14;
    ctx.font = `700 ${fontSize}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(6, 10, 14, 0.94)';
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, cx, cy - 1);
    ctx.fillStyle = accentColor;
    ctx.fillText(text, cx, cy - 1);

    // 底部纤细翡翠/赤金进度流光条
    const progW = bannerW * 0.56;
    const progX = cx - progW * 0.5;
    const progY = top + bannerH + 3;
    ctx.fillStyle = 'rgba(10, 18, 22, 0.65)';
    ctx.fillRect(progX, progY, progW, 2);
    ctx.fillStyle = accentColor;
    ctx.fillRect(progX, progY, Math.max(2, progW * Math.max(0.06, Math.min(1, progressRatio))), 2);
    ctx.restore();
  }

  /** 妖王 / 古神 / 镇妖至尊降临书法卷轴横幅 + 边缘猩红脉冲 */
  private drawBossEntranceBanner(w: number, h: number, powerSaver: boolean): void {
    const b = this.bossBanner;
    if (!b) return;
    const ctx = this.ctx;
    const p = b.life / b.maxLife;
    const enterT = Math.min(1, b.life / 0.18);
    const exitT = p > 0.78 ? 1 - (p - 0.78) / 0.22 : 1;
    const env = Math.max(0, Math.min(1, enterT * exitT));
    if (env <= 0.01) return;

    ctx.save();
    // 降临瞬间短暂的朱砂/赤金边缘压迫光脉
    if (!powerSaver && b.life < 0.48) {
      const pulse = Math.sin((b.life / 0.48) * Math.PI) * 0.22;
      const edgeGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.28,
        w * 0.5,
        h * 0.5,
        Math.hypot(w, h) * 0.62
      );
      const pulseColor = b.isSovereign
        ? `rgba(242, 193, 90, ${pulse})`
        : `rgba(218, 56, 52, ${pulse})`;
      edgeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      edgeGrad.addColorStop(1, pulseColor);
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, w, h);
    }

    const isShort = h < 165;
    const easeOut = 1 - Math.pow(1 - enterT, 3);
    const bannerW = Math.min(isShort ? 320 : 400, w * 0.88) * (0.65 + easeOut * 0.35);
    const bannerH = isShort ? 30 : this.isMobile ? 42 : 48;
    const cx = w * 0.5;
    // 矮横屏贴顶安全留白避免遮挡下方修士与妖兽，普通移动略下移避开右上奖励带，桌面端居中偏上
    const cy = isShort
      ? Math.max(bannerH * 0.5 + 6, Math.min(h * 0.24, 34))
      : this.isMobile
        ? Math.max(58, h * 0.34)
        : Math.max(46, h * 0.21);
    const left = cx - bannerW * 0.5;
    const top = cy - bannerH * 0.5;

    ctx.globalAlpha = env;

    // 浓墨朱砂渐隐卷轴底纹
    const ribbon = ctx.createLinearGradient(left, cy, left + bannerW, cy);
    ribbon.addColorStop(0, 'rgba(12, 8, 10, 0)');
    ribbon.addColorStop(0.15, b.isSovereign ? 'rgba(24, 18, 10, 0.84)' : 'rgba(22, 10, 12, 0.84)');
    ribbon.addColorStop(0.5, b.isSovereign ? 'rgba(30, 22, 10, 0.94)' : 'rgba(28, 10, 13, 0.93)');
    ribbon.addColorStop(0.85, b.isSovereign ? 'rgba(24, 18, 10, 0.84)' : 'rgba(22, 10, 12, 0.84)');
    ribbon.addColorStop(1, 'rgba(12, 8, 10, 0)');
    ctx.fillStyle = ribbon;
    ctx.fillRect(left, top, bannerW, bannerH);

    // 朱砂 / 鎏金双笔刷边界线
    const borderGrad = ctx.createLinearGradient(left, cy, left + bannerW, cy);
    const borderCol = b.isSovereign ? 'rgba(255, 215, 120, 0.92)' : 'rgba(226, 78, 68, 0.88)';
    borderGrad.addColorStop(0, 'rgba(226, 78, 68, 0)');
    borderGrad.addColorStop(0.18, borderCol);
    borderGrad.addColorStop(0.5, '#ffe5a3');
    borderGrad.addColorStop(0.82, borderCol);
    borderGrad.addColorStop(1, 'rgba(226, 78, 68, 0)');
    ctx.fillStyle = borderGrad;
    ctx.fillRect(left, top, bannerW, 1.6);
    ctx.fillRect(left, top + bannerH - 1.6, bannerW, 1.6);

    // 书法主标题 + 秘境称号副行
    const slideX = (1 - easeOut) * (isShort ? 12 : 18);
    const titleSize = isShort ? 12 : this.isMobile ? 14.5 : 17;
    const titleOffsetY = b.subtitle ? (isShort ? 5 : 6) : 0;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${titleSize}px ${FONT_SERIF}`;
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.95)';
    ctx.lineWidth = isShort ? 2.8 : 3.8;
    ctx.lineJoin = 'round';
    ctx.strokeText(b.title, cx - slideX, cy - titleOffsetY);
    ctx.fillStyle = b.color;
    ctx.fillText(b.title, cx - slideX, cy - titleOffsetY);

    if (b.subtitle) {
      const subSize = isShort ? 9.5 : this.isMobile ? 10.5 : 11.5;
      const subOffsetY = isShort ? 8.5 : 12;
      ctx.font = `600 ${subSize}px ${FONT_SERIF}`;
      ctx.lineWidth = isShort ? 2.0 : 2.6;
      ctx.strokeText(b.subtitle, cx + slideX * 0.6, cy + subOffsetY);
      ctx.fillStyle = 'rgba(235, 224, 198, 0.88)';
      ctx.fillText(b.subtitle, cx + slideX * 0.6, cy + subOffsetY);
    }

    ctx.restore();
  }

  /** V0.9 九重紫霄天劫书法卷轴横幅（上舞台居中，兼顾桌面/移动/矮横屏与省电模式） */
  private drawTribulationBanner(w: number, h: number, powerSaver: boolean): void {
    const rem = this.tribulationStormTimer;
    if (rem <= 0) return;
    const dur = Math.max(0.4, this.tribulationStormDuration);
    const elapsedStorm = dur - rem;
    const enterT = Math.min(1, elapsedStorm / 0.16);
    const exitT = rem < 0.32 ? rem / 0.32 : 1;
    const env = Math.max(0, Math.min(1, enterT * exitT));
    if (env <= 0.01) return;

    const ctx = this.ctx;
    const isShort = h < 165;
    const easeOut = 1 - Math.pow(1 - enterT, 3);
    const bannerW = Math.min(isShort ? 330 : 440, w * 0.9) * (0.72 + easeOut * 0.28);
    const bannerH = isShort ? 28 : this.isMobile ? 36 : 42;
    const cx = w * 0.5;
    const cy = isShort
      ? Math.max(bannerH * 0.5 + 5, Math.min(h * 0.22, 30))
      : Math.max(36, h * 0.15);
    const left = cx - bannerW * 0.5;
    const top = cy - bannerH * 0.5;

    ctx.save();
    ctx.globalAlpha = env;

    // 紫墨渐隐天劫书法卷轴底带
    const ribbon = ctx.createLinearGradient(left, cy, left + bannerW, cy);
    ribbon.addColorStop(0, 'rgba(14, 7, 24, 0)');
    ribbon.addColorStop(0.14, 'rgba(24, 11, 42, 0.84)');
    ribbon.addColorStop(0.5, 'rgba(30, 14, 52, 0.94)');
    ribbon.addColorStop(0.86, 'rgba(24, 11, 42, 0.84)');
    ribbon.addColorStop(1, 'rgba(14, 7, 24, 0)');
    ctx.fillStyle = ribbon;
    ctx.fillRect(left, top, bannerW, bannerH);

    // 上下紫金双笔刷灵纹边线
    const borderGrad = ctx.createLinearGradient(left, cy, left + bannerW, cy);
    borderGrad.addColorStop(0, 'rgba(216, 156, 255, 0)');
    borderGrad.addColorStop(0.18, 'rgba(216, 156, 255, 0.92)');
    borderGrad.addColorStop(0.5, '#ffe48a');
    borderGrad.addColorStop(0.82, 'rgba(216, 156, 255, 0.92)');
    borderGrad.addColorStop(1, 'rgba(216, 156, 255, 0)');
    ctx.fillStyle = borderGrad;
    ctx.fillRect(left, top, bannerW, 1.8);
    ctx.fillRect(left, top + bannerH - 1.8, bannerW, 1.8);

    // 卷轴左右紫金菱印饰点
    const capOff = bannerW * 0.41;
    for (const sign of [-1, 1]) {
      const dx = cx + sign * capOff;
      ctx.fillStyle = '#ffe48a';
      ctx.beginPath();
      ctx.moveTo(dx, cy - 3.5);
      ctx.lineTo(dx + 3.5, cy);
      ctx.lineTo(dx, cy + 3.5);
      ctx.lineTo(dx - 3.5, cy);
      ctx.closePath();
      ctx.fill();
      if (!powerSaver) {
        ctx.fillStyle = '#d89cff';
        ctx.fillRect(dx - 1, cy - 1, 2, 2);
      }
    }

    const bannerText = `⚡ 九重紫霄天劫 · ${this.tribulationLabel || '大境突破'}`;
    const fontSize = isShort ? 12 : this.isMobile ? 14 : 16.5;
    ctx.font = `800 ${fontSize}px ${FONT_SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(10, 5, 18, 0.96)';
    ctx.lineWidth = isShort ? 3 : 4;
    ctx.lineJoin = 'round';
    ctx.strokeText(bannerText, cx, cy);
    ctx.fillStyle = '#ffe48a';
    ctx.fillText(bannerText, cx, cy);

    ctx.restore();
  }

  /** V0.9 渡劫符护体：修士头顶璀璨金光八卦太极护盾大阵（偏折紫霄天雷） */
  private drawTribulationWardShield(
    px: number,
    py: number,
    st: number,
    u: number,
    powerSaver: boolean
  ): void {
    const ctx = this.ctx;
    const t = this.elapsed;
    const cx = px;
    const cy = Math.max(36, py - 68 * st);
    const rx = 44 * st;
    const ry = 14.5 * st;
    const pulse = 0.5 + 0.5 * Math.sin(t * 10);

    ctx.save();
    if (powerSaver) {
      ctx.strokeStyle = '#ffe48a';
      ctx.lineWidth = Math.max(1.4, 1.8 * st);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 璀璨金辉叠光底晕
    const wardGlow = getSoftGlowStamp('#ffe48a');
    const gw = rx * 2.75;
    const gh = ry * 3.8;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.34 + pulse * 0.22;
    ctx.drawImage(wardGlow, cx - gw * 0.5, cy - gh * 0.5, gw, gh);
    ctx.restore();

    // 半透玄金八卦盘面 + 旋转八角外廓
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);

    const rot = t * 1.15;
    ctx.rotate(rot);

    ctx.fillStyle = 'rgba(255, 224, 128, 0.14)';
    ctx.strokeStyle = '#ffe48a';
    ctx.lineWidth = Math.max(1.6, 2.2 * st);
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const vx = Math.cos(a) * rx;
      const vy = Math.sin(a) * rx;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 内圈八卦卦爻（八方乾坤三爻金纹）
    const innerR = rx * 0.62;
    ctx.strokeStyle = '#fff5cc';
    ctx.lineWidth = Math.max(1.1, 1.5 * st);
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.save();
      ctx.rotate(a);
      for (let row = 0; row < 3; row += 1) {
        const yBar = -(innerR + (row + 0.6) * (rx * 0.1));
        const halfW = rx * 0.14;
        const isBroken = ((i >> row) & 1) === 1;
        ctx.fillStyle = row === 1 ? '#fff7d6' : '#ffd257';
        if (isBroken) {
          ctx.fillRect(-halfW, yBar, halfW * 0.72, Math.max(1.4, 1.8 * st));
          ctx.fillRect(halfW * 0.28, yBar, halfW * 0.72, Math.max(1.4, 1.8 * st));
        } else {
          ctx.fillRect(-halfW, yBar, halfW * 2, Math.max(1.4, 1.8 * st));
        }
      }
      ctx.restore();
    }

    // 中心逆旋太极阴阳鱼
    ctx.rotate(-rot * 2.1);
    const tjR = rx * 0.44;
    ctx.fillStyle = 'rgba(255, 248, 214, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, tjR, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.arc(0, tjR * 0.5, tjR * 0.5, Math.PI * 0.5, -Math.PI * 0.5, true);
    ctx.arc(0, -tjR * 0.5, tjR * 0.5, Math.PI * 0.5, -Math.PI * 0.5, false);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(138, 76, 18, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, tjR, Math.PI * 0.5, -Math.PI * 0.5);
    ctx.arc(0, -tjR * 0.5, tjR * 0.5, -Math.PI * 0.5, Math.PI * 0.5, true);
    ctx.arc(0, tjR * 0.5, tjR * 0.5, -Math.PI * 0.5, Math.PI * 0.5, false);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7a400e';
    ctx.beginPath();
    ctx.arc(0, -tjR * 0.5, tjR * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9de';
    ctx.beginPath();
    ctx.arc(0, tjR * 0.5, tjR * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 穹顶护体光弧与边缘流光星芒
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.62 + pulse * 0.28;
    drawPixelEllipseRingU(ctx, cx, cy, rx * 1.12, ry * 1.12, u, '#ffe48a', -t * 2.2, true);
    drawPixelSparkU(ctx, cx, cy, 2, u, '#ffe48a', '#ffffff');
    drawPixelSparkU(ctx, cx - rx * 0.86, cy, 1, u, '#d89cff', '#fff8dc');
    drawPixelSparkU(ctx, cx + rx * 0.86, cy, 1, u, '#d89cff', '#fff8dc');
    ctx.restore();

    ctx.restore();
  }

  /** V0.9 心魔镜像腐蚀缓存：将玩家当前道尊法相转换为暗紫幽影腐蚀精灵（零逐帧分配） */
  private getHeartDemonCorruptedSprite(
    spriteKey: string,
    sourceImg: HTMLImageElement
  ): HTMLCanvasElement | HTMLImageElement {
    const cached = this.heartDemonSpriteCache.get(spriteKey);
    if (cached) return cached;

    if (this.heartDemonSpriteCache.size >= 8) {
      const oldestKey = this.heartDemonSpriteCache.keys().next().value;
      if (oldestKey !== undefined) this.heartDemonSpriteCache.delete(oldestKey);
    }

    const w = sourceImg.naturalWidth;
    const h = sourceImg.naturalHeight;
    if (w <= 0 || h <= 0) return sourceImg;

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (!octx) return sourceImg;

    octx.imageSmoothingEnabled = false;
    octx.drawImage(sourceImg, 0, 0);

    try {
      const imgData = octx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 20) continue;
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

        if (lum < 0.15) {
          // 保留深黑墨线，转为深渊紫墨描边
          d[i] = 16;
          d[i + 1] = 5;
          d[i + 2] = 28;
        } else if (lum > 0.74) {
          // 高光转为幽紫绯红灵边，确保法相轮廓与细节辨识清晰
          const hi = (lum - 0.74) / 0.26;
          d[i] = Math.min(255, Math.round(142 + hi * 96));
          d[i + 1] = Math.min(255, Math.round(48 + hi * 74));
          d[i + 2] = Math.min(255, Math.round(202 + hi * 53));
        } else {
          // 主体衣袍与灵器转为暗紫魔化色调，暖色局部渗出猩红戾气
          const warm = r > b + 18 ? Math.min(34, (r - b) * 0.28) : 0;
          d[i] = Math.min(255, Math.round(32 + lum * 108 + warm));
          d[i + 1] = Math.min(255, Math.round(10 + lum * 34));
          d[i + 2] = Math.min(255, Math.round(54 + lum * 148));
        }
      }
      octx.putImageData(imgData, 0, 0);
    } catch {
      // 跨域或特殊环境回退：纯暗紫剪影叠罩
      octx.globalCompositeOperation = 'source-atop';
      octx.fillStyle = 'rgba(46, 12, 78, 0.78)';
      octx.fillRect(0, 0, w, h);
    }

    this.heartDemonSpriteCache.set(spriteKey, off);
    return off;
  }

  /** 分车道防重叠飘字绘制（含弹性 pop-in 缩放与清晰墨色描边） */
  private drawFloatingTexts(): void {
    if (this.texts.length === 0) return;
    const ctx = this.ctx;
    const textScale = Math.min(1.28, 0.84 + this.getStageScale() * 0.28);

    ctx.save();
    ctx.strokeStyle = 'rgba(8, 12, 16, 0.92)';
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.textBaseline = 'middle';

    for (const t of this.texts) {
      const p = Math.max(0, Math.min(1, t.life / t.maxLife));
      const alpha =
        t.lane === 'reward'
          ? p < 0.1
            ? p / 0.1
            : p > 0.72
              ? Math.max(0, 1 - (p - 0.72) / 0.28)
              : 1
          : Math.max(0, 1 - Math.pow(p, 1.9));
      if (alpha <= 0.01) continue;

      // 弹性 pop-in 缩放曲线：会心 0.65 -> 1.38 -> 1.0，普通 0.85 -> 1.15 -> 1.0
      let popScale = 1;
      if (p < 0.16) {
        const u = p / 0.16;
        const startS = t.isCrit ? 0.65 : 0.85;
        const peakS = t.isCrit ? 1.38 : 1.15;
        if (u < 0.55) {
          popScale = startS + (peakS - startS) * (u / 0.55);
        } else {
          popScale = peakS - (peakS - 1) * ((u - 0.55) / 0.45);
        }
      }

      const fontSize = Math.round(t.size * (t.lane === 'reward' ? Math.min(1.1, textScale) : textScale));
      const fontFamily = t.isTitle || t.lane !== 'damage' ? FONT_SERIF : FONT_NUM;
      const weight = t.isCrit ? '800' : '700';

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `${weight} ${fontSize}px ${fontFamily}`;

      if (t.lane === 'reward') {
        // 右上角专属战利品/修为纵列：缓存宽度 + 双层半透墨底条与上下 1px 古金细线（零逐帧梯度与文本测量）
        if (t.ribbonW === undefined) {
          t.ribbonW = ctx.measureText(t.text).width + 20;
        }
        const padW = Math.min(this.width * 0.55, t.ribbonW);
        const rx = t.x;
        const ry = t.y;
        const leftX = rx - padW;
        const fullW = padW + 6;
        const fadeW = Math.round(padW * 0.24);
        ctx.fillStyle = 'rgba(8, 12, 16, 0.36)';
        ctx.fillRect(leftX, ry - 9, fadeW, 18);
        ctx.fillStyle = 'rgba(8, 12, 16, 0.72)';
        ctx.fillRect(leftX + fadeW, ry - 9, fullW - fadeW, 18);
        ctx.fillStyle = t.isCrit ? 'rgba(255, 218, 122, 0.72)' : 'rgba(214, 178, 102, 0.44)';
        ctx.fillRect(leftX + fadeW * 0.5, ry - 9, fullW - fadeW * 0.5, 1);
        ctx.fillRect(leftX + fadeW * 0.5, ry + 8, fullW - fadeW * 0.5, 1);

        ctx.translate(rx, ry);
        if (popScale !== 1) ctx.scale(popScale, popScale);
        ctx.textAlign = 'right';
        ctx.lineWidth = 3.2;
        ctx.strokeText(t.text, 0, 0);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, 0, 0);
      } else {
        ctx.translate(t.x, t.y);
        if (popScale !== 1) ctx.scale(popScale, popScale);
        ctx.textAlign = 'center';
        ctx.lineWidth = t.isCrit ? 4 : 3.5;
        ctx.strokeText(t.text, 0, 0);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, 0, 0);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /** 与角色贴图 1:1 对应的单美术像素宽度 u */
  private getArtPx(): number {
    return getArtPixelSize(this.getStageScale());
  }

  /** 对齐当前美术像素网格 u */
  private px(v: number): number {
    return snapU(v, this.getArtPx());
  }

  /** 预合成静态秘境背景离屏缓冲（缩放贴图 + 色罩 + 径向水墨暗角 + 底部接地阴影一次性烘焙） */
  private rebuildBgCache(
    theme: ReturnType<typeof getSecretRealmTheme>,
    w: number,
    h: number,
    bgImg: HTMLImageElement | null,
    hasDirect: boolean,
    cacheKey: string
  ): void {
    if (!this.bgCacheCanvas) {
      this.bgCacheCanvas = document.createElement('canvas');
    }
    const physW = Math.max(1, Math.floor(w * this.dpr));
    const physH = Math.max(1, Math.floor(h * this.dpr));
    if (this.bgCacheCanvas.width !== physW) this.bgCacheCanvas.width = physW;
    if (this.bgCacheCanvas.height !== physH) this.bgCacheCanvas.height = physH;
    const bctx = this.bgCacheCanvas.getContext('2d');
    if (!bctx) return;

    bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    bctx.clearRect(0, 0, w, h);

    if (bgImg) {
      const scale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight);
      const dw = Math.ceil(bgImg.naturalWidth * scale);
      const dh = Math.ceil(bgImg.naturalHeight * scale);
      const dx = Math.floor((w - dw) / 2);
      const dy = Math.floor(h - dh);
      bctx.imageSmoothingEnabled = false;
      bctx.drawImage(bgImg, dx, dy, dw, dh);

      if (theme.bgTint && !hasDirect) {
        bctx.fillStyle = theme.bgTint;
        bctx.fillRect(0, 0, w, h);
      }
    } else {
      const bands = 8;
      const bandH = Math.ceil(h / bands);
      for (let i = 0; i < bands; i += 1) {
        bctx.fillStyle = i < bands / 2 ? theme.skyTop : theme.skyBottom;
        bctx.fillRect(0, i * bandH, w, bandH);
      }
      const moonX = this.px(w * 0.58);
      const moonY = this.px(h * 0.22);
      bctx.fillStyle = 'rgba(242, 236, 218, 0.16)';
      bctx.fillRect(moonX - 24, moonY - 24, 48, 48);
      bctx.fillStyle = 'rgba(242, 236, 218, 0.85)';
      bctx.fillRect(moonX - 12, moonY - 12, 24, 24);

      this.drawMountainLayer(bctx, theme.mountainFar, h * 0.62, 34, 0.0045, 0);
      this.drawMountainLayer(bctx, theme.mountainNear, h * 0.76, 26, 0.007, 0);
      const groundY = this.px(h * 0.8);
      bctx.fillStyle = '#0e171b';
      bctx.fillRect(0, groundY, w, h - groundY);
      bctx.fillStyle = 'rgba(230, 223, 209, 0.18)';
      bctx.fillRect(0, groundY, w, 2);
    }

    // 柔和径向水墨暗角 + 底部石台接地暗影渐变（直接烘焙进离屏缓冲，每帧零重复覆盖）
    const innerR = Math.min(w, h) * 0.34;
    const outerR = Math.hypot(w, h) * 0.62;
    const vig = bctx.createRadialGradient(w * 0.5, h * 0.46, innerR, w * 0.5, h * 0.5, outerR);
    vig.addColorStop(0, 'rgba(6, 11, 14, 0.02)');
    vig.addColorStop(0.62, 'rgba(6, 11, 14, 0.14)');
    vig.addColorStop(1, 'rgba(4, 8, 11, 0.56)');
    bctx.fillStyle = vig;
    bctx.fillRect(0, 0, w, h);

    const gnd = bctx.createLinearGradient(0, h * 0.7, 0, h);
    gnd.addColorStop(0, 'rgba(5, 9, 13, 0)');
    gnd.addColorStop(0.58, 'rgba(5, 9, 13, 0.18)');
    gnd.addColorStop(1, 'rgba(4, 7, 10, 0.46)');
    bctx.fillStyle = gnd;
    bctx.fillRect(0, h * 0.7, w, h * 0.3);

    this.bgCacheKey = cacheKey;
  }

  /** 秘境像素实景背景（单次离屏合成贴图，零逐帧缩放与 3 层全屏渐变重绘） */
  private drawPixelBackground(
    theme: ReturnType<typeof getSecretRealmTheme>,
    w: number,
    h: number,
    powerSaver: boolean
  ): void {
    const ctx = this.ctx;
    const bgImg = spriteBank.getBackground(theme.realmIndex);
    const hasDirect = bgImg ? spriteBank.hasDirectBackground(theme.realmIndex) : false;
    const cacheKey = `${w}x${h}@${this.dpr}|r${theme.realmIndex}|${bgImg ? (hasDirect ? 'd' : `t:${theme.bgTint ?? ''}`) : 'fb'}`;
    if (!this.bgCacheCanvas || this.bgCacheKey !== cacheKey) {
      this.rebuildBgCache(theme, w, h, bgImg, hasDirect, cacheKey);
    }
    if (this.bgCacheCanvas) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.bgCacheCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // 动态横向像素漂浮云雾带（省电模式跳过）
    if (!powerSaver) {
      ctx.save();
      ctx.fillStyle = theme.mist;
      for (let i = 0; i < 6; i += 1) {
        const stripW = 48 + (i % 3) * 26;
        const speed = 7 + (i % 3) * 4;
        const mx = this.px(((i * 157 + this.elapsed * speed) % (w + stripW)) - stripW);
        const my = this.px(h * (0.48 + (i % 4) * 0.07));
        ctx.fillRect(mx, my, stripW, 2);
        ctx.fillRect(mx + 8, my + 2, stripW - 16, 2);
      }
      ctx.restore();
    }
  }

  private drawMountainLayer(
    ctx: CanvasRenderingContext2D,
    color: string,
    baseY: number,
    amp: number,
    freq: number,
    phase: number
  ): void {
    ctx.fillStyle = color;
    const step = 6;
    for (let x = 0; x <= this.width; x += step) {
      const y = this.px(
        baseY -
          Math.sin(x * freq + phase) * amp -
          Math.cos(x * freq * 2.1 - phase * 0.7) * (amp * 0.45)
      );
      ctx.fillRect(x, y, step, this.height - y);
    }
  }

  /** 绘制单个高清 64×64 像素灵器贴图（1:1 匹配 160px 角色像素密度，加载前自动回退精修图章） */
  private drawWeaponSprite(
    skin: PlayerSkinDef,
    cx: number,
    cy: number,
    sizePx: number,
    rotRad: number,
    alpha = 1
  ): void {
    const ctx = this.ctx;
    const weaponImg = spriteBank.getSprite(skin.weaponKey);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(Math.round(cx), Math.round(cy));
    if (rotRad !== 0) ctx.rotate(rotRad);
    ctx.imageSmoothingEnabled = false;
    if (weaponImg) {
      const sz = Math.max(12, Math.round(sizePx));
      ctx.drawImage(weaponImg, -Math.floor(sz / 2), -Math.floor(sz / 2), sz, sz);
    } else {
      const uFine = getFineArtPixelSize(this.getStageScale());
      const fallback = getPixelSwordStamp(skin.swordColor);
      const fw = fallback.width * uFine;
      const fh = fallback.height * uFine;
      ctx.drawImage(fallback, -Math.floor(fw / 2), -Math.floor(fh / 2), fw, fh);
    }
    ctx.restore();
  }

  /** 9 套道尊法相各自独立的本命灵器编队与待机/出招动画（支持角色前后双层纵深穿插） */
  private drawSkinWeaponFormation(
    skin: PlayerSkinDef,
    x: number,
    y: number,
    s: number,
    count: number,
    layer: 'back' | 'front'
  ): void {
    const t = this.elapsed;
    const lunge = this.playerLunge;
    // 160px 角色画在 88*s（每美术像素 0.55*s），64px 武器画在 30~36*s（每美术像素 0.47~0.56*s），像素密度几乎 1:1 严丝合缝
    const baseSize = 31 * s;

    switch (skin.backFormation) {
      case 'sword_fan': {
        // 青衫剑修：青莲飞剑半月扇阵（清晰拉开与衣袖距离，完整露出剑柄流苏与剑锋）
        if (layer !== 'back') return;
        const n = Math.min(5, Math.max(1, count));
        for (let i = 0; i < n; i += 1) {
          const offset = i - (n - 1) / 2;
          const hover = Math.sin(t * 3.6 + i * 1.1) * 3.2 * s;
          const wx = x - (56 + Math.abs(offset) * 5.5) * s + lunge * 22 * s;
          const wy = y - 40 * s + offset * 15 * s + hover;
          const rot = Math.PI / 4 + offset * 0.14 - lunge * 0.08;
          this.drawWeaponSprite(skin, wx, wy, baseSize * 0.96, rot, 0.98);
        }
        break;
      }
      case 'orbit_halo': {
        // 金丹道尊：主金丹八卦印清晰悬于身后左上方缓缓自旋 + 宽轨辅印环绕
        const n = Math.min(3, Math.max(1, Math.ceil(count * 0.6)));
        if (layer === 'back') {
          const mainX = x - 52 * s + lunge * 10 * s;
          const mainY = y - 56 * s + Math.sin(t * 2.6) * 3.5 * s;
          this.drawWeaponSprite(skin, mainX, mainY, baseSize * 1.14, t * 0.75 + lunge * 1.2, 0.98);
        }
        for (let i = 1; i < n; i += 1) {
          const ang = t * 1.45 + (i - 1) * Math.PI;
          const isFront = Math.sin(ang) > 0.3;
          if ((layer === 'front') !== isFront) continue;
          const ox = x - 8 * s + Math.cos(ang) * 60 * s;
          const oy = y - 34 * s + Math.sin(ang) * 16 * s;
          this.drawWeaponSprite(skin, ox, oy, baseSize * (isFront ? 0.68 : 0.62), -t * 1.8, isFront ? 0.94 : 0.84);
        }
        break;
      }
      case 'crossed_guard': {
        // 镇魔剑仙：重刃护背阵列（拉开距离昂扬斜立，剑锋完整露出不与身躯重叠）
        if (layer !== 'back') return;
        const n = Math.min(4, Math.max(2, count));
        for (let i = 0; i < n; i += 1) {
          const offset = i - (n - 1) / 2;
          const hover = Math.sin(t * 2.8 + i * 1.4) * 2.8 * s;
          const wx = x - (56 + Math.abs(offset) * 6.5) * s + lunge * 24 * s;
          const wy = y - 44 * s + offset * 15.5 * s + hover;
          const rot = Math.PI / 4 - 0.52 + offset * 0.16 + lunge * 0.45;
          this.drawWeaponSprite(skin, wx, wy, baseSize * 1.06, rot, 0.98);
        }
        break;
      }
      case 'crystal_ring': {
        // 太虚剑祖：大半径外圈立体冰晶剑阵，完全避开立绘身躯与背后自带三剑
        const n = Math.min(4, Math.max(2, count));
        for (let i = 0; i < n; i += 1) {
          const ang = t * 1.35 + (i * Math.PI * 2) / n;
          const isFront = Math.sin(ang) > 0.4;
          if ((layer === 'front') !== isFront) continue;
          const ox = x - 6 * s + Math.cos(ang) * 62 * s + lunge * 14 * s;
          const oy = y - 38 * s + Math.sin(ang) * 20 * s;
          const rot = Math.PI / 4 + Math.sin(ang) * 0.22;
          this.drawWeaponSprite(skin, ox, oy, baseSize * (isFront ? 0.9 : 0.82), rot, isFront ? 0.94 : 0.86);
        }
        break;
      }
      case 'war_arsenal': {
        // 洪荒战尊：焚天龙戟在披风外侧霸气斜列，炽焰戟刃完全清晰外露
        if (layer !== 'back') return;
        const n = Math.min(3, Math.max(2, Math.ceil(count * 0.7)));
        for (let i = 0; i < n; i += 1) {
          const offset = i - (n - 1) / 2;
          const hover = Math.sin(t * 3.1 + i * 1.5) * 3 * s;
          const wx = x - (58 + Math.abs(offset) * 6) * s + lunge * 25 * s;
          const wy = y - 46 * s + offset * 16.5 * s + hover;
          const rot = 0.08 + offset * 0.24 + lunge * 0.52;
          this.drawWeaponSprite(skin, wx, wy, baseSize * 1.1, rot, 0.98);
        }
        break;
      }
      case 'bell_chime': {
        // 万妖共主：青灵御兽铃清晰凌空悬摆于左后与高空，不与鹿角和青袍重叠
        if (layer !== 'back') return;
        const n = Math.min(3, Math.max(1, Math.ceil(count * 0.65)));
        const anchors: Array<[number, number, number]> = [
          [-56, -54, 1.0],
          [-38, -78, 0.82],
          [-64, -26, 0.82],
        ];
        for (let i = 0; i < n; i += 1) {
          const [ax, ay, sc] = anchors[i];
          const hover = Math.sin(t * 3.2 + i * 2.1) * 3.8 * s;
          const swing = Math.sin(t * 3.6 + i * 1.7) * 0.16 + Math.sin(lunge * Math.PI * 3) * 0.28;
          this.drawWeaponSprite(skin, x + ax * s + lunge * 8 * s, y + ay * s + hover, baseSize * sc, swing, 0.98);
        }
        break;
      }
      case 'constellation_orbit': {
        // 周天星君：避开头顶星环与长袍，宽轨周天星矛凌空环伺直指前方
        const n = Math.min(4, Math.max(2, count));
        for (let i = 0; i < n; i += 1) {
          const ang = t * 1.15 + (i * Math.PI * 2) / n;
          const isFront = Math.sin(ang) > 0.4;
          if ((layer === 'front') !== isFront) continue;
          const ox = x - 6 * s + Math.cos(ang) * 64 * s + lunge * 16 * s;
          const oy = y - 34 * s + Math.sin(ang) * 18 * s;
          const rot = Math.PI / 4 - 0.1 + Math.cos(ang) * 0.12;
          this.drawWeaponSprite(skin, ox, oy, baseSize * (isFront ? 0.94 : 0.84), rot, isFront ? 0.95 : 0.86);
        }
        break;
      }
      case 'scythe_orbit': {
        // 血海修罗：修罗血镰拉开在飘带之外舒展悬舞，完整露出弧形血镰刃
        if (layer !== 'back') return;
        const n = Math.min(3, Math.max(2, Math.ceil(count * 0.7)));
        for (let i = 0; i < n; i += 1) {
          const offset = i - (n - 1) / 2;
          const hover = Math.sin(t * 4.2 + i * 1.8) * 3.5 * s;
          const wx = x - (58 + Math.abs(offset) * 6.5) * s + lunge * 24 * s;
          const wy = y - 42 * s + offset * 17.5 * s + hover;
          const rot = Math.PI / 4 - 0.45 + offset * 0.26 + Math.sin(t * 2.5 + i) * 0.12 + lunge * 0.85;
          this.drawWeaponSprite(skin, wx, wy, baseSize * 1.06, rot, 0.98);
        }
        break;
      }
      case 'taiji_wheel': {
        // 鸿蒙道主：巨型鸿蒙太极轮与逆转辅轮完整舒展于人物左后侧，与头顶光环层次分明
        if (layer !== 'back') return;
        const mainX = x - 54 * s + lunge * 12 * s;
        const mainY = y - 48 * s + Math.sin(t * 2.2) * 3 * s;
        this.drawWeaponSprite(skin, mainX, mainY, baseSize * 1.2, t * 0.9 + lunge * 1.6, 0.98);
        if (count >= 3) {
          const subX = x - 40 * s + lunge * 8 * s;
          const subY = y - 76 * s + Math.cos(t * 2.6) * 2.5 * s;
          this.drawWeaponSprite(skin, subX, subY, baseSize * 0.74, -t * 1.4, 0.9);
        }
        if (count >= 5) {
          const sub2X = x - 64 * s + lunge * 10 * s;
          const sub2Y = y - 20 * s + Math.sin(t * 2.9 + 1.2) * 2.5 * s;
          this.drawWeaponSprite(skin, sub2X, sub2Y, baseSize * 0.7, -t * 1.6, 0.88);
        }
        break;
      }
    }
  }

  /** 皮肤专属微粒待机灵韵（轻量 3~4 粒精细像素火花，省电模式跳过） */
  private drawSkinIdleAura(skin: PlayerSkinDef, x: number, y: number, s: number): void {
    if (this.isPowerSaver()) return;
    const ctx = this.ctx;
    const uFine = getFineArtPixelSize(s);
    const t = this.elapsed;
    const moteCount = this.isMobile ? 3 : 5;
    ctx.save();
    for (let i = 0; i < moteCount; i += 1) {
      const phase = (t * 0.55 + i / moteCount) % 1;
      const alpha = Math.sin(phase * Math.PI) * 0.78;
      if (alpha <= 0.05) continue;
      ctx.globalAlpha = alpha;
      const spreadX = Math.sin(t * 1.9 + i * 2.3) * 26 * s;
      const mx = snapU(x + spreadX, uFine);
      const my = snapU(y + 12 * s - phase * 68 * s, uFine);
      if (
        skin.id === 'astral_monarch' ||
        skin.id === 'primordial_lord' ||
        skin.id === 'jindan_dao' ||
        skin.id === 'sword_ancestor'
      ) {
        drawPixelSparkU(ctx, mx, my, 1, uFine, skin.swordColor, '#ffffff');
      } else {
        ctx.fillStyle = i % 2 === 0 ? skin.swordColor : skin.swordGlow;
        ctx.fillRect(mx, my, uFine * 2, uFine * 2);
      }
    }
    ctx.restore();
  }

  private drawCultivator(powerSaver: boolean): void {
    const ctx = this.ctx;
    const s = this.getStageScale();
    const anchor = this.getPlayerAnchor();
    const recovering = this.engine.runtime.recoveringTimer > 0;
    const lunge = Math.min(1.4, this.playerLunge);
    const flinch = Math.min(1, this.playerFlash);
    const bob = Math.sin(this.elapsed * 2.8) * 3.0 * s;
    const x = anchor.x + lunge * 18 * s - flinch * 5 * s;
    const y = anchor.y + bob;

    const major = getRealmMajorIndexByLevel(this.engine.save.playerLevel);
    const weaponRarity = this.engine.save.equipped.weapon?.rarity ?? 0;
    const skin = getPlayerSkin(this.engine.save.activeSkin);
    const auraColor = skin.swordColor;
    const glowColor = skin.swordGlow;

    ctx.save();

    // 脚下 1u 精细像素灵阵环
    const u = this.getArtPx();
    const footY = anchor.y + 18 * s;
    ctx.globalAlpha = 0.68;
    drawPixelEllipseRingU(
      ctx,
      x,
      footY,
      (32 + major * 1.5) * s,
      10 * s,
      u,
      recovering ? '#5ec28f' : glowColor,
      this.elapsed * 0.7,
      false
    );
    drawPixelEllipseRingU(
      ctx,
      x,
      footY,
      22 * s,
      6.5 * s,
      u,
      recovering ? '#5ec28f' : auraColor,
      -this.elapsed * 1.1,
      true
    );
    ctx.globalAlpha = 1;

    // V0.8 丹药 / 奇遇临时增益：脚下灵阵外环浮现细腻金玉符纹光环（!powerSaver）
    const tempBuffCount = this.engine.save.tempBuffs?.length ?? 0;
    if (!powerSaver && tempBuffCount > 0) {
      this.drawTempBuffHalo(x, footY, major, s, u, tempBuffCount);
    }

    if (this.engine.runtime.playerShield.gt(0) || recovering) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      drawPixelCircleU(ctx, x, y - 24 * s, 38 * s, u, '#6de0a8', true);
      ctx.globalAlpha = 0.28;
      drawPixelCircleU(ctx, x, y - 24 * s, 34 * s, u, '#8ff7c8', false);
      ctx.restore();
    }

    // 皮肤专属高清像素灵器（后层）
    const weaponCount = Math.min(5, 1 + Math.floor(major / 2) + (weaponRarity >= 3 ? 1 : 0));
    this.drawSkinWeaponFormation(skin, x, y, s, weaponCount, 'back');

    // 修士待机呼吸 + 出招拉伸前倾（以脚底为锚点避免飘浮）
    const breath = powerSaver ? 0 : Math.sin(this.elapsed * 2.6) * 0.02;
    const scaleX = powerSaver ? 1 : 1 + lunge * 0.14 - flinch * 0.08 - breath * 0.5;
    const scaleY = powerSaver ? 1 : 1 - lunge * 0.08 + flinch * 0.06 + breath;
    const lean = powerSaver ? 0 : lunge * 0.075 - flinch * 0.055;

    const skinImg = spriteBank.getSprite(skin.spriteKey);
    const heroImg = skinImg ?? spriteBank.getSprite('player');
    const heroFlashKey = skinImg ? skin.spriteKey : 'player';
    if (heroImg) {
      const heroSize = Math.round(88 * s);
      const pivotX = this.px(x);
      const pivotY = this.px(y + 18 * s);
      ctx.save();
      ctx.translate(pivotX, pivotY);
      if (Math.abs(lean) > 0.002) ctx.rotate(lean);
      if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(heroImg, -Math.floor(heroSize / 2), -heroSize, heroSize, heroSize);
      if (this.playerFlash > 0.25) {
        const flash = spriteBank.getFlashSilhouette(heroFlashKey);
        if (flash) {
          ctx.globalAlpha = Math.min(0.86, this.playerFlash);
          ctx.drawImage(flash, -Math.floor(heroSize / 2), -heroSize, heroSize, heroSize);
        }
      }
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(x, y + 18);
      if (Math.abs(lean) > 0.002) ctx.rotate(lean);
      if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
      ctx.translate(-x, -(y + 18));

      const robeColor = this.playerFlash > 0.2 ? '#f0a195' : '#e6dfd1';
      ctx.fillStyle = robeColor;
      ctx.beginPath();
      ctx.moveTo(x, y - 42);
      ctx.quadraticCurveTo(x + 15, y - 16, x + 20, y + 14);
      ctx.quadraticCurveTo(x, y + 20, x - 22, y + 14);
      ctx.quadraticCurveTo(x - 14, y - 14, x, y - 42);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = auraColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x - 10, y - 12);
      ctx.quadraticCurveTo(x, y - 8, x + 10, y - 12);
      ctx.stroke();

      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 22);
      ctx.bezierCurveTo(
        x - 32,
        y - 26 + Math.sin(this.elapsed * 4) * 6,
        x - 38,
        y - 2,
        x - 46,
        y + 6 + Math.cos(this.elapsed * 4) * 5
      );
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#f0dec4';
      ctx.beginPath();
      ctx.arc(x, y - 47, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1b262c';
      ctx.strokeStyle = 'rgba(230, 223, 209, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(x, y - 50, 7.8, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(x, y - 58, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#f2c15a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 58);
      ctx.lineTo(x + 9, y - 58);
      ctx.stroke();
      ctx.restore();
    }

    // 环绕型灵器前层纵深穿插 + 皮肤专属待机灵韵
    this.drawSkinWeaponFormation(skin, x, y, s, weaponCount, 'front');
    this.drawSkinIdleAura(skin, x, y, s);

    // V0.8 本命法宝：独立前上方灵位悬空环绕，随器灵境界与爆发脉动跃升
    this.drawNatalArtifact(x, y, s, powerSaver);

    // V0.8 不灭金身无敌金莲护罩
    const immortalTimer = this.engine.runtime.immortalInvulnTimer ?? 0;
    if (immortalTimer > 0) {
      this.drawImmortalDome(x, y, s, u, powerSaver, immortalTimer);
    }

    if (recovering) {
      ctx.font = `700 12px ${FONT_SERIF}`;
      ctx.fillStyle = '#6de0a8';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(8, 12, 16, 0.9)';
      ctx.lineWidth = 3;
      ctx.strokeText(`调息中 ${this.engine.runtime.recoveringTimer.toFixed(1)}s`, x, y - 72);
      ctx.fillText(`调息中 ${this.engine.runtime.recoveringTimer.toFixed(1)}s`, x, y - 72);
    }

    ctx.restore();
  }

  /** V0.8 临时丹药 / 奇遇增益：脚下阵盘外围金玉浮空符纹光环（零逐帧分配） */
  private drawTempBuffHalo(
    x: number,
    footY: number,
    major: number,
    s: number,
    u: number,
    buffCount: number
  ): void {
    const ctx = this.ctx;
    const t = this.elapsed;
    const rx = (40 + major * 1.5) * s;
    const ry = 13.5 * s;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);

    ctx.save();
    if (buffCount >= 2) {
      const auraGlow = getSoftGlowStamp('#8cf7d4');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.14 + pulse * 0.08;
      ctx.drawImage(auraGlow, x - rx * 1.15, footY - ry * 1.6, rx * 2.3, ry * 3.2);
      ctx.restore();
    }

    ctx.globalAlpha = 0.44 + pulse * 0.22;
    drawPixelEllipseRingU(ctx, x, footY, rx, ry, u, '#ffe072', t * 0.85, true);

    const runeCount = buffCount >= 2 ? 8 : 6;
    const uFine = getFineArtPixelSize(s);
    for (let i = 0; i < runeCount; i += 1) {
      const ang = t * 0.95 + (i * Math.PI * 2) / runeCount;
      const rxPos = x + Math.cos(ang) * rx;
      const ryPos = footY + Math.sin(ang) * ry - (2.2 + Math.sin(t * 3.4 + i * 1.3) * 1.8) * s;
      const isGold = i % 2 === 0;
      const depthAlpha = 0.52 + 0.42 * ((Math.sin(ang) + 1) * 0.5);
      ctx.globalAlpha = depthAlpha;
      // 精致金玉菱形符点
      const pr = 2.2 * s;
      ctx.fillStyle = isGold ? '#ffe588' : '#7ef5d0';
      ctx.beginPath();
      ctx.moveTo(rxPos, ryPos - pr);
      ctx.lineTo(rxPos + pr * 0.78, ryPos);
      ctx.lineTo(rxPos, ryPos + pr);
      ctx.lineTo(rxPos - pr * 0.78, ryPos);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(snapU(rxPos, uFine), snapU(ryPos, uFine), uFine, uFine);
    }
    ctx.restore();
  }

  /** V0.8 不灭金身：修士周身璀璨金莲无敌穹顶护罩 */
  private drawImmortalDome(
    x: number,
    y: number,
    s: number,
    u: number,
    powerSaver: boolean,
    remainingSec: number
  ): void {
    const ctx = this.ctx;
    const t = this.elapsed;
    const cy = y - 24 * s;
    const r = 44 * s;
    const expiryFlicker = remainingSec < 0.7 ? 0.65 + 0.35 * Math.sin(t * 28) : 1;
    const pulse = 0.5 + 0.5 * Math.sin(t * 7.5);

    ctx.save();
    ctx.globalAlpha = expiryFlicker;

    if (powerSaver) {
      ctx.strokeStyle = '#ffe588';
      ctx.lineWidth = Math.max(1.4, 1.8 * s);
      ctx.beginPath();
      ctx.arc(x, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffb838';
      ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.beginPath();
      ctx.arc(x, cy + r * 0.22, r * 0.72, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 柔和叠光内辉
    const domeGlow = getSoftGlowStamp('#ffd966');
    const glowSz = r * (2.35 + pulse * 0.16);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (0.2 + pulse * 0.1) * expiryFlicker;
    ctx.drawImage(domeGlow, x - glowSz * 0.5, cy - glowSz * 0.5, glowSz, glowSz);
    ctx.restore();

    // 半透明琉璃金穹底膜
    ctx.fillStyle = 'rgba(255, 224, 114, 0.085)';
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // 底座六瓣金莲弧瓣承托
    ctx.save();
    ctx.translate(x, cy);
    for (let i = 0; i < 6; i += 1) {
      const baseAngle = Math.PI * 0.12 + (i / 5) * Math.PI * 0.76;
      const px = Math.cos(baseAngle) * r * 0.86;
      const py = Math.sin(baseAngle) * r * 0.86;
      const petalW = 9.5 * s;
      const petalH = 14.5 * s;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(baseAngle - Math.PI * 0.5);
      ctx.fillStyle = 'rgba(255, 228, 128, 0.22)';
      ctx.strokeStyle = '#ffe588';
      ctx.lineWidth = Math.max(1, 1.3 * s);
      ctx.beginPath();
      ctx.moveTo(0, -petalH * 0.55);
      ctx.quadraticCurveTo(petalW * 0.72, -petalH * 0.05, 0, petalH * 0.45);
      ctx.quadraticCurveTo(-petalW * 0.72, -petalH * 0.05, 0, -petalH * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 双层精修金莲护罩环（外实内虚逆向旋转）
    ctx.strokeStyle = '#ffe588';
    ctx.lineWidth = Math.max(1.4, 1.8 * s);
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = (0.72 + pulse * 0.24) * expiryFlicker;
    drawPixelEllipseRingU(ctx, x, cy, r - 3.5 * s, r - 3.5 * s, u, '#fff6cc', -t * 1.5, true);

    // 穹顶冠冕金莲星芒 + 4 枚绕罩流光星点
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawPixelSparkU(ctx, x, cy - r, 2, u, '#ffe588', '#ffffff');
    for (let i = 0; i < 4; i += 1) {
      const ang = t * 2.1 + (i * Math.PI) / 2;
      drawPixelSparkU(ctx, x + Math.cos(ang) * r, cy + Math.sin(ang) * r, 1, u, '#ffd257', '#ffffff');
    }
    ctx.restore();

    ctx.restore();
  }

  /** V0.8 本命法宝：前上方专属灵位环绕与 5 大上古神器手工绘形 */
  private drawNatalArtifact(px: number, py: number, s: number, powerSaver: boolean): void {
    const natal = this.engine.save.natalArtifact;
    const artifactId: NatalArtifactId =
      natal && isValidNatalArtifactId(natal.id) ? natal.id : 'bamboo_swords';
    const level = natal?.level ?? 0;
    const def = NATAL_ARTIFACTS[artifactId];
    const tier = getArtifactRealmTier(level);
    const tierIdx = tier.tierIndex;

    const ctx = this.ctx;
    const t = this.elapsed;
    const u = this.getArtPx();
    const uFine = getFineArtPixelSize(s);
    const burst = this.artifactBurstFlash;

    const ax = this.getNatalArtifactX(px, s);
    const ay = this.getNatalArtifactY(py, s);
    const isSeed = level <= 0;
    const baseScale = (isSeed ? 0.78 : 0.94 + Math.min(tierIdx, 6) * 0.042) * s;
    const totalScale = baseScale * (1 + burst * 0.45);
    const baseAlpha = isSeed ? 0.76 + 0.12 * Math.sin(t * 2.8) : 1;

    ctx.save();
    ctx.translate(ax, ay);

    if (!powerSaver) {
      // 底层叠光灵晕（随器灵品阶与爆发强度平滑扩展）
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.1);
      const backGlow = getSoftGlowStamp(def.color);
      const glowRadius = (isSeed ? 19 : 22 + tierIdx * 2.4 + pulse * 3) * totalScale;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (isSeed ? 0.24 : 0.28 + Math.min(tierIdx, 6) * 0.035 + pulse * 0.1) + burst * 0.45;
      ctx.drawImage(backGlow, -glowRadius, -glowRadius, glowRadius * 2, glowRadius * 2);

      // 爆发瞬间炽亮径向星光与白金灵核
      if (burst > 0.02) {
        const coreGlow = getSoftGlowStamp('#fff6d6');
        const coreR = (26 + (1 - burst) * 24) * s;
        ctx.globalAlpha = burst * 0.88;
        ctx.drawImage(coreGlow, -coreR, -coreR, coreR * 2, coreR * 2);
        const rayIn = 7 * totalScale;
        const rayOut = (22 + (1 - burst) * 18) * s;
        ctx.globalAlpha = burst * 0.92;
        for (let i = 0; i < 8; i += 1) {
          const ra = (i * Math.PI) / 4 + t * 1.4;
          drawPixelLineU(
            ctx,
            Math.cos(ra) * rayIn,
            Math.sin(ra) * rayIn,
            Math.cos(ra) * rayOut,
            Math.sin(ra) * rayOut,
            uFine,
            i % 2 === 0 ? 2 : 1,
            i % 2 === 0 ? '#ffe588' : def.color
          );
        }
      }
      ctx.restore();

      // 品阶灵环装饰：通灵(tier 1+) 现虚环，通天灵宝(tier 4+) 现双层道环
      if (tierIdx >= 1) {
        ctx.save();
        ctx.globalAlpha = 0.42 + Math.min(tierIdx, 6) * 0.06;
        drawPixelEllipseRingU(
          ctx,
          0,
          0,
          16.5 * totalScale,
          16.5 * totalScale,
          uFine,
          def.glow,
          t * 0.9,
          true
        );
        if (tierIdx >= 4) {
          ctx.globalAlpha = 0.56 + pulse * 0.2;
          drawPixelEllipseRingU(
            ctx,
            0,
            0,
            20.5 * totalScale,
            20.5 * totalScale,
            uFine,
            tier.color,
            -t * 1.2,
            true
          );
        }
        ctx.restore();
      }
    }

    // 法宝本体手工像素/几何绘形
    ctx.save();
    ctx.globalAlpha = baseAlpha;
    ctx.scale(totalScale, totalScale);
    this.drawArtifactShape(artifactId, t, tierIdx, burst, powerSaver);
    ctx.restore();

    // 品阶绕转星珠（法宝境 tier 2+：2~4 枚随品阶递增，鸿蒙/混沌境自带闪耀星芒）
    if (!powerSaver && tierIdx >= 2) {
      const orbCount = tierIdx >= 6 ? 4 : tierIdx >= 4 ? 3 : 2;
      const orbR = (17.5 + Math.min(tierIdx, 6) * 0.9) * totalScale;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < orbCount; i += 1) {
        const ang = t * 1.85 + (i * Math.PI * 2) / orbCount;
        const ox = Math.cos(ang) * orbR;
        const oy = Math.sin(ang) * orbR * 0.68;
        const col = i % 2 === 0 ? tier.color : '#ffe88a';
        if (tierIdx >= 6 || (tierIdx >= 4 && i === 0)) {
          drawPixelSparkU(ctx, ox, oy, 1, u, col, '#ffffff');
        } else {
          ctx.fillStyle = col;
          ctx.fillRect(snapU(ox, uFine), snapU(oy, uFine), uFine * 2, uFine * 2);
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /** 5 大本命法宝手工精绘轮廓与动态灵韵（坐标系以法宝中心为 (0,0)，标准半径约 12~14） */
  private drawArtifactShape(
    id: NatalArtifactId,
    t: number,
    tierIdx: number,
    burst: number,
    powerSaver: boolean
  ): void {
    const ctx = this.ctx;

    switch (id) {
      case 'bamboo_swords': {
        // 1. 青竹蜂云剑：三柄青金灵剑旋成莲花剑阵 + 翡翠轨迹 + 中心金蕊
        const spinSpeed = 2.2 + tierIdx * 0.14 + burst * 4.5;
        const orbitR = 7.4 + Math.min(tierIdx, 6) * 0.25;
        const baseRot = t * spinSpeed;

        if (!powerSaver) {
          ctx.save();
          for (let i = 0; i < 3; i += 1) {
            const ang = baseRot + (i * Math.PI * 2) / 3;
            ctx.strokeStyle = i === 0 ? '#5ef2c0' : '#2cc896';
            ctx.lineWidth = 1.6;
            ctx.globalAlpha = 0.52;
            ctx.beginPath();
            ctx.arc(0, 0, orbitR, ang - 0.85, ang - 0.08);
            ctx.stroke();
          }
          ctx.restore();
        }

        for (let i = 0; i < 3; i += 1) {
          const ang = baseRot + (i * Math.PI * 2) / 3;
          ctx.save();
          ctx.rotate(ang);
          ctx.translate(orbitR, 0);
          ctx.rotate(Math.PI * 0.5);
          // 暗墨描边 + 翡翠剑身 + 亮白剑脊 + 鎏金剑格
          ctx.fillStyle = '#0c1f1a';
          ctx.beginPath();
          ctx.moveTo(0, -7.2);
          ctx.lineTo(2.4, -1.5);
          ctx.lineTo(1.8, 3.2);
          ctx.lineTo(-1.8, 3.2);
          ctx.lineTo(-2.4, -1.5);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#5ef2c0';
          ctx.beginPath();
          ctx.moveTo(0, -6.2);
          ctx.lineTo(1.5, -1.2);
          ctx.lineTo(1.1, 2.4);
          ctx.lineTo(-1.1, 2.4);
          ctx.lineTo(-1.5, -1.2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#ebfff8';
          ctx.fillRect(-0.45, -5.2, 0.9, 6.2);

          ctx.fillStyle = '#ffd36b';
          ctx.fillRect(-2.6, 2.2, 5.2, 1.3);
          ctx.fillRect(-0.7, 3.5, 1.4, 2.2);
          ctx.restore();
        }

        // 中心青金莲心
        ctx.fillStyle = '#0e241d';
        ctx.beginPath();
        ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd36b';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-0.7, -0.7, 1.4, 1.4);
        break;
      }

      case 'chaos_bell': {
        // 2. 混沌东皇钟：鎏金古铜道钟轻摆 + 同心音波光环
        if (!powerSaver) {
          const waveCount = tierIdx >= 3 ? 3 : 2;
          ctx.save();
          for (let i = 0; i < waveCount; i += 1) {
            const phase = (t * (0.72 + burst * 1.4) + i / waveCount) % 1;
            const wr = 9.5 + phase * (13 + tierIdx * 0.9);
            ctx.globalAlpha = (1 - phase) * (0.58 + burst * 0.35);
            ctx.strokeStyle = i % 2 === 0 ? '#ffd36b' : '#ffeeb0';
            ctx.lineWidth = Math.max(0.8, (1 - phase) * 1.9);
            ctx.beginPath();
            ctx.ellipse(0, 2, wr, wr * 0.54, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        const swing = Math.sin(t * 2.1) * 0.08 + burst * Math.sin(t * 32) * 0.16;
        ctx.save();
        ctx.rotate(swing);

        // 钟钮蒲牢环
        ctx.strokeStyle = '#331e08';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, -10.2, 2.4, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffe588';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, -10.2, 2.4, Math.PI, Math.PI * 2);
        ctx.stroke();

        // 钟体古铜金廓
        ctx.fillStyle = '#c88626';
        ctx.strokeStyle = '#2c1907';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-5.2, -8.5);
        ctx.quadraticCurveTo(0, -10.8, 5.2, -8.5);
        ctx.lineTo(7.4, 2.2);
        ctx.quadraticCurveTo(9.4, 6.2, 9.8, 8.2);
        ctx.lineTo(4.2, 7.2);
        ctx.lineTo(0, 8.8);
        ctx.lineTo(-4.2, 7.2);
        ctx.lineTo(-9.8, 8.2);
        ctx.quadraticCurveTo(-9.4, 6.2, -7.4, 2.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 左侧鎏金高光面
        ctx.fillStyle = '#ffd978';
        ctx.beginPath();
        ctx.moveTo(-4.2, -7.8);
        ctx.lineTo(1.2, -8.4);
        ctx.lineTo(2.0, 6.6);
        ctx.lineTo(-7.2, 6.8);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fff5cc';
        ctx.fillRect(-3.8, -5.8, 1.5, 9.5);

        // 铭文古带 + 钟舌金珠
        ctx.fillStyle = '#75470d';
        ctx.fillRect(-6.4, -1.8, 12.8, 1.6);
        ctx.fillRect(-7.8, 3.2, 15.6, 1.4);
        ctx.fillStyle = '#ffe899';
        ctx.fillRect(-4.5, -1.5, 2, 1);
        ctx.fillRect(-1, -1.5, 2, 1);
        ctx.fillRect(2.5, -1.5, 2, 1);

        ctx.fillStyle = '#ffe588';
        ctx.beginPath();
        ctx.arc(0, 9.6, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }

      case 'creation_jade': {
        // 3. 造化青莲玉碟：缓旋半透青玉太极八卦盘 + 耀眼金核
        const discR = 11.4;
        const rot = t * (0.85 + tierIdx * 0.08 + burst * 2.4);

        ctx.save();
        ctx.rotate(rot);

        // 半透青玉外盘与暗青玉边
        ctx.fillStyle = 'rgba(98, 224, 240, 0.24)';
        ctx.strokeStyle = '#0c2630';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#7fe7ff';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(0, 0, discR - 0.6, 0, Math.PI * 2);
        ctx.stroke();

        // 八卦刻纹
        ctx.strokeStyle = tierIdx >= 4 ? '#ffe588' : '#c8f8ff';
        ctx.lineWidth = 1.15;
        for (let i = 0; i < 8; i += 1) {
          const a = (i * Math.PI) / 4;
          const cos = Math.cos(a);
          const sin = Math.sin(a);
          ctx.beginPath();
          ctx.moveTo(cos * 7.4, sin * 7.4);
          ctx.lineTo(cos * 10.2, sin * 10.2);
          ctx.stroke();
        }

        // 内圈太极阴阳纹
        const innerR = 6.4;
        ctx.fillStyle = 'rgba(218, 252, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(0, 0, innerR, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.arc(0, innerR * 0.5, innerR * 0.5, Math.PI * 0.5, -Math.PI * 0.5, true);
        ctx.arc(0, -innerR * 0.5, innerR * 0.5, Math.PI * 0.5, -Math.PI * 0.5, false);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(26, 114, 138, 0.78)';
        ctx.beginPath();
        ctx.arc(0, 0, innerR, Math.PI * 0.5, -Math.PI * 0.5);
        ctx.arc(0, -innerR * 0.5, innerR * 0.5, -Math.PI * 0.5, Math.PI * 0.5, true);
        ctx.arc(0, innerR * 0.5, innerR * 0.5, -Math.PI * 0.5, Math.PI * 0.5, false);
        ctx.closePath();
        ctx.fill();

        ctx.restore();

        // 中心造化金核
        const corePulse = 1 + Math.sin(t * 4.2) * 0.12 + burst * 0.28;
        ctx.fillStyle = '#ffd966';
        ctx.beginPath();
        ctx.arc(0, 0, 3.0 * corePulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 1.3 * corePulse, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'soul_banner': {
        // 4. 九幽噬魂幡：暗绯幽紫招魂幡随风猎猎飘动 + 绕幡鬼火幽芒
        const tilt = -0.09 + Math.sin(t * 2.2) * 0.05;
        const flutter1 = Math.sin(t * 5.2) * 2.2;
        const flutter2 = Math.cos(t * 6.0 + 0.8) * 2.6;

        ctx.save();
        ctx.rotate(tilt);

        // 玄铁幡杆与鎏金矛尖、横梁
        ctx.fillStyle = '#20102a';
        ctx.fillRect(-1.3, -12.5, 2.6, 25);
        ctx.fillStyle = '#d4a359';
        ctx.fillRect(-0.6, -11.8, 1.2, 23.6);
        ctx.beginPath();
        ctx.moveTo(0, -14.8);
        ctx.lineTo(2.4, -10.8);
        ctx.lineTo(-2.4, -10.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(-6.8, -9.2, 13.6, 1.8);

        // 猎猎飘动的暗绯幽紫幡面（双残尾）
        ctx.fillStyle = '#5c1438';
        ctx.strokeStyle = '#c988ff';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-5.5, -7.4);
        ctx.lineTo(5.5, -7.4);
        ctx.quadraticCurveTo(6.2 + flutter1 * 0.45, 0.5, 4.8 + flutter1, 8.8);
        ctx.lineTo(1.2 + flutter2 * 0.6, 4.8);
        ctx.lineTo(-0.2 + flutter1 * 0.7, 10.6);
        ctx.lineTo(-3.2 + flutter2 * 0.5, 5.2);
        ctx.lineTo(-5.4 + flutter2, 8.6);
        ctx.quadraticCurveTo(-6.0 + flutter1 * 0.3, 0.5, -5.5, -7.4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 幡心猩紫幽魂符纹
        ctx.fillStyle = '#ff5c8a';
        ctx.beginPath();
        ctx.moveTo(0, -5.2);
        ctx.lineTo(2.1, -1.6);
        ctx.lineTo(0, 2.0);
        ctx.lineTo(-2.1, -1.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f3d9ff';
        ctx.fillRect(-0.6, -2.2, 1.2, 3.6);
        ctx.restore();

        // 绕幡鬼火幽芒（!powerSaver）
        if (!powerSaver) {
          const wispCount = tierIdx >= 4 ? 4 : tierIdx >= 2 ? 3 : 2;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < wispCount; i += 1) {
            const ang = t * 2.85 + (i * Math.PI * 2) / wispCount;
            const wx = Math.cos(ang) * 12.2;
            const wy = Math.sin(ang) * 7.8 - 1.5;
            ctx.fillStyle = i % 2 === 0 ? '#c988ff' : '#ff6b9d';
            ctx.beginPath();
            ctx.arc(wx, wy, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(wx - 0.6, wy - 0.6, 1.2, 1.2);
          }
          ctx.restore();
        }
        break;
      }

      case 'demon_pot': {
        // 5. 太初炼妖壶：琥珀玄玉宝葫芦 + 壶口袅袅盘旋灵雾
        if (!powerSaver) {
          const mistCount = tierIdx >= 3 ? 6 : 4;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < mistCount; i += 1) {
            const phase = (t * 0.95 + i / mistCount) % 1;
            const mx = Math.sin(phase * Math.PI * 2.4 + i * 1.7) * (2.2 + phase * 5.2);
            const my = -10.8 - phase * 15.5;
            const mr = 1.6 + (1 - phase) * 1.9;
            ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.78;
            ctx.fillStyle = phase < 0.45 ? '#ffb366' : '#68f0cf';
            ctx.beginPath();
            ctx.arc(mx, my, mr, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        const tilt = Math.sin(t * 2.0) * 0.06;
        ctx.save();
        ctx.rotate(tilt);

        // 下腹宝壶圆体
        ctx.fillStyle = '#d96528';
        ctx.strokeStyle = '#291308';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 4.4, 7.6, 6.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 上腹葫芦小圆体
        ctx.beginPath();
        ctx.ellipse(0, -4.6, 4.8, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 琥珀金玉高光
        ctx.fillStyle = '#ffad5c';
        ctx.beginPath();
        ctx.ellipse(-2.1, 3.6, 3.8, 4.4, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-1.4, -5.0, 2.1, 2.6, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff0c2';
        ctx.fillRect(-3.6, 1.4, 1.3, 3.2);

        // 壶口鎏金敞口
        ctx.fillStyle = '#ffd36b';
        ctx.strokeStyle = '#291308';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(0, -9.4, 3.8, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 束腰翡翠灵丝带 + 下腹炼妖玉符
        ctx.fillStyle = '#5ef2c0';
        ctx.fillRect(-4.6, -1.6, 9.2, 2.0);
        ctx.fillStyle = '#ffe588';
        ctx.fillRect(-1.5, -2.0, 3.0, 2.8);

        ctx.fillStyle = '#7ef5d0';
        ctx.beginPath();
        ctx.moveTo(0, 1.8);
        ctx.lineTo(2.4, 4.6);
        ctx.lineTo(0, 7.4);
        ctx.lineTo(-2.4, 4.6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-0.6, 4.0, 1.2, 1.2);
        ctx.restore();
        break;
      }
    }
  }

  private drawActivePet(): void {
    const activeList =
      this.engine.save.activePets && this.engine.save.activePets.length > 0
        ? this.engine.save.activePets.filter((id) => (this.engine.save.pets[id] ?? 0) > 0)
        : this.engine.save.activePet && (this.engine.save.pets[this.engine.save.activePet] ?? 0) > 0
          ? [this.engine.save.activePet]
          : [];
    if (activeList.length === 0) return;

    const offsets: Array<[number, number]> = [
      [62, -78],
      [-46, -98],
      [14, -112],
      [-22, -124],
      [64, -120],
    ];
    const s = this.getStageScale();
    const p = this.getPlayerAnchor();
    const ctx = this.ctx;
    const u = this.getArtPx();

    activeList.forEach((petId, idx) => {
      const meta = PETS[petId];
      const [ox, oy] = offsets[idx % offsets.length];
      const x = this.px(p.x + ox * s + this.petLunge * 26 * s);
      const minPetY = Math.round(16 * s) + 8;
      const y = this.px(
        Math.max(minPetY, p.y + oy * s + Math.sin(this.elapsed * 3.8 + 0.7 + idx * 1.9) * 5 * s)
      );

      ctx.save();
      ctx.translate(x, y);

      const petImg = spriteBank.get(meta.spriteKey);
      if (petImg) {
        const isLarge =
          petId === 'dragon' ||
          petId === 'white_tiger' ||
          petId === 'qilin' ||
          petId === 'phoenix' ||
          petId === 'roc' ||
          petId === 'ice_phoenix' ||
          petId === 'chaos_beast';
        const petSize = Math.round((isLarge ? 62 : 54) * s);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        if (meta.flipHorizontal) {
          ctx.scale(-1, 1);
        }
        ctx.drawImage(
          petImg,
          this.px(-petSize / 2),
          this.px(-petSize / 2),
          petSize,
          petSize
        );
        ctx.restore();

        const sparkCount = isLarge ? 4 : 2;
        for (let i = 0; i < sparkCount; i += 1) {
          const ang = this.elapsed * 2.4 + idx + i * ((Math.PI * 2) / sparkCount);
          const sx = snapU(Math.cos(ang) * 28 * s, u);
          const sy = snapU(Math.sin(ang) * 18 * s, u);
          const col = i % 2 === 0 ? '#ffd778' : meta.color;
          if (isLarge && i % 2 === 0) {
            drawPixelSparkU(ctx, sx, sy, 1, u, col, '#ffffff');
          } else {
            ctx.fillStyle = col;
            ctx.fillRect(sx, sy, u, u);
          }
        }
        ctx.restore();
        return;
      }

      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  /** 妖兽阵亡残影消散（击退淡出 + 上升灵气逸散 / 妖王赤金碎裂） */
  private drawDeathGhosts(): void {
    const ctx = this.ctx;
    const st = this.getStageScale();
    const u = this.getArtPx();

    for (const g of this.deathGhosts) {
      const p = Math.max(0, Math.min(1, g.life / g.maxLife));
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      const alpha = Math.max(0, Math.pow(1 - p, 1.45));
      if (alpha <= 0.01) continue;

      const gx = g.x + easeOut * (g.isBoss ? 28 : 19) * st;
      const gy = g.y - easeOut * (g.isBoss ? 18 : 12) * st;
      const stretchX = 1 - easeOut * 0.28;
      const stretchY = 1 + easeOut * 0.24;
      const tilt = easeOut * (g.isBoss ? 0.16 : 0.22);

      ctx.save();
      ctx.translate(this.px(gx), this.px(gy - 20 * st));
      ctx.save();
      ctx.scale(g.scale, g.scale);
      ctx.translate(0, 32);
      ctx.rotate(tilt);
      ctx.scale(stretchX, stretchY);
      ctx.translate(0, -32);

      const monsterImg = spriteBank.getVariant(g.spriteId, g.paletteHue, g.paletteSat);
      const flash = spriteBank.getFlashSilhouette(g.spriteId);
      const baseSize = 84;
      const mx = Math.round(-baseSize / 2);
      const my = Math.round(32 - baseSize);

      if (monsterImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = alpha * (1 - p * 0.55);
        ctx.drawImage(monsterImg, mx, my, baseSize, baseSize);
        if (flash) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * (g.isBoss ? 0.95 : 0.78);
          ctx.drawImage(flash, mx, my, baseSize, baseSize);
        }
      } else {
        ctx.globalAlpha = alpha * 0.85;
        ctx.fillStyle = g.isBoss ? '#ffe28a' : '#fff5e0';
        ctx.strokeStyle = g.isBoss ? '#ffd26b' : '#ffffff';
        this.drawMonsterGeometry(ctx, g.shape, this.elapsed);
      }
      ctx.restore();

      // 阵亡灵气上升消散微粒（妖王为金红崩碎星芒，小怪为玉白残魂）
      ctx.globalCompositeOperation = 'lighter';
      const wispCount = g.isBoss ? 10 : 6;
      const wispCol = g.isBoss ? '#ffd778' : '#a8ffe4';
      for (let i = 0; i < wispCount; i += 1) {
        const seed = i * 2.17 + g.scale;
        const spreadX = Math.sin(seed * 3.1) * (20 + easeOut * (g.isBoss ? 36 : 22)) * st;
        const riseY = -8 * st - easeOut * (28 + (i % 4) * 14) * st;
        ctx.globalAlpha = alpha * 0.85;
        if (g.isBoss && i % 2 === 0) {
          drawPixelSparkU(ctx, spreadX, riseY, 1, u, wispCol, '#ffffff');
        } else {
          ctx.fillStyle = i % 2 === 0 ? wispCol : '#ffffff';
          ctx.fillRect(snapU(spreadX, u), snapU(riseY, u), u, u * 2);
        }
      }
      ctx.restore();
    }
  }

  private drawEnemy(enemy: EnemyState, isPrimary: boolean, powerSaver: boolean): void {
    const ctx = this.ctx;
    const st = this.getStageScale();
    const slot = Math.max(0, Math.min(3, enemy.slotIndex));
    const anchor = this.getEnemyAnchor(slot);
    const scale = (enemy.isBoss ? 1.28 : 0.88) * st;
    const recoil = Math.min(1.5, this.enemyRecoil[slot]);
    const lunge = Math.min(1.2, this.enemyLunge[slot]);
    const bob = Math.sin(this.elapsed * 3.1 + slot * 1.4) * 3.2 * st;
    // 弹性击退曲线：受击瞬间后撤 + 轻微回弹震颤
    const springKnock = powerSaver
      ? recoil * 12 * st
      : recoil * 15 * st + Math.sin(recoil * Math.PI * 2.4) * recoil * 2.2 * st;
    const x = anchor.x + springKnock - lunge * 18 * st;
    const y = anchor.y + bob;

    ctx.save();
    ctx.translate(this.px(x), this.px(y - 20 * st));

    // 主锁定目标脚下 1u 精细像素灵环
    const u = this.getArtPx();
    if (isPrimary) {
      drawPixelEllipseRingU(
        ctx,
        0,
        snapU(28 * scale, u),
        32 * scale,
        10 * scale,
        u,
        enemy.isBoss ? '#f06b60' : '#4eb89d',
        this.elapsed * 1.2,
        false
      );
    }

    ctx.save();
    ctx.scale(scale, scale);

    // 脚下像素阶梯阴影（保持稳落地面，不随受击挤压偏移）
    ctx.fillStyle = enemy.isBoss ? 'rgba(180, 56, 48, 0.35)' : 'rgba(8, 12, 16, 0.52)';
    ctx.fillRect(-24, 28, 48, 6);
    ctx.fillRect(-18, 26, 36, 10);

    const hasShield = Boolean(enemy.shield && enemy.shield.gt(0));
    const isShieldBroken = (enemy.shieldBrokenTimer ?? 0) > 0;
    const isFrenzy = Boolean(enemy.frenzyActive);
    const isMistActive = (enemy.mistActiveTimer ?? 0) > 0;
    const hasHeartDemon = Boolean(enemy.traits?.includes('heart_demon'));

    // V0.9 心魔镜像底层光环：暗紫幽影气场 + 逆向旋转紫绯双剑环阵（位于镜像身后）
    if (hasHeartDemon) {
      if (powerSaver) {
        drawPixelCircleU(ctx, 0, -6, 46, 1.5, 'rgba(186, 78, 224, 0.64)', true);
        drawPixelCircleU(ctx, 0, -6, 38, 1.5, 'rgba(255, 59, 107, 0.5)', false);
      } else {
        const hdPulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3.8 + slot);
        const hdGlow = getSoftGlowStamp('#8b22a6');
        const hdCrimson = getSoftGlowStamp('#dc2658');
        const hdSz = 104 + hdPulse * 14;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.24 + hdPulse * 0.16;
        ctx.drawImage(hdGlow, -hdSz * 0.5, -8 - hdSz * 0.5, hdSz, hdSz);
        ctx.globalAlpha = 0.14 + hdPulse * 0.12;
        ctx.drawImage(hdCrimson, -hdSz * 0.36, -8 - hdSz * 0.36, hdSz * 0.72, hdSz * 0.72);
        ctx.restore();

        // 逆向旋转紫红双魂环
        ctx.save();
        ctx.globalAlpha = 0.62 + hdPulse * 0.26;
        drawPixelEllipseRingU(
          ctx,
          0,
          -8,
          47 + hdPulse * 2,
          47 + hdPulse * 2,
          1.5,
          '#ff3b6b',
          -this.elapsed * 1.15,
          true
        );
        ctx.globalAlpha = 0.48 + hdPulse * 0.22;
        drawPixelEllipseRingU(ctx, 0, -8, 39, 39, 1.5, '#b855ff', this.elapsed * 1.55, false);

        // 4 柄逆旋暗紫猩红魔剑环伺背后
        const swordOrbitR = 43 + hdPulse * 1.8;
        for (let i = 0; i < 4; i += 1) {
          const ang = -this.elapsed * 1.35 + (i * Math.PI) / 2;
          const sx = Math.cos(ang) * swordOrbitR;
          const sy = -8 + Math.sin(ang) * swordOrbitR * 0.88;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(ang + Math.PI * 0.5);
          ctx.globalAlpha = 0.86;
          // 暗墨魔刃轮廓
          ctx.fillStyle = '#14051f';
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(2.8, -2);
          ctx.lineTo(2.0, 5);
          ctx.lineTo(-2.0, 5);
          ctx.lineTo(-2.8, -2);
          ctx.closePath();
          ctx.fill();
          // 紫绯剑锋 + 亮紫血脊
          ctx.fillStyle = i % 2 === 0 ? '#d946ef' : '#ff3b6b';
          ctx.beginPath();
          ctx.moveTo(0, -8.5);
          ctx.lineTo(1.8, -1.8);
          ctx.lineTo(1.2, 4.2);
          ctx.lineTo(-1.2, 4.2);
          ctx.lineTo(-1.8, -1.8);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffd6f5';
          ctx.fillRect(-0.5, -7.2, 1.0, 9.8);
          ctx.fillStyle = '#ff3b6b';
          ctx.fillRect(-3.0, 4.0, 6.0, 1.4);
          ctx.restore();
        }
        ctx.restore();
      }
    }

    // V0.7 破盾易伤（4s +80% 爆发窗口）：脚下脉动金环
    if (isShieldBroken) {
      if (powerSaver) {
        drawPixelEllipseRingU(ctx, 0, 28, 34, 10, 1.5, '#ffe072', 0, true);
      } else {
        const vulnPulse = 0.5 + 0.5 * Math.sin(this.elapsed * 10 + slot);
        const vulnGlow = getSoftGlowStamp('#ffd766');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.26 + vulnPulse * 0.24;
        ctx.drawImage(vulnGlow, -42, 15, 84, 26);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 0.72 + vulnPulse * 0.26;
        drawPixelEllipseRingU(ctx, 0, 28, 35 + vulnPulse * 3, 10.5 + vulnPulse, 1.5, '#ffe88a', this.elapsed * 2.8, true);
        drawPixelEllipseRingU(ctx, 0, 28, 25, 7.5, 1.5, '#ffaa33', -this.elapsed * 2.2, false);
        ctx.restore();
      }
    }

    // V0.7 血怒狂暴（<40% HP）：脚下朱砂猩红脉动气场环
    if (isFrenzy) {
      if (powerSaver) {
        drawPixelEllipseRingU(ctx, 0, 28, 36, 11, 1.5, '#ff4d5e', 0, false);
      } else {
        const frPulse = 0.5 + 0.5 * Math.sin(this.elapsed * 8.5 + slot);
        const frGlow = getSoftGlowStamp('#ff453a');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 + frPulse * 0.26;
        ctx.drawImage(frGlow, -46, 14, 92, 28);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 0.74 + frPulse * 0.24;
        drawPixelEllipseRingU(ctx, 0, 28, 36 + frPulse * 4, 11 + frPulse * 1.5, 1.5, '#ff3b4f', this.elapsed * 2.4, false);
        drawPixelEllipseRingU(ctx, 0, 28, 27, 8.2, 1.5, '#ff9466', -this.elapsed * 3.1, true);
        ctx.restore();
      }
    }

    if (enemy.monsterRarity === 'sovereign') {
      drawPixelCircleU(ctx, 0, -4, 44, 1.5, '#ff6b9d', true);
      drawPixelCircleU(ctx, 0, -4, 38, 1.5, '#ffe875', false);
    } else if (enemy.monsterRarity === 'ancient') {
      drawPixelCircleU(ctx, 0, -4, 42, 1.5, '#c084fc', true);
    } else if (enemy.isBoss) {
      drawPixelCircleU(ctx, 0, -4, 40, 1.5, 'rgba(240, 107, 96, 0.72)', true);
    } else if (enemy.isMutant) {
      drawPixelCircleU(ctx, 0, -4, 34, 1.5, '#68fff0', true);
    }

    // 受击挤压拉伸 + 后仰回弹（以脚底 (0, 32) 为支点）
    const enemyBreath = powerSaver ? 0 : Math.sin(this.elapsed * 2.8 + slot * 1.4) * 0.02;
    const bodyScaleX = powerSaver ? 1 : 1 - recoil * 0.16 + lunge * 0.12 - enemyBreath * 0.4;
    const bodyScaleY = powerSaver ? 1 : 1 + recoil * 0.14 - lunge * 0.07 + enemyBreath;
    const bodyTilt = powerSaver ? 0 : recoil * 0.1 - lunge * 0.085;
    const mistBodyAlpha = isMistActive
      ? powerSaver
        ? 0.54
        : 0.52 + Math.sin(this.elapsed * 14) * 0.14
      : 1;

    ctx.save();
    ctx.translate(0, 32);
    if (Math.abs(bodyTilt) > 0.002) ctx.rotate(bodyTilt);
    if (bodyScaleX !== 1 || bodyScaleY !== 1) ctx.scale(bodyScaleX, bodyScaleY);
    ctx.translate(0, -32);

    const activePlayerSkin = hasHeartDemon ? getPlayerSkin(this.engine.save.activeSkin) : null;
    const activePlayerSprite = activePlayerSkin
      ? spriteBank.getSprite(activePlayerSkin.spriteKey)
      : null;
    const heartDemonMirrorImg = hasHeartDemon
      ? (activePlayerSprite ?? spriteBank.getSprite('player'))
      : null;
    const heartDemonMirrorKey = activePlayerSprite && activePlayerSkin ? activePlayerSkin.spriteKey : 'player';

    const monsterImg = heartDemonMirrorImg
      ? null
      : spriteBank.getVariant(
          enemy.spriteId,
          enemy.paletteHue ?? 0,
          enemy.paletteSat ?? 1
        );

    if (heartDemonMirrorImg) {
      // V0.9 心魔镜像：水平翻转玩家当前道尊法相 + 暗紫幽影腐蚀 + 幽影残像 + 猩红双瞳
      const baseSize = 88;
      const mx = Math.round(-baseSize / 2);
      const my = Math.round(32 - baseSize);
      const corruptedImg = this.getHeartDemonCorruptedSprite(heartDemonMirrorKey, heartDemonMirrorImg);

      ctx.save();
      ctx.scale(-1, 1);
      ctx.imageSmoothingEnabled = false;

      // 暗紫幽影错位残像（!powerSaver）
      if (!powerSaver) {
        const ghostShift = Math.sin(this.elapsed * 5.2 + slot) * 3.2;
        ctx.globalAlpha = 0.28 * mistBodyAlpha;
        ctx.drawImage(corruptedImg, mx + ghostShift, my - 1, baseSize, baseSize);
        ctx.globalAlpha = 0.18 * mistBodyAlpha;
        ctx.drawImage(corruptedImg, mx - ghostShift * 0.8, my + 1, baseSize, baseSize);
      }

      // 主暗紫腐蚀镜像
      ctx.globalAlpha = mistBodyAlpha;
      ctx.drawImage(corruptedImg, mx, my, baseSize, baseSize);

      // 受击纯白高光反馈
      const flashVal = this.enemyFlash[slot];
      if (flashVal > 0.28) {
        const flash = spriteBank.getFlashSilhouette(heartDemonMirrorKey);
        if (flash) {
          ctx.globalAlpha =
            (flashVal > 0.35 ? Math.min(0.92, flashVal * 1.1) : flashVal * 0.7) * mistBodyAlpha;
          ctx.drawImage(flash, mx, my, baseSize, baseSize);
          if (!powerSaver && flashVal > 0.65) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = (flashVal - 0.65) * 1.15;
            ctx.drawImage(flash, mx, my, baseSize, baseSize);
          }
        }
      }

      // 两枚燃烧猩红像素魔瞳（坐标位于翻转后的法相面庞眼部）
      const eyeY = -38.5;
      const eyeLeftX = 0.5;
      const eyeRightX = 4.5;
      if (!powerSaver) {
        const eyeGlow = getSoftGlowStamp('#ff1e44');
        const eyePulse = 0.78 + 0.22 * Math.sin(this.elapsed * 8.5 + slot);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.72 * eyePulse * mistBodyAlpha;
        ctx.drawImage(eyeGlow, eyeLeftX - 5, eyeY - 5, 11, 11);
        ctx.drawImage(eyeGlow, eyeRightX - 5, eyeY - 5, 11, 11);
        ctx.restore();
      }
      ctx.globalAlpha = mistBodyAlpha;
      ctx.fillStyle = '#ff1f44';
      ctx.fillRect(eyeLeftX - 1, eyeY - 0.8, 2.2, 1.8);
      ctx.fillRect(eyeRightX - 1, eyeY - 0.8, 2.2, 1.8);
      ctx.fillStyle = '#ffe0e8';
      ctx.fillRect(eyeLeftX - 0.3, eyeY - 0.4, 1.0, 1.0);
      ctx.fillRect(eyeRightX - 0.3, eyeY - 0.4, 1.0, 1.0);
      if (!powerSaver) {
        // 眼尾逸散绯红魔焰尾芒（向后飘曳）
        const wispLen = 2.5 + Math.sin(this.elapsed * 11 + slot) * 1.2;
        ctx.globalAlpha = 0.68 * mistBodyAlpha;
        ctx.fillStyle = '#ff3b6b';
        ctx.fillRect(eyeLeftX - 1 - wispLen, eyeY - 0.4, wispLen, 1.0);
      }

      ctx.restore();
    } else if (monsterImg) {
      const baseSize = 84;
      const mx = Math.round(-baseSize / 2);
      const my = Math.round(32 - baseSize);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (mistBodyAlpha < 1) ctx.globalAlpha = mistBodyAlpha;
      ctx.drawImage(monsterImg, mx, my, baseSize, baseSize);
      const flashVal = this.enemyFlash[slot];
      if (flashVal > 0.28) {
        const flash = spriteBank.getFlashSilhouette(enemy.spriteId);
        if (flash) {
          ctx.globalAlpha = (flashVal > 0.35 ? Math.min(0.92, flashVal * 1.1) : flashVal * 0.7) * mistBodyAlpha;
          ctx.drawImage(flash, mx, my, baseSize, baseSize);
          if (!powerSaver && flashVal > 0.65) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = (flashVal - 0.65) * 1.15;
            ctx.drawImage(flash, mx, my, baseSize, baseSize);
          }
        }
      }
      ctx.restore();
    } else {
      ctx.save();
      if (mistBodyAlpha < 1) ctx.globalAlpha = mistBodyAlpha;
      const bodyFill = this.enemyFlash[slot] > 0.35 ? '#ffffff' : enemy.color;
      ctx.fillStyle = bodyFill;
      ctx.strokeStyle = bodyFill;
      this.drawMonsterGeometry(ctx, enemy.shape, this.elapsed + slot * 1.1);
      ctx.restore();
    }

    if (enemy.debuffVulnTimer > 0) {
      drawPixelCircleU(ctx, 0, -4, 34, 1.5, '#8fd0ff', true);
    }
    if (enemy.freezeTimer > 0) {
      drawPixelIceCage(ctx, 1.5);
    }
    ctx.restore();

    // V0.7 妖雾遁形前景缭绕青雾弧带（清晰传达「妖雾隐匿中」）
    if (isMistActive) {
      if (powerSaver) {
        ctx.save();
        ctx.globalAlpha = 0.68;
        drawPixelEllipseRingU(ctx, 0, -2, 34, 12, 1.5, '#7ef2d4', this.elapsed * 1.2, true);
        ctx.restore();
      } else {
        const mistGlow = getSoftGlowStamp('#64e8cc');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.2 + 0.08 * Math.sin(this.elapsed * 7 + slot);
        ctx.drawImage(mistGlow, -46, -48, 92, 88);
        ctx.restore();

        ctx.save();
        for (let i = 0; i < 3; i += 1) {
          const driftX = Math.sin(this.elapsed * (3.1 + i * 0.7) + i * 2.1 + slot) * 5;
          const bandY = -22 + i * 18;
          ctx.globalAlpha = 0.56 + 0.2 * Math.sin(this.elapsed * 6 + i * 1.7);
          drawPixelEllipseRingU(
            ctx,
            driftX,
            bandY,
            32 - i * 2,
            9 + (i % 2) * 2,
            1.5,
            i === 1 ? '#c8fff2' : '#7ef2d4',
            (i % 2 === 0 ? 1 : -1) * this.elapsed * (1.8 + i * 0.4),
            true
          );
        }
        ctx.restore();
      }
    }

    // V0.7 玄罡护盾：青金八角/椭圆灵盾护罩
    if (hasShield) {
      if (powerSaver) {
        ctx.save();
        ctx.strokeStyle = '#7cf7ff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, -4, 37, 40, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffe082';
        ctx.beginPath();
        ctx.ellipse(0, -4, 35, 38, 0, -Math.PI * 0.72, -Math.PI * 0.18);
        ctx.stroke();
        ctx.restore();
      } else {
        const shPulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.5 + slot);
        const shGlow = getSoftGlowStamp('#5ee7ff');
        const shSz = 94 + shPulse * 8;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.2 + shPulse * 0.1;
        ctx.drawImage(shGlow, -shSz * 0.5, -4 - shSz * 0.5, shSz, shSz);
        ctx.restore();

        // 半透明青辉八角灵盾面 + 锋利八角像素边 + 金色角芒
        const octRx = 35;
        const octRy = 39;
        const octRot = Math.PI / 8;
        ctx.save();
        ctx.fillStyle = 'rgba(92, 232, 255, 0.09)';
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const a = octRot + (i * Math.PI) / 4;
          const vx = Math.cos(a) * octRx;
          const vy = -4 + Math.sin(a) * octRy;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();

        ctx.globalAlpha = 0.76 + shPulse * 0.18;
        for (let i = 0; i < 8; i += 1) {
          const a0 = octRot + (i * Math.PI) / 4;
          const a1 = octRot + (((i + 1) % 8) * Math.PI) / 4;
          const x0 = Math.cos(a0) * octRx;
          const y0 = -4 + Math.sin(a0) * octRy;
          const x1 = Math.cos(a1) * octRx;
          const y1 = -4 + Math.sin(a1) * octRy;
          drawPixelLineU(ctx, x0, y0, x1, y1, 1.5, 1, '#7cf7ff');
          if (i % 2 === 0) {
            ctx.fillStyle = '#ffe88a';
            ctx.fillRect(snapU(x0, 1.5) - 1, snapU(y0, 1.5) - 1, 3, 3);
          }
        }
        // 外圈旋转青金虚线灵弧
        ctx.globalAlpha = 0.78;
        drawPixelEllipseRingU(ctx, 0, -4, 41, 44, 1.5, '#ffe48a', this.elapsed * 1.45, true);
        ctx.globalAlpha = 0.62;
        drawPixelEllipseRingU(ctx, 0, -4, 33, 36, 1.5, '#5cf2ff', -this.elapsed * 1.85, true);
        ctx.restore();
      }
    }

    // V0.7 血怒狂暴上升红焰火星（!powerSaver）
    if (isFrenzy && !powerSaver) {
      const emberCount = this.isMobile ? 4 : 6;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < emberCount; i += 1) {
        const phase = (this.elapsed * 1.15 + i / emberCount + slot * 0.27) % 1;
        const alpha = Math.sin(phase * Math.PI) * 0.92;
        if (alpha <= 0.05) continue;
        const ex = snapU(Math.sin(this.elapsed * 4.2 + i * 2.1 + slot) * 24 + (i - (emberCount - 1) * 0.5) * 6, 1.5);
        const ey = snapU(24 - phase * 70, 1.5);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = i % 3 === 0 ? '#ffd275' : i % 2 === 0 ? '#ff7043' : '#ff3b4f';
        ctx.fillRect(ex, ey, 2, 3);
      }
      ctx.restore();
    }

    // V0.7 破盾易伤闪烁金裂星芒（!powerSaver）
    if (isShieldBroken && !powerSaver) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i += 1) {
        const tw = 0.5 + 0.5 * Math.sin(this.elapsed * 11 + i * 1.6 + slot);
        const ang = i * (Math.PI * 0.5) + 0.55 + Math.sin(this.elapsed * 2 + i) * 0.15;
        const sx = Math.cos(ang) * (24 + tw * 5);
        const sy = -2 + Math.sin(ang) * (22 + tw * 4);
        ctx.globalAlpha = 0.45 + tw * 0.55;
        drawPixelSparkU(ctx, sx, sy, 1, 1.5, '#ffe88a', '#ffffff');
      }
      ctx.restore();
    }
    ctx.restore();

    // 极简纤细 3px 像素血条 + 叠加 2.5px 玄罡护盾条 + 灼烧/感电微标 + 稀有度精巧徽标
    const barW = Math.round((enemy.isBoss ? 58 : 40) * Math.min(1.28, st));
    const barY = Math.round((enemy.isBoss ? -64 : -46) * st);
    const ratio = Math.max(0, Math.min(1, decRatio(enemy.hp, enemy.maxHp, 1)));
    const bx = this.px(-barW / 2);
    const by = this.px(barY);
    ctx.fillStyle = 'rgba(6, 10, 14, 0.9)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, 5);
    ctx.fillStyle = '#182228';
    ctx.fillRect(bx, by, barW, 3);
    const fillW = Math.max(ratio > 0 ? 2 : 0, Math.round(barW * ratio));
    const rMeta = MONSTER_RARITIES[enemy.monsterRarity];
    const barColor = enemy.isMutant
      ? '#4de8d8'
      : enemy.monsterRarity === 'sovereign'
        ? '#f5b841'
        : enemy.isBoss
          ? '#eb6054'
          : '#d66858';
    ctx.fillStyle = barColor;
    ctx.fillRect(bx, by, fillW, 3);
    ctx.fillStyle = 'rgba(255, 245, 230, 0.38)';
    ctx.fillRect(bx, by, fillW, 1);

    // V0.7 玄罡护盾 2.5px 亮青护盾条（紧贴血条正上方叠放）
    if (hasShield && enemy.shield) {
      const shieldCap = enemy.maxShield && enemy.maxShield.gt(0) ? enemy.maxShield : enemy.maxHp;
      const sRatio = Math.max(0, Math.min(1, decRatio(enemy.shield, shieldCap, 1)));
      const sBarH = 2.5;
      const sby = by - 3.5;
      ctx.fillStyle = 'rgba(5, 11, 16, 0.92)';
      ctx.fillRect(bx - 1, sby - 1, barW + 2, sBarH + 1.5);
      ctx.fillStyle = '#112834';
      ctx.fillRect(bx, sby, barW, sBarH);
      const sFillW = Math.max(2, Math.round(barW * sRatio));
      ctx.fillStyle = '#5ef2ff';
      ctx.fillRect(bx, sby, sFillW, sBarH);
      ctx.fillStyle = 'rgba(232, 255, 255, 0.8)';
      ctx.fillRect(bx, sby, sFillW, 1);
    }

    // V0.7 灼烧（橙）与感电（紫）状态微标（紧贴血条右侧）
    const hasBurn = (enemy.burnTimer ?? 0) > 0;
    const hasShock = (enemy.shockTimer ?? 0) > 0;
    if (hasBurn || hasShock) {
      let spx = bx + barW + 3;
      const spy = by - 0.5;
      if (hasBurn) {
        ctx.fillStyle = 'rgba(6, 10, 14, 0.92)';
        ctx.fillRect(spx - 1, spy - 1, 6, 6);
        ctx.fillStyle = '#ff7838';
        ctx.fillRect(spx, spy, 4, 4);
        ctx.fillStyle =
          !powerSaver && Math.sin(this.elapsed * 12 + slot) > 0 ? '#fff2b0' : '#ffd275';
        ctx.fillRect(spx + 1, spy + 1, 2, 2);
        spx += 6;
      }
      if (hasShock) {
        ctx.fillStyle = 'rgba(6, 10, 14, 0.92)';
        ctx.fillRect(spx - 1, spy - 1, 6, 6);
        ctx.fillStyle = '#b57cff';
        ctx.fillRect(spx, spy, 4, 4);
        ctx.fillStyle =
          !powerSaver && Math.cos(this.elapsed * 15 + slot) > 0 ? '#ffffff' : '#e9d5ff';
        ctx.fillRect(spx + 1, spy + 1, 2, 2);
      }
    }

    // 精巧稀有度菱形像素徽标（仅妖王/至尊/古神/异变/精英显示，有护盾条时自动上移避让）
    if (
      enemy.isBoss ||
      enemy.isMutant ||
      enemy.monsterRarity === 'elite' ||
      enemy.monsterRarity === 'ancient' ||
      enemy.monsterRarity === 'sovereign'
    ) {
      const pipCol = enemy.isMutant ? '#68fff0' : rMeta.color;
      const pipR = enemy.isBoss ? 3.5 : 2.5;
      const pipY = (hasShield ? by - 4 : by) - (enemy.isBoss ? 6 : 5);
      ctx.save();
      ctx.fillStyle = 'rgba(6, 10, 14, 0.92)';
      ctx.beginPath();
      ctx.moveTo(0, pipY - pipR - 1);
      ctx.lineTo(pipR + 1, pipY);
      ctx.lineTo(0, pipY + pipR + 1);
      ctx.lineTo(-(pipR + 1), pipY);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pipCol;
      ctx.beginPath();
      ctx.moveTo(0, pipY - pipR);
      ctx.lineTo(pipR, pipY);
      ctx.lineTo(0, pipY + pipR);
      ctx.lineTo(-pipR, pipY);
      ctx.closePath();
      ctx.fill();
      if (enemy.monsterRarity === 'sovereign' || enemy.isBoss) {
        ctx.fillStyle = '#fff9e6';
        ctx.fillRect(-1, pipY - 1, 2, 2);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /** 12 种独立手绘水墨妖兽轮廓与动态细节 */
  private drawMonsterGeometry(
    ctx: CanvasRenderingContext2D,
    shape: EnemyState['shape'],
    t: number
  ): void {
    const flap = Math.sin(t * 7.5);
    const sway = Math.sin(t * 4.2);

    switch (shape) {
      case 'fox': {
        // 三条摇曳灵尾
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        for (const offset of [-0.5, 0, 0.5]) {
          ctx.beginPath();
          ctx.moveTo(10, 10);
          ctx.quadraticCurveTo(26, 2 + offset * 16 + sway * 4, 30, -14 + offset * 14 + sway * 5);
          ctx.stroke();
        }
        // 修长狐躯与尖耳
        ctx.beginPath();
        ctx.ellipse(-2, 6, 17, 13, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-14, -2);
        ctx.lineTo(-19, -24);
        ctx.lineTo(-5, -10);
        ctx.moveTo(4, -6);
        ctx.lineTo(10, -24);
        ctx.lineTo(13, -4);
        ctx.fill();
        break;
      }
      case 'wisp': {
        // 幽灵火焰下摆 + 环绕鬼火
        ctx.beginPath();
        ctx.moveTo(0, -28);
        ctx.bezierCurveTo(20, -14, 18, 10, 12, 22);
        ctx.lineTo(4, 14 + sway * 3);
        ctx.lineTo(-4, 24 - sway * 3);
        ctx.lineTo(-14, 15);
        ctx.bezierCurveTo(-20, 4, -18, -14, 0, -28);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(Math.cos(t * 3) * 24, Math.sin(t * 3) * 14 - 4, 3.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'ape': {
        // 宽肩巨臂妖猿 + 石棒
        ctx.beginPath();
        ctx.ellipse(0, 4, 20, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-2, -13, 10, 0, Math.PI * 2);
        ctx.fill();
        // 挥动长臂与石棒
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16, -2);
        ctx.lineTo(-26, 14 + sway * 4);
        ctx.moveTo(16, -2);
        ctx.lineTo(26, -12 - sway * 5);
        ctx.stroke();
        ctx.strokeStyle = '#d9c6a3';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(26, -12 - sway * 5);
        ctx.lineTo(20, -34 - sway * 4);
        ctx.stroke();
        break;
      }
      case 'spider': {
        // 6 条节肢长足
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          for (let i = 0; i < 3; i += 1) {
            const ang = (i - 1) * 0.45;
            const kick = Math.sin(t * 6 + i * 1.4 + side) * 3;
            ctx.beginPath();
            ctx.moveTo(side * 10, 2 + i * 3);
            ctx.lineTo(side * 24, -8 + i * 9 + kick);
            ctx.lineTo(side * 30, 8 + i * 8 + ang * 6);
            ctx.stroke();
          }
        }
        // 蜘蛛圆腹与头胸
        ctx.beginPath();
        ctx.ellipse(2, -6, 16, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-4, 6, 9, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'serpent': {
        // S 形游动寒蛟身躯 + 背鳍
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16, -10);
        ctx.bezierCurveTo(-2, -24 + sway * 4, 10, 8 - sway * 4, 24, -6 + sway * 3);
        ctx.quadraticCurveTo(32, 12, 18, 22);
        ctx.stroke();
        // 蛟首与长须
        ctx.beginPath();
        ctx.ellipse(-14, -8, 11, 8, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-23, -6);
        ctx.quadraticCurveTo(-32, -12 + sway * 3, -34, -2);
        ctx.stroke();
        break;
      }
      case 'golem': {
        // 棱角石傀躯干 + 双浮空肩岩
        ctx.beginPath();
        ctx.moveTo(-16, 22);
        ctx.lineTo(-20, -10);
        ctx.lineTo(-8, -24);
        ctx.lineTo(10, -24);
        ctx.lineTo(20, -8);
        ctx.lineTo(15, 22);
        ctx.closePath();
        ctx.fill();
        // 浮空护肩石
        ctx.fillRect(-30, -14 + sway * 3, 8, 14);
        ctx.fillRect(22, -14 - sway * 3, 8, 14);
        break;
      }
      case 'bat': {
        // 扇动锯齿蝠翼
        const wingY = -14 + flap * 10;
        ctx.beginPath();
        ctx.moveTo(-6, -2);
        ctx.quadraticCurveTo(-22, wingY - 10, -34, wingY + 4);
        ctx.lineTo(-24, 6);
        ctx.lineTo(-16, 12);
        ctx.lineTo(-8, 6);
        ctx.lineTo(8, 6);
        ctx.lineTo(16, 12);
        ctx.lineTo(24, 6);
        ctx.lineTo(34, wingY + 4);
        ctx.quadraticCurveTo(22, wingY - 10, 6, -2);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -4, 10, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'bird': {
        // 展翅火鸦 / 赤凰 + 长尾翎
        const wingY = -18 + flap * 11;
        ctx.beginPath();
        ctx.moveTo(-24, -4);
        ctx.lineTo(-10, -10);
        ctx.lineTo(-4, wingY);
        ctx.lineTo(14, -8);
        ctx.lineTo(32, -14 + sway * 5);
        ctx.lineTo(22, 6);
        ctx.lineTo(30, 14 - sway * 4);
        ctx.lineTo(4, 10);
        ctx.lineTo(-12, 8);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'scorpion': {
        // 毒蝎甲壳 + 前双螯 + 高翘毒尾
        ctx.beginPath();
        ctx.ellipse(-2, 8, 18, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        // 双钳
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-16, 4);
        ctx.lineTo(-28, -4 + sway * 2);
        ctx.lineTo(-24, -12);
        ctx.moveTo(-16, 10);
        ctx.lineTo(-29, 14);
        ctx.stroke();
        // 高翘弯尾钩
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(14, 6);
        ctx.bezierCurveTo(28, 0, 28, -24, 8, -26 + sway * 3);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(8, -26 + sway * 3);
        ctx.lineTo(1, -20 + sway * 3);
        ctx.lineTo(7, -18 + sway * 3);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'swordspirit': {
        // 悬浮巨剑本体 + 左右护体飞刃
        ctx.beginPath();
        ctx.moveTo(0, -34);
        ctx.lineTo(7, -8);
        ctx.lineTo(5, 16);
        ctx.lineTo(14, 16);
        ctx.lineTo(14, 21);
        ctx.lineTo(3, 21);
        ctx.lineTo(3, 30);
        ctx.lineTo(-3, 30);
        ctx.lineTo(-3, 21);
        ctx.lineTo(-14, 21);
        ctx.lineTo(-14, 16);
        ctx.lineTo(-5, 16);
        ctx.lineTo(-7, -8);
        ctx.closePath();
        ctx.fill();
        // 环绕副刃
        ctx.fillRect(-24, -12 + sway * 5, 4, 18);
        ctx.fillRect(20, -12 - sway * 5, 4, 18);
        break;
      }
      case 'demon': {
        // 魔尊披风 + 双角 + 背后魔环
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -4, 25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, -28);
        ctx.lineTo(22, -2);
        ctx.lineTo(18, 24);
        ctx.lineTo(0, 18);
        ctx.lineTo(-18, 24);
        ctx.lineTo(-22, -2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ff8e7a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-10, -20);
        ctx.lineTo(-20, -36);
        ctx.moveTo(10, -20);
        ctx.lineTo(20, -36);
        ctx.stroke();
        break;
      }
      case 'dragon': {
        // 威严应龙：盘曲龙身 + 龙首 + 分叉金角 + 龙翼
        ctx.beginPath();
        ctx.moveTo(-26, 14);
        ctx.quadraticCurveTo(-18, -24, 6, -24);
        ctx.quadraticCurveTo(28, -20, 22, 4);
        ctx.quadraticCurveTo(10, 24, -26, 14);
        ctx.fill();
        // 龙翼
        ctx.beginPath();
        ctx.moveTo(6, -12);
        ctx.lineTo(32, -28 + flap * 6);
        ctx.lineTo(24, -2);
        ctx.closePath();
        ctx.fill();
        // 分叉金角
        ctx.strokeStyle = '#ffd26b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-4, -22);
        ctx.lineTo(-12, -36);
        ctx.moveTo(6, -22);
        ctx.lineTo(14, -36);
        ctx.stroke();
        break;
      }
    }
  }

  /** 绘制 9 套皮肤各自独立的细腻像素普攻/连击命中特效（会心叠光已于外层统一合批绘制） */
  private drawBasicImpact(imp: BasicImpact, st: number, uFine: number): void {
    if (imp.life < 0) return;
    const ctx = this.ctx;
    const p = imp.life / imp.maxLife;
    const alpha = Math.max(0, 1 - Math.pow(p, 1.35));
    const sz = imp.size * st * (0.78 + p * 0.34);

    ctx.globalAlpha = alpha;
    switch (imp.style) {
      case 'jindan_seal':
        drawPixelOctagonSeal(ctx, imp.x, imp.y, sz * 0.78, p * 2.2, uFine, imp.color, imp.glow);
        break;
      case 'demon_cleave':
        drawHeavyCleaveSlash(ctx, imp.x, imp.y, sz, uFine, imp.color, imp.glow);
        break;
      case 'ice_volley':
        drawCrystalShatterImpact(ctx, imp.x, imp.y, sz, uFine, imp.color, imp.glow);
        break;
      case 'flame_halberd':
        drawFlameHalberdWave(ctx, imp.x, imp.y, sz, imp.angle, uFine, imp.color, imp.glow);
        break;
      case 'jade_claw':
        drawTripleClawSlash(ctx, imp.x, imp.y, sz, imp.angle, uFine, imp.color, imp.glow);
        break;
      case 'astral_spear':
        drawAstralStarburst(ctx, imp.x, imp.y, sz, p * 3.1, uFine, imp.color, imp.glow);
        break;
      case 'blood_scythe':
        drawBloodScytheRend(ctx, imp.x, imp.y, sz, uFine, imp.color, imp.glow);
        break;
      case 'taiji_ring':
        drawTaijiVoidImpact(ctx, imp.x, imp.y, sz * 0.82, p * 3.6, uFine, imp.color, imp.glow);
        break;
      default:
        drawTaperedPixelArc(ctx, imp.x, imp.y, sz, imp.angle, 0.94, uFine, imp.color, '#ffffff');
        break;
    }
  }

  /** 实体战利品灵珠 + 高品质/鸿蒙神话通天灵光柱（零逐帧渐变、单次 lighter 合批） */
  private drawLootOrbs(st: number, u: number): void {
    if (this.lootOrbs.length === 0) return;
    const ctx = this.ctx;

    // Pass 1：单次 lighter 批次绘制全部通天光柱（5 段渐隐矩形零渐变）与灵珠辉光晕
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.lootOrbs.length; i += 1) {
      const orb = this.lootOrbs[i];
      const p = Math.max(0, Math.min(1, orb.life / orb.maxLife));
      const fadeOut = p > 0.82 ? Math.max(0, 1 - (p - 0.82) / 0.18) : 1;
      if (fadeOut <= 0.01) continue;

      if (orb.rarity >= 3 && orb.pillarMaxLife > 0 && orb.pillarLife > 0 && orb.pillarLife < orb.pillarMaxLife) {
        const pp = orb.pillarLife / orb.pillarMaxLife;
        const pillarEnv = pp < 0.14 ? pp / 0.14 : Math.max(0, 1 - (pp - 0.14) / 0.86);
        if (pillarEnv > 0.02) {
          const isMythic = orb.rarity >= 8;
          const riseFrac = 0.45 + Math.min(1, pp * 4) * 0.55;
          const pillarH = isMythic
            ? Math.max(this.height * 0.9, (148 + Math.min(4, orb.rarity - 8) * 18) * st) * riseFrac
            : (74 + Math.min(6, orb.rarity) * 14) * st * riseFrac;
          const pillarW = isMythic
            ? (24 + Math.min(4, orb.rarity - 8) * 3.5) * st
            : (8 + Math.min(5, orb.rarity - 2) * 2.2) * st;
          const outerAuraW = pillarW * 1.65;
          const coreW = isMythic ? Math.max(3, 4.2 * st) : 2;
          const bands = 5;
          const bandH = pillarH / bands;

          for (let b = 0; b < bands; b += 1) {
            const bandFade = 1 - (b / bands) * 0.82;
            const topY = orb.y - (b + 1) * bandH;
            if (isMythic) {
              ctx.globalAlpha = pillarEnv * fadeOut * 0.24 * bandFade;
              ctx.fillStyle = '#ffe588';
              ctx.fillRect(orb.x - outerAuraW * 0.5, topY, outerAuraW, bandH + 1);
            }
            ctx.globalAlpha = pillarEnv * fadeOut * (isMythic ? 0.68 : 0.58) * bandFade;
            ctx.fillStyle = orb.color;
            ctx.fillRect(orb.x - pillarW * 0.5, topY, pillarW, bandH + 1);
            if (b < 4) {
              const coreFade = 1 - (b / 4) * 0.84;
              ctx.globalAlpha = pillarEnv * fadeOut * (isMythic ? 0.9 : 0.82) * coreFade;
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(orb.x - coreW * 0.5, topY, coreW, bandH + 1);
            }
          }
        }
      }

      const glow = getSoftGlowStamp(orb.color);
      const glowSz = (orb.rarity >= 8 ? 46 : orb.rarity >= 3 ? 34 : 24) * st;
      ctx.globalAlpha = fadeOut * (orb.rarity >= 3 ? 0.92 : 0.72);
      ctx.drawImage(glow, orb.x - glowSz * 0.5, orb.y - glowSz * 0.5, glowSz, glowSz);
    }
    ctx.restore();

    // Pass 2：单次常规批次绘制全部灵珠像素本体 + 高光星芒
    ctx.save();
    for (let i = 0; i < this.lootOrbs.length; i += 1) {
      const orb = this.lootOrbs[i];
      const p = Math.max(0, Math.min(1, orb.life / orb.maxLife));
      const fadeOut = p > 0.82 ? Math.max(0, 1 - (p - 0.82) / 0.18) : 1;
      if (fadeOut <= 0.01) continue;

      const ox = snapU(orb.x, u);
      const oy = snapU(orb.y, u);
      ctx.globalAlpha = fadeOut;
      ctx.fillStyle = '#090e12';
      ctx.fillRect(ox - u * 2, oy - u, u * 5, u * 3);
      ctx.fillRect(ox - u, oy - u * 2, u * 3, u * 5);
      ctx.fillStyle = orb.color;
      ctx.fillRect(ox - u, oy - u, u * 3, u * 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox, oy, u, u);
      if (orb.rarity >= 3 && Math.sin(this.elapsed * 10 + orb.x) > 0.1) {
        drawPixelSparkU(ctx, ox, oy, orb.rarity >= 8 ? 3 : 2, u, orb.color, '#ffffff');
      }
    }
    ctx.restore();
  }

  private drawEffects(powerSaver: boolean): void {
    const ctx = this.ctx;
    const st = this.getStageScale();
    const u = this.getArtPx();
    const uFine = getFineArtPixelSize(st);

    if (powerSaver) {
      // 省电模式绘制基础弧斩、皮肤轻量普攻反馈、渡劫护盾简轮廓，以及偶发的金珠/暴走/神话微粒与环
      if (this.tribulationStormTimer > 0 && this.hasTribulationWard()) {
        const pAnchor = this.getPlayerAnchor();
        this.drawTribulationWardShield(pAnchor.x, pAnchor.y, st, u, true);
      }
      if (this.basicImpacts.length > 0) {
        ctx.save();
        for (let i = 0; i < this.basicImpacts.length; i += 1) {
          this.drawBasicImpact(this.basicImpacts[i], st, uFine);
        }
        ctx.restore();
      }
      if (this.slashes.length > 0) {
        ctx.save();
        for (let i = 0; i < this.slashes.length; i += 1) {
          const s = this.slashes[i];
          ctx.globalAlpha = Math.max(0, 1 - s.life / s.maxLife);
          drawTaperedPixelArc(ctx, s.x, s.y, s.radius * st, s.angle, 0.92, uFine, s.color, '#ffffff');
        }
        ctx.restore();
      }
      if (this.rings.length > 0) {
        ctx.save();
        for (let i = 0; i < this.rings.length; i += 1) {
          const r = this.rings[i];
          ctx.globalAlpha = Math.max(0, (1 - r.life / r.maxLife) * 0.85);
          drawPixelCircleU(ctx, r.x, r.y, r.radius * st, u, r.color, false);
        }
        ctx.restore();
      }
      if (this.particles.length > 0) {
        ctx.save();
        for (let i = 0; i < this.particles.length; i += 1) {
          const pt = this.particles[i];
          ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.maxLife);
          drawPixelSparkU(ctx, pt.x, pt.y, 1, u, pt.color, '#ffffff');
        }
        ctx.restore();
      }
      return;
    }

    // V0.9 九重紫霄天劫劫云压境与紫金天门光晕
    if (this.tribulationStormTimer > 0) {
      const dur = Math.max(0.4, this.tribulationStormDuration);
      const rem = this.tribulationStormTimer;
      const stormEnv = Math.min(1, (dur - rem) / 0.18) * Math.min(1, rem / 0.35);
      if (stormEnv > 0.01) {
        const pAnchor = this.getPlayerAnchor();
        const skyY = Math.max(16, this.height * 0.11);
        const cloudPulse = 0.5 + 0.5 * Math.sin(this.elapsed * 7.5);
        ctx.save();
        ctx.fillStyle = `rgba(18, 8, 34, ${(stormEnv * 0.26).toFixed(3)})`;
        ctx.fillRect(0, 0, this.width, this.height * 0.52);

        ctx.globalCompositeOperation = 'lighter';
        const purpleCloud = getSoftGlowStamp('#b86bff');
        const goldCloud = getSoftGlowStamp('#ffe48a');
        const cw = (146 + cloudPulse * 24) * st;
        const ch = (44 + cloudPulse * 8) * st;
        ctx.globalAlpha = stormEnv * (0.48 + cloudPulse * 0.18);
        ctx.drawImage(purpleCloud, pAnchor.x - cw * 0.5, skyY - ch * 0.5, cw, ch);
        ctx.globalAlpha = stormEnv * (0.32 + cloudPulse * 0.22);
        ctx.drawImage(goldCloud, pAnchor.x - cw * 0.3, skyY - ch * 0.32, cw * 0.6, ch * 0.64);
        ctx.restore();
      }
    }

    // 5 & 8. 1u 精细像素天空法阵门（万剑归宗 / 太虚星陨）
    if (this.skyPortals.length > 0) {
      ctx.save();
      for (const sp of this.skyPortals) {
        const p = sp.life / sp.maxLife;
        const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
        ctx.globalAlpha = Math.max(0, alpha * 0.92);
        drawPixelEllipseRingU(ctx, sp.x, sp.y, sp.radius * 1.55 * st, sp.radius * 0.36 * st, u, sp.color, this.elapsed * 2.4, false);
        drawPixelEllipseRingU(ctx, sp.x, sp.y, sp.radius * 1.1 * st, sp.radius * 0.25 * st, u, '#fff5cc', -this.elapsed * 3.1, true);
      }
      ctx.restore();
    }

    // 3. 太虚吐纳：1u 精修八瓣青莲法阵 + 细巧像素回血十字
    if (this.lotusBlooms.length > 0) {
      ctx.save();
      for (const lb of this.lotusBlooms) {
        const p = lb.life / lb.maxLife;
        const alpha = 1 - Math.pow(p, 1.5);
        ctx.globalAlpha = Math.max(0, alpha * 0.94);
        drawPixelLotus(ctx, lb.x, lb.y, p, st, u);
      }
      ctx.restore();
    }

    // 4. 红莲业火：先单次 lighter 合批烈焰炽核，再单次绘制像素火舌
    if (this.flamePillars.length > 0) {
      const fireGlow = getSoftGlowStamp('#ff6d3a');
      const gw = 56 * st;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const fp of this.flamePillars) {
        const p = fp.life / fp.maxLife;
        const alpha = 1 - Math.pow(p, 1.35);
        const h = (48 + Math.sin(p * Math.PI) * 26) * st;
        const gh = h * 1.15;
        ctx.globalAlpha = Math.max(0, alpha * 0.55);
        ctx.drawImage(fireGlow, fp.x - gw * 0.5, fp.y - gh * 0.85, gw, gh);
      }
      ctx.restore();

      ctx.save();
      for (const fp of this.flamePillars) {
        const p = fp.life / fp.maxLife;
        const alpha = 1 - Math.pow(p, 1.35);
        const h = (48 + Math.sin(p * Math.PI) * 26) * st;
        ctx.globalAlpha = Math.max(0, alpha * 0.94);
        drawPixelFlamePillar(ctx, fp.x, fp.y, h, this.elapsed, u);
      }
      ctx.restore();
    }

    // 7. 玄冰镇狱：4 阶棱面 1u 像素冰晶锥
    if (this.iceSpikes.length > 0) {
      ctx.save();
      for (const ic of this.iceSpikes) {
        const p = ic.life / ic.maxLife;
        const rise = Math.min(1, p / 0.22);
        const alpha = p < 0.7 ? 0.95 : (1 - p) / 0.3;
        ctx.globalAlpha = Math.max(0, alpha);
        drawPixelIceSpikes(ctx, ic.x, ic.y, rise, st, u);
      }
      ctx.restore();
    }

    // 1. 青莲剑诀：4 阶明暗 + 尾焰抖动像素月牙剑气波
    if (this.crescentWaves.length > 0) {
      ctx.save();
      for (const wv of this.crescentWaves) {
        const alpha = 1 - wv.life / wv.maxLife;
        const ang = Math.atan2(wv.vy, wv.vx);
        ctx.globalAlpha = Math.max(0, alpha);
        drawPixelCrescentWave(ctx, wv.x, wv.y, wv.size * st, ang, u, wv.color);
      }
      ctx.restore();
    }

    // 6. 嗜血魔剑：单次 lighter 合批血辉 + 单次常规绘制猩红十字斩
    if (this.crossSlashes.length > 0) {
      const bloodGlow = getSoftGlowStamp('#ff4766');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const cs of this.crossSlashes) {
        const alpha = 1 - cs.life / cs.maxLife;
        const halfLen = cs.size * st * (0.78 + (cs.life / cs.maxLife) * 0.42) * 0.62;
        const gSz = halfLen * 2.2;
        ctx.globalAlpha = Math.max(0, alpha * 0.5);
        ctx.drawImage(bloodGlow, cs.x - gSz * 0.5, cs.y - gSz * 0.5, gSz, gSz);
      }
      ctx.restore();

      ctx.save();
      for (const cs of this.crossSlashes) {
        const alpha = 1 - cs.life / cs.maxLife;
        const halfLen = cs.size * st * (0.78 + (cs.life / cs.maxLife) * 0.42) * 0.62;
        ctx.globalAlpha = Math.max(0, alpha);
        drawTaperedPixelCrossSlash(ctx, cs.x, cs.y, halfLen, u, cs.color);
      }
      ctx.restore();
    }

    if (this.homingOrbs.length > 0) {
      const orbStamp = getBloodOrbStamp();
      const ow = orbStamp.width * u;
      const oh = orbStamp.height * u;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (const orb of this.homingOrbs) {
        if (orb.life < 0) continue;
        const t = orb.life / orb.maxLife;
        const inv = 1 - t;
        const ox = snapU(inv * inv * orb.sx + 2 * inv * t * ((orb.sx + orb.tx) * 0.5) + t * t * orb.tx, u);
        const oy = snapU(inv * inv * orb.sy + 2 * inv * t * orb.ctrlY + t * t * orb.ty, u);
        for (let k = 1; k <= 3; k += 1) {
          const tk = Math.max(0, t - k * 0.05);
          const ik = 1 - tk;
          const tx = snapU(ik * ik * orb.sx + 2 * ik * tk * ((orb.sx + orb.tx) * 0.5) + tk * tk * orb.tx, u);
          const ty = snapU(ik * ik * orb.sy + 2 * ik * tk * orb.ctrlY + tk * tk * orb.ty, u);
          ctx.fillStyle = k === 1 ? '#ff5c77' : '#a8223d';
          ctx.fillRect(tx, ty, u, u);
        }
        ctx.drawImage(orbStamp, ox - Math.floor(ow / 2), oy - Math.floor(oh / 2), ow, oh);
      }
      ctx.restore();
    }

    // 8. 太虚星陨：单次 lighter 合批紫金星核辉光 + 单次绘制彗尾与陨石图章
    if (this.meteors.length > 0) {
      const meteorStamp = getMeteorStamp();
      const meteorGlow = getSoftGlowStamp('#d09eff');
      const gSz = 48 * st;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.78;
      for (const mt of this.meteors) {
        if (mt.life < 0) continue;
        const t = mt.life / mt.maxLife;
        const mx = mt.sx + (mt.tx - mt.sx) * t;
        const my = mt.sy + (mt.ty - mt.sy) * t;
        ctx.drawImage(meteorGlow, mx - gSz * 0.5, my - gSz * 0.5, gSz, gSz);
      }
      ctx.restore();

      const mw = meteorStamp.width * u;
      const mh = meteorStamp.height * u;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (const mt of this.meteors) {
        if (mt.life < 0) continue;
        const t = mt.life / mt.maxLife;
        const mx = mt.sx + (mt.tx - mt.sx) * t;
        const my = mt.sy + (mt.ty - mt.sy) * t;
        const tailX = mx - (mt.tx - mt.sx) * 0.32;
        const tailY = my - (mt.ty - mt.sy) * 0.32;
        drawPixelLineU(ctx, tailX, tailY, mx, my, u, 3, '#6f48b8');
        drawPixelLineU(ctx, tailX + (mx - tailX) * 0.25, tailY + (my - tailY) * 0.25, mx, my, u, 2, '#c79eff');
        drawPixelLineU(ctx, tailX + (mx - tailX) * 0.55, tailY + (my - tailY) * 0.55, mx, my, u, 1, '#fff5cc');
        for (let k = 1; k <= 4; k += 1) {
          const f = k / 5;
          const sx = snapU(tailX + (mx - tailX) * f + (k % 2 === 0 ? 3 : -3) * u, u);
          const sy = snapU(tailY + (my - tailY) * f + (k % 2 === 0 ? -2 : 2) * u, u);
          ctx.fillStyle = k % 2 === 0 ? '#ffd778' : '#d6b8ff';
          ctx.fillRect(sx, sy, u, u);
        }
        ctx.drawImage(meteorStamp, snapU(mx, u) - Math.floor(mw / 2), snapU(my, u) - Math.floor(mh / 2), mw, mh);
      }
      ctx.restore();
    }

    // 皮肤专属普攻/连击高清灵器飞射投射物 + 精致像素轨迹
    for (const proj of this.weaponProjectiles) {
      if (proj.life < 0) continue;
      const t = Math.min(1, proj.life / proj.maxLife);
      const inv = 1 - t;
      const midX = (proj.sx + proj.tx) * 0.5;
      const px = inv * inv * proj.sx + 2 * inv * t * midX + t * t * proj.tx;
      const py = inv * inv * proj.sy + 2 * inv * t * proj.ctrlY + t * t * proj.ty;

      const tPrev = Math.max(0, t - 0.24);
      const invP = 1 - tPrev;
      const prevX = invP * invP * proj.sx + 2 * invP * tPrev * midX + tPrev * tPrev * proj.tx;
      const prevY = invP * invP * proj.sy + 2 * invP * tPrev * proj.ctrlY + tPrev * tPrev * proj.ty;

      const alpha = t > 0.8 ? (1 - t) / 0.2 : 0.96;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);

      // 精致像素飞痕尾迹
      drawPixelLineU(ctx, prevX, prevY, px, py, uFine, proj.style === 'astral_spear' ? 3 : 2, proj.glow);
      drawPixelLineU(
        ctx,
        prevX + (px - prevX) * 0.45,
        prevY + (py - prevY) * 0.45,
        px,
        py,
        uFine,
        1,
        proj.style === 'astral_spear' ? '#fff7d6' : proj.color
      );

      const weaponImg = spriteBank.getSprite(proj.weaponKey);
      const velAng = Math.atan2(py - prevY, px - prevX);
      let rot = 0;
      if (proj.spinSpeed !== 0) {
        rot = proj.life * proj.spinSpeed;
      } else if (proj.orientation === 'diag45') {
        rot = velAng + Math.PI / 4;
      } else if (proj.orientation === 'upright') {
        rot = Math.sin(t * Math.PI * 4) * 0.24;
      }

      const sz = Math.max(16, Math.round(28 * st * proj.scale));
      ctx.translate(Math.round(px), Math.round(py));
      ctx.rotate(rot);
      ctx.imageSmoothingEnabled = false;
      if (weaponImg) {
        ctx.drawImage(weaponImg, -Math.floor(sz / 2), -Math.floor(sz / 2), sz, sz);
      } else {
        const stamp = getPixelSwordStamp(proj.color);
        const sw = stamp.width * uFine;
        const sh = stamp.height * uFine;
        ctx.drawImage(stamp, -Math.floor(sw / 2), -Math.floor(sh / 2), sw, sh);
      }
      ctx.restore();
    }

    // 皮肤专属普攻 / 连击命中特效（先单次 lighter 合批会心炽核，再单次绘制命中图元）
    if (this.basicImpacts.length > 0) {
      let hasCritGlow = false;
      for (let i = 0; i < this.basicImpacts.length; i += 1) {
        const imp = this.basicImpacts[i];
        if (imp.life >= 0 && imp.isCrit && imp.life / imp.maxLife < 0.45) {
          hasCritGlow = true;
          break;
        }
      }
      if (hasCritGlow) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < this.basicImpacts.length; i += 1) {
          const imp = this.basicImpacts[i];
          if (imp.life < 0 || !imp.isCrit) continue;
          const p = imp.life / imp.maxLife;
          if (p >= 0.45) continue;
          const sz = imp.size * st * (0.78 + p * 0.34);
          const glow = getSoftGlowStamp(imp.color);
          const gSize = sz * (1.55 + p * 0.8);
          ctx.globalAlpha = Math.max(0, (1 - p / 0.45) * 0.72);
          ctx.drawImage(glow, imp.x - gSize * 0.5, imp.y - gSize * 0.5, gSize, gSize);
        }
        ctx.restore();
      }
      ctx.save();
      for (let i = 0; i < this.basicImpacts.length; i += 1) {
        this.drawBasicImpact(this.basicImpacts[i], st, uFine);
      }
      ctx.restore();
    }

    // 通用弧斩（灵兽攻击 / 指尖剑气 / 兜底反馈）
    if (this.slashes.length > 0) {
      ctx.save();
      for (let i = 0; i < this.slashes.length; i += 1) {
        const s = this.slashes[i];
        ctx.globalAlpha = Math.max(0, 1 - s.life / s.maxLife);
        drawTaperedPixelArc(ctx, s.x, s.y, s.radius * st, s.angle, 0.92, uFine, s.color, '#ffffff');
      }
      ctx.restore();
    }

    // V0.9 渡劫符八卦太极护盾大阵（九重紫霄天劫期间悬于修士头顶偏折天雷）
    if (this.tribulationStormTimer > 0 && this.hasTribulationWard()) {
      const pAnchor = this.getPlayerAnchor();
      this.drawTribulationWardShield(pAnchor.x, pAnchor.y, st, u, false);
    }

    // 九霄引雷 / 渡劫天雷：单次 lighter 合批电光漫射 + 单次绘制分支像素闪电
    if (this.bolts.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = Math.max(5, 7 * st);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const gSz = 42 * st;
      for (const b of this.bolts) {
        const alpha = 1 - b.life / b.maxLife;
        ctx.globalAlpha = Math.max(0, alpha * 0.55);
        ctx.strokeStyle = b.color;
        ctx.beginPath();
        for (let i = 0; i < b.points.length; i += 1) {
          const pt = b.points[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
        const tailPt = b.points[b.points.length - 1];
        if (tailPt) {
          const boltGlow = getSoftGlowStamp(b.color);
          ctx.drawImage(boltGlow, tailPt.x - gSz * 0.5, tailPt.y - gSz * 0.5, gSz, gSz);
        }
      }
      ctx.restore();

      ctx.save();
      for (const b of this.bolts) {
        const alpha = 1 - b.life / b.maxLife;
        ctx.globalAlpha = Math.max(0, alpha);
        drawPixelLightning(ctx, b.points, u, b.color);
      }
      ctx.restore();
    }

    // 万剑归宗 / 万剑天威：跟随当前皮肤专属高清像素灵器暴雨（未加载前自动回退精修飞剑图章）
    if (this.rainSwords.length > 0) {
      const activeSkin = getPlayerSkin(this.engine.save.activeSkin);
      const activeWeaponImg = spriteBank.getSprite(activeSkin.weaponKey);
      for (const rs of this.rainSwords) {
        const alpha = 1 - rs.life / rs.maxLife;
        const mag = Math.hypot(rs.vx, rs.vy) || 1;
        const ux = rs.vx / mag;
        const uy = rs.vy / mag;
        const velAng = Math.atan2(rs.vy, rs.vx);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        drawPixelLineU(ctx, rs.x - ux * 22 * st, rs.y - uy * 22 * st, rs.x, rs.y, uFine, 1, rs.color);
        ctx.translate(snapU(rs.x, uFine), snapU(rs.y, uFine));
        ctx.imageSmoothingEnabled = false;
        if (activeWeaponImg) {
          const rot =
            activeSkin.weaponOrientation === 'round'
              ? this.elapsed * 12 + rs.x * 0.05
              : activeSkin.weaponOrientation === 'diag45'
                ? velAng + Math.PI / 4
                : velAng - Math.PI / 2;
          ctx.rotate(rot);
          const sz = Math.max(16, Math.round(26 * st));
          ctx.drawImage(activeWeaponImg, -Math.floor(sz / 2), -Math.floor(sz / 2), sz, sz);
        } else {
          const stamp = getPixelSwordStamp(rs.color);
          ctx.rotate(velAng);
          const sw = stamp.width * uFine;
          const sh = stamp.height * uFine;
          ctx.drawImage(stamp, -Math.floor(sw / 2), -Math.floor(sh / 2), sw, sh);
        }
        ctx.restore();
      }
    }

    // 1u 精细像素冲击波环（单次 lighter 合批，支持地面透视椭圆环）
    if (this.rings.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.rings.length; i += 1) {
        const r = this.rings[i];
        const alpha = 1 - r.life / r.maxLife;
        ctx.globalAlpha = Math.max(0, alpha * 0.85);
        if (r.isGround) {
          drawPixelEllipseRingU(
            ctx,
            r.x,
            r.y,
            r.radius * st,
            r.radius * 0.34 * st,
            u,
            r.color,
            this.elapsed * 1.6,
            false
          );
        } else {
          drawPixelCircleU(ctx, r.x, r.y, r.radius * st, u, r.color, false);
        }
      }
      ctx.restore();
    }

    // V0.7 短暂炽亮叠光闪爆（单次 lighter 合批）
    if (this.flashBursts.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.flashBursts.length; i += 1) {
        const fb = this.flashBursts[i];
        const p = Math.max(0, Math.min(1, fb.life / fb.maxLife));
        const inv = 1 - p;
        const rad = fb.radius * st * (0.45 + p * 0.85);
        const glow = getSoftGlowStamp(fb.color);
        ctx.globalAlpha = Math.max(0, Math.pow(inv, 1.35) * (fb.kind === 'shatter' ? 0.92 : 0.72));
        ctx.drawImage(glow, fb.x - rad, fb.y - rad, rad * 2, rad * 2);

        if (fb.kind === 'shatter') {
          if (p < 0.45) {
            const core = getSoftGlowStamp(fb.coreColor);
            const coreR = rad * 0.72;
            ctx.globalAlpha = Math.max(0, (1 - p / 0.45) * 0.92);
            ctx.drawImage(core, fb.x - coreR, fb.y - coreR, coreR * 2, coreR * 2);
          }
          ctx.globalAlpha = Math.max(0, inv * 0.95);
          const rayInner = rad * (0.2 + p * 0.35);
          const rayOuter = rad * (0.55 + p * 0.65);
          for (let k = 0; k < 6; k += 1) {
            const a = (k * Math.PI) / 3 + 0.28;
            const cos = Math.cos(a);
            const sin = Math.sin(a);
            drawPixelLineU(
              ctx,
              fb.x + cos * rayInner,
              fb.y + sin * rayInner,
              fb.x + cos * rayOuter,
              fb.y + sin * rayOuter,
              uFine,
              k % 2 === 0 ? 2 : 1,
              k % 2 === 0 ? '#7cf7ff' : '#ffe072'
            );
          }
        } else if (fb.kind === 'combo') {
          ctx.globalAlpha = Math.max(0, inv * 0.92);
          const arm = rad * (0.55 + p * 0.38);
          drawPixelLineU(ctx, fb.x - arm, fb.y, fb.x + arm, fb.y, uFine, 2, '#ffe88a');
          drawPixelLineU(ctx, fb.x, fb.y - arm * 0.78, fb.x, fb.y + arm * 0.78, uFine, 2, fb.coreColor);
          drawPixelSparkU(ctx, fb.x, fb.y, Math.max(3, Math.round(rad / (u * 5))), u, '#ffe88a', '#ffffff');
        }
      }
      ctx.restore();
    }

    // V0.8 不灭金身通天金光柱（!powerSaver，分层渐隐矩形零渐变分配）
    if (this.immortalPillarTimer > 0) {
      const dur = 0.85;
      const p = 1 - Math.max(0, Math.min(1, this.immortalPillarTimer / dur));
      const env = p < 0.14 ? p / 0.14 : Math.max(0, Math.pow(1 - (p - 0.14) / 0.86, 1.3));
      if (env > 0.01) {
        const pAnchor = this.getPlayerAnchor();
        const baseX = pAnchor.x;
        const baseY = pAnchor.y + 18 * st;
        const outerW = (44 + p * 22) * st;
        const innerW = (20 + p * 8) * st;
        const coreW = Math.max(3, 6 * st * env);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // 5 段平滑向上衰减的叠光柱体（无 createLinearGradient 每帧分配）
        const bands = 5;
        const bandH = Math.ceil(baseY / bands);
        for (let b = 0; b < bands; b += 1) {
          const fracFromBottom = b / bands;
          const bandFade = 1 - fracFromBottom * 0.72;
          const topY = Math.max(0, baseY - (b + 1) * bandH);
          const curH = baseY - b * bandH - topY;
          ctx.globalAlpha = env * bandFade * 0.26;
          ctx.fillStyle = '#ffbf40';
          ctx.fillRect(baseX - outerW * 0.5, topY, outerW, curH + 1);
          ctx.globalAlpha = env * bandFade * 0.42;
          ctx.fillStyle = '#ffe899';
          ctx.fillRect(baseX - innerW * 0.5, topY, innerW, curH + 1);
          ctx.globalAlpha = env * bandFade * 0.78;
          ctx.fillStyle = '#fffdf0';
          ctx.fillRect(baseX - coreW * 0.5, topY, coreW, curH + 1);
        }
        // 柱底金莲炽光盘
        const baseGlow = getSoftGlowStamp('#ffd966');
        const gW = 110 * st;
        const gH = 44 * st;
        ctx.globalAlpha = env * 0.82;
        ctx.drawImage(baseGlow, baseX - gW * 0.5, baseY - gH * 0.65, gW, gH);
        ctx.restore();
      }
    }

    // V0.8 本命法宝爆发扫射弧光束（单次 lighter 合批）
    if (this.artifactBeams.length > 0) {
      const steps = 10;
      const tipSz = 38 * st;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const beam of this.artifactBeams) {
        if (beam.life < 0) continue;
        const p = Math.max(0, Math.min(1, beam.life / beam.maxLife));
        const headT = Math.min(1, p / 0.36);
        const tailT = Math.max(0, (p - 0.16) / 0.84);
        if (headT <= tailT) continue;
        const alpha = p < 0.16 ? p / 0.16 : Math.pow(1 - (p - 0.16) / 0.84, 1.25);
        if (alpha <= 0.01) continue;

        for (let pass = 0; pass < 3; pass += 1) {
          ctx.beginPath();
          for (let i = 0; i <= steps; i += 1) {
            const t = tailT + ((headT - tailT) * i) / steps;
            const inv = 1 - t;
            const bx = inv * inv * beam.sx + 2 * inv * t * beam.ctrlX + t * t * beam.tx;
            const by = inv * inv * beam.sy + 2 * inv * t * beam.ctrlY + t * t * beam.ty;
            if (i === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
          if (pass === 0) {
            ctx.globalAlpha = alpha * 0.36;
            ctx.strokeStyle = beam.glow;
            ctx.lineWidth = Math.max(6, 10 * st);
          } else if (pass === 1) {
            ctx.globalAlpha = alpha * 0.88;
            ctx.strokeStyle = beam.color;
            ctx.lineWidth = Math.max(2.6, 4.2 * st);
          } else {
            ctx.globalAlpha = alpha * 0.96;
            ctx.strokeStyle = '#fff8dc';
            ctx.lineWidth = Math.max(1.2, 1.8 * st);
          }
          ctx.stroke();
        }

        const hInv = 1 - headT;
        const tipX = hInv * hInv * beam.sx + 2 * hInv * headT * beam.ctrlX + headT * headT * beam.tx;
        const tipY = hInv * hInv * beam.sy + 2 * hInv * headT * beam.ctrlY + headT * headT * beam.ty;
        const tipGlow = getSoftGlowStamp(beam.color);
        ctx.globalAlpha = alpha * 0.86;
        ctx.drawImage(tipGlow, tipX - tipSz * 0.5, tipY - tipSz * 0.5, tipSz, tipSz);
        drawPixelSparkU(ctx, tipX, tipY, 2, uFine, beam.color, '#ffffff');
      }
      ctx.restore();
    }

    // V0.8 机缘玉简已成：中上方雅致玉金星芒浮闪
    if (this.encounterGlintTimer > 0) {
      const dur = 1.45;
      const p = 1 - Math.max(0, Math.min(1, this.encounterGlintTimer / dur));
      const env = p < 0.16 ? p / 0.16 : Math.max(0, 1 - (p - 0.16) / 0.84);
      if (env > 0.01) {
        const cx = this.width * 0.5;
        const cy = Math.max(38, this.height * 0.22) - p * 10 * st;
        const shimmer = 0.72 + 0.28 * Math.sin(this.elapsed * 9);
        const encGlow = getSoftGlowStamp('#8cf7d4');
        const gSz = (44 + Math.sin(p * Math.PI) * 14) * st;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = env * 0.52 * shimmer;
        ctx.drawImage(encGlow, cx - gSz * 0.5, cy - gSz * 0.5, gSz, gSz);
        ctx.globalAlpha = env * 0.94;
        drawPixelSparkU(ctx, cx, cy, 3, u, '#8cf7d4', '#fffbe6');
        drawPixelSparkU(ctx, cx - 18 * st, cy - 4 * st, 1, u, '#ffe588', '#ffffff');
        drawPixelSparkU(ctx, cx + 18 * st, cy - 6 * st, 1, u, '#ffe588', '#ffffff');
        ctx.restore();
      }
    }

    // 实体战利品灵珠与高阶通天光柱
    this.drawLootOrbs(st, u);

    // 1u 精细像素粒子与星芒（按普通 / lighter 两批合绘，彻底消除逐粒 save/restore 与混合切换）
    if (this.particles.length > 0) {
      let hasAdditive = false;
      ctx.save();
      for (let i = 0; i < this.particles.length; i += 1) {
        const pt = this.particles[i];
        if (pt.additive) {
          hasAdditive = true;
          continue;
        }
        ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.maxLife);
        if (pt.size > 3.2) {
          drawPixelSparkU(ctx, pt.x, pt.y, 1, u, pt.color, '#ffffff');
        } else {
          ctx.fillStyle = pt.color;
          ctx.fillRect(snapU(pt.x, u), snapU(pt.y, u), u, u);
        }
      }
      ctx.restore();

      if (hasAdditive) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < this.particles.length; i += 1) {
          const pt = this.particles[i];
          if (!pt.additive) continue;
          ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.maxLife);
          if (pt.size > 3.2) {
            drawPixelSparkU(ctx, pt.x, pt.y, 2, u, pt.color, '#ffffff');
          } else {
            ctx.fillStyle = pt.color;
            ctx.fillRect(snapU(pt.x, u), snapU(pt.y, u), u, u);
          }
        }
        ctx.restore();
      }
    }
  }
}
