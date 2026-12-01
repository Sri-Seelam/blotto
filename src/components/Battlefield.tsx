import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { equalAllocation, randomAllocation } from '../lib/strategies';
import type { Round } from '../lib/types';
import { Countdown, useRemaining } from './Countdown';
import { ArmyBars, Garrison, TowerArt } from './Tower';
import { Button, Modal } from './ui';
import { RuleCard } from './RuleCard';

function useHoldRepeat(fn: () => void) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const iv = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stop = () => {
    clearTimeout(t.current);
    clearInterval(iv.current);
  };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      fnRef.current();
      t.current = setTimeout(() => (iv.current = setInterval(() => fnRef.current(), 55)), 380);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    // keyboard activation produces a click with detail 0
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) fnRef.current();
    },
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
  };
}

function TowerCard({
  index,
  value,
  scale,
  count,
  remaining,
  soldiers,
  onSet,
  onAdjust,
}: {
  index: number;
  value: number;
  scale: number;
  count: number;
  remaining: number;
  soldiers: number;
  onSet: (v: number) => void;
  onAdjust: (delta: number) => void;
}) {
  const [text, setText] = useState(String(count));
  useEffect(() => setText(String(count)), [count]);
  const minus = useHoldRepeat(() => onAdjust(-1));
  const plus = useHoldRepeat(() => onAdjust(1));
  const unit = Math.max(1, Math.round(soldiers / 50));
  const share = soldiers ? count / soldiers : 0;
  return (
    <motion.div
      layout
      className="panel flex items-center gap-3 p-3 @3xl:flex-1 @3xl:flex-col @3xl:gap-2 @3xl:p-4"
      style={{ minWidth: 0 }}
    >
      <div className="w-16 shrink-0 @3xl:w-full @3xl:max-w-[150px]">
        <TowerArt value={value} scale={scale} fill={share} className="w-full drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 @3xl:w-full">
        <div className="flex items-baseline justify-between gap-2">
          <div className="leading-tight">
            <div className="text-[10px] font-semibold tracking-[0.2em] text-stone-400 uppercase">Tower {index + 1}</div>
            <div className="font-display text-sm font-bold text-gold-300">
              {value} {value === 1 ? 'point' : 'points'}
            </div>
          </div>
          <input
            type="number"
            inputMode="numeric"
            aria-label={`Soldiers on tower ${index + 1}`}
            className="w-16 rounded-lg border border-gold-400/30 bg-ink-950/80 px-2 py-1.5 text-center font-display text-xl font-bold text-gold-200 tabular-nums outline-none focus:border-gold-400"
            min={0}
            max={count + remaining}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const n = parseInt(e.target.value, 10);
              if (!Number.isNaN(n)) onSet(n);
            }}
            onBlur={() => setText(String(count))}
            onKeyDown={(e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </div>
        <input
          type="range"
          className="rail w-full"
          aria-label={`Slider for tower ${index + 1}`}
          min={0}
          max={soldiers}
          step={1}
          value={count}
          style={{ ['--fill' as string]: `${share * 100}%` }}
          onChange={(e) => onSet(parseInt(e.target.value, 10))}
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`Remove a soldier from tower ${index + 1}`}
            disabled={count === 0}
            className="h-10 w-12 rounded-lg border border-white/10 bg-ink-900 text-2xl font-bold text-stone-200 select-none hover:border-gold-400/50 disabled:opacity-30 touch-none"
            {...minus}
          >
            −
          </button>
          <div className="hidden flex-1 @3xl:block">
            <Garrison count={count} unit={unit} max={50} />
          </div>
          <div className="flex-1 @3xl:hidden" />
          <button
            type="button"
            aria-label={`Add a soldier to tower ${index + 1}`}
            disabled={remaining === 0}
            className="h-10 w-12 rounded-lg border border-gold-400/30 bg-gold-400/10 text-2xl font-bold text-gold-300 select-none hover:bg-gold-400/20 disabled:opacity-30 touch-none"
            {...plus}
          >
            +
          </button>
        </div>
      </div>
    </motion.div>
  );
}

