import { getPrimaryEnemy } from '../game/combat';
import { getRealmMajorIndexByLevel, getSecretRealmTheme, PETS, RARITIES } from '../game/data';
import type { GameEngine } from '../game/engine';
import type { EnemyState, VisualEvent } from '../game/types';
import { formatNum } from '../ui/format';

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
  private rafId: number | null = null;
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

    for (let i = 0; i < 32; i += 1) {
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
    const rect = parent.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(170, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const loop = (now: number): void => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      if (!this.engine.isDisguised()) {
        this.update(dt);
        this.draw();
      }
      this.rafId = window.requestAnimationFrame(loop);
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubVisual?.();
    this.resizeObserver?.disconnect();
  }

  private getPlayerAnchor(): { x: number; y: number } {
    return { x: this.width * 0.21, y: this.height * 0.68 };
  }

  /** 1vN 右侧妖兽编队 4 站位（前排主攻 + 上中下三路合围） */
  private getEnemyAnchor(slotIndex: number): { x: number; y: number } {
    const coords: Array<[number, number]> = [
      [0.64, 0.67],
      [0.77, 0.56],
      [0.79, 0.75],
      [0.89, 0.64],
    ];
    const [rx, ry] = coords[Math.max(0, Math.min(3, slotIndex))];
    return { x: this.width * rx, y: this.height * ry };
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed = 110): void {
    for (let i = 0; i < count; i += 1) {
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
    const p = this.getPlayerAnchor();
    const slot = Math.max(0, Math.min(3, ev.targetSlot ?? 0));
    const e = this.getEnemyAnchor(slot);
    const weaponRarity = this.engine.save.equipped.weapon?.rarity ?? 0;
    const swordColor = ev.color ?? (weaponRarity >= 2 ? RARITIES[weaponRarity].color : '#63d6b8');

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
        this.shakeTrauma = Math.min(1, this.shakeTrauma + (ev.isCrit ? 0.25 : 0.08));
        this.slashes.push({
          x: e.x,
          y: e.y - 20,
          radius: ev.isCrit ? 40 : 30,
          angle: -0.6 + (Math.random() - 0.5) * 0.8,
          color: ev.isCrit ? '#f2c15a' : swordColor,
          life: 0,
          maxLife: 0.22,
          width: ev.isCrit ? 4 : 2.8,
        });
        this.spawnBurst(e.x, e.y - 20, ev.isCrit ? '#f2c15a' : swordColor, ev.isCrit ? 10 : 5, 110);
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
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.18);
        this.slashes.push(
          { x: e.x, y: e.y - 26, radius: 34, angle: 0.45, color: '#68f0cf', life: 0, maxLife: 0.22, width: 3.2 },
          { x: e.x, y: e.y - 16, radius: 32, angle: -0.55, color: '#f2c15a', life: 0, maxLife: 0.22, width: 2.8 }
        );
        this.spawnBurst(e.x, e.y - 20, '#68f0cf', 8, 120);
        this.addText(e.x + 10, e.y - 60, ev.label ?? `连击 ${ev.value ?? ''}`, '#79f5d7', 15);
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
        // 1. 青莲剑诀：双道高速青莲月牙剑气波从修士斩向敌阵
        this.playerLunge = 1.4;
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.34);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        const lead = this.getEnemyAnchor(targets[0]);
        const dx = lead.x - p.x;
        const dy = lead.y - p.y;
        this.crescentWaves.push(
          { x: p.x + 26, y: p.y - 28, vx: dx * 2.9, vy: dy * 2.9 - 18, size: 42, color: '#58e8bf', life: 0, maxLife: 0.34 },
          { x: p.x + 12, y: p.y - 16, vx: dx * 2.5, vy: dy * 2.5 + 14, size: 34, color: '#f2c15a', life: 0, maxLife: 0.38 }
        );
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          this.spawnBurst(anchor.x, anchor.y - 22, '#6df2cb', 10, 140);
        });
        break;
      }
      case 'skill_thunder': {
        // 2. 九霄引雷：天穹主雷劈落 + 妖兽间连锁锯齿电弧
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.52);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        const first = this.getEnemyAnchor(targets[0]);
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
        this.lotusBlooms.push({ x: p.x, y: p.y + 10, life: 0, maxLife: 0.95 });
        this.rings.push({ x: p.x, y: p.y - 18, radius: 12, maxRadius: 72, color: '#5ec28f', life: 0, maxLife: 0.55 });
        this.spawnBurst(p.x, p.y - 22, '#78f0ba', 16, 85);
        this.addText(p.x, p.y - 68, ev.label ?? '太虚吐纳', '#6de0a8', 15);
        break;
      }
      case 'skill_flame': {
        // 4. 红莲业火：每只妖兽脚下燃起红莲业火柱与火星
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.42);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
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
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.62);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
        this.skyPortals.push({ x: this.width * 0.58, y: 26, radius: 44, color: '#f2c15a', life: 0, maxLife: 0.72 });
        targets.forEach((s) => {
          const anchor = this.getEnemyAnchor(s);
          for (let i = 0; i < 5; i += 1) {
            this.rainSwords.push({
              x: anchor.x - 105 + i * 22 + (Math.random() - 0.5) * 14,
              y: 12 - i * 16,
              vx: 195,
              vy: 440,
              color: i % 2 === 0 ? '#f2c15a' : '#58e0ba',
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
        if (ev.label) this.addText(e.x, e.y - 64, ev.label, '#ff7a8a', 18);
        if (ev.value) this.addText(p.x, p.y - 66, `+${formatNum(ev.value)}血`, '#ff8fa0', 14);
        break;
      }
      case 'skill_frost': {
        // 7. 玄冰镇狱：妖兽脚下破土刺出尖锐冰锥 + 六角霜环
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.4);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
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
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.8);
        const targets = ev.targetSlots && ev.targetSlots.length > 0 ? ev.targetSlots : [0];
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
        this.rings.push({ x: p.x, y: p.y - 22, radius: 8, maxRadius: 46, color: '#8fd0ff', life: 0, maxLife: 0.35 });
        this.addText(p.x, p.y - 60, ev.label ?? '身法闪避', '#9ed6ff', 14);
        break;
      }
      case 'enemy_hit': {
        this.enemyLunge[slot] = 1;
        this.playerFlash = 1;
        this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.14);
        if (ev.value !== undefined) {
          this.addText(p.x, p.y - 54, `-${formatNum(ev.value)}`, '#eb7365', 14);
        }
        break;
      }
      case 'enemy_death': {
        this.spawnBurst(e.x, e.y - 20, '#e6dfd1', 18, 135);
        this.rings.push({ x: e.x, y: e.y - 14, radius: 8, maxRadius: 52, color: '#4eb89d', life: 0, maxLife: 0.38 });
        if (ev.label) {
          this.addText(e.x, e.y - 30, ev.label, '#73d9b8', 13);
        }
        break;
      }
      case 'loot_drop': {
        const col = RARITIES[ev.rarity ?? 0].color;
        this.rings.push({ x: e.x, y: e.y + 2, radius: 8, maxRadius: 50, color: col, life: 0, maxLife: 0.48 });
        this.spawnBurst(e.x, e.y - 10, col, 12, 115);
        if (ev.label) {
          this.addText(e.x, e.y - 78, `✦ ${ev.label}`, col, (ev.rarity ?? 0) >= 3 ? 16 : 13);
        }
        break;
      }
      case 'breakthrough': {
        this.breakthroughFlash = 1;
        this.shakeTrauma = 0.85;
        this.createBolt(p.x, p.y - 24, '#ffd778');
        this.rings.push(
          { x: p.x, y: p.y - 20, radius: 10, maxRadius: 120, color: '#ffd778', life: 0, maxLife: 0.72 },
          { x: p.x, y: p.y - 20, radius: 6, maxRadius: 86, color: '#58e0ba', life: 0, maxLife: 0.6 }
        );
        this.spawnBurst(p.x, p.y - 30, '#ffd778', 34, 210);
        this.addText(this.width * 0.5, this.height * 0.34, ev.label ?? '境界突破！', '#ffe082', 24);
        break;
      }
      case 'breakthrough_fail': {
        this.playerFlash = 1;
        this.shakeTrauma = 0.75;
        this.createBolt(p.x, p.y - 24, '#ff6b5e');
        this.rings.push({ x: p.x, y: p.y - 20, radius: 8, maxRadius: 92, color: '#de6352', life: 0, maxLife: 0.55 });
        this.spawnBurst(p.x, p.y - 26, '#eb7365', 22, 175);
        this.addText(this.width * 0.5, this.height * 0.34, ev.label ?? '渡劫失败', '#ff8c80', 21);
        break;
      }
      case 'player_recover': {
        this.rings.push({ x: p.x, y: p.y - 18, radius: 10, maxRadius: 60, color: '#58e0ba', life: 0, maxLife: 0.45 });
        this.addText(p.x, p.y - 56, '调息圆满', '#6de0a8', 15);
        break;
      }
    }
  }

  private update(dt: number): void {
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
    const theme = getSecretRealmTheme(this.engine.save.floor);

    ctx.save();
    if (this.shakeTrauma > 0.01) {
      const mag = this.shakeTrauma * this.shakeTrauma * 9;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, theme.skyTop);
    skyGrad.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-12, -12, w + 24, h + 24);

    // 冷月
    const moonX = w * 0.58;
    const moonY = h * 0.22;
    const moonHalo = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 80);
    moonHalo.addColorStop(0, 'rgba(236, 230, 210, 0.34)');
    moonHalo.addColorStop(0.45, 'rgba(236, 230, 210, 0.08)');
    moonHalo.addColorStop(1, 'rgba(236, 230, 210, 0)');
    ctx.fillStyle = moonHalo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 80, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(242, 236, 218, 0.85)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 16, 0, Math.PI * 2);
    ctx.fill();

    this.drawMountainLayer(theme.mountainFar, h * 0.62, 34, 0.0045, this.elapsed * 0.08);
    this.drawMistBand(theme.mist, h * 0.64, 24);
    this.drawMountainLayer(theme.mountainNear, h * 0.76, 26, 0.007, this.elapsed * 0.16);

    const groundY = h * 0.8;
    const groundGrad = ctx.createLinearGradient(0, groundY - 12, 0, h);
    groundGrad.addColorStop(0, 'rgba(13, 21, 24, 0.82)');
    groundGrad.addColorStop(1, '#0c1316');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundY - 6, w, h - groundY + 12);

    ctx.strokeStyle = 'rgba(230, 223, 209, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();

    for (const m of this.motes) {
      const mx = (m.x * w + Math.sin(this.elapsed * m.drift + m.phase) * 14 + w) % w;
      const my = m.y * h;
      const alpha = 0.25 + 0.35 * Math.sin(this.elapsed * 2 + m.phase);
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = Math.max(0.08, alpha);
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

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

    this.drawEffects();

    if (this.breakthroughFlash > 0) {
      ctx.fillStyle = `rgba(242, 203, 107, ${this.breakthroughFlash * 0.22})`;
      ctx.fillRect(0, 0, w, h);
    }

    for (const t of this.texts) {
      const alpha = 1 - Math.pow(t.life / t.maxLife, 1.8);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `700 ${t.size}px "Noto Serif SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10, 14, 17, 0.75)';
      ctx.fillText(t.text, t.x + 1.5, t.y + 1.5);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore();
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
    ctx.beginPath();
    ctx.moveTo(0, this.height);
    for (let x = 0; x <= this.width + 16; x += 16) {
      const y =
        baseY -
        Math.sin(x * freq + phase) * amp -
        Math.cos(x * freq * 2.1 - phase * 0.7) * (amp * 0.45);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(this.width, this.height);
    ctx.closePath();
    ctx.fill();
  }

  private drawMistBand(color: string, y: number, bandH: number): void {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, y - bandH, 0, y + bandH);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y - bandH, this.width, bandH * 2);
  }

  private drawCultivator(): void {
    const ctx = this.ctx;
    const anchor = this.getPlayerAnchor();
    const recovering = this.engine.runtime.recoveringTimer > 0;
    const bob = Math.sin(this.elapsed * 2.8) * 4.2;
    const x = anchor.x + this.playerLunge * 18;
    const y = anchor.y + bob;

    const major = getRealmMajorIndexByLevel(this.engine.save.playerLevel);
    const weaponRarity = this.engine.save.equipped.weapon?.rarity ?? 0;
    const auraColor = weaponRarity >= 2 ? RARITIES[weaponRarity].color : '#4eb89d';

    ctx.save();

    ctx.save();
    ctx.translate(x, anchor.y + 22);
    ctx.scale(1, 0.34);
    ctx.rotate(this.elapsed * 0.7);
    ctx.strokeStyle = recovering ? '#5ec28f' : auraColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 32 + major * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    if (this.engine.runtime.playerShield > 0 || recovering) {
      ctx.save();
      ctx.strokeStyle = '#6de0a8';
      ctx.fillStyle = 'rgba(94, 194, 143, 0.11)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y - 22, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const swordCount = Math.min(5, 1 + Math.floor(major / 2) + (weaponRarity >= 3 ? 1 : 0));
    for (let i = 0; i < swordCount; i += 1) {
      const spread = (i - (swordCount - 1) / 2) * 15;
      const sx = x - 26 - Math.abs(spread) * 0.35 + this.playerLunge * 26;
      const sy = y - 34 + spread + Math.sin(this.elapsed * 4 + i) * 3;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.12 + spread * 0.01);
      ctx.fillStyle = auraColor;
      ctx.shadowColor = auraColor;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(-10, -3);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-10, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const auraGrad = ctx.createRadialGradient(x, y - 24, 4, x, y - 24, 38);
    auraGrad.addColorStop(0, 'rgba(104, 217, 187, 0.24)');
    auraGrad.addColorStop(1, 'rgba(104, 217, 187, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(x, y - 24, 38, 0, Math.PI * 2);
    ctx.fill();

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

    if (recovering) {
      ctx.font = '600 12px "PingFang SC", sans-serif';
      ctx.fillStyle = '#6de0a8';
      ctx.textAlign = 'center';
      ctx.fillText(`调息中 ${this.engine.runtime.recoveringTimer.toFixed(1)}s`, x, y - 72);
    }

    ctx.restore();
  }

  private drawActivePet(): void {
    const petId = this.engine.save.activePet;
    if (!petId || (this.engine.save.pets[petId] ?? 0) <= 0) return;

    const meta = PETS[petId];
    const p = this.getPlayerAnchor();
    const ctx = this.ctx;
    const x = p.x + 48 + this.petLunge * 28;
    const y = p.y - 52 + Math.sin(this.elapsed * 3.8 + 0.7) * 5;

    ctx.save();
    ctx.translate(x, y);

    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    halo.addColorStop(0, `${meta.color}55`);
    halo.addColorStop(1, `${meta.color}00`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = meta.color;
    ctx.shadowColor = meta.color;
    ctx.shadowBlur = 8;

    if (petId === 'crane') {
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.quadraticCurveTo(0, -12, -12, -4);
      ctx.quadraticCurveTo(-4, 2, -10, 9);
      ctx.quadraticCurveTo(2, 6, 12, 0);
      ctx.fill();
    } else if (petId === 'fox') {
      ctx.beginPath();
      ctx.arc(0, 2, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-7, -3);
      ctx.lineTo(-9, -13);
      ctx.lineTo(-1, -6);
      ctx.moveTo(2, -6);
      ctx.lineTo(8, -13);
      ctx.lineTo(7, -2);
      ctx.fill();
    } else if (petId === 'turtle') {
      ctx.beginPath();
      ctx.ellipse(0, 2, 12, 8, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(12, 6);
      ctx.lineTo(-12, 6);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(14, -2);
      ctx.quadraticCurveTo(4, -12, -8, -4);
      ctx.quadraticCurveTo(-15, 2, -10, 10);
      ctx.quadraticCurveTo(2, 8, 14, -2);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0e1619';
    ctx.beginPath();
    ctx.arc(4, -1, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEnemy(enemy: EnemyState, isPrimary: boolean): void {
    const ctx = this.ctx;
    const slot = Math.max(0, Math.min(3, enemy.slotIndex));
    const anchor = this.getEnemyAnchor(slot);
    const scale = enemy.isBoss ? 1.28 : 0.86;
    const bob = Math.sin(this.elapsed * 3.1 + slot * 1.4) * 4;
    const x = anchor.x + this.enemyRecoil[slot] * 12 - this.enemyLunge[slot] * 18;
    const y = anchor.y + bob;

    ctx.save();
    ctx.translate(x, y - 20);

    // 主锁定目标脚下灵环
    if (isPrimary) {
      ctx.save();
      ctx.translate(0, 28 * scale);
      ctx.scale(1, 0.34);
      ctx.strokeStyle = enemy.isBoss ? '#f06b60' : '#4eb89d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 32 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.scale(scale, scale);

    ctx.save();
    ctx.translate(0, 30);
    ctx.scale(1, 0.32);
    ctx.fillStyle = enemy.isBoss ? 'rgba(217, 93, 76, 0.35)' : 'rgba(15, 22, 25, 0.45)';
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (enemy.isBoss) {
      ctx.save();
      ctx.rotate(-this.elapsed * 0.9);
      ctx.strokeStyle = 'rgba(217, 93, 76, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const bodyFill = this.enemyFlash[slot] > 0.25 ? '#fff3dc' : enemy.color;
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = bodyFill;
    ctx.shadowColor = enemy.color;
    ctx.shadowBlur = enemy.isBoss ? 14 : 7;

    this.drawMonsterGeometry(ctx, enemy.shape, this.elapsed + slot * 1.1);

    ctx.shadowBlur = 0;

    // 统一灵眸（剑魄改为剑格灵核，其余为妖瞳）
    if (enemy.shape === 'swordspirit') {
      ctx.fillStyle = '#fff5d6';
      ctx.beginPath();
      ctx.arc(0, -6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (enemy.shape === 'spider') {
      ctx.fillStyle = '#ffcf5c';
      for (const ox of [-6, -2, 2, 6]) {
        ctx.beginPath();
        ctx.arc(ox, 2, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#0e1518';
      ctx.beginPath();
      ctx.arc(-6, -4, 2.8, 0, Math.PI * 2);
      ctx.arc(5, -4, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = enemy.isBoss ? '#ffcf5c' : '#ffe8c2';
      ctx.beginPath();
      ctx.arc(-7, -4, 1.2, 0, Math.PI * 2);
      ctx.arc(4, -4, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (enemy.debuffVulnTimer > 0) {
      ctx.strokeStyle = '#8fd0ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (enemy.freezeTimer > 0) {
      ctx.fillStyle = 'rgba(130, 224, 255, 0.24)';
      ctx.strokeStyle = '#9ee8ff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.lineTo(24, -10);
      ctx.lineTo(18, 22);
      ctx.lineTo(-18, 22);
      ctx.lineTo(-24, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    // 头顶独立迷你血条（1vN 群战清晰辨识每只妖兽血量）
    const barW = enemy.isBoss ? 64 : 44;
    const barY = enemy.isBoss ? -48 : -34;
    const ratio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    ctx.fillStyle = 'rgba(10, 15, 18, 0.78)';
    ctx.fillRect(-barW / 2, barY, barW, 5);
    ctx.fillStyle = enemy.isBoss ? '#f06b60' : '#d96b59';
    ctx.fillRect(-barW / 2, barY, barW * ratio, 5);
    ctx.strokeStyle = 'rgba(230, 223, 209, 0.28)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-barW / 2, barY, barW, 5);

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

  private drawEffects(): void {
    const ctx = this.ctx;

    // 5 & 8. 天空法阵门（万剑归宗 / 太虚星陨）
    for (const sp of this.skyPortals) {
      const p = sp.life / sp.maxLife;
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.scale(1.6, 0.42);
      ctx.rotate(this.elapsed * 2.4);
      ctx.globalAlpha = Math.max(0, alpha * 0.85);
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = sp.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(0, 0, sp.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, sp.radius * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3. 太虚吐纳：旋转展开八瓣青莲
    for (const lb of this.lotusBlooms) {
      const p = lb.life / lb.maxLife;
      const alpha = 1 - Math.pow(p, 1.5);
      const scale = 0.55 + p * 0.75;
      ctx.save();
      ctx.translate(lb.x, lb.y);
      ctx.scale(1, 0.48);
      ctx.rotate(p * 1.4);
      ctx.globalAlpha = Math.max(0, alpha * 0.9);
      ctx.strokeStyle = '#6df2c4';
      ctx.fillStyle = 'rgba(94, 214, 172, 0.22)';
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 8; i += 1) {
        ctx.save();
        ctx.rotate((Math.PI * 2 * i) / 8);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(16 * scale, -18 * scale, 0, -42 * scale);
        ctx.quadraticCurveTo(-16 * scale, -18 * scale, 0, 0);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. 红莲业火：升腾炽焰火柱
    for (const fp of this.flamePillars) {
      const p = fp.life / fp.maxLife;
      const alpha = 1 - Math.pow(p, 1.3);
      const h = (52 + Math.sin(p * Math.PI) * 34);
      ctx.save();
      ctx.translate(fp.x, fp.y);
      ctx.globalAlpha = Math.max(0, alpha * 0.9);
      for (const offset of [-12, 0, 12]) {
        const sway = Math.sin(this.elapsed * 22 + offset) * 5;
        const fh = h * (offset === 0 ? 1.05 : 0.75);
        const grad = ctx.createLinearGradient(0, 0, 0, -fh);
        grad.addColorStop(0, '#ff4d2e');
        grad.addColorStop(0.55, '#ff9838');
        grad.addColorStop(1, 'rgba(255, 232, 130, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(offset - 10, 0);
        ctx.quadraticCurveTo(offset - 8 + sway, -fh * 0.5, offset + sway, -fh);
        ctx.quadraticCurveTo(offset + 8 + sway, -fh * 0.5, offset + 10, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 7. 玄冰镇狱：破土尖锐冰锥
    for (const ic of this.iceSpikes) {
      const p = ic.life / ic.maxLife;
      const rise = Math.min(1, p / 0.22);
      const alpha = p < 0.7 ? 0.92 : (1 - p) / 0.3;
      ctx.save();
      ctx.translate(ic.x, ic.y);
      ctx.globalAlpha = Math.max(0, alpha);
      const specs = [
        { ox: -14, h: 36, tilt: -0.22 },
        { ox: 0, h: 52, tilt: 0 },
        { ox: 14, h: 38, tilt: 0.24 },
      ];
      for (const sp of specs) {
        ctx.save();
        ctx.translate(sp.ox, 0);
        ctx.rotate(sp.tilt);
        const sh = sp.h * rise;
        ctx.fillStyle = 'rgba(130, 226, 255, 0.52)';
        ctx.strokeStyle = '#d6f8ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-7, 0);
        ctx.lineTo(0, -sh);
        ctx.lineTo(7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 1. 青莲剑诀：高速飞掠月牙剑气波
    for (const wv of this.crescentWaves) {
      const alpha = 1 - wv.life / wv.maxLife;
      ctx.save();
      ctx.translate(wv.x, wv.y);
      ctx.rotate(Math.atan2(wv.vy, wv.vx));
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.strokeStyle = wv.color;
      ctx.lineWidth = 5;
      ctx.shadowColor = wv.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(-10, 0, wv.size, -0.95, 0.95);
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-6, 0, wv.size * 0.85, -0.7, 0.7);
      ctx.stroke();
      ctx.restore();
    }

    // 6. 嗜血魔剑：猩红十字重斩 + 回飞吸血灵珠
    for (const cs of this.crossSlashes) {
      const alpha = 1 - cs.life / cs.maxLife;
      const sc = 0.8 + (cs.life / cs.maxLife) * 0.45;
      ctx.save();
      ctx.translate(cs.x, cs.y);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.strokeStyle = cs.color;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.shadowColor = cs.color;
      ctx.shadowBlur = 16;
      const d = cs.size * sc * 0.65;
      ctx.beginPath();
      ctx.moveTo(-d, -d);
      ctx.lineTo(d, d);
      ctx.moveTo(d, -d);
      ctx.lineTo(-d, d);
      ctx.stroke();
      ctx.restore();
    }

    for (const orb of this.homingOrbs) {
      if (orb.life < 0) continue;
      const t = orb.life / orb.maxLife;
      const inv = 1 - t;
      const ox = inv * inv * orb.sx + 2 * inv * t * ((orb.sx + orb.tx) * 0.5) + t * t * orb.tx;
      const oy = inv * inv * orb.sy + 2 * inv * t * orb.ctrlY + t * t * orb.ty;
      ctx.save();
      ctx.fillStyle = orb.color;
      ctx.shadowColor = orb.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. 太虚星陨：炽尾紫金陨星坠落
    for (const mt of this.meteors) {
      if (mt.life < 0) continue;
      const t = mt.life / mt.maxLife;
      const mx = mt.sx + (mt.tx - mt.sx) * t;
      const my = mt.sy + (mt.ty - mt.sy) * t;
      const tailX = mx - (mt.tx - mt.sx) * 0.28;
      const tailY = my - (mt.ty - mt.sy) * 0.28;
      ctx.save();
      const grad = ctx.createLinearGradient(tailX, tailY, mx, my);
      grad.addColorStop(0, 'rgba(199, 158, 255, 0)');
      grad.addColorStop(1, '#e6ccff');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.fillStyle = '#ffe599';
      ctx.shadowColor = '#c79eff';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(mx, my, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const s of this.slashes) {
      const alpha = 1 - s.life / s.maxLife;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.lineWidth = s.width;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, -1.0, 1.0);
      ctx.stroke();
      ctx.restore();
    }

    for (const b of this.bolts) {
      const alpha = 1 - b.life / b.maxLife;
      ctx.save();
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.lineWidth = 3.2;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      b.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    for (const rs of this.rainSwords) {
      const alpha = 1 - rs.life / rs.maxLife;
      ctx.save();
      ctx.translate(rs.x, rs.y);
      ctx.rotate(Math.atan2(rs.vy, rs.vx));
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = rs.color;
      ctx.shadowColor = rs.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(-16, -2.5);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-16, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const r of this.rings) {
      const alpha = 1 - r.life / r.maxLife;
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, alpha * 0.85);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const pt of this.particles) {
      const alpha = 1 - pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
