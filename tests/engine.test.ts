import { describe, expect, it } from 'vitest';
import { countStrategies, outcomeSign, playMatch, scoreRound, validateAllocation } from '../src/lib/scoring';
import { equalAllocation, proportionalAllocation, randomAllocation, seededRng, botAllocation, BOT_STYLES } from '../src/lib/strategies';
import { bestResponse } from '../src/lib/counter';
import { approximateEquilibrium, payoffMatrix, exploitability } from '../src/lib/nash';
import { classify, findCycle, towerStats } from '../src/lib/analytics';
import { runSimulation } from '../src/lib/simulation';

const V5 = [1, 2, 3, 4, 5];

function allCompositions(S: number, T: number): number[][] {
  if (T === 1) return [[S]];
  const out: number[][] = [];
  for (let k = 0; k <= S; k++) for (const rest of allCompositions(S - k, T - 1)) out.push([k, ...rest]);
  return out;
}

describe('playMatch', () => {
  it('larger army takes each tower', () => {
    const m = playMatch([20, 20, 20, 20, 20], [0, 0, 30, 35, 35], V5);
    expect(m.towers).toEqual(['A', 'A', 'B', 'B', 'B']);
    expect(m.a2).toBe(6); // 1 + 2 points, doubled
    expect(m.b2).toBe(24); // 3 + 4 + 5, doubled
    expect(m.result).toBe('B');
  });
  it('a tied tower scores 0 for both', () => {
    const m = playMatch([10, 20, 30, 20, 20], [10, 20, 30, 20, 20], V5);
    expect(m.a2).toBe(0);
    expect(m.b2).toBe(0);
    expect(m.result).toBe('D');
    const n = playMatch([0, 0, 34, 33, 33], [1, 1, 32, 33, 33], V5);
    expect([n.a2, n.b2, n.result]).toEqual([6, 6, 'D']); // 3 v 1+2, towers 4 and 5 worth nothing
  });
  it('outcomeSign agrees with playMatch', () => {
    const rng = seededRng(3);
    for (let k = 0; k < 2000; k++) {
      const a = randomAllocation(100, 5, rng);
      const b = randomAllocation(100, 5, rng);
      const m = playMatch(a, b, V5);
      expect(outcomeSign(a, b, V5)).toBe(m.result === 'A' ? 1 : m.result === 'B' ? -1 : 0);
      expect(m.a2 + m.b2).toBeLessThanOrEqual(30);
    }
  });
});

describe('validateAllocation', () => {
  it('accepts up to 100 non-negative integers over 5 towers', () => {
    expect(validateAllocation([20, 20, 20, 20, 20], 5, 100)).toBeNull();
    expect(validateAllocation([0, 0, 0, 0, 100], 5, 100)).toBeNull();
  });
  it('rejects invalid armies', () => {
    expect(validateAllocation([20, 20, 20, 20, 19], 5, 100)).toBeNull(); // fewer is allowed
    expect(validateAllocation([0, 0, 0, 0, 0], 5, 100)).toBeNull();
    expect(validateAllocation([20, 20, 20, 20, 21], 5, 100)).toBe('too_many_soldiers');
    expect(validateAllocation([-1, 21, 20, 20, 40], 5, 100)).toBe('negative_value');
    expect(validateAllocation([25, 25, 25, 25], 5, 100)).toBe('wrong_tower_count');
    expect(validateAllocation([20.5, 19.5, 20, 20, 20], 5, 100)).toBe('malformed_allocation');
    expect(validateAllocation('nope', 5, 100)).toBe('missing_allocation');
  });
});

describe('scoreRound', () => {
  it('round-robin invariants hold for a 35-player class', () => {
    const rng = seededRng(11);
    const entries = Array.from({ length: 37 }, (_, i) => ({
      playerId: `p${String(i).padStart(2, '0')}`,
      allocation: i % 12 === 5 ? null : botAllocation(BOT_STYLES[i % BOT_STYLES.length], 100, V5, rng),
    }));
    const { results, matchups } = scoreRound('r1', entries, V5);
    const n = entries.filter((e) => e.allocation).length;
    expect(matchups.length).toBe((n * (n - 1)) / 2);
    const wins = results.reduce((s, r) => s + r.wins, 0);
    const losses = results.reduce((s, r) => s + r.losses, 0);
    const draws = results.reduce((s, r) => s + r.draws, 0);
    expect(wins).toBe(losses);
    expect(wins + draws / 2).toBe(matchups.length);
    for (const r of results) {
      if (!r.submitted) {
        expect(r.points).toBe(0);
        expect(r.matches).toBe(0);
        continue;
      }
      expect(r.matches).toBe(n - 1);
      expect(r.wins + r.draws + r.losses).toBe(n - 1);
      expect(r.points).toBe(3 * r.wins + r.draws);
      r.towerWins.forEach((w, i) => expect(w + r.towerTies[i]).toBeLessThanOrEqual(n - 1));
    }
    const ts = towerStats(results, 5);
    ts.forEach((t) => expect(t.captureRate + t.tieRate).toBeCloseTo(1, 10));
  });
});

