import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { errorText, half } from '../lib/format';
import type { GameSettings } from '../lib/types';
import { activePlayers, avgPerBattle, currentRound, formatAvg, isOnline, roundStandings, standings } from '../game/derived';
import { useSnapshot, type GameStore } from '../game/store';
import { AnalyticsDashboard } from '../components/analytics/AnalyticsDashboard';
import { TopArmy } from '../components/TopArmy';
import { Countdown } from '../components/Countdown';
import { Leaderboard } from '../components/Leaderboard';
import { RoomCodeCard } from '../components/RoomCodeCard';
import { SettingsEditor, settingsProblem } from '../components/SettingsEditor';
import { ArmyBars, TowerArt } from '../components/Tower';
import { Button, ConnectionDot, Logo, Modal, Panel, Pill } from '../components/ui';
import { RuleCard } from '../components/RuleCard';
import { ROUND_PLAN, RULE_INFO } from '../lib/rules';

type Tab = 'arena' | 'leaderboard' | 'analytics' | 'players';

export function HostView({ store, toolbar, banner }: { store: GameStore; toolbar?: ReactNode; banner?: ReactNode }) {
  const s = useSnapshot(store);
  const host = store.host!;
  const [tab, setTab] = useState<Tab>('arena');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [kickTarget, setKickTarget] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const room = s.room;
  const [settings, setSettings] = useState<GameSettings | null>(room?.settings ?? null);
  const edited = useRef(false);

  // follow server settings unless the host is editing them
  useEffect(() => {
    if (room && (!edited.current || room.status !== 'lobby')) setSettings(room.settings);
    if (room && room.status !== 'lobby') edited.current = false;
  }, [room?.settings, room?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // follow the round plan: round 1 standard, then the variations
  useEffect(() => {
    if (!room || room.status !== 'lobby') return;
    const planned = ROUND_PLAN[room.currentRound];
    if (planned && room.settings.rule !== planned) {
      edited.current = true;
      setSettings({ ...room.settings, rule: planned });
    }
  }, [room?.status, room?.currentRound]); // eslint-disable-line react-hooks/exhaustive-deps

  // push edited settings so players see the next round's rules in their lobby
  useEffect(() => {
    if (!settings || !edited.current || !room || (room.status !== 'lobby' && room.status !== 'revealed') || settingsProblem(settings)) return;
    const t = setTimeout(() => void host.updateSettings(settings).catch(() => {}), 700);
    return () => clearTimeout(t);
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(errorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  if (s.loading) return <Center>Opening the war room…</Center>;
  if (!room) return <Center>{s.error ? errorText(s.error) : 'Room not found.'}</Center>;

  const round = currentRound(s);
  const live = activePlayers(s.players);
  const kickedName = s.players.find((p) => p.id === kickTarget)?.nickname;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-4 p-3 sm:p-5">
      <header className="flex flex-wrap items-center gap-3">
        <Logo />
        <div className="ml-1 flex items-center gap-2 rounded-xl border border-gold-400/25 bg-ink-900/80 px-3 py-1.5">
          <span className="text-[10px] font-semibold tracking-[0.25em] text-stone-400 uppercase">Code</span>
          <span className="font-display text-xl font-black tracking-[0.15em] text-gold-300">{room.code}</span>
        </div>
        {room.currentRound > 0 && <Pill tone="blue">Round {room.currentRound}</Pill>}
        <Pill tone="stone">{live.length} players</Pill>
        <ConnectionDot connection={s.connection} mode={store.mode} />
        <nav className="ml-auto flex flex-wrap gap-1 rounded-xl border border-white/10 bg-ink-900/70 p-1">
          {(['arena', 'leaderboard', 'analytics', 'players'] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold capitalize ${tab === t ? 'btn-gold' : 'text-stone-300 hover:text-gold-200'}`}>
              {t}
            </button>
          ))}
        </nav>
        {toolbar}
        {room.status !== 'closed' && (
          <Button size="sm" variant="danger" onClick={() => setConfirmClose(true)}>
            Close room
          </Button>
        )}
      </header>
      {banner}
      <AnimatePresence>
        {err && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-xl border border-redarmy-500/40 bg-redarmy-700/25 px-4 py-2 text-sm text-redarmy-300">
            {err}
          </motion.div>
        )}
      </AnimatePresence>

      {tab === 'arena' && (
        <>
          {room.status === 'lobby' && settings && (
            <Lobby
              s={s}
              settings={settings}
              onSettings={(v) => {
                edited.current = true;
                setSettings(v);
              }}
              busy={busy}
              onStart={() => act(() => host.startRound(settings))}
              onKick={setKickTarget}
              demo={store.mode === 'demo'}
            />
          )}
          {room.status === 'active' && round && (
            <ActiveRound s={s} busy={busy} onEnd={() => act(() => host.endRound())} onKick={setKickTarget} />
          )}
          {room.status === 'scored' && round && <Scored s={s} busy={busy} onReveal={() => act(() => host.reveal())} />}
          {room.status === 'revealed' && round && (
            <Revealed s={s} busy={busy} onNext={() => act(() => host.nextRound())} onAnalytics={() => setTab('analytics')} />
          )}
          {room.status === 'closed' && <Closed s={s} onAnalytics={() => setTab('analytics')} />}
        </>
      )}

      {tab === 'leaderboard' && (
        <Panel title="Leaderboard">
          <Leaderboard after={standings(s)} limit={60} big />
        </Panel>
      )}
      {tab === 'analytics' && <AnalyticsDashboard rounds={s.rounds} reveals={s.reveals} players={s.players} />}
      {tab === 'players' && <PlayersTable s={s} onKick={setKickTarget} />}

      <Modal open={!!kickTarget} onClose={() => setKickTarget(null)} title="Remove player?">
        <p className="mb-4 text-sm text-stone-300">
          <b className="text-gold-200">{kickedName}</b> will be removed from the room. Their army for the current round is discarded and they cannot rejoin this
          room from that device.
        </p>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setKickTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => {
              const id = kickTarget!;
              setKickTarget(null);
              void act(() => host.kick(id));
            }}
          >
            Remove
          </Button>
        </div>
      </Modal>
      <Modal open={confirmClose} onClose={() => setConfirmClose(false)} title="Close this room?">
        <p className="mb-4 text-sm text-stone-300">Any running round is scored and revealed, then the room closes. Players see the final standings.</p>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setConfirmClose(false)}>
            Keep playing
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => {
              setConfirmClose(false);
              void act(() => host.closeRoom());
            }}
          >
            Close room
          </Button>
        </div>
      </Modal>
    </div>
  );
}

type Snap = ReturnType<typeof useSnapshot>;

function Center({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center p-6 text-center font-display text-xl text-gold-300">{children}</div>;
}

function PlayerChip({ name, state, onKick }: { name: string; state: 'waiting' | 'ready' | 'idle' | 'offline'; onKick?: () => void }) {
  return (
    <motion.div
      layout
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.6, opacity: 0 }}
      className={`group relative flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${
        state === 'ready' ? 'border-gold-400/60 bg-gold-400/15 text-gold-200' : state === 'offline' ? 'border-white/5 bg-ink-900/40 text-stone-500' : 'border-white/10 bg-ink-800/70 text-stone-200'
      }`}
    >
      {state === 'ready' && <span className="text-gold-300">✓</span>}
      {state === 'waiting' && <span className="h-2 w-2 animate-pulse rounded-full bg-stone-400" />}
      {state === 'offline' && <span className="h-2 w-2 rounded-full bg-stone-600" title="No recent heartbeat" />}
      <span className="max-w-[140px] truncate">{name}</span>
      {onKick && (
        <button
          onClick={onKick}
          aria-label={`Remove ${name}`}
          className="ml-1 hidden h-5 w-5 items-center justify-center rounded-full bg-redarmy-500/80 text-xs text-white group-hover:flex"
        >
          ×
        </button>
      )}
    </motion.div>
  );
}

function TowerRow({ values }: { values: number[] }) {
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  return (
    <div className="flex items-end justify-center gap-2">
      {values.map((v, i) => (
        <div key={i} className="min-w-0 flex-1" style={{ maxWidth: 80 }}>
          <TowerArt value={v} scale={maxV === minV ? 0.6 : (v - minV) / (maxV - minV)} owner="gold" />
        </div>
      ))}
    </div>
  );
}

function Lobby({
  s,
  settings,
  onSettings,
  onStart,
  onKick,
  busy,
  demo,
}: {
  s: Snap;
  settings: GameSettings;
  onSettings: (v: GameSettings) => void;
  onStart: () => void;
  onKick: (id: string) => void;
  busy: boolean;
  demo: boolean;
}) {
  const live = activePlayers(s.players);
  const problem = settingsProblem(settings);
  const nextNo = (s.room?.currentRound ?? 0) + 1;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <RoomCodeCard code={s.room!.code} demo={demo} />
        <Panel title={`Rules for round ${nextNo}`}>
          <div className="mb-4">
            <RuleCard rule={settings.rule} showWatch />
          </div>
          <TowerRow values={settings.towerValues} />
          <div className="mt-4">
            <SettingsEditor value={settings} onChange={onSettings} disabled={busy} />
          </div>
        </Panel>
      </div>
      <div className="flex flex-col gap-4">
        <Panel title="Soldiers in the hall" right={<span className="font-display text-3xl font-black text-gold-300">{live.length}</span>}>
          {live.length === 0 ? (
            <p className="py-10 text-center text-stone-400">Waiting for players to join…</p>
          ) : (
            <div className="flex max-h-[46vh] flex-wrap gap-2 overflow-y-auto">
              <AnimatePresence>
                {live.map((p) => (
                  <PlayerChip key={p.id} name={p.nickname} state={isOnline(p, s.clockOffsetMs) ? 'idle' : 'offline'} onKick={() => onKick(p.id)} />
                ))}
              </AnimatePresence>
            </div>
          )}
        </Panel>
        {nextNo > 1 && (
          <Panel title="Standings so far">
            <Leaderboard after={standings(s)} limit={5} />
          </Panel>
        )}
        <Button variant="gold" size="xl" disabled={busy || !!problem || live.length < 2} onClick={onStart}>
          {live.length < 2 ? 'Need at least 2 players' : `⚔ Start round ${nextNo}`}
        </Button>
      </div>
    </div>
  );
}

function ActiveRound({ s, busy, onEnd, onKick }: { s: Snap; busy: boolean; onEnd: () => void; onKick: (id: string) => void }) {
  const round = currentRound(s)!;
  const live = activePlayers(s.players);
  const flags = new Set(s.flags[round.id] ?? []);
  const ready = live.filter((p) => flags.has(p.id)).length;
  const expected = live.filter((p) => flags.has(p.id) || isOnline(p, s.clockOffsetMs)).length;
  return (
    <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
      <Panel className="flex flex-col items-center gap-5 lg:w-[380px]">
        <div className="font-display text-sm font-bold tracking-[0.3em] text-gold-400 uppercase">Round {round.number}</div>
        <Countdown round={round} offsetMs={s.clockOffsetMs} size={240} />
        <div className="w-full text-center">
          <div className="font-display text-5xl font-black text-gold-300">
            {ready}
            <span className="text-2xl text-stone-400"> / {expected}</span>
          </div>
          <div className="text-sm text-stone-400">armies deployed</div>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-300" animate={{ width: `${expected ? (100 * ready) / expected : 0}%` }} />
          </div>
        </div>
        <p className="text-center text-xs text-stone-400">The round ends automatically when every active player has submitted or the timer runs out. Strategies stay secret.</p>
        <Button variant="danger" onClick={onEnd} disabled={busy}>
          End round now
        </Button>
      </Panel>
      <div className="flex flex-col gap-4">
        <Panel title={`${RULE_INFO[round.rule].name} · ${round.soldiers} soldiers · ${round.towerValues.length} towers`}>
          <div className="mb-4">
            <RuleCard rule={round.rule} />
          </div>
          <TowerRow values={round.towerValues} />
        </Panel>
        <Panel title="Who has deployed">
          <div className="flex flex-wrap gap-2">
            <AnimatePresence>
              {live
                .slice()
                .sort((a, b) => Number(flags.has(b.id)) - Number(flags.has(a.id)))
                .map((p) => (
                  <PlayerChip key={p.id} name={p.nickname} state={flags.has(p.id) ? 'ready' : isOnline(p, s.clockOffsetMs) ? 'waiting' : 'offline'} onKick={() => onKick(p.id)} />
                ))}
            </AnimatePresence>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Scored({ s, busy, onReveal }: { s: Snap; busy: boolean; onReveal: () => void }) {
  const round = currentRound(s)!;
  return (
    <Panel className="flex flex-col items-center gap-6 py-14 text-center">
      <motion.div animate={{ rotate: [0, -4, 4, 0] }} transition={{ repeat: Infinity, duration: 2.4 }} className="text-6xl" aria-hidden="true">
        ⚔
      </motion.div>
      <div>
        <h2 className="gold-text font-display text-4xl font-black sm:text-5xl">The battle has been fought</h2>
        <p className="mt-2 text-stone-300">
          Round {round.number}: {round.participantCount ?? 0} armies, {((round.participantCount ?? 0) * ((round.participantCount ?? 1) - 1)) / 2} battles scored on
          the server.
        </p>
      </div>
      <motion.div animate={{ scale: [1, 1.04, 1] }} transition={{ repeat: Infinity, duration: 1.6 }}>
        <Button variant="gold" size="xl" onClick={onReveal} disabled={busy}>
          Reveal the results
        </Button>
      </motion.div>
    </Panel>
  );
}

function Revealed({ s, busy, onNext, onAnalytics }: { s: Snap; busy: boolean; onNext: () => void; onAnalytics: () => void }) {
  const round = currentRound(s)!;
  const reveal = s.reveals[round.id];
  const ranked = useMemo(() => (reveal ? roundStandings(reveal, s.players) : []), [reveal, s.players]);
  const before = useMemo(() => {
    if (!reveal) return undefined;
    const b = standings(s, round.id);
    return b.some((x) => x.battles > 0) ? b : undefined; // first round: nothing to move from
  }, [reveal, s, round.id]);
  const after = useMemo(() => standings(s), [s]);
  if (!reveal) return <Center>Loading results…</Center>;
  const winner = ranked[0];
  const top = ranked.slice(0, 5);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        {winner && winner.allocation ? (
          <TopArmy
            roundNo={round.number}
            rule={round.rule}
            names={ranked.filter((r) => r.rank === 1).map((r) => r.player?.nickname ?? '—')}
            allocation={winner.allocation}
            values={round.towerValues}
            soldiers={round.soldiers}
            avg={avgPerBattle(winner.result.towerPoints2, winner.result.matches)}
            battles={winner.result.matches}
            wins={winner.result.wins}
          />
        ) : (
          <Panel>No armies were submitted this round.</Panel>
        )}
        <Panel title="Top commanders this round">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {top.map((t, i) => (
              <motion.div
                key={t.result.playerId}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.12 }}
                className={`rounded-xl border p-3 ${i === 0 ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/5 bg-ink-950/50'}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold text-stone-100">
                    <span className="mr-1 font-display text-gold-300">#{t.rank}</span>
                    {t.player?.nickname}
                  </span>
                  <span className="font-display text-xl font-black text-gold-300" title="Average tower points per battle">
                    {formatAvg(avgPerBattle(t.result.towerPoints2, t.result.matches))}
                  </span>
                </div>
                <div className="text-xs text-stone-400">
                  {half(t.result.towerPoints2)} pts in {t.result.matches} battles
                </div>
                {t.allocation && <ArmyBars allocation={t.allocation} values={round.towerValues} soldiers={round.soldiers} height={34} />}
              </motion.div>
            ))}
          </div>
        </Panel>
      </div>
      <div className="flex flex-col gap-4">
        <Panel title="Leaderboard">
          <Leaderboard before={before} after={after} limit={10} big />
        </Panel>
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={onAnalytics}>
            📊 Analytics
          </Button>
          <Button variant="gold" size="lg" onClick={onNext} disabled={busy}>
            Next round →
          </Button>
        </div>
      </div>
    </div>
  );
}

function Closed({ s, onAnalytics }: { s: Snap; onAnalytics: () => void }) {
  const final = standings(s);
  const podium = final.slice(0, 3);
  const order = [1, 0, 2].filter((i) => podium[i]);
  return (
    <div className="flex flex-col gap-4">
      <Panel className="py-8 text-center">
        <h2 className="gold-text font-display text-4xl font-black">Final standings</h2>
        <div className="mt-8 flex items-end justify-center gap-3">
          {order.map((i) => (
            <motion.div
              key={podium[i].player.id}
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 + (2 - i) * 0.3 }}
              className="flex w-36 flex-col items-center gap-2"
            >
              <div className="max-w-full truncate font-display text-lg font-bold text-stone-100">{podium[i].player.nickname}</div>
              <div className="font-display text-2xl font-black text-gold-300">{formatAvg(podium[i].avg)}</div>
              <div
                className="flex w-full items-start justify-center rounded-t-xl pt-2 font-display text-3xl font-black text-ink-950"
                style={{ height: [140, 100, 70][i], background: ['#F5D27A', '#C9D1DE', '#D79A5B'][i] }}
              >
                {podium[i].rank}
              </div>
            </motion.div>
          ))}
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        <Panel title="Everyone">
          <Leaderboard after={final} limit={60} />
        </Panel>
        <Button size="lg" className="self-start" onClick={onAnalytics}>
          📊 Open analytics
        </Button>
      </div>
    </div>
  );
}

function PlayersTable({ s, onKick }: { s: Snap; onKick: (id: string) => void }) {
  const round = currentRound(s);
  const avg = new Map(standings(s).map((x) => [x.player.id, x.avg]));
  const flags = new Set(round ? s.flags[round.id] ?? [] : []);
  const rows = [...s.players].sort((a, b) => Number(a.kicked) - Number(b.kicked) || a.joinedAt.localeCompare(b.joinedAt));
  return (
    <Panel title="Players">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-stone-400 uppercase">
            <tr>
              <th className="py-2">Nickname</th>
              <th>Connection</th>
              <th>This round</th>
              <th className="text-right">Avg / battle</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-t border-white/5">
                <td className={`py-2 font-semibold ${p.kicked ? 'text-stone-500 line-through' : 'text-stone-200'}`}>{p.nickname}</td>
                <td>{p.kicked ? <Pill tone="red">Removed</Pill> : isOnline(p, s.clockOffsetMs) ? <Pill tone="green">Online</Pill> : <Pill tone="stone">Away</Pill>}</td>
                <td>{round?.status === 'active' ? (flags.has(p.id) ? <Pill>Deployed</Pill> : <Pill tone="stone">Thinking</Pill>) : '—'}</td>
                <td className="text-right font-display font-bold text-gold-300">{p.kicked ? '—' : formatAvg(avg.get(p.id) ?? 0)}</td>
                <td className="text-right">
                  {!p.kicked && (
                    <Button size="sm" variant="danger" onClick={() => onKick(p.id)}>
                      Remove
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
