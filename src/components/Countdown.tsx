import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { Round } from '../lib/types';
import { remainingMs } from '../game/derived';

export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function useRemaining(round: Round | null, offsetMs: number) {
  const now = useNow(200);
  return remainingMs(round, offsetMs, now);
}

/** Circular countdown that turns red and pulses in the final 10 seconds. */
export function Countdown({ round, offsetMs, size = 120 }: { round: Round | null; offsetMs: number; size?: number }) {
  const ms = useRemaining(round, offsetMs);
  const total = (round?.durationSec ?? 1) * 1000;
  const frac = Math.max(0, Math.min(1, ms / total));
  const secs = Math.ceil(ms / 1000);
  const urgent = secs <= 10 && round?.status === 'active';
  const r = 44;
  const c = 2 * Math.PI * r;
  const label = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : String(secs);
  return (
    <motion.div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      animate={urgent && secs > 0 ? { scale: [1, 1.06, 1] } : { scale: 1 }}
      transition={urgent ? { duration: 1, repeat: Infinity } : undefined}
      role="timer"
      aria-label={`${secs} seconds left`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="#0B1120" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={urgent ? '#E0524F' : '#E9BF55'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 0.25s linear, stroke 0.3s' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-display font-black tabular-nums ${urgent ? 'text-redarmy-400' : 'text-gold-300'}`} style={{ fontSize: size * 0.3 }}>
          {label}
        </span>
        {size >= 100 && <span className="text-[10px] tracking-[0.2em] text-stone-400 uppercase">{secs === 1 ? 'second' : 'seconds'}</span>}
      </div>
    </motion.div>
  );
}
