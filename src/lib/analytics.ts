import { equalAllocation, proportionalAllocation } from './strategies';
import type { Rule } from './rules';
import { outcomeSign, playMatch } from './scoring';
import type { RoundResult } from './types';

export type Archetype = 'Balanced' | 'Proportional' | 'Top-heavy' | 'Underdog' | 'Sniper' | 'All-in' | 'Mixed';

export const ARCHETYPE_INFO: Record<Archetype, string> = {
  Balanced: 'About the same number of soldiers on every tower.',
  Proportional: 'Soldiers roughly in proportion to tower value.',
  'Top-heavy': 'Most soldiers on the two or so most valuable towers.',
  Underdog: 'Gives up the most valuable towers to win the cheaper ones.',
  Sniper: 'Leaves several towers completely empty and concentrates on the rest.',
  'All-in': 'At least 60% of the army on a single tower.',
  Mixed: 'Doesn’t fit a simple pattern.',
};

export const ARCHETYPE_ORDER: Archetype[] = ['Balanced', 'Proportional', 'Top-heavy', 'Underdog', 'Sniper', 'All-in', 'Mixed'];

function l1(a: number[], b: number[]) {
  return a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0);
}

export function classify(a: number[], values: number[]): Archetype {
  const S = a.reduce((s, v) => s + v, 0) || 1;
  const T = values.length;
  const shares = a.map((v) => v / S);
  if (Math.max(...shares) >= 0.6) return 'All-in';
  const zeros = a.filter((v) => v === 0).length;
  if (T >= 3 && zeros >= Math.floor(T / 2)) return 'Sniper';
  const dEq = l1(a, equalAllocation(S, T, values)) / S;
  const dProp = l1(a, proportionalAllocation(S, values)) / S;
  const valuesDiffer = new Set(values).size > 1;
  if (Math.min(dEq, dProp) <= 0.25) return !valuesDiffer || dEq <= dProp ? 'Balanced' : 'Proportional';
  const order = [...values.keys()].sort((x, y) => values[y] - values[x]);
  const k = Math.max(1, Math.ceil(T * 0.4));
  const top = order.slice(0, k).reduce((s, i) => s + shares[i], 0);
  const bottom = order.slice(T - k).reduce((s, i) => s + shares[i], 0);
  if (valuesDiffer && top >= 0.65) return 'Top-heavy';
  if (valuesDiffer && shares[order[0]] <= 0.08 && bottom >= 0.35) return 'Underdog';
  return 'Mixed';
}

export function averageAllocation(allocs: number[][], towers: number): number[] {
  if (!allocs.length) return new Array(towers).fill(0);
  const sum = new Array(towers).fill(0);
  for (const a of allocs) a.forEach((v, i) => (sum[i] += v));
  return sum.map((s) => s / allocs.length);
}

export function stdDevAllocation(allocs: number[][], towers: number): number[] {
  const avg = averageAllocation(allocs, towers);
  if (allocs.length < 2) return new Array(towers).fill(0);
  const sq = new Array(towers).fill(0);
  for (const a of allocs) a.forEach((v, i) => (sq[i] += (v - avg[i]) ** 2));
  return sq.map((s) => Math.sqrt(s / (allocs.length - 1)));
}

/** Histogram of how many soldiers the class put on one tower. */
export function allocationHistogram(allocs: number[][], tower: number, soldiers: number, bins = 10) {
  const width = Math.max(1, Math.round(soldiers / bins));
  const out = Array.from({ length: bins }, (_, b) => ({
    label: b === bins - 1 ? `${b * width}–${soldiers}` : `${b * width}–${(b + 1) * width - 1}`,
    from: b * width,
    count: 0,
  }));
  for (const a of allocs) out[Math.min(bins - 1, Math.floor(a[tower] / width))].count++;
  return out;
}

/** How often each tower was won outright or tied across all matchups. */
export function towerStats(results: RoundResult[], towers: number) {
  const parts = results.filter((r) => r.submitted);
  const n = parts.length;
  const contests = (n * (n - 1)) / 2;
  return Array.from({ length: towers }, (_, i) => {
    const decisive = parts.reduce((s, r) => s + (r.towerWins[i] ?? 0), 0);
    const tieCount = parts.reduce((s, r) => s + (r.towerTies[i] ?? 0), 0) / 2;
    return {
      tower: i,
      decisive,
      ties: tieCount,
      captureRate: contests ? decisive / contests : 0,
      tieRate: contests ? tieCount / contests : 0,
    };
  });
}

/** For each tower: share of decisive battles in which the WINNER captured it, and the loser. */
export function decisiveTowerRates(
  matchups: { playerA: string; playerB: string; result: 'A' | 'B' | 'D' }[],
  allocOf: Map<string, number[]>,
  values: number[],
  rule: Rule = 'standard',
) {
  const towers = values.length;
  const won = new Array(towers).fill(0);
  const lost = new Array(towers).fill(0);
  let n = 0;
  for (const m of matchups) {
    if (m.result === 'D') continue;
    const w = allocOf.get(m.result === 'A' ? m.playerA : m.playerB);
    const l = allocOf.get(m.result === 'A' ? m.playerB : m.playerA);
    if (!w || !l) continue;
    n++;
    const t = playMatch(w, l, values, rule).towers; // who actually held each tower
    for (let i = 0; i < towers; i++) {
      if (t[i] === 'A') won[i]++;
      else if (t[i] === 'B') lost[i]++;
    }
  }
  return Array.from({ length: towers }, (_, i) => ({ tower: i, winner: n ? won[i] / n : 0, loser: n ? lost[i] / n : 0, battles: n }));
}

/** Herfindahl concentration: 1/T for a perfectly even army, 1 for all-in on one tower. */
export function concentration(a: number[]): number {
  const S = a.reduce((s, v) => s + v, 0) || 1;
  return a.reduce((s, v) => s + (v / S) ** 2, 0);
}

export function archetypeStats(
  entries: { allocation: number[]; result: RoundResult | undefined }[],
  values: number[],
) {
  const groups = new Map<Archetype, { n: number; winRate: number; ppm: number }>();
  for (const e of entries) {
    if (!e.result || e.result.matches === 0) continue;
    const t = classify(e.allocation, values);
    const g = groups.get(t) ?? { n: 0, winRate: 0, ppm: 0 };
    g.n++;
    g.winRate += e.result.wins / e.result.matches;
    g.ppm += e.result.points / e.result.matches;
    groups.set(t, g);
  }
  return ARCHETYPE_ORDER.filter((t) => groups.has(t)).map((t) => {
    const g = groups.get(t)!;
    return { archetype: t, count: g.n, winRate: g.winRate / g.n, pointsPerMatch: g.ppm / g.n };
  });
}

/**
 * Looks for a rock–paper–scissors cycle: A beats B, B beats C, C beats A.
 * Returns the first one found (prefers cycles among strong players).
 */
export function findCycle<T extends { allocation: number[] }>(items: T[], values: number[], rule: Rule = 'standard'): [T, T, T] | null {
  const n = items.length;
  if (n < 3) return null;
  const beats: boolean[][] = items.map((a) => items.map((b) => outcomeSign(a.allocation, b.allocation, values, rule) > 0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (!beats[i][j]) continue;
      for (let k = 0; k < n; k++) if (beats[j][k] && beats[k][i]) return [items[i], items[j], items[k]];
    }
  return null;
}
