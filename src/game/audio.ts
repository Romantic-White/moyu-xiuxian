/**
 * 极轻量的 Web Audio 五声音阶与五行国风音效器。
 * 默认静音（摸鱼场景防社死），仅在玩家手动开启音效且未处于老板键伪装状态时发声。
 * 内置动态压缩防削波总控链路、分类节流限频与复用白噪缓冲，确保高攻速连击清脆不刺耳。
 */

let activeSoundSynth: SoundSynth | null = null;

export function getActiveSoundSynth(): SoundSynth | null {
  return activeSoundSynth;
}

const MASTER_VOLUME = 0.72;

// 中国 D 大调五声音阶（宫商角徵羽：D4 E4 F#4 A4 B4 D5 E5 F#5 A5）与古琴低音散音（D3 / A3）
const ZEN_PENTATONIC_SCALE = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0, // A5
] as const;

const ZEN_DRONE_NOTES = [146.83, 220.0] as const; // D3, A3

export class SoundSynth {
  private ctx: AudioContext | null = null;
  private masterIn: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayedAt = new Map<string, number>();
  private enabled = false;
  private bgmEnabled = false;
  private sfxVolume = 0.75;
  private bgmVolume = 0.45;
  private suppressed = false; // 老板键伪装时强制静音
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmNoteIdx = 3; // 从 A4 柔和起音
  private gestureUnlockBound = false;

  constructor() {
    activeSoundSynth = this;
  }

