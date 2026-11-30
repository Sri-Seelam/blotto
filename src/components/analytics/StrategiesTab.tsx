import { Bar, BarChart, Cell, Legend, Line, LineChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { ARCHETYPE_INFO, ARCHETYPE_ORDER, archetypeStats, classify, concentration, type Archetype } from '../../lib/analytics';
import { Panel } from '../ui';
import { AXIS, Grid, Insight, SERIES, TOOLTIP, type RoundData } from './common';

const ARCH_COLOR: Record<Archetype, string> = {
  Balanced: '#E9BF55',
  Proportional: '#4C8DF6',
  'Top-heavy': '#E0524F',
  Underdog: '#34D399',
  Sniper: '#A78BFA',
  'All-in': '#FB923C',
  Mixed: '#8E97AA',
};

export function StrategiesTab({ data }: { data: RoundData }) {
  const { entries, values } = data;
  const stats = archetypeStats(
    entries.map((e) => ({ allocation: e.allocation, result: e.result })),
    values,
  ).map((s) => ({ ...s, ppm: +s.pointsPerMatch.toFixed(2), win: +(s.winRate * 100).toFixed(1) }));
  const scatter = ARCHETYPE_ORDER.map((t) => ({
    type: t,
    points: entries
      .filter((e) => classify(e.allocation, values) === t && e.result.matches > 0)
      .map((e) => ({
        x: +concentration(e.allocation).toFixed(3),
        y: +(e.result.points / e.result.matches).toFixed(2),
        name: e.player.nickname,
        alloc: e.allocation.join(', '),
      })),
  })).filter((g) => g.points.length);
  const best = [...stats].sort((a, b) => b.ppm - a.ppm)[0];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Win rates of different strategy styles">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={stats} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="archetype" {...AXIS} tick={{ fill: '#8E97AA', fontSize: 11 }} />
              <YAxis unit="%" domain={[0, 100]} {...AXIS} />
              <Tooltip
                {...TOOLTIP}
                formatter={(v, k, item) => (k === 'win' ? [`${v}% (${(item?.payload as { count: number }).count} armies)`, 'Average win rate'] : [v, k])}
              />
              <Bar dataKey="win" radius={[4, 4, 0, 0]}>
                {stats.map((s) => (
                  <Cell key={s.archetype} fill={ARCH_COLOR[s.archetype]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        {best && (
          <Insight>
            This round the <b className="text-gold-300">{best.archetype}</b> style earned the most points per battle ({best.ppm} of a possible 3). Styles that win
            against one class can lose against another — try the simulation and game-theory tabs.
          </Insight>
        )}
      </Panel>

      <Panel title="Concentration vs success">
        <div className="h-64">
          <ResponsiveContainer>
            <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <Grid />
              <XAxis type="number" dataKey="x" name="Concentration" domain={[1 / values.length, 1]} tickFormatter={(v) => (+v).toFixed(2)} {...AXIS} />
              <YAxis type="number" dataKey="y" name="Points per battle" domain={[0, 3]} {...AXIS} />
              <ZAxis range={[60, 60]} />
              <Tooltip
                {...TOOLTIP}
                content={({ payload }) => {
                  const p = payload?.[0]?.payload as { name: string; alloc: string; x: number; y: number } | undefined;
                  if (!p) return null;
                  return (
                    <div className="rounded-xl border border-gold-400/30 bg-ink-950 px-3 py-2 text-xs">
                      <div className="font-semibold text-gold-300">{p.name}</div>
                      <div className="text-stone-300">[{p.alloc}]</div>
                      <div className="text-stone-400">
                        concentration {p.x} · {p.y} pts/battle
                      </div>
                    </div>
                  );
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {scatter.map((g) => (
                <Scatter key={g.type} name={g.type} data={g.points} fill={ARCH_COLOR[g.type]} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-stone-400">
          Concentration = Σ (share on tower)²: {(1 / values.length).toFixed(2)} for a perfectly even army, 1 for everything on one tower.
        </p>
      </Panel>

      <Panel title="Strategy styles" className="lg:col-span-2">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {ARCHETYPE_ORDER.map((t) => (
            <div key={t} className="rounded-xl border border-white/5 bg-ink-950/50 p-3">
              <div className="flex items-center gap-2 font-semibold" style={{ color: ARCH_COLOR[t] }}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: ARCH_COLOR[t] }} />
                {t}
                <span className="ml-auto text-xs text-stone-400">{stats.find((s) => s.archetype === t)?.count ?? 0} armies</span>
              </div>
              <p className="mt-1 text-xs text-stone-400">{ARCHETYPE_INFO[t]}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/** How the class's average army changed from round to round. */
export function TrendsPanel({ rounds }: { rounds: RoundData[] }) {
  if (rounds.length < 2) {
    return (
      <Panel title="Changes across rounds">
        <p className="py-8 text-center text-sm text-stone-400">Play at least two rounds to see how the class adapts.</p>
      </Panel>
    );
  }
  const maxT = Math.max(...rounds.map((r) => r.values.length));
  const shares = rounds.map((r) => {
    const row: Record<string, number | string> = { round: `R${r.round.number}` };
    const n = r.entries.length || 1;
    for (let i = 0; i < r.values.length; i++) {
      const avg = r.entries.reduce((s, e) => s + e.allocation[i], 0) / n;
      row[`Tower ${i + 1}`] = +((100 * avg) / r.soldiers).toFixed(1);
    }
    return row;
  });
  const mix = rounds.map((r) => {
    const row: Record<string, number | string> = { round: `R${r.round.number}` };
    for (const t of ARCHETYPE_ORDER) row[t] = 0;
    r.entries.forEach((e) => (row[classify(e.allocation, r.values)] = (row[classify(e.allocation, r.values)] as number) + 1));
    return row;
  });
  const rulesChanged = new Set(rounds.map((r) => `${r.soldiers}|${r.values.join(',')}`)).size > 1;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Share of army per tower, by round">
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={shares} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="round" {...AXIS} />
              <YAxis unit="%" {...AXIS} />
              <Tooltip {...TOOLTIP} formatter={(v) => `${v}%`} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {Array.from({ length: maxT }, (_, i) => (
                <Line key={i} type="monotone" dataKey={`Tower ${i + 1}`} stroke={SERIES[i % SERIES.length]} strokeWidth={2.5} dot={{ r: 4 }} connectNulls={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        {rulesChanged && <p className="text-xs text-gold-300">Note: the soldiers or tower values changed between rounds, so compare lines with care.</p>}
      </Panel>
      <Panel title="Strategy styles, by round">
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={mix} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <Grid />
              <XAxis dataKey="round" {...AXIS} />
              <YAxis allowDecimals={false} {...AXIS} />
              <Tooltip {...TOOLTIP} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {ARCHETYPE_ORDER.map((t) => (
                <Bar key={t} dataKey={t} stackId="m" fill={ARCH_COLOR[t]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  );
}
