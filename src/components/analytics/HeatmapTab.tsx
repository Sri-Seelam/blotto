import { useMemo, useState } from 'react';
import { averageAllocation } from '../../lib/analytics';
import { half } from '../../lib/format';
import { Panel } from '../ui';
import { Insight, type RoundData } from './common';

/** Every army in the class, one row each, coloured by soldiers per tower. */
export function StrategyHeatmap({ data, highlightId }: { data: RoundData; highlightId?: string | null }) {
  const { values, soldiers, entries } = data;
  const T = values.length;
  const maxCell = Math.max(1, ...entries.flatMap((e) => e.allocation));
  const avg = averageAllocation(entries.map((e) => e.allocation), T);
  const cell = (v: number) => {
    const a = v / maxCell;
    return { background: `rgba(233, 191, 85, ${0.06 + 0.9 * a})`, color: a > 0.55 ? '#1A1206' : '#D6DAE3' };
  };
  return (
    <Panel title="Strategy heatmap (rows sorted by round rank)">
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-[3px] text-sm">
          <thead>
            <tr>
              <th className="w-10 text-left text-xs text-stone-400">#</th>
              <th className="text-left text-xs text-stone-400">Player</th>
              {values.map((v, i) => (
                <th key={i} className="min-w-[44px] text-center font-display text-xs text-gold-300">
                  T{i + 1}
                  <div className="text-[10px] text-stone-400">{v} pt</div>
                </th>
              ))}
              <th className="text-right text-xs text-stone-400">Avg</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.player.id} className={e.player.id === highlightId ? 'outline outline-1 outline-gold-400' : ''}>
                <td className="text-xs text-stone-400 tabular-nums">{e.rank}</td>
                <td className="max-w-[140px] truncate pr-2 text-stone-200">{e.player.nickname}</td>
                {e.allocation.map((v, i) => (
                  <td key={i} className="rounded text-center text-xs font-semibold tabular-nums" style={cell(v)}>
                    {v}
                  </td>
                ))}
                <td className="text-right font-display font-bold text-gold-300 tabular-nums">{e.result.matches ? (e.result.towerPoints2 / 2 / e.result.matches).toFixed(2) : '—'}</td>
              </tr>
            ))}
            <tr>
              <td />
              <td className="pt-2 text-xs font-semibold text-gold-300 uppercase">Class average</td>
              {avg.map((v, i) => (
                <td key={i} className="rounded pt-2 text-center text-xs font-bold tabular-nums text-gold-200">
                  {v.toFixed(1)}
                </td>
              ))}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-stone-400">Darker gold = more of the {soldiers} soldiers on that tower.</p>
    </Panel>
  );
}