  private clampVolume(vol: number): number {
    if (!Number.isFinite(vol)) return 0.5;
    return Math.max(0, Math.min(1, vol));
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled && !this.suppressed) {
      const ctx = this.ensureAnyContext();
      this.syncGains(ctx);
    } else {
      this.syncGains(this.ctx);
    }
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (enabled && !this.suppressed) {
      const ctx = this.ensureAnyContext();
      this.syncGains(ctx);
      this.startBgmLoop();
      if (ctx && ctx.state === 'suspended') {
        this.bindGestureUnlock();
      }
    } else {
      this.stopBgmLoop();
      this.syncGains(this.ctx);
    }
  }

  isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  setSfxVolume(vol: number): void {
    this.sfxVolume = this.clampVolume(vol);
    this.syncGains(this.ctx);
  }

  setBgmVolume(vol: number): void {
    this.bgmVolume = this.clampVolume(vol);
    this.syncGains(this.ctx);
  }

  setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed;
    if (suppressed) {
      this.stopBgmLoop();
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        const current = Math.max(0.0001, this.masterGain.gain.value);
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(current, now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      }
      return;
    }

    if (this.enabled || this.bgmEnabled) {
      const ctx = this.ensureAnyContext();
      this.syncGains(ctx, true);
      if (this.bgmEnabled) {
        this.startBgmLoop();
      }
    } else {
      this.syncGains(this.ctx);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private nowMs(): number {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  private shouldPlay(category: string, minIntervalMs: number): boolean {
    const now = this.nowMs();
    const prev = this.lastPlayedAt.get(category) ?? -Infinity;
    if (now - prev < minIntervalMs) return false;
    this.lastPlayedAt.set(category, now);
    return true;
  }

  private bindGestureUnlock(): void {
    if (this.gestureUnlockBound || typeof window === 'undefined') return;
    this.gestureUnlockBound = true;
    const unlock = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      this.gestureUnlockBound = false;
      if (this.ctx && this.ctx.state === 'suspended' && !this.suppressed && (this.enabled || this.bgmEnabled)) {
        this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private syncGains(ctx: AudioContext | null, smoothMaster = false): void {
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const anyActive = !this.suppressed && (this.enabled || this.bgmEnabled);
    const targetMaster = anyActive ? MASTER_VOLUME : 0.0001;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(targetMaster, now, smoothMaster ? 0.05 : 0.015);

    if (this.sfxGain) {
      const targetSfx = this.enabled && !this.suppressed ? Math.max(0.0001, this.sfxVolume) : 0.0001;
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(targetSfx, now, 0.015);
    }

    if (this.bgmGain) {
      const targetBgm = this.bgmEnabled && !this.suppressed ? Math.max(0.0001, this.bgmVolume) : 0.0001;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(targetBgm, now, 0.06);
    }
  }

  private ensureAnyContext(): AudioContext | null {
    if (this.suppressed || (!this.enabled && !this.bgmEnabled)) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, ctx.currentTime);
        compressor.release.setValueAtTime(0.14, ctx.currentTime);

        const sfxGain = ctx.createGain();
        sfxGain.gain.setValueAtTime(
          this.enabled ? Math.max(0.0001, this.sfxVolume) : 0.0001,
          ctx.currentTime
        );

        const bgmGain = ctx.createGain();
        bgmGain.gain.setValueAtTime(
          this.bgmEnabled ? Math.max(0.0001, this.bgmVolume) : 0.0001,
          ctx.currentTime
        );

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(MASTER_VOLUME, ctx.currentTime);

        // SFX -> sfxGain -> compressor -> masterGain
        sfxGain.connect(compressor);
        compressor.connect(masterGain);
        // BGM -> bgmGain -> masterGain
        bgmGain.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterIn = compressor;
        this.sfxGain = sfxGain;
        this.bgmGain = bgmGain;
        this.masterGain = masterGain;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx) {
      this.syncGains(this.ctx);
    }
    return this.ctx;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || this.suppressed) return null;
    return this.ensureAnyContext();
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.sfxGain ?? this.masterIn ?? ctx.destination;
  }

  private startBgmLoop(): void {
    if (typeof window === 'undefined' || !this.bgmEnabled || this.suppressed) return;
    if (this.bgmTimer !== null) return;
    this.scheduleNextBgmBeat(260);
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private scheduleNextBgmBeat(delayMs: number): void {
    if (typeof window === 'undefined' || !this.bgmEnabled || this.suppressed) {
      this.bgmTimer = null;
      return;
    }
    this.bgmTimer = window.setTimeout(() => {
      this.bgmTimer = null;
      if (!this.bgmEnabled || this.suppressed) return;
      this.playZenBgmStep();
      const nextDelay = Math.round(1600 + Math.random() * 1000);
      this.scheduleNextBgmBeat(nextDelay);
    }, delayMs);
  }

  /** 生成式五声禅意古琴 + 洞箫背景音乐单步 */
  private playZenBgmStep(): void {
    if (!this.bgmEnabled || this.suppressed) return;
    const ctx = this.ensureAnyContext();
    if (!ctx || !this.bgmGain || ctx.state !== 'running') {
      if (ctx && ctx.state === 'suspended') {
        this.bindGestureUnlock();
      }
      return;
    }

    const out = this.bgmGain;
    const now = ctx.currentTime;
    const step = this.bgmStep;
    this.bgmStep += 1;

    // 1. 选择柔和五声旋律音：偏级进与四五度古琴走弦，句尾自然归落宫/徵音
    if (step % 8 === 0) {
      this.bgmNoteIdx = Math.random() < 0.55 ? 0 : 3; // D4 或 A4
    } else {
      const deltaPool = [-2, -1, -1, 1, 1, 2, 3, -3];
      const delta = deltaPool[Math.floor(Math.random() * deltaPool.length)];
      this.bgmNoteIdx = Math.max(
        0,
        Math.min(ZEN_PENTATONIC_SCALE.length - 1, this.bgmNoteIdx + delta)
      );
    }
    const freq = ZEN_PENTATONIC_SCALE[this.bgmNoteIdx];
    const decaySec = 1.8 + Math.random() * 1.0;

    // 2. 古琴温润拨弦（三角基音 + 微失谐丝弦暖感 + 轻柔二次泛音，低通 1600 -> 480Hz）
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.15, now);
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(480, now + decaySec);
    lp.connect(out);

    const fund = ctx.createOscillator();
    const fGain = ctx.createGain();
    fund.type = 'triangle';
    fund.frequency.setValueAtTime(freq, now);
    fund.detune.setValueAtTime((Math.random() - 0.5) * 6, now);
    fGain.gain.setValueAtTime(0.0008, now);
    fGain.gain.linearRampToValueAtTime(0.095, now + 0.018);
    fGain.gain.exponentialRampToValueAtTime(0.0005, now + decaySec);
    fund.connect(fGain);
    fGain.connect(lp);
    fund.start(now);
    fund.stop(now + decaySec + 0.05);

    const overtone = ctx.createOscillator();
    const oGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);
    overtone.detune.setValueAtTime((Math.random() - 0.5) * 4, now);
    oGain.gain.setValueAtTime(0.0006, now);
    oGain.gain.linearRampToValueAtTime(0.032, now + 0.012);
    oGain.gain.exponentialRampToValueAtTime(0.0005, now + decaySec * 0.65);
    overtone.connect(oGain);
    oGain.connect(lp);
    overtone.start(now);
    overtone.stop(now + decaySec * 0.68 + 0.04);

    // 3. 每 4 拍轻抚低音散音（D3 / A3）铺底
    if (step % 4 === 0) {
      const droneFreq = ZEN_DRONE_NOTES[(step / 4) % 2 === 0 ? 0 : 1];
      const droneDur = 3.0;
      const drone = ctx.createOscillator();
      const dLp = ctx.createBiquadFilter();
      const dGain = ctx.createGain();
      drone.type = 'triangle';
      drone.frequency.setValueAtTime(droneFreq, now);
      dLp.type = 'lowpass';
      dLp.frequency.setValueAtTime(620, now);
      dLp.frequency.exponentialRampToValueAtTime(260, now + droneDur);
      dGain.gain.setValueAtTime(0.0008, now);
      dGain.gain.linearRampToValueAtTime(0.055, now + 0.09);
      dGain.gain.exponentialRampToValueAtTime(0.0005, now + droneDur);
      drone.connect(dLp);
      dLp.connect(dGain);
      dGain.connect(out);
      drone.start(now);
      drone.stop(now + droneDur + 0.05);
    }

    // 4. 每 3~4 乐句织入一缕空灵洞箫气声长音（3.2s，0.7s 缓起，柔和散去）
    if (step > 0 && (step % 4 === 3 || step % 7 === 0)) {
      const xiaoIdx = Math.max(0, Math.min(5, this.bgmNoteIdx > 4 ? this.bgmNoteIdx - 2 : this.bgmNoteIdx + 1));
      const xiaoFreq = ZEN_PENTATONIC_SCALE[xiaoIdx];
      const xiaoDur = 3.2;

      const xiaoOsc = ctx.createOscillator();
      const vibOsc = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const xGain = ctx.createGain();

      xiaoOsc.type = 'sine';
      xiaoOsc.frequency.setValueAtTime(xiaoFreq, now);

      vibOsc.type = 'sine';
      vibOsc.frequency.setValueAtTime(4.2, now);
      vibGain.gain.setValueAtTime(1.6, now);
      vibOsc.connect(vibGain);
      vibGain.connect(xiaoOsc.frequency);

      xGain.gain.setValueAtTime(0.0005, now);
      xGain.gain.linearRampToValueAtTime(0.044, now + 0.7);
      xGain.gain.linearRampToValueAtTime(0.036, now + 2.1);
      xGain.gain.exponentialRampToValueAtTime(0.0005, now + xiaoDur);

      xiaoOsc.connect(xGain);
      xGain.connect(out);
      xiaoOsc.start(now);
      vibOsc.start(now);
      xiaoOsc.stop(now + xiaoDur + 0.05);
      vibOsc.stop(now + xiaoDur + 0.05);

      // 极轻洞箫吹口气声质感
      const breath = ctx.createBufferSource();
      breath.buffer = this.getNoiseBuffer(ctx);
      breath.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(xiaoFreq * 2, now);
      bp.Q.setValueAtTime(7.5, now);
      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.0002, now);
      bGain.gain.linearRampToValueAtTime(0.0045, now + 0.7);
      bGain.gain.exponentialRampToValueAtTime(0.0002, now + xiaoDur);
      breath.connect(bp);
      bp.connect(bGain);
      bGain.connect(out);
      breath.start(now);
      breath.stop(now + xiaoDur + 0.05);
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.35));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /** 飞剑斩击：带通破风声 + 金属泛音，会心叠加青铜高音泛鸣 */
  playSword(isCrit = false): void {
    if (!this.shouldPlay('sword', isCrit ? 45 : 65)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 1. 破风气浪（带通白噪 1800 -> 700Hz）
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.3, now);
    filter.frequency.setValueAtTime(isCrit ? 2200 : 1800, now);
    filter.frequency.exponentialRampToValueAtTime(700, now + 0.085);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(isCrit ? 0.085 : 0.055, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(out);
    noise.start(now);
    noise.stop(now + 0.095);

    // 2. 剑鸣泛音（三角基音 + 轻微金属倍频）
    const base = isCrit ? 640 : 480 + Math.random() * 65;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.48, now + 0.085);
    gain.gain.setValueAtTime(isCrit ? 0.055 : 0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.095);

    const overtone = ctx.createOscillator();
    const overGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(base * 2.02, now);
    overtone.frequency.exponentialRampToValueAtTime(base * 1.12, now + 0.065);
    overGain.gain.setValueAtTime(isCrit ? 0.024 : 0.014, now);
    overGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
    overtone.connect(overGain);
    overGain.connect(out);
    overtone.start(now);
    overtone.stop(now + 0.075);

    // 3. 会心清越青铜剑铃（1174Hz + 1760Hz）
    if (isCrit) {
      const critFreqs: Array<[number, number, number]> = [
        [1174.66, 0.052, 0.14],
        [1760.0, 0.03, 0.11],
      ];
      for (const [freq, vol, dur] of critFreqs) {
        const ring = ctx.createOscillator();
        const rGain = ctx.createGain();
        ring.type = 'sine';
        ring.frequency.setValueAtTime(freq, now);
        rGain.gain.setValueAtTime(vol, now);
        rGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
        ring.connect(rGain);
        rGain.connect(out);
        ring.start(now);
        ring.stop(now + dur + 0.01);
      }
    }
  }

  /** 天雷轰鸣：低通锯齿闷雷 + 带通电弧炸裂 */
  playThunder(): void {
    if (!this.shouldPlay('thunder', 95)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(148, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.32);
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(3.2, now);
    lp.frequency.setValueAtTime(240, now);
    lp.frequency.exponentialRampToValueAtTime(48, now + 0.32);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.35);

    const crackle = ctx.createBufferSource();
    crackle.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.6, now);
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(300, now + 0.22);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.095, now);
    cGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    crackle.connect(bp);
    bp.connect(cGain);
    cGain.connect(out);
    crackle.start(now);
    crackle.stop(now + 0.25);
  }

  /** 真火焚天：中低频呼啸焰浪 + 细碎爆裂火星 */
  playFlame(): void {
    if (!this.shouldPlay('flame', 95)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const roar = ctx.createBufferSource();
    roar.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.5, now);
    bp.frequency.setValueAtTime(320, now);
    bp.frequency.exponentialRampToValueAtTime(780, now + 0.085);
    bp.frequency.exponentialRampToValueAtTime(240, now + 0.31);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.105, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    roar.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    roar.start(now);
    roar.stop(now + 0.33);

    const spark = ctx.createBufferSource();
    spark.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1750, now + 0.05);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.0008, now + 0.04);
    sGain.gain.linearRampToValueAtTime(0.032, now + 0.065);
    sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
    spark.connect(hp);
    hp.connect(sGain);
    sGain.connect(out);
    spark.start(now + 0.04, 0.08);
    spark.stop(now + 0.21);
  }

  /** 玄冰凝霜：高音五声琉璃晶铃泛音 */
  playFrost(): void {
    if (!this.shouldPlay('frost', 95)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const chimes = [1567.98, 2093.0, 2637.02];
    chimes.forEach((freq, idx) => {
      const t = now + idx * 0.028;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.042 - idx * 0.006, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.27);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.28);

      const shimmer = ctx.createOscillator();
      const shGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 1.5, t);
      shGain.gain.setValueAtTime(0.012, t);
      shGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      shimmer.connect(shGain);
      shGain.connect(out);
      shimmer.start(t);
      shimmer.stop(t + 0.15);
    });
  }

  /** 星陨天降：天穹坠星流音 + 低频沉雷震响 */
  playStar(): void {
    if (!this.shouldPlay('star', 110)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const sweep = ctx.createOscillator();
    const swGain = ctx.createGain();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(1975.53, now);
    sweep.frequency.exponentialRampToValueAtTime(523.25, now + 0.21);
    swGain.gain.setValueAtTime(0.052, now);
    swGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.23);
    sweep.connect(swGain);
    swGain.connect(out);
    sweep.start(now);
    sweep.stop(now + 0.24);

    const trail = ctx.createOscillator();
    const trGain = ctx.createGain();
    trail.type = 'triangle';
    trail.frequency.setValueAtTime(1318.51, now + 0.03);
    trail.frequency.exponentialRampToValueAtTime(659.25, now + 0.22);
    trGain.gain.setValueAtTime(0.032, now + 0.03);
    trGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    trail.connect(trGain);
    trGain.connect(out);
    trail.start(now + 0.03);
    trail.stop(now + 0.25);

    const impactAt = now + 0.085;
    const boom = ctx.createOscillator();
    const bGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(142, impactAt);
    boom.frequency.exponentialRampToValueAtTime(42, impactAt + 0.26);
    bGain.gain.setValueAtTime(0.11, impactAt);
    bGain.gain.exponentialRampToValueAtTime(0.0008, impactAt + 0.28);
    boom.connect(bGain);
    bGain.connect(out);
    boom.start(impactAt);
    boom.stop(impactAt + 0.29);
  }

  /** 青莲回春：温润五声玉笛三和弦缓起缓落 */
  playHeal(): void {
    if (!this.shouldPlay('heal', 110)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const triad = [523.25, 659.25, 783.99];
    triad.forEach((freq, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.04, t + 0.055);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  /** 身法闪避：轻灵高通掠风 */
  playDodge(): void {
    if (!this.shouldPlay('dodge', 85)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.Q.setValueAtTime(1.2, now);
    hp.frequency.setValueAtTime(1200, now);
    hp.frequency.exponentialRampToValueAtTime(2600, now + 0.07);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.075);
    noise.connect(hp);
    hp.connect(gain);
    gain.connect(out);
    noise.start(now);
    noise.stop(now + 0.08);
  }

  /** 斩妖消散：普通妖灵清脆散气，妖王/至尊叠加古寺青铜大钟余韵 */
  playEnemyDeath(isBoss = false): void {
    if (!this.shouldPlay(isBoss ? 'boss_death' : 'death', isBoss ? 120 : 80)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 灵气散逸清泡
    const pop = ctx.createOscillator();
    const pGain = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(420, now);
    pop.frequency.exponentialRampToValueAtTime(780, now + 0.055);
    pGain.gain.setValueAtTime(0.036, now);
    pGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
    pop.connect(pGain);
    pGain.connect(out);
    pop.start(now);
    pop.stop(now + 0.075);

    if (!isBoss) {
      const puff = ctx.createBufferSource();
      puff.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(600, now + 0.065);
      const nfGain = ctx.createGain();
      nfGain.gain.setValueAtTime(0.028, now);
      nfGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
      puff.connect(bp);
      bp.connect(nfGain);
      nfGain.connect(out);
      puff.start(now);
      puff.stop(now + 0.075);
      return;
    }

    // 妖王陨落：低沉古寺青铜大锣 + 泛音长尾
    const partials: Array<[number, OscillatorType, number, number]> = [
      [98.0, 'sine', 0.115, 0.78],
      [154.0, 'triangle', 0.052, 0.62],
      [268.0, 'sine', 0.032, 0.48],
      [412.0, 'sine', 0.018, 0.34],
    ];
    for (const [freq, type, vol, dur] of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, now + dur);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /** 妖王降临：低沉战锣（110Hz + 非谐金属泛音 165Hz / 292Hz） */
  playBossAppear(): void {
    if (!this.shouldPlay('boss', 240)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const partials: Array<[number, OscillatorType, number, number]> = [
      [110.0, 'sine', 0.12, 0.85],
      [165.0, 'triangle', 0.062, 0.68],
      [292.0, 'sine', 0.038, 0.52],
      [440.0, 'sine', 0.016, 0.35],
    ];
    for (const [freq, type, vol, dur] of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.99, now + dur);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    const strike = ctx.createBufferSource();
    strike.buffer = this.getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(0.06, now);
    sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    strike.connect(lp);
    lp.connect(sGain);
    sGain.connect(out);
    strike.start(now);
    strike.stop(now + 0.1);
  }

  /** 灵宝掉落：中国五声音阶（宫商角徵羽）古筝拨弦双泛音（鸿蒙/混沌/太初/大道走专属神话钟鸣） */
  playLoot(rarity: number): void {
    if (rarity >= 8) {
      this.playMythicDrop(rarity);
      return;
    }
    if (!this.shouldPlay('loot', 110)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const notes =
      rarity >= 7
        ? [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1318.51]
        : rarity >= 4
          ? [523.25, 659.25, 783.99, 880.0, 1046.5]
          : rarity >= 2
            ? [523.25, 659.25, 783.99]
            : [587.33, 783.99];

    const step = rarity >= 7 ? 0.05 : 0.062;
    notes.forEach((freq, idx) => {
      const t = now + idx * step;
      // 基音拨弦
      const fund = ctx.createOscillator();
      const fGain = ctx.createGain();
      fund.type = 'triangle';
      fund.frequency.setValueAtTime(freq, t);
      fGain.gain.setValueAtTime(0.001, t);
      fGain.gain.linearRampToValueAtTime(rarity >= 4 ? 0.062 : 0.052, t + 0.006);
      fGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);
      fund.connect(fGain);
      fGain.connect(out);
      fund.start(t);
      fund.stop(t + 0.34);

      // 二次泛音快衰（古筝拨弦清脆感）
      const harm = ctx.createOscillator();
      const hGain = ctx.createGain();
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq * 2, t);
      hGain.gain.setValueAtTime(rarity >= 4 ? 0.028 : 0.02, t);
      hGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.13);
      harm.connect(hGain);
      hGain.connect(out);
      harm.start(t);
      harm.stop(t + 0.14);
    });
  }

  /** 剑势狂热爆发：战鼓重击（110 -> 42Hz）+ D大调高能五声和弦扫奏与清冽金属泛鸣 */
  playFeverErupt(): void {
    if (!this.shouldPlay('fever', 600)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 1. 重战鼓沉击（110 -> 42Hz 正弦底鼓 + 三角鼓皮冲击）
    const subDrum = ctx.createOscillator();
    const subGain = ctx.createGain();
    subDrum.type = 'sine';
    subDrum.frequency.setValueAtTime(110, now);
    subDrum.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.145, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    subDrum.connect(subGain);
    subGain.connect(out);
    subDrum.start(now);
    subDrum.stop(now + 0.34);

    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(165, now);
    punch.frequency.exponentialRampToValueAtTime(54, now + 0.16);
    pGain.gain.setValueAtTime(0.085, now);
    pGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    punch.connect(pGain);
    pGain.connect(out);
    punch.start(now);
    punch.stop(now + 0.2);

    // 2. D 大调五声高能扫弦（D4-F#4-A4-D5-E5-A5）+ 清脆金属剑鸣泛音
    const sweepNotes = [293.66, 369.99, 440.0, 587.33, 659.25, 880.0];
    sweepNotes.forEach((freq, idx) => {
      const t = now + 0.025 + idx * 0.042;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.068, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.56);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.58);

      const shimmer = ctx.createOscillator();
      const shGain = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 2.01, t);
      shGain.gain.setValueAtTime(0.026, t);
      shGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
      shimmer.connect(shGain);
      shGain.connect(out);
      shimmer.start(t);
      shimmer.stop(t + 0.28);
    });
  }

  /** 鸿蒙/混沌/太初/大道神话掉落：古铜编钟主响 + 八音跨两八度古筝琶音 + 晶莹泛音尾韵 */
  playMythicDrop(rarity: number): void {
    if (!this.shouldPlay('mythic', 350)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;
    const boost = rarity >= 10 ? 1.12 : 1.0;

    // 1. 共鸣古铜编钟主音与泛音
    const bellPartials: Array<[number, OscillatorType, number, number]> = [
      [220.0, 'sine', 0.095 * boost, 0.92],
      [329.63, 'triangle', 0.048 * boost, 0.72],
      [587.33, 'sine', 0.032 * boost, 0.58],
    ];
    for (const [freq, type, vol, dur] of bellPartials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    // 2. 八音跨两八度五声上行古筝琶音 + 晶莹高频泛音
    const arpeggio = [293.66, 369.99, 440.0, 587.33, 659.25, 739.99, 880.0, 1174.66];
    arpeggio.forEach((freq, idx) => {
      const t = now + 0.03 + idx * 0.046;
      const fund = ctx.createOscillator();
      const fGain = ctx.createGain();
      fund.type = 'triangle';
      fund.frequency.setValueAtTime(freq, t);
      fGain.gain.setValueAtTime(0.001, t);
      fGain.gain.linearRampToValueAtTime(0.062 * boost, t + 0.006);
      fGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.44);
      fund.connect(fGain);
      fGain.connect(out);
      fund.start(t);
      fund.stop(t + 0.46);

      const crystal = ctx.createOscillator();
      const cGain = ctx.createGain();
      crystal.type = 'sine';
      crystal.frequency.setValueAtTime(freq * 2, t);
      cGain.gain.setValueAtTime(0.028 * boost, t);
      cGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
      crystal.connect(cGain);
      cGain.connect(out);
      crystal.start(t);
      crystal.stop(t + 0.26);
    });
  }

  /** 境界突破：古寺法鼓 + 升天五声琶音与清辉泛鸣 */
  playBreakthrough(): void {
    if (!this.shouldPlay('breakthrough', 180)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 1. 法鼓沉击
    const drum = ctx.createOscillator();
    const dGain = ctx.createGain();
    drum.type = 'sine';
    drum.frequency.setValueAtTime(128, now);
    drum.frequency.exponentialRampToValueAtTime(44, now + 0.24);
    dGain.gain.setValueAtTime(0.125, now);
    dGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
    drum.connect(dGain);
    dGain.connect(out);
    drum.start(now);
    drum.stop(now + 0.28);

    // 2. 登仙五声琶音
    const chord = [392.0, 440.0, 523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const t = now + 0.03 + idx * 0.072;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.068, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.68);

      const shimmer = ctx.createOscillator();
      const shGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 2, t);
      shGain.gain.setValueAtTime(0.018, t);
      shGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);
      shimmer.connect(shGain);
      shGain.connect(out);
      shimmer.start(t);
      shimmer.stop(t + 0.32);
    });
  }

  /** 渡劫受挫：沉闷低锣（135 -> 52Hz）+ 下行叹息小调 */
  playBreakthroughFail(): void {
    if (!this.shouldPlay('breakthrough', 180)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const gong = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gGain = ctx.createGain();
    gong.type = 'triangle';
    gong.frequency.setValueAtTime(135, now);
    gong.frequency.exponentialRampToValueAtTime(52, now + 0.36);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, now);
    gGain.gain.setValueAtTime(0.11, now);
    gGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.38);
    gong.connect(lp);
    lp.connect(gGain);
    gGain.connect(out);
    gong.start(now);
    gong.stop(now + 0.4);

    const sigh = [392.0, 311.13, 261.63];
    sigh.forEach((freq, idx) => {
      const t = now + 0.06 + idx * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.042, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }

  /** UI 轻点：清脆雕玉短敲（980 -> 640Hz, 28ms） */
  playUiClick(): void {
    if (!this.shouldPlay('ui', 35)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.028);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  /** UI 切页：轻柔丝卷轻响（587 -> 784Hz, 45ms） */
  playUiTab(): void {
    if (!this.shouldPlay('ui', 35)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.045);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** UI 升级 / 点亮星点：明快双音玉磬（659 -> 987.77Hz） */
  playUiUpgrade(): void {
    if (!this.shouldPlay('ui', 35)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const notes: Array<[number, number, number]> = [
      [659.25, 0, 0.11],
      [987.77, 0.045, 0.16],
    ];
    for (const [freq, offset, dur] of notes) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.042, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    }
  }

  /** UI 炼宝锻造：清越袖珍青铜砧鸣（1046Hz + 1568Hz） */
  playUiForge(): void {
    if (!this.shouldPlay('ui', 35)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const partials: Array<[number, OscillatorType, number, number]> = [
      [1046.5, 'triangle', 0.045, 0.21],
      [1567.98, 'sine', 0.032, 0.17],
      [2637.02, 'sine', 0.012, 0.1],
    ];
    for (const [freq, type, vol, dur] of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    }
  }

  /** UI 炼化分解：清透灵晶粹炼（1318 -> 1760Hz） */
  playUiSalvage(): void {
    if (!this.shouldPlay('ui', 35)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    const notes: Array<[number, number]> = [
      [1318.51, 0],
      [1760.0, 0.04],
    ];
    for (const [freq, offset] of notes) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.036, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.13);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  }

  /** 兵解飞升：宏阔大道洪钟 + 流光五声登仙长鸣 */
  playUiAscend(): void {
    if (!this.shouldPlay('ascend', 220)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const out = this.getOutputNode(ctx);
    const now = ctx.currentTime;

    // 1. 飞升洪钟共鸣
    const bellPartials: Array<[number, OscillatorType, number, number]> = [
      [196.0, 'sine', 0.1, 0.95],
      [392.0, 'triangle', 0.055, 0.8],
      [587.33, 'sine', 0.034, 0.65],
    ];
    for (const [freq, type, vol, dur] of bellPartials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    // 2. 五声流光登仙琶音
    const ascent = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    ascent.forEach((freq, idx) => {
      const t = now + 0.06 + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.75);

      const shimmer = ctx.createOscillator();
      const shGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 1.5, t);
      shGain.gain.setValueAtTime(0.016, t);
      shGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
      shimmer.connect(shGain);
      shGain.connect(out);
      shimmer.start(t);
      shimmer.stop(t + 0.36);
    });
  }
}
