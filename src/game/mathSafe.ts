import Decimal, { type DecimalSource } from 'break_eternity.js';

export { Decimal };
export type { DecimalSource };

/**
 * 无限大数安全核心（基于 break_eternity.js）：
 * - 彻底突破 IEEE-754 的 1e308 物理天花板，支持 1e100 / 1e1000 / 1e100000 乃至 ee 级无尽数值
 * - 提供统一的 Decimal 算术、对数比值（防极值下溢）、O(1) 闭式几何步数与紧凑存档序列化
 */

export const ZERO = Decimal.dZero;
export const ONE = Decimal.dOne;

/** 预分配常用阈值，避免 decRound / decFloor / decToSaveValue 高频热路径重复构造 Decimal */
const DEC_1E15 = new Decimal(1e15);
const DEC_1E300 = new Decimal(1e300);

/** 保留旧常量名供有界 JS number 场景使用（如装备单项评分/小数值护栏） */
export const SAFE_STAT_CAP = 1e240;
export const SAFE_RESOURCE_CAP = 1e240;
export const SAFE_LOG10_CAP = 240;

/** 将任意输入安全转换为 Decimal（NaN / 非法值回退为 fallback，不做 1e240 硬封顶） */
export function D(v: unknown, fallback = 0): Decimal {
  if (v instanceof Decimal) {
    if (Decimal.isNaN(v) || !Decimal.isFinite(v)) return new Decimal(fallback);
    return v;
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return new Decimal(fallback);
    return new Decimal(v);
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return new Decimal(fallback);
    try {
      const parsed = new Decimal(s);
      if (Decimal.isNaN(parsed) || !Decimal.isFinite(parsed)) return new Decimal(fallback);
      return parsed;
    } catch {
      return new Decimal(fallback);
    }
  }
  return new Decimal(fallback);
}

/** 清洗为非负有限 Decimal（无硬上限） */
export function safeDec(v: unknown, fallback = 0): Decimal {
  const d = D(v, fallback);
  if (d.lt(0)) return ZERO;
  return d;
}

/** 将 Decimal 转为有限 JS number（仅用于百分比、比值、小数值场景） */
export function decToNumber(v: DecimalSource, fallback = 0, max = SAFE_STAT_CAP): number {
  const d = D(v, fallback);
  if (d.lte(0)) return 0;
  if (d.gte(max)) return max;
  const n = d.toNumber();
  return Number.isFinite(n) ? n : max;
}

/** 序列化为紧凑 JSON/存档值：< 1e300 输出原生 number 保持极短体积，>= 1e300 输出紧凑科学计数字符串 */
export function decToSaveValue(v: DecimalSource): number | string {
  const d = safeDec(v, 0);
  if (d.eq(0)) return 0;
  if (d.lt(DEC_1E300)) {
    const n = d.toNumber();
    if (Number.isFinite(n)) {
      return n < 1e15 ? Math.round(n) : Number(n.toPrecision(10));
    }
  }
  if (d.layer === 1) {
    // 保留 6 位有效数字的紧凑科学计数法，如 "1.23456e1280"
    const m = d.mantissa;
    const e = Math.floor(d.exponent);
    return `${Number(m.toFixed(5))}e${e}`;
  }
  return d.toString();
}

/** 从存档值（兼容旧 number 与新大数字符串）还原为非负 Decimal */
export function decFromSaveValue(v: unknown, fallback = 0): Decimal {
  return safeDec(v, fallback);
}

/** 大数安全非负加法 */
export function decAdd(a: DecimalSource, b: DecimalSource): Decimal {
  if (a instanceof Decimal && a.sign >= 0 && Number.isFinite(a.mag) && Number.isFinite(a.layer)) {
    if (typeof b === 'number' && Number.isFinite(b) && b >= 0) {
      return b === 0 ? a : a.add(b);
    }
    if (b instanceof Decimal && b.sign >= 0 && Number.isFinite(b.mag) && Number.isFinite(b.layer)) {
      if (b.sign === 0) return a;
      if (a.sign === 0) return b;
      return a.add(b);
    }
  }
  return safeDec(a, 0).add(safeDec(b, 0));
}

/** 大数安全非负减法（永不产出负数） */
export function decSub(a: DecimalSource, b: DecimalSource): Decimal {
  if (a instanceof Decimal && a.sign >= 0 && Number.isFinite(a.mag) && Number.isFinite(a.layer)) {
    if (typeof b === 'number' && Number.isFinite(b) && b >= 0) {
      if (b === 0) return a;
      if (a.sign === 0) return ZERO;
      const res = a.sub(b);
      return res.sign <= 0 ? ZERO : res;
    }
    if (b instanceof Decimal && b.sign >= 0 && Number.isFinite(b.mag) && Number.isFinite(b.layer)) {
      if (b.sign === 0) return a;
      if (a.sign === 0 || b.gte(a)) return ZERO;
      return a.sub(b);
    }
  }
  const da = safeDec(a, 0);
  const db = safeDec(b, 0);
  if (db.gte(da)) return ZERO;
  return da.sub(db);
}

