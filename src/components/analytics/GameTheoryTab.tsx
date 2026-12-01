import { useMemo, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { approximateEquilibrium, outsideCheck, payoffMatrix, type EquilibriumResult } from '../../lib/nash';
import { countStrategies, outcomeSign } from '../../lib/scoring';
import { botAllocation, equalAllocation, proportionalAllocation, seededRng, weightedRandomAllocation } from '../../lib/strategies';
import { recordAgainst, type SimulationOutput } from '../../lib/simulation';
import { pct } from '../../lib/format';
import { ArmyBars } from '../Tower';
import { Button, Panel, Pill } from '../ui';
import { AXIS, Grid, Segmented, TOOLTIP, type RoundData } from './common';

interface PoolItem {
  label: string;
  source: 'class' | 'classic' | 'simulated';
  allocation: number[];
}

const MAX_POOL = 80;

function classicArmies(soldiers: number, values: number[]): PoolItem[] {
  const rng = seededRng(12345);
  const T = values.length;
  const order = [...values.keys()].sort((a, b) => values[b] - values[a]);
  const allIn = new Array(T).fill(0);
  allIn[order[0]] = soldiers;
  return [
    { label: 'Equal split', source: 'classic', allocation: equalAllocation(soldiers, T, values) },
    { label: 'Proportional', source: 'classic', allocation: proportionalAllocation(soldiers, values) },
    { label: 'Top-heavy', source: 'classic', allocation: botAllocation('topHeavy', soldiers, values, rng) },
    { label: 'Underdog', source: 'classic', allocation: botAllocation('underdog', soldiers, values, rng) },
    { label: 'Sniper', source: 'classic', allocation: botAllocation('sniper', soldiers, values, rng) },
    { label: 'All-in', source: 'classic', allocation: allIn },
  ];
}

export function GameTheoryTab({ data, sim }: { data: RoundData; sim: SimulationOutput | null }) {
  const [useClass, setUseClass] = useState(true);
  const [useClassic, setUseClassic] = useState(true);
  const [useSim, setUseSim] = useState(true);
  const [iterations, setIterations] = useState(5000);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ pool: PoolItem[]; eq: EquilibriumResult; A: Float64Array; outside: { allocation: number[]; payoff: number } } | null>(null);
  const { soldiers, values } = data;

  const pool = useMemo(() => {
    const items: PoolItem[] = [];
    if (useClass) data.entries.forEach((e) => items.push({ label: e.player.nickname, source: 'class', allocation: e.allocation }));
    if (useClassic) items.push(...classicArmies(soldiers, values));
    if (useSim) {
      let top = sim?.samples.slice(0, 20).map((s) => s.allocation);
      if (!top) {
        // no simulation yet: quickly find 20 strong value-weighted random armies
        const rng = seededRng(99);
        const opp = data.entries.map((e) => e.allocation);
        top = Array.from({ length: 400 }, () => weightedRandomAllocation(soldiers, values, rng, 1.2))
          .map((a) => ({ a, r: recordAgainst(a, opp, values, data.rule) }))
          .sort((x, y) => 3 * y.r.wins + y.r.draws - (3 * x.r.wins + x.r.draws))
          .slice(0, 20)
          .map((x) => x.a);
      }
      top.forEach((a, i) => items.push({ label: `Simulated #${i + 1}`, source: 'simulated', allocation: a }));
    }
    const seen = new Set<string>();
    return items.filter((it) => (seen.has(it.allocation.join(',')) ? false : (seen.add(it.allocation.join(',')), true))).slice(0, MAX_POOL);
  }, [useClass, useClassic, useSim, data.entries, sim, soldiers, values, data.rule]);

  const run = () => {
    setBusy(true);
    setTimeout(() => {
      const strats = pool.map((p) => p.allocation);
      const A = payoffMatrix(strats, values, data.rule);
      const eq = approximateEquilibrium(A, strats.length, iterations);
      const outside = outsideCheck(strats, eq.weights, values, soldiers, data.rule === 'standard' ? 4000 : 1500, 7, data.rule);
      setRes({ pool, eq, A, outside });
      setBusy(false);
    }, 30);
  };

  const support = res
    ? res.pool
        .map((p, i) => ({ ...p, w: res.eq.weights[i], i }))
        .filter((p) => p.w >= 0.005)
        .sort((a, b) => b.w - a.w)
    : [];
  const full = countStrategies(soldiers, values.length);

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border-2 border-dashed border-gold-400/50 bg-gold-400/[0.07] p-4 text-sm leading-relaxed">
        <div className="mb-1 flex items-center gap-2 font-display font-bold tracking-wider text-gold-300 uppercase">
          <span aria-hidden="true">⚠</span> Experimental: an approximation, not the exact answer
        </div>
        This mode builds a <b>restricted game</b> from a small set of armies (at most {MAX_POOL}) and approximates a mixed-strategy Nash equilibrium
        <i> of that small game only</i>, by regret matching. The full game has <b>{full.toLocaleString()}</b> possible armies. The mix found here is
        generally <b>not</b> an equilibrium of the full game: armies outside the set may beat it, and the check below looks for one.
      </div>

      <Panel title="Build the restricted game">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={useClass} onChange={(e) => setUseClass(e.target.checked)} className="accent-gold-400" /> Class armies ({data.entries.length})
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={useClassic} onChange={(e) => setUseClassic(e.target.checked)} className="accent-gold-400" /> Classic styles (6)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={useSim} onChange={(e) => setUseSim(e.target.checked)} className="accent-gold-400" /> Top 20 {sim ? 'from your simulation' : 'random armies'}
          </label>
          <span className="text-stone-400">→ {pool.length} distinct armies</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Segmented
            options={[
              { value: 1000, label: '1,000 iterations' },
              { value: 5000, label: '5,000' },
              { value: 20000, label: '20,000' },
            ]}
            value={iterations}
            onChange={setIterations}
          />
          <Button variant="gold" onClick={run} disabled={busy || pool.length < 2}>
            {busy ? 'Solving…' : 'Approximate the equilibrium'}
          </Button>
        </div>
        <p className="mt-2 text-xs text-stone-400">
          Payoff matrix: +1 if the row army beats the column army, 0 for a draw, −1 for a loss. This makes the game zero-sum and symmetric, so its value is 0.
        </p>
      </Panel>

      {res && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Approximate equilibrium mix">
            <div className="mb-3 flex flex-wrap gap-2">
              <Pill>{res.pool.length} armies</Pill>
              <Pill tone="blue">{res.eq.iterations.toLocaleString()} iterations</Pill>
              <Pill tone={res.eq.exploitability < 0.02 ? 'green' : 'red'}>ε = {res.eq.exploitability.toFixed(4)}</Pill>
            </div>
            <div className="flex flex-col gap-2">
              {support.map((p) => (
                <div key={p.i} className="flex items-center gap-3 rounded-xl bg-ink-950/50 p-2">
                  <div className="w-36 shrink-0">
                    <ArmyBars allocation={p.allocation} values={values} soldiers={soldiers} height={24} color={p.source === 'class' ? '#E9BF55' : p.source === 'classic' ? '#E0524F' : '#4C8DF6'} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-stone-200">{p.label}</div>
                    <div className="text-xs text-stone-400">{p.source === 'class' ? 'class army' : p.source === 'classic' ? 'classic style' : 'simulated'}</div>
                  </div>
                  <div className="w-24">
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full bg-gold-400" style={{ width: `${p.w * 100}%` }} />
                    </div>
                    <div className="text-right font-display text-sm font-bold text-gold-300">{pct(p.w, 1)}</div>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-stone-400">
              Play each army with the probability shown. ε is the most any army <i>in the set</i> could gain against this mix (0 would be an exact equilibrium of
              the restricted game).
            </p>
          </Panel>

          <div className="flex flex-col gap-4">
            <Panel title="Convergence">
              <div className="h-44">
                <ResponsiveContainer>
                  <LineChart data={res.eq.history} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <Grid />
                    <XAxis dataKey="iteration" {...AXIS} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(v))} minTickGap={24} />
                    <YAxis {...AXIS} />
                    <Tooltip {...TOOLTIP} formatter={(v) => [Number(v).toFixed(4), 'ε (exploitability)']} />
                    <Line type="monotone" dataKey="exploitability" stroke="#E9BF55" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel title="Check against the full game">
              {res.outside.payoff > 1e-9 ? (
                <p className="text-sm text-stone-200">
                  Found an army outside the set that scores <b className="text-redarmy-300">+{res.outside.payoff.toFixed(3)}</b> on average against this mix:{' '}
                  <span className="font-semibold text-gold-200">[{res.outside.allocation.join(', ')}]</span>. So this mix is <b>not</b> an equilibrium of the
                  full game. Add more armies to the set and the approximation improves, but the full game is far too large to solve this way.
                </p>
              ) : (
                <p className="text-sm text-stone-200">
                  None of the 4,000+ outside armies tested beat this mix on average. That is evidence, not proof: the full game still has{' '}
                  {full.toLocaleString()} armies we did not test.
                </p>
              )}
            </Panel>
            <Panel title="Payoff matrix (sorted by equilibrium weight)">
              <PayoffGrid A={res.A} n={res.pool.length} order={[...res.eq.weights.keys()].sort((a, b) => res.eq.weights[b] - res.eq.weights[a]).slice(0, 40)} />
            </Panel>
          </div>
        </div>
      )}
      {res && support.length > 1 && (
        <p className="text-xs text-stone-400">
          Check: the top two armies in the mix fight each other to a{' '}
          {(() => {
            const s = outcomeSign(support[0].allocation, support[1].allocation, values, data.rule);
            return s > 0 ? 'win for the first' : s < 0 ? 'win for the second' : 'draw';
          })()}
          . An equilibrium mixes armies that cover one another’s weaknesses.
        </p>
      )}
    </div>
  );
}

function PayoffGrid({ A, n, order }: { A: Float64Array; n: number; order: number[] }) {
  const size = order.length > 25 ? 8 : 12;
  return (
    <div className="overflow-auto">
      <div className="grid w-max gap-px" style={{ gridTemplateColumns: `repeat(${order.length}, ${size}px)` }}>
        {order.map((i) =>
          order.map((j) => {
            const v = A[i * n + j];
            return <div key={`${i}-${j}`} style={{ width: size, height: size, background: i === j ? '#0B1120' : v > 0 ? '#E9BF55' : v < 0 ? '#8E2522' : '#4A5670' }} />;
          }),
        )}
      </div>
      <p className="mt-2 text-xs text-stone-400">Gold = row beats column, red = row loses, grey = draw.</p>
    </div>
  );
}
