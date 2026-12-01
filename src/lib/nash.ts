import type { Rule } from './rules';
import { outcomeSign } from './scoring';
import { bestResponse } from './counter';
import { randomAllocation, seededRng, weightedRandomAllocation } from './strategies';

/**
 * Payoff matrix of the RESTRICTED game: A[i*n+j] = +1 if strategy i beats j,
 * 0 for a draw, -1 for a loss. The game is symmetric and zero-sum
 * (A is antisymmetric), so its value is 0.
 */
export function payoffMatrix(strats: number[][], values: number[], rule: Rule = 'standard'): Float64Array {
  const n = strats.length;
  const A = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const s = outcomeSign(strats[i], strats[j], values, rule);
      A[i * n + j] = s;
      A[j * n + i] = -s;
    }
  return A;
}

function mul(A: Float64Array, n: number, x: Float64Array | number[], out: Float64Array) {
  for (let i = 0; i < n; i++) {
    let s = 0;
    const row = i * n;
    for (let j = 0; j < n; j++) s += A[row + j] * x[j];
    out[i] = s;
  }
}

/** Largest payoff any pure strategy in the set earns against mix x (0 = exact equilibrium). */
export function exploitability(A: Float64Array, n: number, x: number[]): number {
  const u = new Float64Array(n);
  mul(A, n, x, u);
  let m = -Infinity;
  for (let i = 0; i < n; i++) m = Math.max(m, u[i]);
  return m;
}

export interface EquilibriumResult {
  weights: number[];
  exploitability: number;
  history: { iteration: number; exploitability: number }[];
  iterations: number;
}

/**
 * Regret matching+ in self-play with linear averaging. For a two-player
 * zero-sum game the average strategy converges to a Nash equilibrium of the
 * restricted game; we stop after `iterations` and report how far from exact
 * it still is (its exploitability).
 */
export function approximateEquilibrium(A: Float64Array, n: number, iterations = 4000): EquilibriumResult {
  const regret = new Float64Array(n);
  const avg = new Float64Array(n);
  const x = new Float64Array(n).fill(1 / n);
  const u = new Float64Array(n);
  const history: { iteration: number; exploitability: number }[] = [];
  let weightSum = 0;
  const every = Math.max(1, Math.floor(iterations / 60));
  for (let t = 1; t <= iterations; t++) {
    mul(A, n, x, u);
    let ev = 0;
    for (let i = 0; i < n; i++) ev += x[i] * u[i];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      regret[i] = Math.max(0, regret[i] + u[i] - ev);
      sum += regret[i];
    }
    for (let i = 0; i < n; i++) x[i] = sum > 0 ? regret[i] / sum : 1 / n;
    for (let i = 0; i < n; i++) avg[i] += t * x[i];
    weightSum += t;
    if (t % every === 0 || t === iterations) {
      const mix = Array.from(avg, (v) => v / weightSum);
      history.push({ iteration: t, exploitability: exploitability(A, n, mix) });
    }
  }
  const weights = Array.from(avg, (v) => v / weightSum);
  return { weights, exploitability: exploitability(A, n, weights), history, iterations };
}

/**
 * Tests the restricted equilibrium against armies OUTSIDE the set. If any
 * scores above 0 against the mix, the mix is not an equilibrium of the full game.
 */
export function outsideCheck(strats: number[][], weights: number[], values: number[], soldiers: number, samples = 4000, seed = 7, rule: Rule = 'standard') {
  const rng = seededRng(seed);
  const T = values.length;
  const support = strats.map((s, i) => ({ s, w: weights[i] })).filter((e) => e.w > 1e-4);
  const score = (cand: number[]) => support.reduce((acc, e) => acc + e.w * outcomeSign(cand, e.s, values, rule), 0);
  let best = { allocation: strats[0], payoff: -Infinity };
  const consider = (cand: number[]) => {
    const p = score(cand);
    if (p > best.payoff) best = { allocation: cand, payoff: p };
  };
  for (let k = 0; k < samples; k++) {
    consider(k % 2 ? randomAllocation(soldiers, T, rng) : weightedRandomAllocation(soldiers, values, rng, 1.2));
  }
  for (const e of support.slice(0, 12)) consider(bestResponse(e.s, values, soldiers, rule).allocation);
  return best;
}