export function Battlefield({
  round,
  offsetMs,
  onSubmit,
  onDraft,
}: {
  round: Round;
  offsetMs: number;
  onSubmit: (allocation: number[]) => Promise<void>;
  onDraft?: (allocation: number[]) => Promise<void>;
}) {
  const T = round.towerValues.length;
  const S = round.soldiers;
  const draftKey = `blotto:draft:${round.id}`;
  const [alloc, setAlloc] = useState<number[]>(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (Array.isArray(d) && d.length === T && d.reduce((s: number, v: number) => s + v, 0) <= S) return d;
    } catch {
      /* ignore */
    }
    return new Array(T).fill(0);
  });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(alloc));
    } catch {
      /* ignore */
    }
  }, [alloc, draftKey]);

  const used = alloc.reduce((s, v) => s + v, 0);
  const remaining = S - used;
  const minV = Math.min(...round.towerValues);
  const maxV = Math.max(...round.towerValues);
  const scales = useMemo(() => round.towerValues.map((v) => (maxV === minV ? 0.6 : (v - minV) / (maxV - minV))), [round.towerValues, minV, maxV]);

  const setTower = (i: number, v: number) =>
    setAlloc((prev) => {
      const rem = S - prev.reduce((s, x) => s + x, 0);
      const next = [...prev];
      next[i] = Math.max(0, Math.min(prev[i] + rem, Math.round(v)));
      return next;
    });
  const adjust = (i: number, d: number) =>
    setAlloc((prev) => {
      const rem = S - prev.reduce((s, x) => s + x, 0);
      const next = [...prev];
      next[i] = Math.max(0, Math.min(prev[i] + rem, prev[i] + d));
      return next;
    });

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(alloc);
      setConfirm(false);
      sessionStorage.removeItem(draftKey);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Save a secret draft on the server shortly after each change, so the army
  // still counts if time runs out (even if this phone has gone to sleep).
  useEffect(() => {
    if (!onDraft) return;
    const t = setTimeout(() => void onDraft(alloc), 1200);
    return () => clearTimeout(t);
  }, [alloc]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-submit whatever is placed when the timer reaches zero.
  const msLeft = useRemaining(round, offsetMs);
  const autoSent = useRef(false);
  const [autoNote, setAutoNote] = useState(false);
  useEffect(() => {
    if (autoSent.current || msLeft > 400 || used === 0) return;
    autoSent.current = true;
    setAutoNote(true);
    setConfirm(false);
    void onSubmit(alloc).catch(() => onDraft?.(alloc));
  }, [msLeft]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = used > 0 ? 'ready' : 'empty';
  return (
    <div className="@container flex flex-col gap-4">
      <div className="panel sticky top-2 z-20 flex flex-wrap items-center gap-4 p-3 @xl:p-4" style={{ background: 'rgba(11,17,32,0.97)' }}>
        <Countdown round={round} offsetMs={offsetMs} size={78} />
        <div className="min-w-[140px] flex-1">
          <div className="text-[11px] font-semibold tracking-[0.2em] text-stone-400 uppercase">Soldiers left to deploy</div>
          <div className="flex items-baseline gap-2">
            <motion.span
              key={remaining}
              initial={{ scale: 1.25, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 1 }}
              className={`font-display text-5xl font-black tabular-nums ${remaining === 0 ? 'text-emerald-300' : 'gold-text'}`}
            >
              {remaining}
            </motion.span>
            <span className="text-stone-400">/ {S}</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-gold-600 to-gold-300" animate={{ width: `${(used / S) * 100}%` }} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setAlloc(new Array(T).fill(0))}>
            Reset
          </Button>
          <Button size="sm" onClick={() => setAlloc(equalAllocation(S, T, round.towerValues))}>
            Equal
          </Button>
          <Button size="sm" onClick={() => setAlloc(randomAllocation(S, T))}>
            Random
          </Button>
        </div>
      </div>

      <RuleCard rule={round.rule} roundNo={round.number} />

      <div className="flex flex-col gap-3 @3xl:grid" style={{ gridTemplateColumns: `repeat(${Math.min(T, 5)}, minmax(0, 1fr))` }}>
        {round.towerValues.map((v, i) => (
          <TowerCard
            key={i}
            index={i}
            value={v}
            scale={scales[i]}
            count={alloc[i]}
            remaining={remaining}
            soldiers={S}
            onSet={(n) => setTower(i, n)}
            onAdjust={(d) => adjust(i, d)}
          />
        ))}
      </div>

      <div className="sticky bottom-2 z-20">
        <Button variant="gold" size="xl" className="w-full" disabled={status !== 'ready' || autoNote} onClick={() => setConfirm(true)}>
          {autoNote
            ? 'Time’s up — deploying your army…'
            : status !== 'ready'
              ? 'Place soldiers on the towers'
              : remaining === 0
                ? '⚔ Deploy army'
                : `⚔ Deploy army (${remaining} soldier${remaining === 1 ? '' : 's'} unused)`}
        </Button>
        <p className="mt-1.5 text-center text-[11px] text-stone-400">If time runs out, whatever you have placed is deployed automatically.</p>
      </div>

      <Modal open={confirm} onClose={() => !busy && setConfirm(false)} title="Lock in your army?">
        <p className="mb-4 text-sm text-stone-300">Once deployed, your strategy is final for this round and stays secret until the host reveals the battle.</p>
        {remaining > 0 && (
          <p className="mb-4 rounded-lg bg-gold-400/10 px-3 py-2 text-sm text-gold-200">
            You still have {remaining} soldier{remaining === 1 ? '' : 's'} unplaced. They won’t fight.
          </p>
        )}
        <div className="mb-4 rounded-xl bg-ink-950/60 p-3">
          <ArmyBars allocation={alloc} values={round.towerValues} soldiers={S} height={70} />
        </div>
        {error && <p className="mb-3 rounded-lg bg-redarmy-700/30 px-3 py-2 text-sm text-redarmy-300">{error}</p>}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setConfirm(false)} disabled={busy}>
            Keep editing
          </Button>
          <Button variant="gold" className="flex-1" onClick={submit} disabled={busy}>
            {busy ? 'Deploying…' : 'Lock it in'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