/** Result of every player-versus-player battle. Row player's result against column player. */
export function MatchupMatrix({ data, highlightId }: { data: RoundData; highlightId?: string | null }) {
  const { entries, matchups } = data;
  const n = entries.length;
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const lookup = useMemo(() => {
    const m = new Map<string, { a2: number; b2: number; res: 'W' | 'L' | 'D' }>();
    for (const x of matchups) {
      m.set(`${x.playerA}|${x.playerB}`, { a2: x.scoreA2, b2: x.scoreB2, res: x.result === 'A' ? 'W' : x.result === 'B' ? 'L' : 'D' });
      m.set(`${x.playerB}|${x.playerA}`, { a2: x.scoreB2, b2: x.scoreA2, res: x.result === 'B' ? 'W' : x.result === 'A' ? 'L' : 'D' });
    }
    return m;
  }, [matchups]);
  const size = n <= 16 ? 28 : n <= 30 ? 18 : n <= 45 ? 13 : 10;
  const color = { W: '#E9BF55', L: '#8E2522', D: '#4A5670' };
  const top = entries[0];
  const topLosses = top ? top.result.losses : 0;
  const upset = useMemo(() => {
    // lowest-ranked player who beat the winner
    if (!top) return null;
    const beat = entries.filter((e) => lookup.get(`${e.player.id}|${top.player.id}`)?.res === 'W');
    return beat.length ? beat[beat.length - 1] : null;
  }, [entries, top, lookup]);
  const hovered = hover ? { row: entries[hover.r], col: entries[hover.c], m: lookup.get(`${entries[hover.r].player.id}|${entries[hover.c].player.id}`) } : null;

  return (
    <Panel title="Matchup matrix (row vs column)">
      <div className="flex flex-col gap-4 xl:flex-row">
        <div className="max-w-full shrink-0 overflow-auto">
          <div className="grid w-max gap-[2px]" style={{ gridTemplateColumns: `minmax(90px,140px) repeat(${n}, ${size}px)` }} onMouseLeave={() => setHover(null)}>
            <div />
            {entries.map((e, c) => (
              <div key={e.player.id} className="flex items-end justify-center text-[9px] text-stone-400" style={{ height: 22 }} title={e.player.nickname}>
                {size >= 18 ? c + 1 : ''}
              </div>
            ))}
            {entries.map((row, r) => (
              <Row key={row.player.id}>
                <div className={`truncate pr-2 text-right text-xs ${row.player.id === highlightId ? 'font-bold text-gold-300' : 'text-stone-300'}`} style={{ lineHeight: `${size}px` }}>
                  {r + 1}. {row.player.nickname}
                </div>
                {entries.map((col, c) => {
                  const m = lookup.get(`${row.player.id}|${col.player.id}`);
                  const active = hover && (hover.r === r || hover.c === c);
                  return (
                    <div
                      key={col.player.id}
                      onMouseEnter={() => setHover({ r, c })}
                      className="flex items-center justify-center rounded-[3px] text-[10px] font-bold"
                      style={{
                        width: size,
                        height: size,
                        background: r === c ? 'transparent' : m ? color[m.res] : '#1C2740',
                        color: m?.res === 'W' ? '#1A1206' : '#D6DAE3',
                        outline: active && r !== c ? '1px solid rgba(255,255,255,0.35)' : undefined,
                      }}
                      title={m ? `${row.player.nickname} ${half(m.a2)} – ${half(m.b2)} ${col.player.nickname}` : undefined}
                    >
                      {size >= 18 && m ? m.res : ''}
                    </div>
                  );
                })}
              </Row>
            ))}
          </div>
        </div>
        <div className="flex min-w-[220px] flex-1 flex-col gap-3 text-sm">
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: color.W }} /> Row wins</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: color.L }} /> Row loses</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: color.D }} /> Draw</span>
          </div>
          <div className="min-h-[64px] rounded-xl bg-ink-950/60 p-3 text-xs text-stone-300">
            {hovered?.m ? (
              <>
                <div className="font-semibold text-gold-200">
                  {hovered.row.player.nickname} vs {hovered.col.player.nickname}
                </div>
                <div className="mt-1 font-display text-lg font-bold">
                  {half(hovered.m.a2)} – {half(hovered.m.b2)} ({hovered.m.res === 'W' ? 'win' : hovered.m.res === 'L' ? 'loss' : 'draw'})
                </div>
                <div className="mt-1 tabular-nums text-stone-400">
                  [{hovered.row.allocation.join(', ')}] vs [{hovered.col.allocation.join(', ')}]
                </div>
              </>
            ) : (
              'Hover a square to see the battle.'
            )}
          </div>
          {top && topLosses > 0 && (
            <Insight>
              Even the round winner, {top.player.nickname}, lost {topLosses} battle{topLosses === 1 ? '' : 's'}
              {upset ? `, including one to #${upset.rank} ${upset.player.nickname}` : ''}. Ranking high does not mean beating everyone.
            </Insight>
          )}
          {top && topLosses === 0 && (
            <Insight>
              {top.player.nickname} beat or tied every army in this class. That only holds for this class: the “Why no perfect army?” tab builds an army
              that beats it.
            </Insight>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