describe('strategy generators', () => {
  it('random armies are valid and uniform over all compositions', () => {
    const rng = seededRng(5);
    const counts = new Map<string, number>();
    const N = 60000;
    for (let k = 0; k < N; k++) {
      const a = randomAllocation(3, 3, rng);
      expect(validateAllocation(a, 3, 3)).toBeNull();
      counts.set(a.join(','), (counts.get(a.join(',')) ?? 0) + 1);
    }
    expect(counts.size).toBe(10); // C(5,2)
    for (const c of counts.values()) expect(Math.abs(c / N - 0.1)).toBeLessThan(0.01);
    for (let k = 0; k < 500; k++) expect(validateAllocation(randomAllocation(100, 5, rng), 5, 100)).toBeNull();
  });
  it('preset armies use every soldier', () => {
    expect(equalAllocation(100, 5, V5)).toEqual([20, 20, 20, 20, 20]);
    expect(equalAllocation(100, 3, [1, 2, 3])).toEqual([33, 33, 34]);
    expect(proportionalAllocation(100, V5).reduce((s, v) => s + v, 0)).toBe(100);
    const rng = seededRng(9);
    for (const style of BOT_STYLES)
      for (let k = 0; k < 50; k++) expect(validateAllocation(botAllocation(style, 100, V5, rng), 5, 100)).toBeNull();
  });
  it('counts strategies', () => {
    expect(countStrategies(100, 5)).toBe(4598126);
    expect(countStrategies(3, 3)).toBe(10);
  });
});

describe('bestResponse (counter-strategy)', () => {
  it('is optimal: matches brute force on a small game', () => {
    const values = [1, 2, 3, 4];
    const all = allCompositions(12, 4);
    expect(all.length).toBe(countStrategies(12, 4));
    for (const target of all) {
      let best = -Infinity;
      for (const b of all) {
        const m = playMatch(b, target, values);
        best = Math.max(best, m.a2 - m.b2);
      }
      const r = bestResponse(target, values, 12);
      expect(validateAllocation(r.allocation, 4, 12)).toBeNull();
      expect(r.our2 - r.their2).toBe(best);
    }
  });
  it('produces a valid army that beats the target when it says so', () => {
    const rng = seededRng(21);
    let beaten = 0;
    for (let k = 0; k < 3000; k++) {
      const t = randomAllocation(100, 5, rng);
      const r = bestResponse(t, V5, 100);
      expect(validateAllocation(r.allocation, 5, 100)).toBeNull();
      expect(outcomeSign(r.allocation, t, V5)).toBe(r.beats ? 1 : r.our2 === r.their2 ? 0 : -1);
      if (r.beats) beaten++;
    }
    expect(beaten).toBe(3000); // every random army has a counter
  });
});

describe('restricted-game equilibrium', () => {
  it('finds the uniform mix in rock–paper–scissors', () => {
    const A = new Float64Array([0, -1, 1, 1, 0, -1, -1, 1, 0]);
    const r = approximateEquilibrium(A, 3, 3000);
    r.weights.forEach((w) => expect(w).toBeCloseTo(1 / 3, 2));
    expect(r.exploitability).toBeLessThan(0.01);
  });
  it('reduces exploitability on a real Blotto strategy set', () => {
    const rng = seededRng(4);
    const strats = Array.from({ length: 40 }, () => randomAllocation(100, 5, rng));
    const A = payoffMatrix(strats, V5);
    const uniform = new Array(40).fill(1 / 40);
    const r = approximateEquilibrium(A, 40, 4000);
    expect(r.weights.reduce((s, w) => s + w, 0)).toBeCloseTo(1, 9);
    expect(r.exploitability).toBeLessThan(exploitability(A, 40, uniform));
    expect(r.exploitability).toBeLessThan(0.05);
  });
});

