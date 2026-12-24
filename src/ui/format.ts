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

export function formatNum(n: number, mode: NumberFormatMode = currentFormatMode): string {
  if (typeof n !== 'number' || Number.isNaN(n)) return '0';
  if (!Number.isFinite(n)) return n < 0 ? '-∞' : '∞';
  const abs = Math.abs(n);
  if (abs < 0.5) return '0';
  const sign = n < 0 ? '-' : '';

  if (mode === 'sci') {
    if (abs >= 1e4) {
      return `${sign}${abs.toExponential(2).replace('+', '')}`;
    }
    return `${sign}${Math.round(abs)}`;
  }

  if (abs >= 1e36) {
    return `${sign}${abs.toExponential(2).replace('+', '')}`;
  }

  if (mode === 'en') {
    for (const [threshold, suffix] of EN_UNITS) {
      if (abs >= threshold) {
        const val = abs / threshold;
        const decimals = val >= 100 ? 1 : 2;
        return `${sign}${val.toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')}${suffix}`;
      }
    }
    return `${sign}${Math.round(abs)}`;
  }

  // zh
  for (const [threshold, suffix] of ZH_UNITS) {
    if (abs >= threshold) {
      const val = abs / threshold;
      const decimals = threshold === 1e4 && val >= 10 ? 1 : 2;
      return `${sign}${val.toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')}${suffix}`;
    }
  }
  return `${sign}${Math.round(abs)}`;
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
