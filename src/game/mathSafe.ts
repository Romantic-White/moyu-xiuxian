/**
 * 跨浏览器大数安全护栏与闭式批量计算工具：
 * - 统一限制运行期数值在 1e240 以内（距 IEEE-754 上限 1.797e308 留足 68 个数量级缓冲，
 *   确保任意中间乘法、平方、开方或跨平台 JS 引擎都不出现 Infinity / NaN / localStorage null 污染）
 * - 提供 O(1) 等比数列闭式步数估算与单一累加器精确校验，彻底杜绝大数减法浮点漂移扣出负余额与低端机死循环
 */

export const SAFE_STAT_CAP = 1e240;
export const SAFE_RESOURCE_CAP = 1e240;
export const SAFE_LOG10_CAP = 240;

/** 将任意未知输入清洗为有限非负数，并封顶至 max */
export function safeNum(v: unknown, fallback = 0, max = SAFE_STAT_CAP): number {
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

/** 安全非负加法（永不溢出 Infinity 或 NaN） */
export function safeAdd(a: number, b: number, max = SAFE_RESOURCE_CAP): number {
  const sa = safeNum(a, 0, max);
  const sb = safeNum(b, 0, max);
  const sum = sa + sb;
  if (!Number.isFinite(sum) || sum > max) return max;
  return sum;
}

/** 安全非负减法（永不出现负数或 NaN） */
export function safeSub(a: number, b: number, max = SAFE_RESOURCE_CAP): number {
  const sa = safeNum(a, 0, max);
  const sb = safeNum(b, 0, max);
  if (sb >= sa) return 0;
  const diff = sa - sb;
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

/** 安全乘法（任一因子极大时在对数空间提前封顶，永不产出 Infinity/NaN） */
export function safeMul(a: number, b: number, max = SAFE_STAT_CAP): number {
  const sa = safeNum(a, 0, max);
  const sb = safeNum(b, 0, max);
  if (sa === 0 || sb === 0) return 0;
  const prod = sa * sb;
  if (!Number.isFinite(prod) || prod > max) return max;
  return prod;
}

/** 安全幂次计算（对数空间防溢出，保证跨浏览器一致且永不产出 Infinity） */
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

/**
 * 严格单调的对数几何平均强度：
 * 计算 log10(sqrt(a * b)) = 0.5 * (log10(a) + log10(b))，
 * 彻底绕开 a * b 在 1e154² = 1e308 处溢出成 Infinity 的经典陷阱。
 */
export function safeLog10GeoMean(a: number, b: number): number {
  const sa = Math.max(1, safeNum(a, 1, SAFE_STAT_CAP));
  const sb = Math.max(1, safeNum(b, 1, SAFE_STAT_CAP));
  const la = Math.log10(sa);
  const lb = Math.log10(sb);
  const avg = 0.5 * (la + lb);
  return Number.isFinite(avg) ? Math.max(0, avg) : 0;
}

/**
 * 在纯指数费用区间（cost(k) = firstCost * ratio^k, ratio > 1）内，
 * 使用 O(1) 等比数列闭式公式估算在 budget 内最多可买的步数，杜绝万级循环卡顿。
 */
export function estimateGeometricSteps(
  firstCost: number,
  ratio: number,
  budget: number,
  maxSteps: number
): number {
  if (
    maxSteps <= 0 ||
    !Number.isFinite(firstCost) ||
    firstCost <= 0 ||
    !Number.isFinite(budget) ||
    budget < firstCost ||
    ratio <= 1
  ) {
    return 0;
  }
  // 求解 firstCost * (ratio^n - 1) / (ratio - 1) <= budget
  const rhs = (budget / firstCost) * (ratio - 1) + 1;
  if (!Number.isFinite(rhs) || rhs <= 1) return 1;
  const n = Math.floor(Math.log(rhs) / Math.log(ratio));
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(maxSteps, n);
}

/**
 * 安全检验两个非负数相加是否不超过预算（避免大数截断漂移与 Infinity 绕过）
 */
export function canAddWithinBudget(currentTotal: number, nextCost: number, budget: number): boolean {
  if (!Number.isFinite(nextCost) || nextCost <= 0) return false;
  if (!Number.isFinite(budget) || budget <= 0) return false;
  if (nextCost > budget) return false;
  const nextTotal = currentTotal + nextCost;
  return Number.isFinite(nextTotal) && nextTotal <= budget;
}