/** 大数安全非负乘法 */
export function decMul(a: DecimalSource, b: DecimalSource): Decimal {
  if (a instanceof Decimal && a.sign >= 0 && Number.isFinite(a.mag) && Number.isFinite(a.layer)) {
    if (typeof b === 'number' && Number.isFinite(b) && b >= 0) {
      if (a.sign === 0 || b === 0) return ZERO;
      return b === 1 ? a : a.mul(b);
    }
    if (b instanceof Decimal && b.sign >= 0 && Number.isFinite(b.mag) && Number.isFinite(b.layer)) {
      if (a.sign === 0 || b.sign === 0) return ZERO;
      return a.mul(b);
    }
  }
  const da = safeDec(a, 0);
  const db = safeDec(b, 0);
  if (da.eq(0) || db.eq(0)) return ZERO;
  return da.mul(db);
}

/** 大数安全除法 */
export function decDiv(a: DecimalSource, b: DecimalSource, fallback = 0): Decimal {
  const da = safeDec(a, 0);
  const db = safeDec(b, 0);
  if (db.lte(0)) return new Decimal(fallback);
  return da.div(db);
}

/** 大数安全幂次（支持任意大指数，永不溢出 Infinity） */
export function decPow(base: DecimalSource, exp: DecimalSource): Decimal {
  const db = D(base, 0);
  const de = D(exp, 0);
  if (de.eq(0)) return ONE;
  if (db.lte(0)) return ZERO;
  if (db.eq(1)) return ONE;
  const res = db.pow(de);
  return Decimal.isNaN(res) || !Decimal.isFinite(res) ? ZERO : res;
}

/** 大数取整（小于 1e15 精确四舍五入，极大数直接保留避免精度损失） */
export function decRound(v: DecimalSource): Decimal {
  const d = safeDec(v, 0);
  if (d.lt(DEC_1E15)) return new Decimal(Math.round(d.toNumber()));
  return d;
}

/** 大数向下取整 */
export function decFloor(v: DecimalSource): Decimal {
  const d = safeDec(v, 0);
  if (d.lt(DEC_1E15)) return new Decimal(Math.floor(d.toNumber()));
  return d;
}

export function decMax(a: DecimalSource, b: DecimalSource): Decimal {
  const da = D(a, 0);
  const db = D(b, 0);
  return da.gte(db) ? da : db;
}

export function decMin(a: DecimalSource, b: DecimalSource): Decimal {
  const da = D(a, 0);
  const db = D(b, 0);
  return da.lte(db) ? da : db;
}

/** 安全的以 10 为底对数（支持 1e100000+，返回普通 number 供战力与曲线计算） */
export function decLog10(v: DecimalSource): number {
  const d = safeDec(v, 0);
  if (d.lte(1)) return 0;
  const l = d.log10().toNumber();
  return Number.isFinite(l) && l > 0 ? l : 0;
}

/** 严格单调的大数对数几何平均：0.5 * (log10(a) + log10(b)) */
export function decGeoMeanLog10(a: DecimalSource, b: DecimalSource): number {
  const la = decLog10(decMax(a, 1));
  const lb = decLog10(decMax(b, 1));
  const avg = 0.5 * (la + lb);
  return Number.isFinite(avg) ? Math.max(0, avg) : 0;
}

/**
 * 大数比值 a / b，安全钳制为普通 number [0, maxRatio]，
 * 即使 a 和 b 都在 1e10000 数量级也能精准计算血条比例、护甲减伤与战力胜率。
 */
