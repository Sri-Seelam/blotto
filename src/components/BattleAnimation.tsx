import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useState } from 'react';
import { multiplyWon, playMatch } from '../lib/scoring';
import type { Rule } from '../lib/rules';
import { TowerArt, type Owner } from './Tower';
import { Button } from './ui';

export interface ArmySide {
  name: string;
  allocation: number[];
}

const RED = '#E0524F';
const BLUE = '#4C8DF6';

function Squad({ count, unit, color, from, delay, thin }: { count: number; unit: number; color: string; from: number; delay: number; thin: boolean }) {
  const icons = Math.min(20, Math.ceil(count / unit));
  return (
    <motion.div
      className={`flex ${thin ? 'w-[8px]' : 'w-[16px]'} flex-col-reverse items-center gap-[1.6px]`}
      style={{ height: 96 }}
      initial={{ x: from, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ delay, type: 'spring', stiffness: 70, damping: 14 }}
    >
      {Array.from({ length: icons }, (_, i) => (
        <span key={i} className={`block h-[3px] ${thin ? 'w-[7px]' : 'w-[14px]'} rounded-sm`} style={{ background: color, boxShadow: `0 0 4px ${color}66` }} />
      ))}
    </motion.div>
  );
}

/**
 * Animated battle between two armies: they march in, each tower is decided
 * in turn (flag changes colour), and the score counts up.
 */
