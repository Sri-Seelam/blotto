import { useMemo, useState } from 'react';
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { averageAllocation, classify } from '../lib/analytics';
import { half, ordinal, pct } from '../lib/format';
import { playMatch, winPercent } from '../lib/scoring';
import type { Round, RoundReveal } from '../lib/types';
import type { RoomSnapshot } from '../game/store';
import { avgPerBattle, formatAvg, roundStandings, standings } from '../game/derived';
import { AXIS, Grid, TOOLTIP } from './analytics/common';
import { BattleAnimation } from './BattleAnimation';
import { Leaderboard } from './Leaderboard';
import { ArmyBars } from './Tower';
import { Panel, Pill, Stat } from './ui';

type Tab = 'opponents' | 'towers' | 'class';

export function PlayerResults({ round, reveal, snap, meId }: { round: Round; reveal: RoundReveal; snap: RoomSnapshot; meId: string }) {
  const players = snap.players;
  const values = round.towerValues;
  const ranked = useMemo(() => roundStandings(reveal, players), [reveal, players]);
  const mine = reveal.results.find((r) => r.playerId === meId);
  const myAlloc = reveal.submissions.find((s) => s.playerId === meId)?.allocation;
  const me = ranked.find((r) => r.result.playerId === meId);
  const overall = standings(snap);
  const myOverall = overall.find((s) => s.player.id === meId);
  const others = ranked.filter((r) => r.result.playerId !== meId && r.allocation);
  const [tab, setTab] = useState<Tab>('opponents');
  const defaultFoe = others[0]?.result.playerId ?? '';
  const [foeId, setFoeId] = useState(defaultFoe);
  const foe = others.find((o) => o.result.playerId === foeId) ?? others[0];
  const classAvg = averageAllocation(reveal.submissions.map((s) => s.allocation), values.length);

  const rows = useMemo(
    () =>
      myAlloc
        ? others
            .map((o) => ({ o, m: playMatch(myAlloc, o.allocation!, values, round.rule) }))
            .sort((a, b) => (a.m.result === b.m.result ? a.o.rank - b.o.rank : a.m.result === 'A' ? -1 : b.m.result === 'A' ? 1 : a.m.result === 'D' ? -1 : 1))
        : [],
    [myAlloc, others, values],
  );
  const towerData = values.map((v, i) => {
    const won = mine?.towerWins[i] ?? 0;
    const tied = mine?.towerTies[i] ?? 0;
    return { tower: `T${i + 1} (${v})`, Won: won, Tied: tied, Lost: Math.max(0, (mine?.matches ?? 0) - won - tied) };
  });
  const favourite = towerData.reduce((b, t, i) => (t.Won > (towerData[b]?.Won ?? -1) ? i : b), 0);

  if (!mine || !mine.submitted || !myAlloc) {
    return (
      <div className="flex flex-col gap-4">
        <Panel title={`Round ${round.number} results`}>
          <p className="text-stone-300">You didn’t deploy an army this round, so it doesn’t count toward your average. Get ready for the next one!</p>
        </Panel>
        <Panel title="Leaderboard">
          <Leaderboard after={overall} highlightId={meId} limit={10} />
        </Panel>
      </div>
    );
  }

  return (
    <div className="@container flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
        <Stat label="Round rank" value={me ? ordinal(me.rank) : '—'} sub={`of ${ranked.length} armies`} />
        <Stat label="Overall" value={myOverall ? ordinal(myOverall.rank) : '—'} sub={`${formatAvg(myOverall?.avg ?? 0)} avg overall`} />
        <Stat label="Avg per battle" value={formatAvg(avgPerBattle(mine.towerPoints2, mine.matches))} tone="stone" sub={`${half(mine.towerPoints2)} tower pts this round`} />
        <Stat label="Win rate" value={pct(winPercent(mine) / 100)} tone="blue" sub={`${mine.matches} battles`} />
      </div>

      {foe && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-[0.16em] text-stone-400 uppercase">Battle replay</span>
            <select value={foe.result.playerId} onChange={(e) => setFoeId(e.target.value)} className="max-w-[60%] rounded-lg border border-gold-400/25 bg-ink-950 px-2 py-1 text-sm text-gold-200">
              {others.map((o) => (
                <option key={o.result.playerId} value={o.result.playerId}>
                  vs #{o.rank} {o.player?.nickname}
                </option>
              ))}
            </select>
          </div>
          <BattleAnimation
            red={{ name: 'You', allocation: myAlloc }}
            blue={{ name: foe.player?.nickname ?? 'Opponent', allocation: foe.allocation! }}
            values={values}
            soldiers={round.soldiers}
            rule={round.rule}
            compact
          />
        </div>
      )}

      <div className="flex gap-1 rounded-xl border border-white/10 bg-ink-950/60 p-1">
        {(
          [
            ['opponents', 'Every battle'],
            ['towers', 'Towers'],
            ['class', 'You vs class'],
          ] as [Tab, string][]
        ).map(([t, l]) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${tab === t ? 'btn-gold' : 'text-stone-300'}`}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'opponents' && (
        <Panel title={`Your army: [${myAlloc.join(', ')}]`}>
          <div className="flex flex-col gap-1.5">
            {rows.map(({ o, m }) => (
              <button
                key={o.result.playerId}
                onClick={() => {
                  setFoeId(o.result.playerId);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex items-center gap-2 rounded-xl bg-ink-950/50 px-2 py-2 text-left hover:bg-ink-800/60"
              >
                <Pill tone={m.result === 'A' ? 'green' : m.result === 'B' ? 'red' : 'stone'} className="w-12 justify-center">
                  {m.result === 'A' ? 'WIN' : m.result === 'B' ? 'LOSS' : 'DRAW'}
                </Pill>
                <span className="min-w-0 flex-1 truncate text-sm text-stone-200">
                  <span className="text-stone-500">#{o.rank}</span> {o.player?.nickname}
                </span>
                <span className="hidden gap-0.5 @xl:flex">
                  {m.towers.map((t, i) => (
                    <span
                      key={i}
                      title={`Tower ${i + 1}: you ${myAlloc[i]} vs ${o.allocation![i]}`}
                      className="flex h-6 w-7 items-center justify-center rounded text-[10px] font-bold tabular-nums"
                      style={{ background: t === 'A' ? '#E0524F' : t === 'B' ? '#4C8DF6' : '#4A5670', color: '#fff' }}
                    >
                      {o.allocation![i]}
                    </span>
                  ))}
                </span>
                <span className="w-16 text-right font-display text-sm font-bold tabular-nums text-gold-300">
                  {half(m.a2)}–{half(m.b2)}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-stone-400">Coloured squares show the opponent’s soldiers per tower: red = you took it, blue = they did, grey = tie (0 points).</p>
        </Panel>
      )}

      {tab === 'towers' && (
        <Panel title="Towers you captured">
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={towerData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <Grid />
                <XAxis dataKey="tower" {...AXIS} />
                <YAxis allowDecimals={false} {...AXIS} />
                <Tooltip {...TOOLTIP} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Won" stackId="t" fill="#E0524F" />
                <Bar dataKey="Tied" stackId="t" fill="#687186" />
                <Bar dataKey="Lost" stackId="t" fill="#1F4D9A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-sm text-stone-300">
            You won tower {favourite + 1} most often: against {towerData[favourite].Won} of {mine.matches} opponents.
          </p>
        </Panel>
      )}

      {tab === 'class' && (
        <Panel title="Your army vs the class average">
          <ArmyBars allocation={myAlloc} compare={classAvg.map((x) => +x.toFixed(1))} values={values} soldiers={round.soldiers} color="#E0524F" compareColor="#E9BF55" height={110} />
          <div className="mt-2 flex gap-4 text-xs text-stone-400">
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-redarmy-500" /> You</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-gold-400" /> Class average</span>
          </div>
          <p className="mt-2 text-sm text-stone-300">
            Your style: <b className="text-gold-300">{classify(myAlloc, values)}</b>. Class average: [{classAvg.map((x) => x.toFixed(1)).join(', ')}].
          </p>
        </Panel>
      )}

      <Panel title="Leaderboard">
        <Leaderboard after={overall} highlightId={meId} limit={10} />
      </Panel>
    </div>
  );
}
