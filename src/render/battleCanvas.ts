import { getPlayerSkin } from '../game/achievements';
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
import type { EnemyState, VisualEvent } from '../game/types';
import { formatNum } from '../ui/format';
import {
  drawPixelCircleU,
  drawPixelCrescentWave,
  drawPixelEllipseRingU,
  drawPixelFlamePillar,
  drawPixelIceCage,
  drawPixelIceSpikes,
  drawPixelLightning,
  drawPixelLineU,
  drawPixelLotus,
  drawPixelSparkU,
  drawTaperedPixelArc,
  drawTaperedPixelCrossSlash,
  getArtPixelSize,
  getBloodOrbStamp,
  getMeteorStamp,
  getPixelSwordStamp,
  snapU,
} from './pixelVfx';
import { spriteBank } from './spriteBank';

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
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

interface AmbientMote {
  x: number;
  y: number;
  speedY: number;
  drift: number;
  size: number;
  phase: number;
}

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

  private shakeTrauma = 0;
  private enemyFlash = [0, 0, 0, 0];
  private enemyRecoil = [0, 0, 0, 0];
  private enemyLunge = [0, 0, 0, 0];
  private playerLunge = 0;
  private playerFlash = 0;
  private petLunge = 0;
  private breakthroughFlash = 0;

  private texts: FloatingText[] = [];
  private particles: Particle[] = [];
  private slashes: SlashArc[] = [];
  private bolts: LightningBolt[] = [];
  private rainSwords: RainSword[] = [];
  private rings: ShockRing[] = [];
  private crescentWaves: CrescentWave[] = [];
  private lotusBlooms: LotusBloom[] = [];
  private flamePillars: FlamePillar[] = [];
  private skyPortals: SkyPortal[] = [];
  private crossSlashes: CrossSlash[] = [];
  private homingOrbs: HomingOrb[] = [];
  private iceSpikes: IceSpikeBurst[] = [];
  private meteors: StarMeteor[] = [];
  private motes: AmbientMote[] = [];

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

    const moteCount = this.isMobile ? 14 : 32;
    for (let i = 0; i < moteCount; i += 1) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        speedY: 0.015 + Math.random() * 0.03,
        drift: 0.5 + Math.random() * 1.2,
        size: 1.2 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    if (canvas.parentElement) {
      this.resizeObserver.observe(canvas.parentElement);
    }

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
    this.width = Math.max(240, Math.floor(rect.width));
    this.height = Math.max(170, Math.floor(rect.height));
    this.isMobile =
      window.innerWidth <= 960 || window.matchMedia?.('(pointer: coarse)').matches === true;
    // 移动端像素画在 1.5x DPR 下与 2x 观感一致，但减少 44% GPU 像素填充率
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawAccum = 1;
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
    this.unsubVisual?.();
    this.resizeObserver?.disconnect();
  }

  /** 画布自适应缩放因子（移动端下限 0.62 防矮画布裁顶/叠怪，桌面 0.92~1.80） */
  private getStageScale(): number {
    const minScale = this.isMobile ? 0.62 : 0.92;
    return Math.max(minScale, Math.min(1.8, Math.min(this.width / 540, this.height / 310)));
  }

  private getPlayerAnchor(): { x: number; y: number } {
    return { x: this.width * 0.22, y: this.height * 0.77 };
  }

  /** 1vN 右侧妖兽编队 4 站位（稳落石台，前排主攻 + 上中下三路合围） */
  private getEnemyAnchor(slotIndex: number): { x: number; y: number } {
    const coords: Array<[number, number]> = [
      [0.64, 0.78],
      [0.77, 0.71],
      [0.78, 0.85],
      [0.89, 0.77],
    ];
    const [rx, ry] = coords[Math.max(0, Math.min(3, slotIndex))];
    return { x: this.width * rx, y: this.height * ry };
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

  private addText(x: number, y: number, text: string, color: string, size = 15): void {
    const maxTexts = this.isPowerSaver() ? 6 : this.isMobile ? 10 : 22;
    while (this.texts.length >= maxTexts) {
      this.texts.shift();
    }
    this.texts.push({
      x: x + (Math.random() - 0.5) * 22,
      y: y + (Math.random() - 0.5) * 12,
      vy: -38 - Math.random() * 14,
      text,
      color,
      size,
      life: 0,
      maxLife: 0.88,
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
    this.bolts.push({ points: pts, color, life: 0, maxLife: 0.34 });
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
    this.bolts.push({ points: pts, color, life: 0, maxLife: 0.36 });
  }

  private handleVisualEvent(ev: VisualEvent): void {
    if (this.paused || this.engine.isDisguised()) return;
    const powerSaver = this.isPowerSaver();
    // 严格限制高攻速多段触发时的特效队列长度，防止移动端内存与渲染雪崩
    const maxSlashes = powerSaver ? 4 : this.isMobile ? 10 : 24;
    const maxRings = this.isMobile ? 8 : 20;
    const maxSwords = this.isMobile ? 16 : 36;
    if (this.slashes.length > maxSlashes) this.slashes.splice(0, this.slashes.length - maxSlashes);
    if (!powerSaver) {
      if (this.rings.length > maxRings) this.rings.splice(0, this.rings.length - maxRings);
      if (this.rainSwords.length > maxSwords) this.rainSwords.splice(0, this.rainSwords.length - maxSwords);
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
        this.enemyFlash[slot] = 0.9;
        this.enemyRecoil[slot] = Math.max(this.enemyRecoil[slot], ev.isCrit ? 1.2 : 0.7);
        if (ev.label) {
          this.addText(e.x, e.y - 56, ev.label, ev.color ?? '#e8e2d5', ev.isCrit ? 18 : 15);
        } else if (ev.value !== undefined) {
          const valText = formatNum(ev.value);
          this.addText(
            e.x,
            e.y - 48,
            ev.isCrit ? `会心 ${valText}` : valText,
            ev.color ?? (ev.isCrit ? '#f2c15a' : '#e8e2d5'),
            ev.isCrit ? 17 : 13
          );
        }
        break;
      }
      case 'player_slash': {
        this.playerLunge = 1;
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = ev.isCrit ? 1.3 : 0.75;
        if (!powerSaver) {
          this.shakeTrauma = Math.min(1, this.shakeTrauma + (ev.isCrit ? 0.25 : 0.08));
        }
        this.slashes.push({
          x: e.x,
          y: e.y - 20,
          radius: ev.isCrit ? 40 : 30,
          angle: -0.6 + (Math.random() - 0.5) * 0.8,
          color: slashColor,
          life: 0,
          maxLife: 0.22,
          width: ev.isCrit ? 4 : 2.8,
        });
        this.spawnBurst(e.x, e.y - 20, slashColor, ev.isCrit ? 10 : 5, 110);
        if (ev.label) {
          this.addText(e.x, e.y - 54, ev.label, ev.color ?? '#ffd26b', 16);
        } else if (ev.value !== undefined) {
          const valText = formatNum(ev.value);
          this.addText(
            e.x,
            e.y - 46,
            ev.isCrit ? `会心 ${valText}` : valText,
            ev.isCrit ? '#f2c15a' : '#e8e2d5',
            ev.isCrit ? 17 : 13
          );
        }
        break;
      }
      case 'player_combo': {
        this.playerLunge = 1.25;
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = 1.1;
        const comboPrimary = swordColor;
        const comboSecondary = skin.id !== 'default' ? skin.swordGlow : '#f2c15a';
        if (powerSaver) {
          this.slashes.push({
            x: e.x,
            y: e.y - 22,
            radius: 34,
            angle: 0.45,
            color: comboPrimary,
            life: 0,
            maxLife: 0.22,
            width: 3,
          });
        } else {
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.18);
          this.slashes.push(
            { x: e.x, y: e.y - 26, radius: 34, angle: 0.45, color: comboPrimary, life: 0, maxLife: 0.22, width: 3.2 },
            { x: e.x, y: e.y - 16, radius: 32, angle: -0.55, color: comboSecondary, life: 0, maxLife: 0.22, width: 2.8 }
          );
          this.spawnBurst(e.x, e.y - 20, comboPrimary, 8, 120);
        }
        this.addText(e.x + 10, e.y - 60, ev.label ?? `连击 ${ev.value ?? ''}`, comboPrimary, 15);
        break;
      }
      case 'pet_attack': {
        const col = ev.color ?? '#67d9b8';
        this.petLunge = 1;
        this.enemyFlash[slot] = 0.85;
        this.enemyRecoil[slot] = 0.8;
        this.slashes.push({
          x: e.x,
          y: e.y - 22,
          radius: 32,
          angle: 0.2,
          color: col,
          life: 0,
          maxLife: 0.24,
          width: 3,
        });
        this.spawnBurst(e.x, e.y - 20, col, 8, 120);
        this.addText(e.x - 8, e.y - 56, ev.label ?? `${ev.value ?? ''}`, col, 14);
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
          this.slashes.push({ x: lead.x, y: lead.y - 20, radius: 36, angle: -0.4, color: wavePrimary, life: 0, maxLife: 0.22, width: 3.2 });
          break;
        }
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.34);
        const dx = lead.x - p.x;
        const dy = lead.y - p.y;
        this.crescentWaves.push(
          { x: p.x + 26, y: p.y - 28, vx: dx * 2.9, vy: dy * 2.9 - 18, size: 42, color: wavePrimary, life: 0, maxLife: 0.34 },
          { x: p.x + 12, y: p.y - 16, vx: dx * 2.5, vy: dy * 2.5 + 14, size: 34, color: waveSecondary, life: 0, maxLife: 0.38 }
        );
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.spawnBurst(anchor.x, anchor.y - 22, wavePrimary, 10, 140);
        });
        break;
      }
      case 'skill_thunder': {
        // 2. 九霄引雷：天穹主雷劈落 + 妖兽间连锁锯齿电弧
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        const first = this.getEnemyAnchor(targets[0]);
        if (powerSaver) {
          this.slashes.push({ x: first.x, y: first.y - 20, radius: 36, angle: 0.6, color: '#a8dcff', life: 0, maxLife: 0.22, width: 3.2 });
          break;
        }
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.52);
        this.createBolt(first.x - 6, first.y - 10, '#a8dcff');
        this.createBolt(first.x + 8, first.y - 4, '#fff0a6');
        for (let i = 0; i < targets.length; i += 1) {
          const cur = this.getEnemyAnchor(targets[i]);
          this.rings.push({ x: cur.x, y: cur.y + 4, radius: 8, maxRadius: 56, color: '#8ac8ff', life: 0, maxLife: 0.38 });
          this.spawnBurst(cur.x, cur.y - 16, '#9ed4ff', 12, 155);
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
          this.lotusBlooms.push({ x: p.x, y: p.y + 10, life: 0, maxLife: 0.95 });
          this.rings.push({ x: p.x, y: p.y - 18, radius: 12, maxRadius: 72, color: '#5ec28f', life: 0, maxLife: 0.55 });
          this.spawnBurst(p.x, p.y - 22, '#78f0ba', 16, 85);
        }
        this.addText(p.x, p.y - 68, ev.label ?? '太虚吐纳', '#6de0a8', 15);
        break;
      }
      case 'skill_flame': {
        // 4. 红莲业火：每只妖兽脚下燃起红莲业火柱与火星
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.slashes.push({ x: lead.x, y: lead.y - 20, radius: 36, angle: -0.3, color: '#ff7043', life: 0, maxLife: 0.22, width: 3.2 });
          break;
        }
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.42);
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.flamePillars.push({ x: anchor.x, y: anchor.y + 12, life: 0, maxLife: 0.62 });
          this.rings.push({ x: anchor.x, y: anchor.y + 6, radius: 6, maxRadius: 54, color: '#ff7043', life: 0, maxLife: 0.44 });
          this.spawnBurst(anchor.x, anchor.y - 16, '#ff8552', 14, 145);
        });
        break;
      }
      case 'skill_myriad': {
        // 5. 万剑归宗：天空开启金色剑阵光门 + 密集飞剑暴雨
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.slashes.push({ x: lead.x, y: lead.y - 20, radius: 40, angle: -0.5, color: '#f2c15a', life: 0, maxLife: 0.22, width: 3.4 });
          break;
        }
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.62);
        this.skyPortals.push({ x: this.width * 0.58, y: 26, radius: 44, color: '#f2c15a', life: 0, maxLife: 0.72 });
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          for (let i = 0; i < 5; i += 1) {
            this.rainSwords.push({
              x: anchor.x - 105 + i * 22 + (Math.random() - 0.5) * 14,
              y: 12 - i * 16,
              vx: 195,
              vy: 440,
              color: i % 2 === 0 ? '#f2c15a' : skin.swordColor,
              life: 0,
              maxLife: 0.46,
            });
          }
          this.rings.push({ x: anchor.x, y: anchor.y - 6, radius: 8, maxRadius: 62, color: '#f2c15a', life: 0, maxLife: 0.42 });
          this.spawnBurst(anchor.x, anchor.y - 20, '#ffd26b', 12, 160);
        });
        break;
      }
      case 'skill_blood': {
        // 6. 嗜血魔剑：猩红巨型十字魔斩 + 4 颗吸血灵珠沿弧线飞回修士体内
        this.playerLunge = 1.45;
        this.enemyFlash[slot] = 1;
        this.enemyRecoil[slot] = 1.8;
        if (powerSaver) {
          this.slashes.push({ x: e.x, y: e.y - 20, radius: 38, angle: -0.55, color: '#f04a62', life: 0, maxLife: 0.24, width: 3.4 });
        } else {
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.45);
          this.crossSlashes.push({ x: e.x, y: e.y - 20, size: 48, color: '#f04a62', life: 0, maxLife: 0.38 });
          for (let i = 0; i < 4; i += 1) {
            this.homingOrbs.push({
              sx: e.x + (Math.random() - 0.5) * 20,
              sy: e.y - 20 + (Math.random() - 0.5) * 20,
              tx: p.x,
              ty: p.y - 22,
              ctrlY: Math.min(e.y, p.y) - 65 - i * 16,
              color: '#ff5c77',
              life: -i * 0.04,
              maxLife: 0.48,
            });
          }
          this.spawnBurst(e.x, e.y - 22, '#f05668', 16, 160);
        }
        if (ev.label) this.addText(e.x, e.y - 64, ev.label, '#ff7a8a', 18);
        if (ev.value) this.addText(p.x, p.y - 66, `+${formatNum(ev.value)}气血`, '#ff8fa0', 14);
        break;
      }
      case 'skill_frost': {
        // 7. 玄冰镇狱：妖兽脚下破土刺出尖锐冰锥 + 六角霜环
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.slashes.push({ x: lead.x, y: lead.y - 20, radius: 36, angle: 0.3, color: '#78dcff', life: 0, maxLife: 0.22, width: 3.2 });
          break;
        }
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.4);
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.iceSpikes.push({ x: anchor.x, y: anchor.y + 14, life: 0, maxLife: 0.72 });
          this.rings.push({ x: anchor.x, y: anchor.y - 6, radius: 6, maxRadius: 56, color: '#78dcff', life: 0, maxLife: 0.5 });
          this.spawnBurst(anchor.x, anchor.y - 18, '#c2f2ff', 14, 120);
        });
        break;
      }
      case 'skill_star': {
        // 8. 太虚星陨：高空紫金星阵 + 巨型炽尾陨星坠落砸击
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        if (powerSaver) {
          const lead = this.getEnemyAnchor(targets[0]);
          this.slashes.push({ x: lead.x, y: lead.y - 20, radius: 42, angle: -0.45, color: '#c79eff', life: 0, maxLife: 0.24, width: 3.5 });
          break;
        }
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.8);
        this.skyPortals.push({ x: this.width * 0.55, y: 24, radius: 54, color: '#c79eff', life: 0, maxLife: 0.78 });
        targets.forEach((s, idx) => {
          const anchor = this.getEnemyAnchor(s);
          this.meteors.push({
            sx: anchor.x - 135 - idx * 14,
            sy: -24 - idx * 16,
            tx: anchor.x,
            ty: anchor.y - 12,
            life: -idx * 0.04,
            maxLife: 0.36,
          });
          this.rings.push(
            { x: anchor.x, y: anchor.y - 8, radius: 8, maxRadius: 78, color: '#c79eff', life: 0, maxLife: 0.55 },
            { x: anchor.x, y: anchor.y - 8, radius: 4, maxRadius: 50, color: '#ffd778', life: 0, maxLife: 0.46 }
          );
          this.spawnBurst(anchor.x, anchor.y - 18, '#e1c4ff', 18, 190);
        });
        break;
      }
      case 'player_dodge': {
        this.enemyLunge[slot] = 1;
        if (!powerSaver) {
          this.rings.push({ x: p.x, y: p.y - 22, radius: 8, maxRadius: 46, color: '#8fd0ff', life: 0, maxLife: 0.35 });
        }
        this.addText(p.x, p.y - 60, ev.label ?? '身法闪避', '#9ed6ff', 14);
        break;
      }
      case 'enemy_hit': {
        this.enemyLunge[slot] = 1;
        this.playerFlash = 1;
        if (!powerSaver) {
          this.shakeTrauma = Math.min(1, this.shakeTrauma + (ev.label ? 0.28 : 0.14));
        }
        if (ev.label) {
          this.addText(p.x, p.y - 58, ev.label, '#ff5c77', 16);
        } else if (ev.value !== undefined) {
          this.addText(p.x, p.y - 54, `-${formatNum(ev.value)}`, '#eb7365', 14);
        }
        break;
      }
      case 'enemy_death': {
        if (!powerSaver) {
          this.spawnBurst(e.x, e.y - 20, '#e6dfd1', 18, 135);
          this.rings.push({ x: e.x, y: e.y - 14, radius: 8, maxRadius: 52, color: '#4eb89d', life: 0, maxLife: 0.38 });
        }
        if (ev.label) {
          this.addText(e.x, e.y - 30, ev.label, '#73d9b8', 13);
        }
        break;
      }
      case 'loot_drop': {
        const col = RARITIES[ev.rarity ?? 0].color;
        if (!powerSaver) {
          this.rings.push({ x: e.x, y: e.y + 2, radius: 8, maxRadius: 50, color: col, life: 0, maxLife: 0.48 });
          this.spawnBurst(e.x, e.y - 10, col, 12, 115);
        }
        if (ev.label) {
          this.addText(e.x, e.y - 78, `✦ ${ev.label}`, col, (ev.rarity ?? 0) >= 3 ? 16 : 13);
        }
        break;
      }
      case 'breakthrough': {
        this.breakthroughFlash = powerSaver ? 0.6 : 1;
        if (!powerSaver) {
          this.shakeTrauma = 0.85;
          this.createBolt(p.x, p.y - 24, '#ffd778');
          this.rings.push(
            { x: p.x, y: p.y - 20, radius: 10, maxRadius: 120, color: '#ffd778', life: 0, maxLife: 0.72 },
            { x: p.x, y: p.y - 20, radius: 6, maxRadius: 86, color: '#58e0ba', life: 0, maxLife: 0.6 }
          );
          this.spawnBurst(p.x, p.y - 30, '#ffd778', 34, 210);
        }
        this.addText(this.width * 0.5, this.height * 0.34, ev.label ?? '境界突破！', '#ffe082', 24);
        break;
      }
      case 'breakthrough_fail': {
        this.playerFlash = 1;
        if (!powerSaver) {
          this.shakeTrauma = 0.75;
          this.createBolt(p.x, p.y - 24, '#ff6b5e');
          this.rings.push({ x: p.x, y: p.y - 20, radius: 8, maxRadius: 92, color: '#de6352', life: 0, maxLife: 0.55 });
          this.spawnBurst(p.x, p.y - 26, '#eb7365', 22, 175);
        }
        this.addText(this.width * 0.5, this.height * 0.34, ev.label ?? '渡劫失败', '#ff8c80', 21);
        break;
      }
      case 'player_recover': {
        if (!powerSaver) {
          this.rings.push({ x: p.x, y: p.y - 18, radius: 10, maxRadius: 60, color: '#58e0ba', life: 0, maxLife: 0.45 });
        }
        this.addText(p.x, p.y - 56, '调息圆满', '#6de0a8', 15);
        break;
      }
    }
  }

  private clearHeavyVfx(): void {
    if (this.particles.length > 0) this.particles.length = 0;
    if (this.bolts.length > 0) this.bolts.length = 0;
    if (this.rainSwords.length > 0) this.rainSwords.length = 0;
    if (this.rings.length > 0) this.rings.length = 0;
    if (this.crescentWaves.length > 0) this.crescentWaves.length = 0;
    if (this.lotusBlooms.length > 0) this.lotusBlooms.length = 0;
    if (this.flamePillars.length > 0) this.flamePillars.length = 0;
    if (this.skyPortals.length > 0) this.skyPortals.length = 0;
    if (this.crossSlashes.length > 0) this.crossSlashes.length = 0;
    if (this.homingOrbs.length > 0) this.homingOrbs.length = 0;
    if (this.iceSpikes.length > 0) this.iceSpikes.length = 0;
    if (this.meteors.length > 0) this.meteors.length = 0;
  }

  private update(dt: number, powerSaver: boolean): void {
    this.elapsed += dt;
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.5);
    for (let i = 0; i < 4; i += 1) {
      this.enemyFlash[i] = Math.max(0, this.enemyFlash[i] - dt * 5.5);
      this.enemyRecoil[i] = Math.max(0, this.enemyRecoil[i] - dt * 6.5);
      this.enemyLunge[i] = Math.max(0, this.enemyLunge[i] - dt * 5.5);
    }
    this.playerLunge = Math.max(0, this.playerLunge - dt * 6.0);
    this.playerFlash = Math.max(0, this.playerFlash - dt * 5.0);
    this.petLunge = Math.max(0, this.petLunge - dt * 5.5);
    this.breakthroughFlash = Math.max(0, this.breakthroughFlash - dt * 1.4);

    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const t = this.texts[i];
      t.life += dt;
      t.y += t.vy * dt;
      t.vy *= 0.96;
      if (t.life >= t.maxLife) this.texts.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i -= 1) {
      this.slashes[i].life += dt;
      if (this.slashes[i].life >= this.slashes[i].maxLife) this.slashes.splice(i, 1);
    }

    if (powerSaver) {
      this.clearHeavyVfx();
      if (this.texts.length > 6) {
        this.texts.splice(0, this.texts.length - 6);
      }
      return;
    }

    for (const m of this.motes) {
      m.y -= m.speedY * dt;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = Math.random();
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      if (pt.life >= pt.maxLife) this.particles.splice(i, 1);
    }

    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      this.bolts[i].life += dt;
      if (this.bolts[i].life >= this.bolts[i].maxLife) this.bolts.splice(i, 1);
    }

    for (let i = this.rainSwords.length - 1; i >= 0; i -= 1) {
      const s = this.rainSwords[i];
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life >= s.maxLife) this.rainSwords.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i];
      r.life += dt;
      r.radius = (r.life / r.maxLife) * r.maxRadius;
      if (r.life >= r.maxLife) this.rings.splice(i, 1);
    }

    for (let i = this.crescentWaves.length - 1; i >= 0; i -= 1) {
      const wv = this.crescentWaves[i];
      wv.life += dt;
      wv.x += wv.vx * dt;
      wv.y += wv.vy * dt;
      if (wv.life >= wv.maxLife) this.crescentWaves.splice(i, 1);
    }

    for (let i = this.lotusBlooms.length - 1; i >= 0; i -= 1) {
      this.lotusBlooms[i].life += dt;
      if (this.lotusBlooms[i].life >= this.lotusBlooms[i].maxLife) this.lotusBlooms.splice(i, 1);
    }

    for (let i = this.flamePillars.length - 1; i >= 0; i -= 1) {
      this.flamePillars[i].life += dt;
      if (this.flamePillars[i].life >= this.flamePillars[i].maxLife) this.flamePillars.splice(i, 1);
    }

    for (let i = this.skyPortals.length - 1; i >= 0; i -= 1) {
      this.skyPortals[i].life += dt;
      if (this.skyPortals[i].life >= this.skyPortals[i].maxLife) this.skyPortals.splice(i, 1);
    }

    for (let i = this.crossSlashes.length - 1; i >= 0; i -= 1) {
      this.crossSlashes[i].life += dt;
      if (this.crossSlashes[i].life >= this.crossSlashes[i].maxLife) this.crossSlashes.splice(i, 1);
    }

    for (let i = this.homingOrbs.length - 1; i >= 0; i -= 1) {
      this.homingOrbs[i].life += dt;
      if (this.homingOrbs[i].life >= this.homingOrbs[i].maxLife) this.homingOrbs.splice(i, 1);
    }

    for (let i = this.iceSpikes.length - 1; i >= 0; i -= 1) {
      this.iceSpikes[i].life += dt;
      if (this.iceSpikes[i].life >= this.iceSpikes[i].maxLife) this.iceSpikes.splice(i, 1);
    }

    for (let i = this.meteors.length - 1; i >= 0; i -= 1) {
      this.meteors[i].life += dt;
      if (this.meteors[i].life >= this.meteors[i].maxLife) this.meteors.splice(i, 1);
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

    ctx.save();
    if (this.shakeTrauma > 0.01) {
      const mag = this.shakeTrauma * this.shakeTrauma * 9;
      ctx.translate(this.px((Math.random() - 0.5) * mag), this.px((Math.random() - 0.5) * mag));
    }

    this.drawPixelBackground(theme, w, h, powerSaver);

    // 秘境专属像素天气与灵气微粒（省电模式跳过以极致降低每帧开销）
    if (!powerSaver) {
      const u = this.getArtPx();
      for (const m of this.motes) {
        const isFalling =
          theme.weather === 'snow' || theme.weather === 'petals' || theme.weather === 'blood';
        const yFrac = isFalling ? 1 - m.y : m.y;
        const driftAmp = theme.weather === 'petals' ? 24 : theme.weather === 'snow' ? 18 : 14;
        const mx = snapU((m.x * w + Math.sin(this.elapsed * m.drift + m.phase) * driftAmp + w) % w, u);
        const my = snapU(yFrac * h, u);
        const alpha = 0.28 + 0.36 * Math.sin(this.elapsed * 2 + m.phase);
        ctx.globalAlpha = Math.max(0.12, alpha);

        if (theme.weather === 'snow') {
          ctx.fillStyle = '#e8f8ff';
          ctx.fillRect(mx, my, u, u);
          if (m.size > 2.4) ctx.fillRect(mx + u, my, u, u);
        } else if (theme.weather === 'petals') {
          ctx.fillStyle = theme.accent;
          ctx.fillRect(mx, my, u * 2, u);
          ctx.fillStyle = '#fff0f7';
          ctx.fillRect(mx + u, my + u, u, u);
        } else if (theme.weather === 'blood') {
          ctx.fillStyle = '#ff4868';
          ctx.fillRect(mx, my, u, u * 2);
        } else if (theme.weather === 'bubbles') {
          ctx.fillStyle = theme.accent;
          ctx.fillRect(mx, my, u * 2, u * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(mx, my, u, u);
        } else if (theme.weather === 'embers') {
          ctx.fillStyle = m.size > 2.3 ? '#ffe082' : theme.accent;
          ctx.fillRect(mx, my, u, u);
        } else if (m.size > 2.7 && Math.sin(this.elapsed * 3.5 + m.phase) > 0.35) {
          drawPixelSparkU(ctx, mx, my, 1, u, theme.accent, '#ffffff');
        } else {
          ctx.fillStyle = theme.accent;
          ctx.fillRect(mx, my, u, u);
        }
      }
      ctx.globalAlpha = 1;
    }

    this.drawCultivator();
    this.drawActivePet();

    // 按纵深顺序绘制全部存活妖兽（后排先画、前排后画）
    const primary = getPrimaryEnemy(this.engine.runtime.enemies);
    const drawOrder = [...this.engine.runtime.enemies]
      .filter((e) => e.hp > 0)
      .sort((a, b) => this.getEnemyAnchor(a.slotIndex).y - this.getEnemyAnchor(b.slotIndex).y);
    for (const enemy of drawOrder) {
      this.drawEnemy(enemy, primary?.id === enemy.id);
    }

    // 历练循环（自动推关 / 自动重刷）2s 过渡等待 / 推图跨层 0.5s 过渡提示牌
    const transTimer = this.engine.runtime.floorTransitionTimer ?? 0;
    if (ch && (ch.respawnTimer ?? 0) > 0) {
      const boxW = Math.min(260, w * 0.62);
      const boxH = 38;
      const bx = (w - boxW) / 2;
      const by = h * 0.42 - boxH / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(10, 18, 22, 0.84)';
      ctx.strokeStyle = ch.autoNext ? 'rgba(242, 193, 90, 0.65)' : 'rgba(130, 217, 155, 0.62)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 9);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 14px "JetBrains Mono", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ch.autoNext ? '#ffe299' : '#9ef5b8';
      ctx.fillText(
        ch.autoNext
          ? `即将进入第 ${ch.stage} 阶 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`
          : `秘境妖王复活中 · ${(ch.respawnTimer ?? 0).toFixed(1)}s`,
        w / 2,
        by + boxH / 2
      );
      ctx.restore();
    } else if (!ch && transTimer > 0 && this.engine.runtime.floorTransitionMode !== 'wave') {
      const isRepeat = this.engine.runtime.floorTransitionMode === 'repeat';
      const boxW = Math.min(250, w * 0.6);
      const boxH = 34;
      const bx = (w - boxW) / 2;
      const by = h * 0.42 - boxH / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(12, 18, 24, 0.78)';
      ctx.strokeStyle = isRepeat ? 'rgba(130, 217, 155, 0.58)' : 'rgba(242, 193, 90, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 8);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 13.5px "JetBrains Mono", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isRepeat ? '#9ef5b8' : '#ffe299';
      ctx.fillText(
        isRepeat ? `重整妖潮 · 第 ${this.engine.save.floor} 层` : `踏入第 ${this.engine.save.floor} 层`,
        w / 2,
        by + boxH / 2
      );
      ctx.restore();
    }

    this.drawEffects(powerSaver);

    if (this.breakthroughFlash > 0) {
      ctx.fillStyle = `rgba(242, 203, 107, ${this.breakthroughFlash * 0.24})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (this.texts.length > 0) {
      const textScale = Math.min(1.35, 0.85 + this.getStageScale() * 0.3);
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#080d10';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      let lastFontSize = -1;
      for (const t of this.texts) {
        const alpha = 1 - Math.pow(t.life / t.maxLife, 1.8);
        const tx = this.px(t.x);
        const ty = this.px(t.y);
        const fontSize = Math.round(t.size * textScale);
        if (fontSize !== lastFontSize) {
          ctx.font = `700 ${fontSize}px "JetBrains Mono", "PingFang SC", "Microsoft YaHei", monospace`;
          lastFontSize = fontSize;
        }
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.strokeText(t.text, tx, ty);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, tx, ty);
      }
      ctx.globalAlpha = 1;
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

  /** 秘境像素实景背景（未加载前自动回退像素色带山水） */
  private drawPixelBackground(
    theme: ReturnType<typeof getSecretRealmTheme>,
    w: number,
    h: number,
    powerSaver: boolean
  ): void {
    const ctx = this.ctx;
    const bgImg = spriteBank.getBackground(theme.realmIndex);
    if (bgImg) {
      const scale = Math.max(w / bgImg.naturalWidth, h / bgImg.naturalHeight);
      const dw = Math.ceil(bgImg.naturalWidth * scale);
      const dh = Math.ceil(bgImg.naturalHeight * scale);
      const dx = Math.floor((w - dw) / 2);
      // 底边锚定，保证底部像素石台始终稳稳承托角色脚底
      const dy = Math.floor(h - dh);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bgImg, dx, dy, dw, dh);
      ctx.restore();

      // 若未存在该秘境专属贴图，叠加秘境氛围色罩与压边，保证 20 大秘境视觉各异
      if (theme.bgTint && !spriteBank.hasDirectBackground(theme.realmIndex)) {
        ctx.fillStyle = theme.bgTint;
        ctx.fillRect(0, 0, w, h);
      }

      // 轻微暗角压边，提升前景角色、血条与伤害飘字对比度
      ctx.fillStyle = 'rgba(8, 13, 16, 0.24)';
      ctx.fillRect(0, 0, w, 24);
      ctx.fillStyle = 'rgba(8, 13, 16, 0.14)';
      ctx.fillRect(0, 24, w, h - 24);
    } else {
      // 像素色带天空兜底
      const bands = 8;
      const bandH = Math.ceil(h / bands);
      for (let i = 0; i < bands; i += 1) {
        ctx.fillStyle = i < bands / 2 ? theme.skyTop : theme.skyBottom;
        ctx.fillRect(0, i * bandH, w, bandH);
      }
      // 像素冷月
      const moonX = this.px(w * 0.58);
      const moonY = this.px(h * 0.22);
      ctx.fillStyle = 'rgba(242, 236, 218, 0.16)';
      ctx.fillRect(moonX - 24, moonY - 24, 48, 48);
      ctx.fillStyle = 'rgba(242, 236, 218, 0.85)';
      ctx.fillRect(moonX - 12, moonY - 12, 24, 24);

      this.drawMountainLayer(theme.mountainFar, h * 0.62, 34, 0.0045, this.elapsed * 0.08);
      this.drawMountainLayer(theme.mountainNear, h * 0.76, 26, 0.007, this.elapsed * 0.16);
      const groundY = this.px(h * 0.8);
      ctx.fillStyle = '#0e171b';
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = 'rgba(230, 223, 209, 0.18)';
      ctx.fillRect(0, groundY, w, 2);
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
    color: string,
    baseY: number,
    amp: number,
    freq: number,
    phase: number
  ): void {
    const ctx = this.ctx;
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

  private drawCultivator(): void {
    const ctx = this.ctx;
    const s = this.getStageScale();
    const anchor = this.getPlayerAnchor();
    const recovering = this.engine.runtime.recoveringTimer > 0;
    const bob = Math.sin(this.elapsed * 2.8) * 3.5 * s;
    const x = anchor.x + this.playerLunge * 18 * s;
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

    if (this.engine.runtime.playerShield > 0 || recovering) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      drawPixelCircleU(ctx, x, y - 24 * s, 38 * s, u, '#6de0a8', true);
      ctx.globalAlpha = 0.28;
      drawPixelCircleU(ctx, x, y - 24 * s, 34 * s, u, '#8ff7c8', false);
      ctx.restore();
    }

    // 精修像素飞剑编队（1:1 匹配角色像素密度）
    const swordCount = Math.min(5, 1 + Math.floor(major / 2) + (weaponRarity >= 3 ? 1 : 0));
    const swordStamp = getPixelSwordStamp(auraColor);
    const swW = swordStamp.width * u;
    const swH = swordStamp.height * u;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < swordCount; i += 1) {
      const spread = (i - (swordCount - 1) / 2) * 14 * s;
      const sx = snapU(x - 36 * s - Math.abs(spread) * 0.28 + this.playerLunge * 26 * s, u);
      const sy = snapU(y - 34 * s + spread + Math.sin(this.elapsed * 4 + i) * 3 * s, u);
      ctx.drawImage(swordStamp, sx - Math.floor(swW / 2), sy - Math.floor(swH / 2), swW, swH);
    }
    ctx.restore();

    const skinImg = spriteBank.getSprite(skin.spriteKey);
    const heroImg = skinImg ?? spriteBank.getSprite('player');
    const heroFlashKey = skinImg ? skin.spriteKey : 'player';
    if (heroImg) {
      const heroSize = Math.round(88 * s);
      const hx = this.px(x - heroSize / 2);
      const hy = this.px(y + 18 * s - heroSize);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(heroImg, hx, hy, heroSize, heroSize);
      if (this.playerFlash > 0.2) {
        const flash = spriteBank.getFlashSilhouette(heroFlashKey);
        if (flash) {
          ctx.globalAlpha = Math.min(0.82, this.playerFlash);
          ctx.drawImage(flash, hx, hy, heroSize, heroSize);
        }
      }
      ctx.restore();
    } else {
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
    }

    if (recovering) {
      ctx.font = '600 12px "PingFang SC", sans-serif';
      ctx.fillStyle = '#6de0a8';
      ctx.textAlign = 'center';
      ctx.fillText(`调息中 ${this.engine.runtime.recoveringTimer.toFixed(1)}s`, x, y - 72);
    }

    ctx.restore();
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
      [58, -74],
      [-52, -78],
      [14, -108],
      [-26, -112],
      [62, -118],
    ];
    const s = this.getStageScale();
    const p = this.getPlayerAnchor();
    const ctx = this.ctx;
    const u = this.getArtPx();

    activeList.forEach((petId, idx) => {
      const meta = PETS[petId];
      const [ox, oy] = offsets[idx % offsets.length];
      const x = this.px(p.x + ox * s + this.petLunge * 26 * s);
      const y = this.px(p.y + oy * s + Math.sin(this.elapsed * 3.8 + 0.7 + idx * 1.9) * 5 * s);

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

  private drawEnemy(enemy: EnemyState, isPrimary: boolean): void {
    const ctx = this.ctx;
    const st = this.getStageScale();
    const slot = Math.max(0, Math.min(3, enemy.slotIndex));
    const anchor = this.getEnemyAnchor(slot);
    const scale = (enemy.isBoss ? 1.28 : 0.88) * st;
    const bob = Math.sin(this.elapsed * 3.1 + slot * 1.4) * 3.5 * st;
    const x = anchor.x + this.enemyRecoil[slot] * 12 * st - this.enemyLunge[slot] * 18 * st;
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

    // 脚下像素阶梯阴影
    ctx.fillStyle = enemy.isBoss ? 'rgba(180, 56, 48, 0.35)' : 'rgba(8, 12, 16, 0.52)';
    ctx.fillRect(-24, 28, 48, 6);
    ctx.fillRect(-18, 26, 36, 10);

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

    const monsterImg = spriteBank.getVariant(
      enemy.spriteId,
      enemy.paletteHue ?? 0,
      enemy.paletteSat ?? 1
    );

    if (monsterImg) {
      const baseSize = 84;
      const mx = Math.round(-baseSize / 2);
      const my = Math.round(32 - baseSize);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(monsterImg, mx, my, baseSize, baseSize);
      if (this.enemyFlash[slot] > 0.25) {
        const flash = spriteBank.getFlashSilhouette(enemy.spriteId);
        if (flash) {
          ctx.globalAlpha = Math.min(0.84, this.enemyFlash[slot]);
          ctx.drawImage(flash, mx, my, baseSize, baseSize);
        }
      }
      ctx.restore();
    } else {
      const bodyFill = this.enemyFlash[slot] > 0.25 ? '#fff3dc' : enemy.color;
      ctx.fillStyle = bodyFill;
      ctx.strokeStyle = bodyFill;
      this.drawMonsterGeometry(ctx, enemy.shape, this.elapsed + slot * 1.1);
    }

    if (enemy.debuffVulnTimer > 0) {
      drawPixelCircleU(ctx, 0, -4, 34, 1.5, '#8fd0ff', true);
    }
    if (enemy.freezeTimer > 0) {
      drawPixelIceCage(ctx, 1.5);
    }
    ctx.restore();

    // 像素风血条 + 妖兽名称标牌（随画布等比缩放）
    const barW = Math.round((enemy.isBoss ? 72 : 52) * Math.min(1.4, st));
    const barY = Math.round((enemy.isBoss ? -66 : -48) * st);
    const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    const bx = this.px(-barW / 2);
    const by = this.px(barY);
    ctx.fillStyle = '#080c10';
    ctx.fillRect(bx - 2, by - 2, barW + 4, 8);
    ctx.fillStyle = '#1b262c';
    ctx.fillRect(bx, by, barW, 4);
    const fillW = Math.max(ratio > 0 ? 2 : 0, Math.round((barW * ratio) / 2) * 2);
    ctx.fillStyle = enemy.isBoss ? '#f06b60' : '#d96b59';
    ctx.fillRect(bx, by, fillW, 4);
    ctx.fillStyle = enemy.isBoss ? '#ffa69e' : '#f29a8a';
    ctx.fillRect(bx, by, fillW, 2);

    // 妖王 / 镇妖至尊 / 异变精英 / 主锁定目标显示像素名称与稀有度头衔
    if (enemy.isBoss || enemy.isMutant || isPrimary) {
      const rMeta = MONSTER_RARITIES[enemy.monsterRarity];
      const prefix =
        enemy.monsterRarity === 'sovereign'
          ? '【镇妖至尊】'
          : enemy.monsterRarity === 'ancient'
            ? '【古神】'
            : enemy.isBoss
              ? '【妖王】'
              : enemy.isMutant
                ? '【异变】'
                : enemy.monsterRarity === 'elite'
                  ? '【精英】'
                  : '';
      const label = `${prefix}${enemy.name}`;
      const nameSize = Math.round((enemy.isBoss ? 12 : 11) * Math.min(1.3, 0.85 + st * 0.28));
      ctx.font = `700 ${nameSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#080d10';
      ctx.fillText(label, 1, by - 5);
      ctx.fillText(label, -1, by - 6);
      ctx.fillStyle = enemy.isMutant ? '#74fff0' : enemy.isBoss ? rMeta.color : '#d8ece6';
      ctx.fillText(label, 0, by - 6);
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

  private drawEffects(powerSaver: boolean): void {
    const ctx = this.ctx;
    const st = this.getStageScale();
    const u = this.getArtPx();

    if (powerSaver) {
      // 省电模式仅绘制基础弧斩反馈，跳过所有重型粒子、雷电、火柱、剑雨、星阵与陨星
      for (const s of this.slashes) {
        const alpha = 1 - s.life / s.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        drawTaperedPixelArc(ctx, s.x, s.y, s.radius * st, s.angle, 0.92, u, s.color, '#ffffff');
        ctx.restore();
      }
      return;
    }

    // 5 & 8. 1u 精细像素天空法阵门（万剑归宗 / 太虚星陨）
    for (const sp of this.skyPortals) {
      const p = sp.life / sp.maxLife;
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.92);
      drawPixelEllipseRingU(ctx, sp.x, sp.y, sp.radius * 1.55 * st, sp.radius * 0.36 * st, u, sp.color, this.elapsed * 2.4, false);
      drawPixelEllipseRingU(ctx, sp.x, sp.y, sp.radius * 1.1 * st, sp.radius * 0.25 * st, u, '#fff5cc', -this.elapsed * 3.1, true);
      ctx.restore();
    }

    // 3. 太虚吐纳：1u 精修八瓣青莲法阵 + 细巧像素回血十字
    for (const lb of this.lotusBlooms) {
      const p = lb.life / lb.maxLife;
      const alpha = 1 - Math.pow(p, 1.5);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.94);
      drawPixelLotus(ctx, lb.x, lb.y, p, st, u);
      ctx.restore();
    }

    // 4. 红莲业火：4 阶明暗雕塑感 1u 像素火舌（与角色同像素精度）
    for (const fp of this.flamePillars) {
      const p = fp.life / fp.maxLife;
      const alpha = 1 - Math.pow(p, 1.35);
      const h = (48 + Math.sin(p * Math.PI) * 26) * st;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.94);
      drawPixelFlamePillar(ctx, fp.x, fp.y, h, this.elapsed, u);
      ctx.restore();
    }

    // 7. 玄冰镇狱：4 阶棱面 1u 像素冰晶锥
    for (const ic of this.iceSpikes) {
      const p = ic.life / ic.maxLife;
      const rise = Math.min(1, p / 0.22);
      const alpha = p < 0.7 ? 0.95 : (1 - p) / 0.3;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawPixelIceSpikes(ctx, ic.x, ic.y, rise, st, u);
      ctx.restore();
    }

    // 1. 青莲剑诀：4 阶明暗 + 尾焰抖动像素月牙剑气波
    for (const wv of this.crescentWaves) {
      const alpha = 1 - wv.life / wv.maxLife;
      const ang = Math.atan2(wv.vy, wv.vx);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawPixelCrescentWave(ctx, wv.x, wv.y, wv.size * st, ang, u, wv.color);
      ctx.restore();
    }

    // 6. 嗜血魔剑：两端收尖 1u 猩红十字斩 + 6×6 精修像素血珠
    for (const cs of this.crossSlashes) {
      const alpha = 1 - cs.life / cs.maxLife;
      const halfLen = cs.size * st * (0.78 + (cs.life / cs.maxLife) * 0.42) * 0.62;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawTaperedPixelCrossSlash(ctx, cs.x, cs.y, halfLen, u, cs.color);
      ctx.restore();
    }

    const orbStamp = getBloodOrbStamp();
    for (const orb of this.homingOrbs) {
      if (orb.life < 0) continue;
      const t = orb.life / orb.maxLife;
      const inv = 1 - t;
      const ox = snapU(inv * inv * orb.sx + 2 * inv * t * ((orb.sx + orb.tx) * 0.5) + t * t * orb.tx, u);
      const oy = snapU(inv * inv * orb.sy + 2 * inv * t * orb.ctrlY + t * t * orb.ty, u);
      // 细巧 1u 拖尾像素点
      for (let k = 1; k <= 3; k += 1) {
        const tk = Math.max(0, t - k * 0.05);
        const ik = 1 - tk;
        const tx = snapU(ik * ik * orb.sx + 2 * ik * tk * ((orb.sx + orb.tx) * 0.5) + tk * tk * orb.tx, u);
        const ty = snapU(ik * ik * orb.sy + 2 * ik * tk * orb.ctrlY + tk * tk * orb.ty, u);
        ctx.fillStyle = k === 1 ? '#ff5c77' : '#a8223d';
        ctx.fillRect(tx, ty, u, u);
      }
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const ow = orbStamp.width * u;
      const oh = orbStamp.height * u;
      ctx.drawImage(orbStamp, ox - Math.floor(ow / 2), oy - Math.floor(oh / 2), ow, oh);
      ctx.restore();
    }

    // 8. 太虚星陨：14×14 精修像素星陨石图章 + 细密星尘彗尾
    const meteorStamp = getMeteorStamp();
    for (const mt of this.meteors) {
      if (mt.life < 0) continue;
      const t = mt.life / mt.maxLife;
      const mx = mt.sx + (mt.tx - mt.sx) * t;
      const my = mt.sy + (mt.ty - mt.sy) * t;
      const tailX = mx - (mt.tx - mt.sx) * 0.32;
      const tailY = my - (mt.ty - mt.sy) * 0.32;
      ctx.save();
      drawPixelLineU(ctx, tailX, tailY, mx, my, u, 3, '#6f48b8');
      drawPixelLineU(ctx, tailX + (mx - tailX) * 0.25, tailY + (my - tailY) * 0.25, mx, my, u, 2, '#c79eff');
      drawPixelLineU(ctx, tailX + (mx - tailX) * 0.55, tailY + (my - tailY) * 0.55, mx, my, u, 1, '#fff5cc');
      // 彗尾周边星尘像素火花
      for (let k = 1; k <= 4; k += 1) {
        const f = k / 5;
        const sx = snapU(tailX + (mx - tailX) * f + (k % 2 === 0 ? 3 : -3) * u, u);
        const sy = snapU(tailY + (my - tailY) * f + (k % 2 === 0 ? -2 : 2) * u, u);
        ctx.fillStyle = k % 2 === 0 ? '#ffd778' : '#d6b8ff';
        ctx.fillRect(sx, sy, u, u);
      }
      ctx.imageSmoothingEnabled = false;
      const mw = meteorStamp.width * u;
      const mh = meteorStamp.height * u;
      ctx.drawImage(meteorStamp, snapU(mx, u) - Math.floor(mw / 2), snapU(my, u) - Math.floor(mh / 2), mw, mh);
      ctx.restore();
    }

    // 普攻 / 连击：两端收尖 1u 精细像素弧斩
    for (const s of this.slashes) {
      const alpha = 1 - s.life / s.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawTaperedPixelArc(ctx, s.x, s.y, s.radius * st, s.angle, 0.92, u, s.color, '#ffffff');
      ctx.restore();
    }

    // 九霄引雷 / 渡劫天雷：1u 精细分支像素闪电
    for (const b of this.bolts) {
      const alpha = 1 - b.life / b.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawPixelLightning(ctx, b.points, u, b.color);
      ctx.restore();
    }

    // 万剑归宗：精修像素飞剑图章雨 + 1u 剑光尾迹
    for (const rs of this.rainSwords) {
      const alpha = 1 - rs.life / rs.maxLife;
      const mag = Math.hypot(rs.vx, rs.vy) || 1;
      const ux = rs.vx / mag;
      const uy = rs.vy / mag;
      const stamp = getPixelSwordStamp(rs.color);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      drawPixelLineU(ctx, rs.x - ux * 20 * st, rs.y - uy * 20 * st, rs.x, rs.y, u, 1, rs.color);
      ctx.translate(snapU(rs.x, u), snapU(rs.y, u));
      ctx.rotate(Math.atan2(rs.vy, rs.vx));
      ctx.imageSmoothingEnabled = false;
      const sw = stamp.width * u;
      const sh = stamp.height * u;
      ctx.drawImage(stamp, -Math.floor(sw / 2), -Math.floor(sh / 2), sw, sh);
      ctx.restore();
    }

    // 1u 精细像素冲击波环
    for (const r of this.rings) {
      const alpha = 1 - r.life / r.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha * 0.88);
      drawPixelCircleU(ctx, r.x, r.y, r.radius * st, u, r.color, false);
      ctx.restore();
    }

    // 1u 精细像素粒子与星芒
    for (const pt of this.particles) {
      const alpha = 1 - pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      if (pt.size > 3.2) {
        drawPixelSparkU(ctx, pt.x, pt.y, 1, u, pt.color, '#ffffff');
      } else {
        ctx.fillStyle = pt.color;
        ctx.fillRect(snapU(pt.x, u), snapU(pt.y, u), u, u);
      }
      ctx.restore();
    }
  }
}
