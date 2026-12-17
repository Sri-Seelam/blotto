import { motion } from 'framer-motion';
import { useMemo } from 'react';
import type { Round, RoundReveal } from '../lib/types';
import type { RoomSnapshot } from '../game/store';
import { avgPerBattle, formatAvg, standings } from '../game/derived';
import { ArmyBars } from './Tower';
import { Panel } from './ui';

/** After the reveal: the participant's score and the army they played. */
export function PlayerResults({ round, reveal, snap, meId }: { round: Round; reveal: RoundReveal; snap: RoomSnapshot; meId: string }) {
  const mine = reveal.results.find((r) => r.playerId === meId);
  const alloc = reveal.submissions.find((s) => s.playerId === meId)?.allocation;
  const overall = useMemo(() => standings(snap).find((s) => s.player.id === meId), [snap, meId]);
  const played = !!mine && mine.submitted && mine.matches > 0 && !!alloc;

  return (
    <div className="flex flex-col gap-4">
      <Panel className="flex flex-col items-center gap-2 py-8 text-center">
        <div className="text-[11px] font-semibold tracking-[0.2em] text-stone-400 uppercase">Round {round.number} · your score</div>
        {played ? (
          <>
            <motion.div
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 180, damping: 14 }}
              className="gold-text font-display text-6xl font-black tabular-nums"
            >
              {formatAvg(avgPerBattle(mine!.towerPoints2, mine!.matches))}
            </motion.div>
            <div className="text-sm text-stone-300">average points per battle</div>
          </>
        ) : (
          <p className="text-stone-300">You didn’t deploy an army this round, so it doesn’t count toward your score.</p>
        )}
        {overall && overall.battles > 0 && (
          <div className="mt-2 text-xs text-stone-400">
            Overall: <b className="text-gold-200">{formatAvg(overall.avg)}</b> per battle
          </div>
        )}
      </Panel>
      {played && (
        <Panel title="Your army">
          <ArmyBars allocation={alloc!} values={round.towerValues} soldiers={round.soldiers} height={90} />
          <p className="mt-2 text-center text-xs text-stone-400">
            Soldiers per tower: [{alloc!.join(', ')}]
            {alloc!.reduce((a, b) => a + b, 0) < round.soldiers ? ` · ${round.soldiers - alloc!.reduce((a, b) => a + b, 0)} unused` : ''}
          </p>
        </Panel>
      )}
    </div>
  );
}
