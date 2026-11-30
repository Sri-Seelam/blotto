/**
 * Exact best response to a single fixed army.
 *
 * For each tower we can LOSE it (cost 0), TIE it (cost = enemy soldiers, gain v)
 * or WIN it (cost = enemy soldiers + 1, gain 2v); gains are doubled points.
 * A knapsack over the soldier budget finds the largest possible doubled score.
 * We beat the enemy exactly when that score exceeds V = sum of tower values
 * (the enemy then holds 2V - score < V).
 */
export interface CounterResult {
  allocation: number[];
  /** our doubled points and theirs */
  our2: number;
  their2: number;
  beats: boolean;
}

export function bestResponse(target: number[], values: number[], soldiers: number): CounterResult {
  const T = values.length;
  const NEG = -1;
  // dp[c] = best doubled gain using exactly c soldiers (c <= soldiers)
  let dp = new Array<number>(soldiers + 1).fill(NEG);
  dp[0] = 0;
  const choice: Int8Array[] = [];
  for (let i = 0; i < T; i++) {
    const next = new Array<number>(soldiers + 1).fill(NEG);
    const ch = new Int8Array(soldiers + 1).fill(-1);
    const options: [number, number, number][] = [
      [0, 0, 0], // lose
      [target[i], values[i], 1], // tie
      [target[i] + 1, 2 * values[i], 2], // win
    ];
    for (let c = 0; c <= soldiers; c++) {
      if (dp[c] === NEG) continue;
      for (const [cost, gain, k] of options) {
        const nc = c + cost;
        if (nc > soldiers) continue;
        const val = dp[c] + gain;
        if (val > next[nc]) {
          next[nc] = val;
          ch[nc] = k;
        }
      }
    }
    choice.push(ch);
    dp = next;
  }
  // best total over all costs
  let bestC = 0;
  for (let c = 0; c <= soldiers; c++) if (dp[c] > dp[bestC]) bestC = c;
  // reconstruct choices backwards
  const picks = new Array<number>(T).fill(0);
  let c = bestC;
  for (let i = T - 1; i >= 0; i--) {
    const k = choice[i][c];
    picks[i] = k;
    c -= k === 0 ? 0 : k === 1 ? target[i] : target[i] + 1;
  }
  const allocation = picks.map((k, i) => (k === 0 ? 0 : k === 1 ? target[i] : target[i] + 1));
  // spare soldiers go to the most valuable tower we already win (keeps every result)
  let spare = soldiers - allocation.reduce((s, v) => s + v, 0);
  if (spare > 0) {
    let host = -1;
    for (let i = 0; i < T; i++) if (picks[i] === 2 && (host < 0 || values[i] > values[host])) host = i;
    if (host < 0) host = values.indexOf(Math.max(...values));
    allocation[host] += spare;
    spare = 0;
  }
  // recompute the actual score after placing spares (spares can only help)
  const V = values.reduce((s, v) => s + v, 0);
  let our2 = 0;
  for (let i = 0; i < T; i++) {
    if (allocation[i] > target[i]) our2 += 2 * values[i];
    else if (allocation[i] === target[i]) our2 += values[i];
  }
  return { allocation, our2, their2: 2 * V - our2, beats: our2 > V };
}
