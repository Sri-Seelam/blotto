import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { Standing } from '../game/derived';

function CountUp({ value }: { value: number }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, (v) => v.toFixed(2));
  useEffect(() => {
    const c = animate(mv, value, { duration: 1.1, ease: 'easeOut' });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span>{text}</motion.span>;
}

const medal = (rank: number) => (rank === 1 ? '#F5D27A' : rank === 2 ? '#C9D1DE' : rank === 3 ? '#D79A5B' : undefined);

/**
 * Cumulative leaderboard. When `before` is given it first shows the old
 * order, then animates rows sliding into the new one.
 */
export function Leaderboard({
  after,
  before,
  limit = 10,
  highlightId,
  big = false,
}: {
  after: Standing[];
  before?: Standing[];
  limit?: number;
  highlightId?: string | null;
  big?: boolean;
}) {
  const [showAfter, setShowAfter] = useState(!before);
  useEffect(() => {
    if (!before) return setShowAfter(true);
    setShowAfter(false);
    const t = setTimeout(() => setShowAfter(true), 1400);
    return () => clearTimeout(t);
  }, [before, after]);
  const rows = (showAfter ? after : before ?? after).slice(0, limit);
  // keep the highlighted player visible even outside the top N
  const me = highlightId ? (showAfter ? after : before ?? after).find((s) => s.player.id === highlightId) : undefined;
  const list = me && !rows.some((r) => r.player.id === me.player.id) ? [...rows, me] : rows;
  const prevRank = new Map((before ?? []).map((s) => [s.player.id, s.rank]));

  if (!after.length) return <p className="py-6 text-center text-sm text-stone-400">No standings yet.</p>;
  return (
    <ol className="@container flex flex-col gap-1.5">
      {list.map((s) => {
        const pr = prevRank.get(s.player.id);
        const move = showAfter && pr ? pr - s.rank : 0;
        const isMe = s.player.id === highlightId;
        return (
          <motion.li
            layout
            key={s.player.id}
            transition={{ type: 'spring', stiffness: 260, damping: 30 }}
            className={`flex items-center gap-3 rounded-xl border px-3 ${big ? 'py-2.5' : 'py-2'} ${
              isMe ? 'border-gold-400/60 bg-gold-400/10' : 'border-white/5 bg-ink-900/70'
            }`}
          >
            <span
              className={`flex shrink-0 items-center justify-center rounded-full font-display font-black ${big ? 'h-10 w-10 text-lg' : 'h-8 w-8 text-sm'}`}
              style={{ background: medal(s.rank) ?? 'rgba(255,255,255,0.06)', color: medal(s.rank) ? '#1A1206' : '#B7BECC' }}
            >
              {s.rank}
            </span>
            <span className={`min-w-0 flex-1 truncate font-semibold ${big ? 'text-xl' : 'text-sm'} ${isMe ? 'text-gold-200' : 'text-stone-200'}`}>
              {s.player.nickname}
            </span>
            {move !== 0 && (
              <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={`text-xs font-bold ${move > 0 ? 'text-emerald-300' : 'text-redarmy-400'}`}>
                {move > 0 ? `▲${move}` : `▼${-move}`}
              </motion.span>
            )}
            <span className={`hidden text-xs text-stone-400 tabular-nums @md:inline`}>
              {s.battles} battles
            </span>
            <span className={`w-16 text-right font-display font-black tabular-nums text-gold-300 ${big ? 'text-2xl' : 'text-lg'}`} title="Average tower points per battle">
              {s.battles > 0 ? <CountUp value={s.avg} /> : '—'}
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}
