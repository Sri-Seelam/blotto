import { BUNDLES, DEADLY_PENALTY, MULTIPLY_CAP, type Rule } from './rules';
import type { Matchup, Outcome, RoundResult } from './types';

/**
 * Validation identical to private.allocation_error() in the database.
 * Any whole, non-negative numbers using AT MOST `soldiers` are valid
 * (unplaced soldiers simply don't fight). Returns an error code or null.
 */
export function validateAllocation(alloc: unknown, towers: number, soldiers: number): string | null {
  if (!Array.isArray(alloc)) return 'missing_allocation';
  if (alloc.length !== towers) return 'wrong_tower_count';
  let total = 0;
  for (const v of alloc) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'missing_value';
    if (!Number.isInteger(v)) return 'malformed_allocation';
    if (v < 0) return 'negative_value';
    total += v;
  }
  if (total > soldiers) return 'too_many_soldiers';
  return null;
}

export interface Extra {
  label: string;
  points: number;
}

export interface MatchDetail {
  /** doubled total points for A and B (castle points + bonuses − penalties) */
  a2: number;
  b2: number;
  result: Outcome;
  /** per tower: who took it */
  towers: Outcome[];
  /** armies actually present at each tower (differs from the allocation only in Soldier Snowball) */
  effA: number[];
  effB: number[];
  /** reinforcements that arrived at each tower (Soldier Snowball) */
  carryA: number[];
  carryB: number[];
  /** castle points only */
  castleA: number;
  castleB: number;
  /** bonuses (positive) and penalties (negative) */
  extrasA: Extra[];
  extrasB: Extra[];
}

/**
 * One battle under the round's rule. The larger army takes a tower and its
 * points; a tie scores 0 for both. Mirrors private.battle() in the database.
 */
export function playMatch(a: number[], b: number[], values: number[], rule: Rule = 'standard'): MatchDetail {
  const T = values.length;
  const effA = a.slice(0, T);
  const effB = b.slice(0, T);
  const carryA = new Array<number>(T).fill(0);
  const carryB = new Array<number>(T).fill(0);
  const towers: Outcome[] = [];
  let castleA = 0;
  let castleB = 0;
  for (let i = 0; i < T; i++) {
    if (effA[i] > effB[i]) {
      castleA += values[i];
      towers.push('A');
      if (rule === 'snowball' && i + 1 < T) {
        const c = Math.floor(effA[i] / 2);
        effA[i + 1] += c;
        carryA[i + 1] = c;
      }
    } else if (effA[i] < effB[i]) {
      castleB += values[i];
      towers.push('B');
      if (rule === 'snowball' && i + 1 < T) {
        const c = Math.floor(effB[i] / 2);
        effB[i + 1] += c;
        carryB[i + 1] = c;
      }
    } else {
      towers.push('D');
    }
  }
  const extrasA: Extra[] = [];
  const extrasB: Extra[] = [];
  if (rule === 'deadly') {
    let pa = 0;
    let pb = 0;
    for (let i = 0; i + 1 < T; i++) {
      if (towers[i] === 'B' && towers[i + 1] === 'B') pa++;
      if (towers[i] === 'A' && towers[i + 1] === 'A') pb++;
    }
    if (pa) extrasA.push({ label: `${pa} back-to-back loss${pa === 1 ? '' : 'es'}`, points: -DEADLY_PENALTY * pa });
    if (pb) extrasB.push({ label: `${pb} back-to-back loss${pb === 1 ? '' : 'es'}`, points: -DEADLY_PENALTY * pb });
  }
  if (rule === 'bundles') {
    for (const bundle of BUNDLES) {
      if (bundle.towers.some((t) => t > T)) continue;
      if (bundle.towers.every((t) => towers[t - 1] === 'A')) extrasA.push({ label: bundle.name, points: bundle.bonus });
      if (bundle.towers.every((t) => towers[t - 1] === 'B')) extrasB.push({ label: bundle.name, points: bundle.bonus });
    }
  }
  if (rule === 'multiply') {
    castleA = multiplyWon(towers, values, 'A');
    castleB = multiplyWon(towers, values, 'B');
  }
  const sa = castleA + extrasA.reduce((s, e) => s + e.points, 0);
  const sb = castleB + extrasB.reduce((s, e) => s + e.points, 0);
  return { a2: 2 * sa, b2: 2 * sb, result: sa > sb ? 'A' : sa < sb ? 'B' : 'D', towers, effA, effB, carryA, carryB, castleA, castleB, extrasA, extrasB };
}

