import type { Matchup, Outcome, RoundResult } from './types';

/**
 * Validation identical to private.allocation_error() in the database.
 * Returns an error code, or null when the allocation is valid.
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
  if (total !== soldiers) return 'wrong_total';
  return null;
}

export interface MatchDetail {
  /** doubled tower points for A and B */
  a2: number;
  b2: number;
  result: Outcome;
  /** per tower: who took it */
  towers: Outcome[];
}

/** One battle. Larger army takes the tower; equal armies split its points. */
export function playMatch(a: number[], b: number[], values: number[]): MatchDetail {
  let a2 = 0;
  let b2 = 0;
  const towers: Outcome[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (a[i] > b[i]) {
      a2 += 2 * v;
      towers.push('A');
    } else if (a[i] < b[i]) {
      b2 += 2 * v;
      towers.push('B');
    } else {
      a2 += v;
      b2 += v;
      towers.push('D');
    }
  }
  return { a2, b2, result: a2 > b2 ? 'A' : a2 < b2 ? 'B' : 'D', towers };
}

/** +1 if a beats b, 0 for a draw, -1 for a loss. */
export function outcomeSign(a: number[], b: number[], values: number[]): number {
  let diff = 0;
  for (let i = 0; i < values.length; i++) {
    if (a[i] > b[i]) diff += values[i];
    else if (a[i] < b[i]) diff -= values[i];
  }
  return diff > 0 ? 1 : diff < 0 ? -1 : 0;
}

export const POINTS = { win: 3, draw: 1, loss: 0 } as const;

export interface ScoreEntry {
  playerId: string;
  /** null = did not submit */
  allocation: number[] | null;
}

/**
 * Full round-robin, mirroring private.resolve_round() in the database.
 * Players without an allocation get a result row with zero points.
 */
export function scoreRound(
  roundId: string,
  entries: ScoreEntry[],
  values: number[],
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
      const m = playMatch(p.allocation, q.allocation, values);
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