export function decRatio(a: DecimalSource, b: DecimalSource, maxRatio = 1e12): number {
  const da = safeDec(a, 0);
  const db = safeDec(b, 0);
  if (da.lte(0)) return 0;
  if (db.lte(0)) return maxRatio;
  const r = da.div(db);
  if (r.gte(maxRatio)) return maxRatio;
  const n = r.toNumber();
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** 大数场景 O(1) 等比数列闭式步数估算（支持任意量级预算与一次买数万级） */
export function estimateGeometricStepsDec(
  firstCost: DecimalSource,
  ratio: number,
  budget: DecimalSource,
  maxSteps: number
): number {
  const fc = safeDec(firstCost, 0);
  const bg = safeDec(budget, 0);
  if (maxSteps <= 0 || fc.lte(0) || bg.lt(fc) || ratio <= 1) return 0;
  // firstCost * (ratio^n - 1) / (ratio - 1) <= budget
  const rhs = bg.div(fc).mul(ratio - 1).add(1);
  if (rhs.lte(1)) return 1;
  const n = Math.floor(rhs.ln().toNumber() / Math.log(ratio));
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(maxSteps, n);
}

/** 大数安全预算校验（无 53-bit ULP 浮点漂移） */
export function canAddWithinBudgetDec(
  currentTotal: DecimalSource,
  nextCost: DecimalSource,
  budget: DecimalSource
): boolean {
  const nc = safeDec(nextCost, 0);
  const bg = safeDec(budget, 0);
  if (nc.lte(0) || bg.lte(0) || nc.gt(bg)) return false;
  return safeDec(currentTotal, 0).add(nc).lte(bg);
}

// ===== 兼容有界 JS number 工具函数（用于等级、倍率百分比、装备单项评分等小量级字段） =====

/** 将任意未知输入清洗为有限非负数，并封顶至 max */
export function safeNum(v: unknown, fallback = 0, max = SAFE_STAT_CAP): number {
  if (v instanceof Decimal) {
    return decToNumber(v, fallback, max);
  }
  const n = typeof v === 'number' ? v : Number(v);
  if (n === Number.POSITIVE_INFINITY) return max;
  if (!Number.isFinite(n)) return fallback;
  if (n <= 0) return 0;
  return n > max ? max : n;
}

/** 将任意有限整数清洗到 [min, max] 区间 */
export function safeInt(v: unknown, fallback = 0, min = 0, max = 1e12): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  const f = Math.floor(n);
  if (f < min) return min;
  return f > max ? max : f;
}

/** 安全非负加法（JS number 有界场景） */
export function safeAdd(a: number, b: number, max = SAFE_RESOURCE_CAP): number {
  const sa = safeNum(a, 0, max);
  const sb = safeNum(b, 0, max);
  const sum = sa + sb;
  if (!Number.isFinite(sum) || sum > max) return max;
  return sum;
}

/** 安全非负减法（JS number 有界场景） */
export function safeSub(a: number, b: number, max = SAFE_RESOURCE_CAP): number {
  const sa = safeNum(a, 0, max);
  const sb = safeNum(b, 0, max);
  if (sb >= sa) return 0;
  const diff = sa - sb;
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

/** 安全乘法（JS number 有界场景） */
export function safeMul(a: number, b: number, max = SAFE_STAT_CAP): number {
  const sa = safeNum(a, 0, max);
  const sb = safeNum(b, 0, max);
  if (sa === 0 || sb === 0) return 0;
  const prod = sa * sb;
  if (!Number.isFinite(prod) || prod > max) return max;
  return prod;
}

/** 安全幂次计算（JS number 有界场景） */
export function safePow(base: number, exp: number, max = SAFE_STAT_CAP): number {
  if (!Number.isFinite(base) || !Number.isFinite(exp)) return max;
  if (exp === 0) return 1;
  if (base <= 0) return 0;
  if (base === 1) return 1;
  const logMax = Math.log10(max);
  const estLog = exp * Math.log10(base);
  if (!Number.isFinite(estLog)) return max;
  if (estLog >= logMax) return max;
  if (estLog < -300) return 0;
  const val = Math.pow(base, exp);
  if (!Number.isFinite(val) || val > max) return max;
  return val;
}

export function safeLog10GeoMean(a: number, b: number): number {
  const sa = Math.max(1, safeNum(a, 1, SAFE_STAT_CAP));
  const sb = Math.max(1, safeNum(b, 1, SAFE_STAT_CAP));
  const la = Math.log10(sa);
  const lb = Math.log10(sb);
  const avg = 0.5 * (la + lb);
  return Number.isFinite(avg) ? Math.max(0, avg) : 0;
}

export function estimateGeometricSteps(
  firstCost: number,
  ratio: number,
  budget: number,
  maxSteps: number
): number {
  return estimateGeometricStepsDec(firstCost, ratio, budget, maxSteps);
}

export function canAddWithinBudget(currentTotal: number, nextCost: number, budget: number): boolean {
  if (!Number.isFinite(nextCost) || nextCost <= 0) return false;
  if (!Number.isFinite(budget) || budget <= 0) return false;
  if (nextCost > budget) return false;
  const nextTotal = currentTotal + nextCost;
  return Number.isFinite(nextTotal) && nextTotal <= budget;
}