export function BattleAnimation({
  red,
  blue,
  values,
  soldiers,
  title,
  compact = false,
  rule = 'standard',
}: {
  red: ArmySide;
  blue: ArmySide;
  values: number[];
  soldiers: number;
  title?: string;
  compact?: boolean;
  rule?: Rule;
}) {
  const T = values.length;
  const thin = T > 6;
  const match = useMemo(() => playMatch(red.allocation, blue.allocation, values, rule), [red.allocation, blue.allocation, values, rule]);
  const [phase, setPhase] = useState(0); // 0 march, 1..T towers decided, T+1 verdict
  const [run, setRun] = useState(0);
  useEffect(() => {
    setPhase(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    const start = 1100;
    for (let k = 1; k <= T + 1; k++) timers.push(setTimeout(() => setPhase(k), start + (k - 1) * (compact ? 450 : 650)));
    return () => timers.forEach(clearTimeout);
  }, [run, T, compact, red.allocation, blue.allocation, rule]);

  // castle points as towers fall; bonuses and penalties at the verdict
  let rs = 0;
  let bs = 0;
  match.towers.forEach((t, i) => {
    if (i >= phase) return;
    if (t === 'A') rs += values[i];
    else if (t === 'B') bs += values[i];
  });
  if (rule === 'multiply') {
    const done = Math.min(phase, T);
    rs = multiplyWon(match.towers, values, 'A', done);
    bs = multiplyWon(match.towers, values, 'B', done);
  }
  if (phase > T) {
    rs = match.a2 / 2;
    bs = match.b2 / 2;
  }
  const unit = Math.max(1, soldiers / 20);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const verdict = phase > T;
  const ownerOf = (i: number): Owner => {
    if (i >= phase) return 'none';
    const t = match.towers[i];
    return t === 'A' ? 'red' : t === 'B' ? 'blue' : 'tie';
  };

  return (
    <div className="@container relative overflow-hidden rounded-2xl border border-gold-400/15 bg-gradient-to-b from-ink-900 via-ink-850 to-[#151109] p-3 @2xl:p-5">
      {/* sky glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(233,191,85,0.12),transparent)]" />
      {title && <div className="relative mb-2 text-center font-display text-xs font-bold tracking-[0.3em] text-gold-400 uppercase">{title}</div>}
      <div className="relative mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="min-w-0 truncate text-right">
          <div className="truncate font-display text-base font-bold text-redarmy-400 @2xl:text-xl">{red.name}</div>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-black/40 px-3 py-1 font-display text-2xl font-black tabular-nums @2xl:text-4xl">
          <span className="text-redarmy-400">{rs}</span>
          <span className="text-stone-500">–</span>
          <span className="text-bluearmy-400">{bs}</span>
        </div>
        <div className="min-w-0 truncate">
          <div className="truncate font-display text-base font-bold text-bluearmy-400 @2xl:text-xl">{blue.name}</div>
        </div>
      </div>

      <div key={run} className="relative flex items-end justify-center gap-1 @2xl:gap-3">
        {values.map((v, i) => {
          const scale = maxV === minV ? 0.6 : (v - minV) / (maxV - minV);
          const decided = i < phase;
          const owner = ownerOf(i);
          return (
            <div key={i} className="flex min-w-0 flex-1 flex-col items-center" style={{ maxWidth: compact ? 110 : 150 }}>
              <div className="flex items-end gap-1">
                <Squad count={red.allocation[i]} unit={unit} color={RED} from={-160} delay={0.1 + i * 0.08} thin={thin} />
                <Squad count={blue.allocation[i]} unit={unit} color={BLUE} from={160} delay={0.15 + i * 0.08} thin={thin} />
              </div>
              <div className="relative w-full">
                <AnimatePresence>
                  {decided && (
                    <motion.div
                      key="flash"
                      className="pointer-events-none absolute inset-0 rounded-full"
                      style={{ background: `radial-gradient(circle, ${owner === 'red' ? RED : owner === 'blue' ? BLUE : '#B7BECC'}66, transparent 65%)` }}
                      initial={{ scale: 0.3, opacity: 1 }}
                      animate={{ scale: 1.6, opacity: 0 }}
                      transition={{ duration: 0.7 }}
                    />
                  )}
                </AnimatePresence>
                <TowerArt value={v} scale={scale} owner={owner} fill={0} className="relative w-full" />
              </div>
              <div
                className={`mt-1 flex w-full items-center justify-center gap-x-1 font-bold tabular-nums ${
                  thin ? 'flex-col gap-y-0.5 text-[10px] @2xl:flex-row @2xl:text-xs' : 'text-xs @2xl:text-sm'
                }`}
              >
                <span className={`rounded px-1 ${decided && owner === 'red' ? 'bg-redarmy-500 text-white' : 'text-redarmy-400'}`}>
                  {decided ? match.effA[i] : red.allocation[i]}
                </span>
                <span className={`text-stone-500 ${thin ? 'hidden @2xl:inline' : ''}`}>v</span>
                <span className={`rounded px-1 ${decided && owner === 'blue' ? 'bg-bluearmy-500 text-white' : 'text-bluearmy-400'}`}>
                  {decided ? match.effB[i] : blue.allocation[i]}
                </span>
              </div>
              <div className="h-4 text-center text-[10px] font-semibold tracking-wider text-stone-400 uppercase">
                {decided ? (owner === 'tie' ? (thin ? 'tie' : 'tie · 0') : rule === 'multiply' ? `×${v}` : `+${v}`) : ''}
              </div>
              {rule === 'snowball' && (
                <div className="h-4 text-center text-[10px] font-semibold text-gold-300">
                  {decided && i + 1 < T && (match.carryA[i + 1] || match.carryB[i + 1]) ? `→${match.carryA[i + 1] || match.carryB[i + 1]}` : ''}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {verdict && (match.extrasA.length > 0 || match.extrasB.length > 0) && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="relative mt-2 flex flex-wrap justify-center gap-2 text-xs font-semibold">
          {match.extrasA.map((e) => (
            <span key={`a${e.label}`} className="rounded-full border border-redarmy-500/40 bg-redarmy-500/15 px-2.5 py-1 text-redarmy-300">
              {red.name}: {e.label} {e.points > 0 ? `+${e.points}` : e.points}
            </span>
          ))}
          {match.extrasB.map((e) => (
            <span key={`b${e.label}`} className="rounded-full border border-bluearmy-500/40 bg-bluearmy-500/15 px-2.5 py-1 text-bluearmy-300">
              {blue.name}: {e.label} {e.points > 0 ? `+${e.points}` : e.points}
            </span>
          ))}
        </motion.div>
      )}
      <div className="relative mt-3 flex min-h-[44px] items-center justify-center gap-3">
        <AnimatePresence>
          {verdict && (
            <motion.div
              initial={{ y: 12, opacity: 0, scale: 0.9 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              className={`rounded-full px-5 py-2 font-display text-sm font-black tracking-widest uppercase @2xl:text-base ${
                match.result === 'A' ? 'bg-redarmy-500 text-white' : match.result === 'B' ? 'bg-bluearmy-500 text-white' : 'bg-stone-300 text-ink-900'
              }`}
            >
              {match.result === 'A' ? `${red.name} ${red.name === 'You' ? 'win' : 'wins'}` : match.result === 'B' ? `${blue.name} ${blue.name === 'You' ? 'win' : 'wins'}` : 'Draw'}
            </motion.div>
          )}
        </AnimatePresence>
        {verdict && (
          <Button size="sm" variant="quiet" onClick={() => setRun((r) => r + 1)}>
            ↻ Replay
          </Button>
        )}
      </div>
    </div>
  );
}
