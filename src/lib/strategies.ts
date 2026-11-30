export type Rng = () => number;

/** Small, fast, seedable PRNG (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Uniformly random army: every one of the C(S+T-1, T-1) allocations is
 * equally likely ("stars and bars": choose T-1 bar positions among S+T-1 slots).
 */
export function randomAllocation(soldiers: number, towers: number, rng: Rng = Math.random): number[] {
  const slots = soldiers + towers - 1;
  const bars = new Set<number>();
  while (bars.size < towers - 1) bars.add(Math.floor(rng() * slots));
  const sorted = [...bars].sort((x, y) => x - y);
  const out: number[] = [];
  let prev = -1;
  for (const b of sorted) {
    out.push(b - prev - 1);
    prev = b;
  }
  out.push(slots - prev - 1);
  return out;
}

/** Round non-negative weights to integers summing exactly to `total` (largest remainder). */
export function roundToTotal(weights: number[], total: number): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return equalAllocation(total, weights.length);
  const raw = weights.map((w) => (w / sum) * total);
  const base = raw.map(Math.floor);
  let left = total - base.reduce((s, v) => s + v, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((x, y) => y.frac - x.frac || y.i - x.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) base[order[k].i]++;
  return base;
}

/** Same number everywhere; the remainder goes to the most valuable towers. */
export function equalAllocation(soldiers: number, towers: number, values?: number[]): number[] {
  const base = Math.floor(soldiers / towers);
  const out = new Array(towers).fill(base);
  let left = soldiers - base * towers;
  const order = [...Array(towers).keys()].sort((a, b) => (values ? values[b] - values[a] : b - a));
  for (let k = 0; left > 0; k++, left--) out[order[k % towers]]++;
  return out;
}

export function proportionalAllocation(soldiers: number, values: number[]): number[] {
  return roundToTotal(values, soldiers);
}

function gamma(shape: number, rng: Rng): number {
  // Marsaglia–Tsang; boost for shape < 1
  if (shape < 1) return gamma(shape + 1, rng) * Math.pow(rng() || 1e-12, 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      const u1 = rng() || 1e-12;
      const u2 = rng();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng() || 1e-12;
    if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

/** Random army biased toward valuable towers (Dirichlet weights ∝ value × concentration). */
export function weightedRandomAllocation(soldiers: number, values: number[], rng: Rng = Math.random, concentration = 1): number[] {
  const w = values.map((v) => gamma(Math.max(0.05, v * concentration), rng));
  return roundToTotal(w, soldiers);
}

export type BotStyle = 'balanced' | 'proportional' | 'topHeavy' | 'underdog' | 'sniper' | 'random' | 'allIn' | 'skipper';

export const BOT_STYLES: BotStyle[] = ['balanced', 'proportional', 'topHeavy', 'underdog', 'sniper', 'random', 'allIn', 'skipper'];

/** Armies for simulated demo players, with a little noise so no two look identical. */
export function botAllocation(style: BotStyle, soldiers: number, values: number[], rng: Rng): number[] {
  const T = values.length;
  const order = [...values.keys()].sort((a, b) => values[b] - values[a]); // most valuable first
  const noisy = (w: number[], amount = 0.25) => roundToTotal(w.map((x) => Math.max(0, x * (1 + (rng() - 0.5) * 2 * amount))), soldiers);
  switch (style) {
    case 'balanced':
      return noisy(new Array(T).fill(1), 0.2);
    case 'proportional':
      return noisy(values, 0.2);
    case 'topHeavy': {
      const w = new Array(T).fill(0.15);
      w[order[0]] = 3;
      if (T > 1) w[order[1]] = 2.2;
      return noisy(w, 0.3);
    }
    case 'underdog': {
      // Ignore the biggest tower; win the rest cheaply.
      const w = values.map(() => 1);
      w[order[0]] = 0;
      return noisy(w, 0.3);
    }
    case 'sniper': {
      // Two towers worth more than half the points, everything else empty.
      const total = values.reduce((s, v) => s + v, 0);
      const pick: number[] = [];
      let got = 0;
      const shuffled = [...order].sort(() => rng() - 0.5);
      for (const i of shuffled) {
        if (got > total / 2) break;
        pick.push(i);
        got += values[i];
      }
      const w = new Array(T).fill(0);
      pick.forEach((i) => (w[i] = 1 + rng()));
      return roundToTotal(w, soldiers);
    }
    case 'allIn': {
      const w = new Array(T).fill(0.05);
      w[order[Math.floor(rng() * Math.min(2, T))]] = 4;
      return noisy(w, 0.2);
    }
    case 'skipper':
    case 'random':
    default:
      return randomAllocation(soldiers, T, rng);
  }
}
