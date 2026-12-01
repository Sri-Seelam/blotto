import type { Rule } from './rules';
import { outcomeSign } from './scoring';
import { randomAllocation, seededRng, weightedRandomAllocation } from './strategies';

export interface Record3 {
  wins: number;
  draws: number;
  losses: number;
}

export interface SimStrategy extends Record3 {
  allocation: number[];
  winRate: number;
  /** leaderboard points per matchup (3 win / 1 draw / 0 loss) */
  pointsPerMatch: number;
}

export function recordAgainst(candidate: number[], opponents: number[][], values: number[], rule: Rule = 'standard'): Record3 {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  for (const o of opponents) {
    const s = outcomeSign(candidate, o, values, rule);
    if (s > 0) wins++;
    else if (s < 0) losses++;
    else draws++;
  }
  return { wins, draws, losses };
}

export type SimMode = 'uniform' | 'weighted';

export interface SimulationInput {
  opponents: number[][];
  soldiers: number;
  values: number[];
  count: number;
  mode: SimMode;
  seed?: number;
  rule?: Rule;
}

export interface SimulationOutput {
  samples: SimStrategy[]; // sorted best first
  histogram: { label: string; from: number; count: number }[];
  meanWinRate: number;
}

/**
 * Generates `count` valid random armies and plays each against every class
 * army. Uniform mode draws every possible army with equal probability;
 * weighted mode leans toward valuable towers.
 */
export function runSimulation({ opponents, soldiers, values, count, mode, seed = 1, rule = 'standard' }: SimulationInput): SimulationOutput {
  const rng = seededRng(seed);
  const T = values.length;
  const samples: SimStrategy[] = [];
  const n = opponents.length;
  for (let k = 0; k < count; k++) {
    const allocation =
      mode === 'uniform' ? randomAllocation(soldiers, T, rng) : weightedRandomAllocation(soldiers, values, rng, 1.2);
    const r = recordAgainst(allocation, opponents, values, rule);
    samples.push({
      allocation,
      ...r,
      winRate: n ? r.wins / n : 0,
      pointsPerMatch: n ? (3 * r.wins + r.draws) / n : 0,
    });
  }
  samples.sort((a, b) => b.pointsPerMatch - a.pointsPerMatch || b.winRate - a.winRate);
  const bins = 20;
  const histogram = Array.from({ length: bins }, (_, b) => ({ label: `${b * 5}%`, from: b * 5, count: 0 }));
  for (const s of samples) histogram[Math.min(bins - 1, Math.floor(s.winRate * bins))].count++;
  const meanWinRate = samples.reduce((s, x) => s + x.winRate, 0) / Math.max(1, samples.length);
  return { samples, histogram, meanWinRate };
}

/** Share of simulated armies that a given points-per-match beats (0–1). */
export function percentileAmong(samples: SimStrategy[], pointsPerMatch: number): number {
  if (!samples.length) return 0;
  let below = 0;
  for (const s of samples) if (s.pointsPerMatch < pointsPerMatch) below++;
  return below / samples.length;
}