describe('analytics', () => {
  it('classifies typical armies', () => {
    expect(classify([20, 20, 20, 20, 20], V5)).toBe('Balanced');
    expect(classify([7, 13, 20, 27, 33], V5)).toBe('Proportional');
    expect(classify([0, 0, 0, 0, 100], V5)).toBe('All-in');
    expect(classify([0, 0, 45, 0, 55], V5)).toBe('Sniper');
    expect(classify([2, 3, 5, 40, 50], V5)).toBe('Top-heavy');
    expect(classify([30, 30, 20, 20, 0], V5)).toBe('Underdog');
  });
  it('finds non-transitive cycles', () => {
    const items = [
      { id: 'a', allocation: [34, 33, 33] },
      { id: 'b', allocation: [0, 50, 50] },
      { id: 'c', allocation: [45, 0, 55] },
    ];
    const v = [1, 1, 1];
    // a beats b? a wins tower 1 only -> loses. Check the cycle detector against outcomeSign directly.
    const cyc = findCycle(items, v);
    if (cyc) {
      expect(outcomeSign(cyc[0].allocation, cyc[1].allocation, v)).toBe(1);
      expect(outcomeSign(cyc[1].allocation, cyc[2].allocation, v)).toBe(1);
      expect(outcomeSign(cyc[2].allocation, cyc[0].allocation, v)).toBe(1);
    }
    const rps = [
      { id: 'x', allocation: [50, 50, 0] },
      { id: 'y', allocation: [40, 0, 60] },
      { id: 'z', allocation: [0, 60, 40] },
    ];
    expect(findCycle(rps, v)).not.toBeNull();
  });
  it('simulation evaluates valid armies', () => {
    const rng = seededRng(2);
    const opponents = Array.from({ length: 30 }, () => randomAllocation(100, 5, rng));
    const sim = runSimulation({ opponents, soldiers: 100, values: V5, count: 2000, mode: 'uniform', seed: 1 });
    expect(sim.samples.length).toBe(2000);
    expect(sim.histogram.reduce((s, b) => s + b.count, 0)).toBe(2000);
    expect(sim.samples[0].pointsPerMatch).toBeGreaterThanOrEqual(sim.samples[1999].pointsPerMatch);
    sim.samples.slice(0, 50).forEach((s) => expect(validateAllocation(s.allocation, 5, 100)).toBeNull());
  });
});

describe('classic game (100 soldiers, towers 1–5)', () => {
  it('every one of the 4,598,126 armies can be beaten by some other army', () => {
    const V = [1, 2, 3, 4, 5];
    // subsets of towers worth more than half of the 15 points
    const subsets: number[][] = [];
    for (let m = 1; m < 32; m++) {
      const idx = [0, 1, 2, 3, 4].filter((i) => (m >> i) & 1);
      if (idx.reduce((s, i) => s + V[i], 0) * 2 > 15) subsets.push(idx);
    }
    let total = 0;
    let unbeatable = 0;
    const a = [0, 0, 0, 0, 0];
    for (a[0] = 0; a[0] <= 100; a[0]++)
      for (a[1] = 0; a[0] + a[1] <= 100; a[1]++)
        for (a[2] = 0; a[0] + a[1] + a[2] <= 100; a[2]++)
          for (a[3] = 0; a[0] + a[1] + a[2] + a[3] <= 100; a[3]++) {
            a[4] = 100 - a[0] - a[1] - a[2] - a[3];
            total++;
            // win each tower of some majority set with one soldier more than the enemy
            if (!subsets.some((T) => T.reduce((c, i) => c + a[i] + 1, 0) <= 100)) unbeatable++;
          }
    expect(total).toBe(countStrategies(100, 5));
    expect(unbeatable).toBe(0);
  });
  it('but with two equal towers, 50/50 cannot be beaten (only tied)', () => {
    const r = bestResponse([50, 50], [1, 1], 100);
    expect(r.beats).toBe(false);
    expect(r.our2).toBe(r.their2);
  });
});

