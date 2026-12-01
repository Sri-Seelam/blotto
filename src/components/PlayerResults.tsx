import { useMemo } from 'react';
import { ordinal, pct } from '../lib/format';
import type { Round, RoundReveal } from '../lib/types';
import type { RoomSnapshot } from '../game/store';
import { avgPerBattle, formatAvg, roundStandings, standings } from '../game/derived';
import { Leaderboard } from './Leaderboard';
import { Panel, Stat } from './ui';

/** A participant's results after the reveal: their numbers and the full leaderboard. */
export function PlayerResults({ round, reveal, snap, meId }: { round: Round; reveal: RoundReveal; snap: RoomSnapshot; meId: string }) {
  const ranked = useMemo(() => roundStandings(reveal, snap.players), [reveal, snap.players]);
  const overall = useMemo(() => standings(snap), [snap]);
  const mine = reveal.results.find((r) => r.playerId === meId);
  const me = ranked.find((r) => r.result.playerId === meId);
  const myOverall = overall.find((s) => s.player.id === meId);
  const played = !!mine && mine.submitted && mine.matches > 0;

  return (
    <div className="@container flex flex-col gap-4">
      {!played && (
        <Panel title={`Round ${round.number} results`}>
          <p className="text-stone-300">You didn’t deploy an army this round, so it doesn’t count toward your average.</p>
        </Panel>
      )}
      <div className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
        <Stat label="Round rank" value={played && me ? ordinal(me.rank) : '—'} sub={`of ${ranked.length} armies`} />
        <Stat label="Overall rank" value={myOverall && myOverall.battles > 0 ? ordinal(myOverall.rank) : '—'} sub={`of ${overall.length} players`} />
        <Stat
          label="Avg points / battle"
          value={formatAvg(myOverall?.avg ?? 0)}
          tone="stone"
          sub={played ? `${formatAvg(avgPerBattle(mine!.towerPoints2, mine!.matches))} this round` : 'overall'}
        />
        <Stat
          label="Win rate"
          value={played ? pct(mine!.wins / mine!.matches) : '—'}
          tone="blue"
          sub={played ? `${mine!.wins} of ${mine!.matches} battles this round` : 'this round'}
        />
      </div>
      <Panel title="Leaderboard">
        <Leaderboard after={overall} highlightId={meId} limit={1000} />
      </Panel>
    </div>
  );
}
