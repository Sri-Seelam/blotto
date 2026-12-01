import type { Rule } from './rules';
import { playMatch } from './scoring';
import { randomAllocation, seededRng } from './strategies';

/**
 * Best reply to one fixed army.
 *
 * Standard rule: EXACT. For each tower we win it (cost = enemy soldiers + 1,
 * +v for us), tie it (cost = enemy soldiers, nobody scores) or give it up
 * (cost 0, +v for them; nothing if they left it empty, since 0 v 0 is a tie).
 * A knapsack over the soldier budget maximises our margin.
 *
 * Other rules (snowball, penalties, bonuses) have no simple formula, so we
 * start from that knapsack answer and improve it by computer search; the
 * result is the best army FOUND, not guaranteed optimal.
 */
export interface CounterResult {
  allocation: number[];
  /** doubled points for us and the target */
  our2: number;
  their2: number;
  beats: boolean;
  exact: boolean;
}

function knapsack(target: number[], values: number[], soldiers: number): number[] {
  const T = values.length;
  const NEG = -Infinity;
  let dp = new Array<number>(soldiers + 1).fill(NEG);
  dp[0] = 0;
  const choice: Int8Array[] = [];
  for (let i = 0; i < T; i++) {
    const next = new Array<number>(soldiers + 1).fill(NEG);
    const ch = new Int8Array(soldiers + 1).fill(-1);
    const give = target[i] > 0 ? -values[i] : 0;
    for (let c = 0; c <= soldiers; c++) {
      if (dp[c] === NEG) continue;
      if (dp[c] + give > next[c]) {
        next[c] = dp[c] + give;
        ch[c] = 0;
      }
      // tie: match the enemy exactly, so neither side scores the tower
      const tc = c + target[i];
      if (target[i] > 0 && tc <= soldiers && dp[c] > next[tc]) {
        next[tc] = dp[c];
        ch[tc] = 2;
      }
      const nc = c + target[i] + 1;
      if (nc <= soldiers && dp[c] + values[i] > next[nc]) {
        next[nc] = dp[c] + values[i];
        ch[nc] = 1;
      }
    }
    choice.push(ch);
    dp = next;
  }
  let bestC = 0;
  for (let c = 0; c <= soldiers; c++) if (dp[c] > dp[bestC]) bestC = c;
  const alloc = new Array<number>(T).fill(0);
  let c = bestC;
  for (let i = T - 1; i >= 0; i--) {
    if (choice[i][c] === 1) {
      alloc[i] = target[i] + 1;
      c -= target[i] + 1;
    } else if (choice[i][c] === 2) {
      alloc[i] = target[i];
      c -= target[i];
    }
  }
  // spare soldiers go to the most valuable tower we already win (keeps every result)
  const spare = soldiers - alloc.reduce((s, v) => s + v, 0);
  if (spare > 0) {
    let host = -1;
    for (let i = 0; i < T; i++) if (alloc[i] > target[i] && (host < 0 || values[i] > values[host])) host = i;
    if (host < 0) host = values.indexOf(Math.max(...values));
    alloc[host] += spare;
  }
  return alloc;
}

function searchImprove(start: number[][], target: number[], values: number[], soldiers: number, rule: Rule, seed: number): number[] {
  const rng = seededRng(seed);
  const T = values.length;
  const margin = (x: number[]) => {
    const m = playMatch(x, target, values, rule);
    return m.a2 - m.b2;
  };
  let best = start[0];
  let bestM = margin(best);
  const starts = [...start];
  for (let k = 0; k < 10; k++) starts.push(randomAllocation(soldiers, T, rng));
  for (const s of starts) {
    let cur = [...s];
    let curM = margin(cur);
    for (let it = 0; it < 120; it++) {
      let improved = false;
      for (let tries = 0; tries < 40; tries++) {
        const i = Math.floor(rng() * T);
        const j = Math.floor(rng() * T);
        if (i === j || cur[i] === 0) continue;
        const amt = Math.min(cur[i], [1, 2, 3, 5, 10][Math.floor(rng() * 5)]);
        const cand = [...cur];
        cand[i] -= amt;
        cand[j] += amt;
        const m = margin(cand);
        if (m > curM) {
          cur = cand;
          curM = m;
          improved = true;
        }
      }
      if (!improved) break;
    }
    if (curM > bestM) {
      best = cur;
      bestM = curM;
    }
  }
  return best;
}

export function bestResponse(target: number[], values: number[], soldiers: number, rule: Rule = 'standard'): CounterResult {
  let allocation = knapsack(target, values, soldiers);
  const exact = rule === 'standard';
  if (!exact) allocation = searchImprove([allocation, [...target]], target, values, soldiers, rule, 17 + target.reduce((s, v, i) => s + v * (i + 3), 0));
  const m = playMatch(allocation, target, values, rule);
  return { allocation, our2: m.a2, their2: m.b2, beats: m.a2 > m.b2, exact };
}