describe('round rules', () => {
  const V10 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  it('Soldier Snowball: half of a winning army marches on, and chains', () => {
    const m = playMatch([10, 0, 0], [0, 4, 6], [1, 2, 3], 'snowball');
    // T1: 10 v 0 → A (+1), 5 march on. T2: 0+5 v 4 → A (+2), 2 march on. T3: 0+2 v 6 → B (+3)
    expect(m.towers).toEqual(['A', 'A', 'B']);
    expect(m.carryA).toEqual([0, 5, 2]);
    expect(m.effA).toEqual([10, 5, 2]);
    expect([m.a2 / 2, m.b2 / 2, m.result]).toEqual([3, 3, 'D']);
    const tie = playMatch([5, 0], [5, 3], [1, 2], 'snowball'); // a tie moves nobody
    expect(tie.carryA).toEqual([0, 0]);
    expect(tie.towers).toEqual(['D', 'B']);
  });
  it('Deadly Defeats: the rule’s own example (lose 2, 3, 4, 7, 8 → −15)', () => {
    const a = [10, 0, 0, 0, 10, 10, 0, 0, 10, 10];
    const b = [0, 5, 5, 5, 0, 0, 5, 5, 0, 0];
    const m = playMatch(a, b, V10, 'deadly');
    expect(m.extrasA).toEqual([{ label: '3 back-to-back losses', points: -15 }]);
    expect(m.a2 / 2).toBe(1 + 5 + 6 + 9 + 10 - 15);
    expect(m.b2 / 2).toBe(2 + 3 + 4 + 7 + 8 - 10); // b lost 5–6 and 9–10
    // a tie breaks a run of losses
    const t = playMatch([0, 1, 0], [1, 1, 1], [1, 1, 1], 'deadly');
    expect(t.extrasA).toEqual([]);
    expect(playMatch([0, 0, 1], [1, 1, 0], [1, 1, 1], 'deadly').a2).toBe(2 * (1 - 5));
  });
  it('Bonus Bundles: several bonuses can stack', () => {
    const a = [1, 1, 1, 1, 1, 0, 0, 1, 0, 0];
    const b = [0, 0, 0, 0, 0, 1, 1, 0, 1, 1];
    const m = playMatch(a, b, V10, 'bundles');
    expect(m.extrasA.map((e) => e.label)).toEqual(['Powers of 2', 'Fibonacci']);
    expect(m.a2 / 2).toBe(1 + 2 + 3 + 4 + 5 + 8 + 20 + 35);
    expect(m.b2 / 2).toBe(6 + 7 + 9 + 10);
    // a tie on tower 2 is not a win, so no bundle containing it pays
    const n = playMatch([1, 1, 1, 1, 1, 0, 1, 1, 0, 0], [0, 1, 0, 0, 0, 0, 0, 0, 0, 0], V10, 'bundles');
    expect(n.extrasA).toEqual([]);
  });
  it('Multiplicative Mayhem: the rule’s own example, ties, and no wins', () => {
    const m = playMatch([0, 9, 0, 0, 9, 0, 0, 0, 0, 9], [0, 0, 1, 1, 0, 1, 1, 1, 1, 0], V10, 'multiply');
    expect(m.a2 / 2).toBe(2 * 5 * 10); // tower 1 is a 0–0 tie: not a win
    expect(m.b2 / 2).toBe(3 * 4 * 6 * 7 * 8 * 9);
    expect(playMatch([5, 5], [5, 5], [3, 4], 'multiply').a2).toBe(0); // all ties: nobody won anything
    expect(playMatch([10, 0], [0, 10], [1, 4], 'multiply').a2 / 2).toBe(1); // winning only tower 1 scores 1
  });
  it('search-based counters are valid armies for every rule', () => {
    const rng = seededRng(8);
    for (const rule of ['snowball', 'deadly', 'bundles', 'multiply'] as const) {
      for (let k = 0; k < 15; k++) {
        const t = randomAllocation(100, 10, rng);
        const r = bestResponse(t, V10, 100, rule);
        expect(validateAllocation(r.allocation, 10, 100)).toBeNull();
        expect(r.beats).toBe(r.our2 > r.their2);
        expect(r.beats).toBe(true);
      }
    }
  });
  it('scoreRound uses the rule for every matchup', () => {
    const rng = seededRng(31);
    const entries = Array.from({ length: 12 }, (_, i) => ({ playerId: `p${i}`, allocation: randomAllocation(100, 10, rng) }));
    for (const rule of ['standard', 'snowball', 'deadly', 'bundles', 'multiply'] as const) {
      const { matchups } = scoreRound('r', entries, V10, rule);
      for (const m of matchups) {
        const a = entries.find((e) => e.playerId === m.playerA)!.allocation;
        const b = entries.find((e) => e.playerId === m.playerB)!.allocation;
        const d = playMatch(a, b, V10, rule);
        expect([m.scoreA2, m.scoreB2, m.result]).toEqual([d.a2, d.b2, d.result]);
      }
    }
  });
});
