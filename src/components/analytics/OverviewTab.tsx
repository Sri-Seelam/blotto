import { useMemo, useState } from 'react';
import { Bar, BarChart, ErrorBar, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { allocationHistogram, averageAllocation, classify, decisiveTowerRates, stdDevAllocation } from '../../lib/analytics';
import { equalAllocation, proportionalAllocation } from '../../lib/strategies';
import { Panel } from '../ui';
import { AXIS, Grid, Insight, Segmented, TOOLTIP, type RoundData } from './common';

export function OverviewTab({ data, highlightId }: { data: RoundData; highlightId?: string | null }) {
  const { values, soldiers, entries } = data;
  const T = values.length;
  const allocs = entries.map((e) => e.allocation);
  const avg = averageAllocation(allocs, T);
  const sd = stdDevAllocation(allocs, T);
  const eq = equalAllocation(soldiers, T, values);
  const prop = proportionalAllocation(soldiers, values);
  const avgData = values.map((v, i) => ({
    tower: `T${i + 1} (${v} pt)`,
    'Class average': +avg[i].toFixed(1),
    sd: +sd[i].toFixed(1),
    'Equal split': eq[i],
    Proportional: prop[i],
  }));
  const [tower, setTower] = useState(T - 1);
  const hist = allocationHistogram(allocs, Math.min(tower, T - 1), soldiers, 10);
  const dec = decisiveTowerRates(data.matchups, new Map(entries.map((e) => [e.player.id, e.allocation])), values, data.rule);
  const ts = dec.map((t, i) => ({
    tower: `T${i + 1} (${values[i]})`,
    'Captured by the winner': +(t.winner * 100).toFixed(1),
    'Captured by the loser': +(t.loser * 100).toFixed(1),
  }));
  const keyTower = dec.reduce((b, t, i) => (t.winner - t.loser > dec[b].winner - dec[b].loser ? i : b), 0);
  const [who, setWho] = useState<string>(highlightId && entries.some((e) => e.player.id === highlightId) ? highlightId : entries[0]?.player.id ?? '');
  const person = entries.find((e) => e.player.id === who);
  const cmp = values.map((v, i) => ({ tower: `T${i + 1} (${v})`, [person?.player.nickname ?? 'Player']: person?.allocation[i] ?? 0, 'Class average': +avg[i].toFixed(1) }));

  const draws = data.matchups.filter((m) => m.result === 'D').length;
  const winner = entries[0];
  const archetypes = useMemo(() => {
    const m = new Map<string, number>();
    allocs.forEach((a) => m.set(classify(a, values), (m.get(classify(a, values)) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [allocs, values]);
  const mostOver = avg.map((a, i) => ({ i, ratio: a / Math.max(0.5, prop[i]) })).sort((a, b) => b.ratio - a.ratio)[0];
  const mostUnder = avg.map((a, i) => ({ i, ratio: a / Math.max(0.5, prop[i]) })).sort((a, b) => a.ratio - b.ratio)[0];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-2">
        <Fact label="Armies" value={entries.length} />
        <Fact label="Battles fought" value={data.matchups.length} />
        <Fact label="Draws" value={`${data.matchups.length ? Math.round((100 * draws) / data.matchups.length) : 0}%`} />
        <Fact label="Most common style" value={archetypes[0]?.[0] ?? '—'} />
      </div>

      <Panel title="Average soldiers per tower">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={avgData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="tower" {...AXIS} />
              <YAxis {...AXIS} domain={[0, 'auto']} allowDataOverflow />
              <Tooltip {...TOOLTIP} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Class average" fill="#E9BF55" radius={[4, 4, 0, 0]}>
                <ErrorBar dataKey="sd" stroke="#FBE7AE" strokeWidth={1.5} width={6} />
              </Bar>
              <Bar dataKey="Equal split" fill="#8E97AA" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Proportional" fill="#4C8DF6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {entries.length > 1 && (
          <Insight>
            Whiskers show one standard deviation. Compared with a value-proportional army, the class over-invested most in tower {mostOver.i + 1} and
            under-invested most in tower {mostUnder.i + 1}.
          </Insight>
        )}
      </Panel>

      <Panel title="How the class split one tower" right={<Segmented options={values.map((_, i) => ({ value: i, label: `T${i + 1}` }))} value={Math.min(tower, T - 1)} onChange={setTower} />}>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={hist} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="label" {...AXIS} tick={{ fill: '#8E97AA', fontSize: 11 }} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip {...TOOLTIP} formatter={(v) => [`${v} armies`, 'Count']} />
              <Bar dataKey="count" fill="#4C8DF6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-stone-400">Number of armies that sent each range of soldiers to tower {Math.min(tower, T - 1) + 1} ({values[Math.min(tower, T - 1)]} points).</p>
      </Panel>

      <Panel title="Most frequently captured towers">
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={ts} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="tower" {...AXIS} />
              <YAxis unit="%" domain={[0, 100]} {...AXIS} />
              <Tooltip {...TOOLTIP} formatter={(v) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Captured by the winner" fill="#E9BF55" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Captured by the loser" fill="#E0524F" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-stone-400">
          In the {dec[0]?.battles ?? 0} battles that had a winner, how often each side held the tower. Tower {keyTower + 1} separated winners from losers
          most.
        </p>
      </Panel>

      <Panel
        title="One army vs the class average"
        right={
          <select value={who} onChange={(e) => setWho(e.target.value)} className="max-w-[160px] rounded-lg border border-gold-400/25 bg-ink-950 px-2 py-1 text-sm text-gold-200">
            {entries.map((e) => (
              <option key={e.player.id} value={e.player.id}>
                #{e.rank} {e.player.nickname}
              </option>
            ))}
          </select>
        }
      >
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={cmp} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="tower" {...AXIS} />
              <YAxis {...AXIS} />
              <Tooltip {...TOOLTIP} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey={person?.player.nickname ?? 'Player'} fill="#E0524F" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Class average" fill="#E9BF55" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {person && (
          <p className="text-xs text-stone-400">
            {person.player.nickname}: {classify(person.allocation, values)} style, {person.result.wins}W {person.result.draws}D {person.result.losses}L, ranked #{person.rank}.
          </p>
        )}
      </Panel>
      {winner && (
        <div className="lg:col-span-2">
          <Insight>
            Round winner <b className="text-gold-300">{winner.player.nickname}</b> played [{winner.allocation.join(', ')}] and won {winner.result.wins} of {winner.result.matches} battles.
          </Insight>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">{label}</div>
      <div className="font-display text-2xl font-bold text-gold-300">{value}</div>
    </div>
  );
}
