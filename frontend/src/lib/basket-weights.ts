/** Matches registry rules: each leg bps > 0, sum exactly 10000, at most 10 legs. */

export const BASKET_WEIGHT_SUM = 10_000;
export const BASKET_MAX_LEGS = 10;

/** Equal-weight default; remainder goes to the first leg so the sum is exactly 10000. */
export function equalWeightBps(count: number): number[] {
  if (count <= 0) return [];
  const n = Math.min(count, BASKET_MAX_LEGS);
  const base = Math.floor(BASKET_WEIGHT_SUM / n);
  const rem = BASKET_WEIGHT_SUM - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? rem : 0));
}

export function equalWeightMap(symbols: string[]): Record<string, number> {
  const weights = equalWeightBps(symbols.length);
  return Object.fromEntries(symbols.map((symbol, i) => [symbol, weights[i] ?? 0]));
}

/** Scale any positive weights to sum exactly 10000, with each leg at least 1. */
export function normalizeWeightBps(values: number[]): number[] {
  const n = values.length;
  if (n <= 0) return [];
  if (n === 1) return [BASKET_WEIGHT_SUM];
  const raw = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 1));
  const sum = raw.reduce((a, b) => a + b, 0);
  const scaled = raw.map((v) => Math.max(1, Math.round((v * BASKET_WEIGHT_SUM) / sum)));
  return fixWeightSum(scaled);
}

function fixWeightSum(weights: number[]): number[] {
  const next = weights.map((w) => Math.max(1, Math.round(w)));
  let total = next.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (total !== BASKET_WEIGHT_SUM && guard < 20_000) {
    if (total > BASKET_WEIGHT_SUM) {
      let idx = 0;
      for (let i = 1; i < next.length; i += 1) {
        if (next[i] > next[idx]) idx = i;
      }
      if (next[idx] <= 1) break;
      next[idx] -= 1;
      total -= 1;
    } else {
      let idx = 0;
      for (let i = 1; i < next.length; i += 1) {
        if (next[i] < next[idx]) idx = i;
      }
      next[idx] += 1;
      total += 1;
    }
    guard += 1;
  }
  return next;
}

/** Lock one leg weight; redistribute the remainder proportionally (sum stays 10000). */
export function setLockedWeightBps(
  weights: Record<string, number>,
  symbols: string[],
  lockedSymbol: string,
  lockedBps: number,
): Record<string, number> {
  const list = symbols.filter(Boolean);
  if (list.length === 0) return {};
  if (list.length === 1) return { [list[0]]: BASKET_WEIGHT_SUM };
  const others = list.filter((s) => s !== lockedSymbol);
  const locked = Math.min(
    BASKET_WEIGHT_SUM - others.length,
    Math.max(1, Math.round(lockedBps)),
  );
  const rest = BASKET_WEIGHT_SUM - locked;
  const otherValues = normalizeToSum(
    others.map((s) => (Number.isFinite(weights[s]) && weights[s] > 0 ? weights[s] : 1)),
    rest,
  );
  const next: Record<string, number> = { [lockedSymbol]: locked };
  others.forEach((s, i) => {
    next[s] = otherValues[i] ?? 1;
  });
  return next;
}

function normalizeToSum(values: number[], target: number): number[] {
  const n = values.length;
  if (n === 0) return [];
  const floor = n;
  const sumTarget = Math.max(floor, target);
  const raw = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 1));
  const sum = raw.reduce((a, b) => a + b, 0);
  const scaled = raw.map((v) => Math.max(1, Math.round((v * sumTarget) / sum)));
  const fixed = [...scaled];
  let total = fixed.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (total !== sumTarget && guard < 20_000) {
    if (total > sumTarget) {
      let idx = 0;
      for (let i = 1; i < fixed.length; i += 1) {
        if (fixed[i] > fixed[idx]) idx = i;
      }
      if (fixed[idx] <= 1) break;
      fixed[idx] -= 1;
      total -= 1;
    } else {
      let idx = 0;
      for (let i = 1; i < fixed.length; i += 1) {
        if (fixed[i] < fixed[idx]) idx = i;
      }
      fixed[idx] += 1;
      total += 1;
    }
    guard += 1;
  }
  return fixed;
}

export function weightsFromAmounts(symbols: string[], amounts: number[]): Record<string, number> {
  const bps = normalizeWeightBps(amounts);
  return Object.fromEntries(symbols.map((symbol, i) => [symbol, bps[i] ?? 0]));
}

export function amountForWeight(notional: number, weightBps: number): number {
  if (!(notional > 0) || !(weightBps > 0)) return 0;
  return (notional * weightBps) / BASKET_WEIGHT_SUM;
}

export function weightSum(weights: Record<string, number>, symbols: string[]): number {
  return symbols.reduce((sum, symbol) => sum + (weights[symbol] ?? 0), 0);
}