/** Multiplicative Mayhem: product of the values of towers won (0 if none), capped. */
export function multiplyWon(towers: Outcome[], values: number[], side: Outcome, upTo = towers.length): number {
  let p = 1;
  let any = false;
  for (let i = 0; i < upTo; i++) {
    if (towers[i] !== side) continue;
    any = true;
    p = Math.min(MULTIPLY_CAP, p * values[i]);
  }
  return any ? p : 0;
}

/** +1 if a beats b, 0 for a draw, -1 for a loss. */
export function outcomeSign(a: number[], b: number[], values: number[], rule: Rule = 'standard'): number {
  if (rule === 'standard') {
    let diff = 0;
    for (let i = 0; i < values.length; i++) {
      if (a[i] > b[i]) diff += values[i];
      else if (a[i] < b[i]) diff -= values[i];
    }
    return diff > 0 ? 1 : diff < 0 ? -1 : 0;
  }
  const m = playMatch(a, b, values, rule);
  return m.a2 > m.b2 ? 1 : m.a2 < m.b2 ? -1 : 0;
}

export const POINTS = { win: 3, draw: 1, loss: 0 } as const;

export interface ScoreEntry {
  playerId: string;
  /** null = did not submit */
  allocation: number[] | null;
}

/**
 * Full round-robin, mirroring private.resolve_round() in the database.
 * A tower "won" in the results is one the player actually held in that battle.
 * Players without an allocation get a result row with zero points.
 */
export function scoreRound(
  roundId: string,
  entries: ScoreEntry[],
  values: number[],
  rule: Rule = 'standard',
): { results: RoundResult[]; matchups: Matchup[] } {
  const T = values.length;
  const parts = entries.filter((e): e is { playerId: string; allocation: number[] } => !!e.allocation);
  const stats = new Map<string, RoundResult>();
  for (const e of entries) {
    stats.set(e.playerId, {
      roundId,
      playerId: e.playerId,
      submitted: !!e.allocation,
      wins: 0,
      draws: 0,
      losses: 0,
      matches: 0,
      points: 0,
      towerPoints2: 0,
      towerWins: new Array(T).fill(0),
      towerTies: new Array(T).fill(0),
    });
  }
  const matchups: Matchup[] = [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      let p = parts[i];
      let q = parts[j];
      if (q.playerId < p.playerId) [p, q] = [q, p]; // same ordering rule as the database
      const m = playMatch(p.allocation, q.allocation, values, rule);
      matchups.push({ roundId, playerA: p.playerId, playerB: q.playerId, scoreA2: m.a2, scoreB2: m.b2, result: m.result });
      const sp = stats.get(p.playerId)!;
      const sq = stats.get(q.playerId)!;
      sp.matches++;
      sq.matches++;
      sp.towerPoints2 += m.a2;
      sq.towerPoints2 += m.b2;
      if (m.result === 'A') {
        sp.wins++;
        sq.losses++;
      } else if (m.result === 'B') {
        sq.wins++;
        sp.losses++;
      } else {
        sp.draws++;
        sq.draws++;
      }
      m.towers.forEach((t, k) => {
        if (t === 'A') sp.towerWins[k]++;
        else if (t === 'B') sq.towerWins[k]++;
        else {
          sp.towerTies[k]++;
          sq.towerTies[k]++;
        }
      });
    }
  }
  for (const s of stats.values()) s.points = POINTS.win * s.wins + POINTS.draw * s.draws;
  return { results: [...stats.values()], matchups };
}

export function winPercent(r: Pick<RoundResult, 'wins' | 'matches'>): number {
  return r.matches > 0 ? (100 * r.wins) / r.matches : 0;
}

/** Standard competition ranking ("1, 1, 3"). `better(a,b)` < 0 when a ranks above b. */
export function competitionRanks<T>(items: T[], compare: (a: T, b: T) => number): { item: T; rank: number }[] {
  const sorted = [...items].sort(compare);
  const out: { item: T; rank: number }[] = [];
  sorted.forEach((item, i) => {
    const rank = i > 0 && compare(sorted[i - 1], item) === 0 ? out[i - 1].rank : i + 1;
    out.push({ item, rank });
  });
  return out;
}

/** Number of different armies: compositions of S into T non-negative parts = C(S+T-1, T-1). */
export function countStrategies(soldiers: number, towers: number): number {
  let n = 1;
  const k = towers - 1;
  for (let i = 1; i <= k; i++) n = (n * (soldiers + i)) / i;
  return Math.round(n);
}
