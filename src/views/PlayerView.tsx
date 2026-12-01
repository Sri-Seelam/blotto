import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { errorText, ordinal } from '../lib/format';
import { currentRound, formatAvg, latestRevealedRound, standings } from '../game/derived';
import { useSnapshot, type GameStore } from '../game/store';
import { Battlefield } from '../components/Battlefield';
import { Countdown } from '../components/Countdown';
import { Leaderboard } from '../components/Leaderboard';
import { PlayerResults } from '../components/PlayerResults';
import { ArmyBars, TowerArt } from '../components/Tower';
import { ConnectionDot, Crest, Logo, Panel, Pill } from '../components/ui';
import { RuleCard } from '../components/RuleCard';

export function PlayerView({ store, pin, footer }: { store: GameStore; pin?: string | null; footer?: ReactNode }) {
  const s = useSnapshot(store);
  const me = s.me;
  const room = s.room;

  if (s.loading) return <Shell>Joining the battle…</Shell>;
  if (s.error === 'kicked' || me?.kicked)
    return (
      <Shell>
        <Crest className="mx-auto mb-4 h-16 w-16 opacity-60" />
        <p>The host removed you from this room.</p>
      </Shell>
    );
  if (!room || !me) return <Shell>{errorText(s.error ?? 'room_not_found')}</Shell>;

  const round = currentRound(s);
  const total = standings(s).find((x) => x.player.id === me.id);
  const submitted = round ? s.mySubmissions[round.id] : undefined;

  return (
    <div className="@container mx-auto flex min-h-screen max-w-6xl flex-col gap-3 p-3 pb-6 sm:p-5">
      <header className="flex items-center gap-2">
        <Logo compact />
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-base font-bold text-gold-200">{me.nickname}</div>
          <div className="text-[11px] text-stone-400">
            Room {room.code}
            {room.currentRound > 0 ? ` · Round ${room.currentRound}` : ''}
          </div>
        </div>
        <div className="text-right">
          <div className="font-display text-xl font-black text-gold-300">{formatAvg(total?.avg ?? 0)}</div>
          <div className="text-[10px] tracking-wider text-stone-400 uppercase">avg / battle</div>
        </div>
        <ConnectionDot connection={s.connection} mode={store.mode} />
      </header>

      {room.status === 'lobby' && (
        <Panel className="flex flex-col items-center gap-4 py-8 text-center">
          <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 2.2 }}>
            <Crest className="h-16 w-16" />
          </motion.div>
          <div>
            <h2 className="gold-text font-display text-3xl font-black">You’re in!</h2>
            <p className="mt-1 text-stone-300">
              {room.currentRound === 0 ? 'Waiting for the host to start the first round.' : `Round ${room.currentRound + 1} is coming up.`}
            </p>
          </div>
          {total && room.currentRound > 0 && (
            <Pill>
              {ordinal(total.rank)} place · {formatAvg(total.avg)} per battle
            </Pill>
          )}
          <div className="w-full max-w-md">
            <div className="mb-2 text-[11px] font-semibold tracking-[0.2em] text-stone-400 uppercase">
              Next round: {room.settings.soldiers} soldiers, {room.settings.towerValues.length} towers
            </div>
            <div className="flex items-end justify-center gap-1.5">
              {room.settings.towerValues.map((v, i) => {
                const min = Math.min(...room.settings.towerValues);
                const max = Math.max(...room.settings.towerValues);
                return (
                  <div key={i} className="w-14">
                    <TowerArt value={v} scale={max === min ? 0.6 : (v - min) / (max - min)} />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="w-full max-w-md">
            <RuleCard rule={room.settings.rule} roundNo={room.currentRound + 1} />
          </div>
          <div className="max-w-md rounded-xl bg-ink-950/60 px-4 py-3 text-left text-sm text-stone-300">
            <b className="text-gold-300">How to win:</b> split your soldiers among the towers. Your army battles every classmate’s. Your score is the average
            number of points you win per battle.
          </div>
          {pin && (
            <p className="text-xs text-stone-400">
              Rejoin PIN for another device: <span className="font-display text-base font-bold tracking-[0.3em] text-gold-300">{pin}</span>
            </p>
          )}
        </Panel>
      )}

      {room.status === 'active' && round && !submitted && store.player && (
        <Battlefield
          key={round.id}
          round={round}
          offsetMs={s.clockOffsetMs}
          onSubmit={(a) => store.player!.submit(round.id, a).catch((e) => Promise.reject(new Error(errorText(e.message))))}
          onDraft={(a) => store.player!.saveDraft(round.id, a)}
        />
      )}

      {room.status === 'active' && round && submitted && (
        <Panel className="flex flex-col items-center gap-4 py-8 text-center">
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 12 }} className="flex h-20 w-20 items-center justify-center rounded-full bg-gold-400 text-4xl text-ink-950">
            ✓
          </motion.div>
          <div>
            <h2 className="gold-text font-display text-3xl font-black">Army deployed!</h2>
            <p className="text-stone-300">Your strategy is locked in and hidden from everyone until the reveal.</p>
          </div>
          <div className="w-full max-w-sm rounded-xl bg-ink-950/60 p-3">
            <ArmyBars allocation={submitted} values={round.towerValues} soldiers={round.soldiers} height={60} />
          </div>
          <Countdown round={round} offsetMs={s.clockOffsetMs} size={90} />
          <p className="text-sm text-stone-400">{round.submittedCount} armies ready so far…</p>
        </Panel>
      )}

      {room.status === 'scored' && (
        <Panel className="flex flex-col items-center gap-3 py-10 text-center">
          <motion.div animate={{ rotate: [0, -6, 6, 0] }} transition={{ repeat: Infinity, duration: 2 }} className="text-5xl" aria-hidden="true">
            ⚔
          </motion.div>
          <h2 className="gold-text font-display text-3xl font-black">The battle is over</h2>
          <p className="text-stone-300">Eyes on the big screen: the host is about to reveal the results.</p>
          {round && s.mySubmissions[round.id] && (
            <div className="w-full max-w-sm rounded-xl bg-ink-950/60 p-3">
              <ArmyBars allocation={s.mySubmissions[round.id]} values={round.towerValues} soldiers={round.soldiers} height={50} />
            </div>
          )}
        </Panel>
      )}

      {room.status === 'revealed' &&
        (() => {
          const r = latestRevealedRound(s);
          const rv = r ? s.reveals[r.id] : undefined;
          if (!r || !rv) return <Shell inline>Loading results…</Shell>;
          return <PlayerResults key={r.id} round={r} reveal={rv} snap={s} meId={me.id} />;
        })()}

      {room.status === 'closed' && (
        <Panel title="Final standings">
          {total && <p className="mb-3 text-center font-display text-2xl font-black text-gold-300">You finished {ordinal(total.rank)}</p>}
          <Leaderboard after={standings(s)} highlightId={me.id} limit={15} />
        </Panel>
      )}
      {footer}
    </div>
  );
}

function Shell({ children, inline = false }: { children: ReactNode; inline?: boolean }) {
  return <div className={`flex ${inline ? 'py-16' : 'min-h-[70vh]'} flex-col items-center justify-center p-6 text-center font-display text-lg text-gold-300`}>{children}</div>;
}
