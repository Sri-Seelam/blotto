import { useState } from 'react';
import { Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { percentileAmong, runSimulation, type SimMode, type SimulationOutput } from '../../lib/simulation';
import { ordinal, pct } from '../../lib/format';
import { ArmyBars } from '../Tower';
import { Button, Panel } from '../ui';
import { AXIS, Grid, Insight, Segmented, TOOLTIP, type RoundData } from './common';

export function SimulationTab({ data, onResult }: { data: RoundData; onResult?: (s: SimulationOutput) => void }) {
  const [count, setCount] = useState(5000);
  const [mode, setMode] = useState<SimMode>('uniform');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<SimulationOutput | null>(null);
  const opponents = data.entries.map((e) => e.allocation);

  const run = () => {
    setBusy(true);
    setTimeout(() => {
      const res = runSimulation({ opponents, soldiers: data.soldiers, values: data.values, count, mode, seed: Date.now() % 1e6, rule: data.rule });
      setOut(res);
      onResult?.(res);
      setBusy(false);
    }, 30);
  };

  const classMeanWin = data.entries.length ? data.entries.reduce((s, e) => s + (e.result.matches ? e.result.wins / e.result.matches : 0), 0) / data.entries.length : 0;
  const median = data.entries[Math.floor(data.entries.length / 2)];
  const medianPpm = median && median.result.matches ? median.result.points / median.result.matches : 0;
  const beatMedian = out ? out.samples.filter((s) => s.pointsPerMatch > medianPpm).length / out.samples.length : 0;
  const best = out?.samples[0];
  const bestRank = best ? 1 + data.entries.filter((e) => e.result.matches && e.result.points / e.result.matches > best.pointsPerMatch).length : 0;

  return (
    <div className="flex flex-col gap-4">
      <Panel title="Computer simulation">
        <p className="mb-3 text-sm text-stone-300">
          Generate thousands of valid random armies and send each one into battle against every army the class submitted this round. How does the class
          compare with pure chance?
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            options={[
              { value: 1000, label: '1,000' },
              { value: 5000, label: '5,000' },
              { value: 20000, label: '20,000' },
            ]}
            value={count}
            onChange={setCount}
          />
          <Segmented
            options={[
              { value: 'uniform' as SimMode, label: 'Uniformly random' },
              { value: 'weighted' as SimMode, label: 'Value-weighted random' },
            ]}
            value={mode}
            onChange={setMode}
          />
          <Button variant="gold" onClick={run} disabled={busy || opponents.length === 0}>
            {busy ? 'Simulating…' : `Run ${count.toLocaleString()} armies`}
          </Button>
        </div>
        <p className="mt-2 text-xs text-stone-400">
          “Uniformly random” makes every possible army equally likely (stars and bars). “Value-weighted” leans toward valuable towers.
        </p>
      </Panel>

      {out && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Win rate of random armies vs the class">
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={out.histogram} margin={{ top: 22, right: 8, left: -12, bottom: 0 }}>
                  <Grid />
                  <XAxis dataKey="label" {...AXIS} tick={{ fill: '#8E97AA', fontSize: 10 }} interval={1} />
                  <YAxis {...AXIS} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [`${v} armies`, 'Count']} labelFormatter={(l) => `Win rate ${l}–${parseInt(String(l)) + 5}%`} />
                  <ReferenceLine x={`${Math.min(95, Math.floor((classMeanWin * 100) / 5) * 5)}%`} stroke="#E0524F" strokeDasharray="4 4" label={{ value: 'class avg', fill: '#EC6A66', fontSize: 11, position: 'top' }} />
                  <Bar dataKey="count" fill="#4C8DF6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Insight>
              Random armies win {pct(out.meanWinRate)} of their battles on average; the class averaged {pct(classMeanWin)}. {pct(beatMedian)} of random armies would
              have scored more points per battle than the class median. The best random army would have ranked #{bestRank} in this class.
            </Insight>
          </Panel>

          <Panel title="Best armies found by the simulation">
            <div className="flex flex-col gap-2">
              {out.samples.slice(0, 8).map((s, i) => (
                <div key={i} className="flex items-center gap-3 rounded-xl bg-ink-950/50 p-2">
                  <span className="w-6 text-center font-display font-bold text-gold-300">{i + 1}</span>
                  <div className="w-40 shrink-0">
                    <ArmyBars allocation={s.allocation} values={data.values} soldiers={data.soldiers} height={26} color="#4C8DF6" />
                  </div>
                  <div className="flex-1 text-xs text-stone-300">
                    [{s.allocation.join(', ')}]
                    <div className="text-stone-400">
                      {s.wins}W {s.draws}D {s.losses}L vs {opponents.length} class armies
                    </div>
                  </div>
                  <span className="font-display text-lg font-bold text-gold-300">{pct(s.winRate)}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Where each class army ranks among random ones" className="lg:col-span-2">
            <div className="grid gap-x-10 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.entries.map((e) => {
                const ppm = e.result.matches ? e.result.points / e.result.matches : 0;
                const p = percentileAmong(out.samples, ppm);
                return (
                  <div key={e.player.id} className="flex items-center gap-2 text-sm">
                    <span className="w-32 truncate text-stone-300">{e.player.nickname}</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-300" style={{ width: `${p * 100}%` }} />
                    </div>
                    <span className="w-12 text-right text-xs tabular-nums text-gold-200">{ordinal(Math.round(p * 100))}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-stone-400">
              Percentile of the player’s points per battle among the simulated armies (each player faced the other {opponents.length - 1} class armies; each
              random army faced all {opponents.length}).
            </p>
          </Panel>
        </div>
      )}
    </div>
  );
}
