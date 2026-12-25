import Decimal, { type DecimalSource } from 'break_eternity.js';
import { STAT_LABELS } from '../game/data';
import type { NumberFormatMode, StatKey, StatModifier } from '../game/types';

let currentFormatMode: NumberFormatMode = 'zh';

export function setNumberFormatMode(mode: NumberFormatMode): void {
  currentFormatMode = mode;
}

export function getNumberFormatMode(): NumberFormatMode {
  return currentFormatMode;
}

const ZH_UNITS: Array<[number, string]> = [
  [1e32, '沟'],
  [1e28, '穰'],
  [1e24, '秭'],
  [1e20, '垓'],
  [1e16, '京'],
  [1e12, '兆'],
  [1e8, '亿'],
  [1e4, '万'],
];

const EN_UNITS: Array<[number, string]> = [
  [1e33, 'Dc'],
  [1e30, 'No'],
  [1e27, 'Oc'],
  [1e24, 'Sp'],
  [1e21, 'Sx'],
  [1e18, 'Qi'],
  [1e15, 'Qa'],
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

function formatDecimalSci(d: Decimal, sign: string): string {
  // 支持任意超高次方（1e36 ~ 1e1e9 ~ ee 级）永不输出 Infinity
  if (d.layer >= 2) {
    const expVal = d.mag;
    if (d.layer === 2 && expVal < 1e9) {
      return `${sign}e${formatNum(expVal, 'sci')}`;
    }
    return `${sign}ee${expVal.toFixed(2)}`;
  }
  let e = Math.floor(d.exponent);
  let m = d.mantissa;
  if (m >= 9.995) {
    m = 1;
    e += 1;
  }
  if (Math.abs(e) >= 1e6) {
    return `${sign}${m.toFixed(2)}e${e.toExponential(2).replace('+', '')}`;
  }
  return `${sign}${m.toFixed(2)}e${e}`;
}

export function formatNum(
  input: DecimalSource | null | undefined,
  mode: NumberFormatMode = currentFormatMode
): string {
  if (input === null || input === undefined) return '0';
  let d: Decimal;
  if (input instanceof Decimal) {
    d = input;
  } else if (typeof input === 'number') {
    if (Number.isNaN(input)) return '0';
    if (!Number.isFinite(input)) return input < 0 ? '-∞' : '∞';
    d = new Decimal(input);
  } else {
    try {
      d = new Decimal(input);
    } catch {
      return '0';
    }
  }
  if (Decimal.isNaN(d)) return '0';
  if (!Decimal.isFinite(d)) return d.sign < 0 ? '-∞' : '∞';

  const abs = d.abs();
  if (abs.lt(0.5)) return '0';
  const sign = d.sign < 0 ? '-' : '';

  if (mode === 'sci') {
    if (abs.gte(1e4)) {
      return formatDecimalSci(abs, sign);
    }
    return `${sign}${Math.round(abs.toNumber())}`;
  }

  if (abs.gte(1e36)) {
    return formatDecimalSci(abs, sign);
  }

  const absNum = abs.toNumber();
  if (mode === 'en') {
    for (const [threshold, suffix] of EN_UNITS) {
      if (absNum >= threshold) {
        const val = absNum / threshold;
        const decimals = val >= 100 ? 1 : 2;
        return `${sign}${val.toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')}${suffix}`;
      }
    }
    return `${sign}${Math.round(absNum)}`;
  }

  // zh
  for (const [threshold, suffix] of ZH_UNITS) {
    if (absNum >= threshold) {
      const val = absNum / threshold;
      const decimals = threshold === 1e4 && val >= 10 ? 1 : 2;
      return `${sign}${val.toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')}${suffix}`;
    }
  }
  return `${sign}${Math.round(absNum)}`;
}

/** 格式化倍率（小倍率保留 2 位小数如 ×1.25，超大倍率无缝切换大数格式如 ×1.23e456） */
export function formatMult(
  input: DecimalSource | null | undefined,
  decimals = 2,
  mode: NumberFormatMode = currentFormatMode
): string {
  if (input === null || input === undefined) return '×1.00';
  const d = input instanceof Decimal ? input : new Decimal(input);
  if (Decimal.isNaN(d) || !Decimal.isFinite(d)) return '×∞';
  const abs = d.abs();
  if (abs.lt(1e4)) {
    return `×${abs.toNumber().toFixed(decimals)}`;
  }
  return `×${formatNum(abs, mode)}`;
}

export function formatPct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

export function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return h > 0 ? `${d}天${h}小时${m}分` : `${d}天${m}分`;
  if (h > 0) return m > 0 ? `${h}小时${m}分` : `${h}小时`;
  if (m > 0) return s > 0 ? `${m}分${s}秒` : `${m}分钟`;
  return `${s}秒`;
}

const PERCENT_STATS: ReadonlySet<StatKey> = new Set([
  'critChance',
  'critMult',
  'lifesteal',
  'penetration',
  'comboChance',
  'dodgeChance',
  'dmgReduce',
  'qiGainPct',
  'stoneGainPct',
  'dropLuck',
  'skillPowerPct',
  'petPowerPct',
  'finalDmgPct',
]);

export function formatModifier(mod: StatModifier): string {
  const label = STAT_LABELS[mod.stat];
  if (mod.kind === 'pct' || PERCENT_STATS.has(mod.stat)) {
    return `${label} +${(mod.value * 100).toFixed(1)}%`;
  }
  return `${label} +${formatNum(mod.value)}`;
}
