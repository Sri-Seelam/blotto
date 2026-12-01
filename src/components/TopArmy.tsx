import { motion } from 'framer-motion';
import { RULE_INFO, type Rule } from '../lib/rules';
import { TowerArt } from './Tower';

/** The round winner's army, tower by tower, for the projected results screen. */
export function TopArmy({
  roundNo,
  rule,
  names,
  allocation,
  values,
  soldiers,
  avg,
  battles,
  wins,
}: {
  roundNo: number;
  rule: Rule;
  names: string[];
  allocation: number[];
  values: number[];
  soldiers: number;
  avg: number;
  battles: number;
  wins: number;
}) {
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const maxA = Math.max(1, ...allocation);
  return (
    <div className="@container relative overflow-hidden rounded-2xl border border-gold-400/25 bg-gradient-to-b from-ink-900 via-ink-850 to-[#151109] p-4 @2xl:p-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(233,191,85,0.16),transparent)]" />
      <div className="relative text-center">
        <div className="font-display text-xs font-bold tracking-[0.3em] text-gold-400 uppercase">
          Round {roundNo} · {RULE_INFO[rule].name} · top scorer’s army
        </div>
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 160, damping: 14 }}
          className="gold-text mt-2 font-display text-3xl font-black @2xl:text-5xl"
        >
          {names.join(' & ')}
        </motion.div>
        <div className="mt-1 text-sm text-stone-300">
          <b className="text-gold-200">{avg.toFixed(2)}</b> points per battle · won {wins} of {battles} battles
          {names.length > 1 ? ' (tied for first; showing the first army)' : ''}
        </div>
      </div>

      <div className="relative mt-5 flex items-end justify-center gap-1 @2xl:gap-3">
        {values.map((v, i) => {
          const a = allocation[i];
          return (
            <motion.div
              key={i}
              className="flex min-w-0 flex-1 flex-col items-center"
              style={{ maxWidth: 140 }}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.25 + i * 0.09 }}
            >
              {/* bar showing the soldiers placed */}
              <div className="mb-1 flex w-full justify-center" style={{ height: 90 }}>
                <motion.div
                  className="w-1/2 self-end rounded-t-md bg-gradient-to-t from-gold-600 to-gold-300"
                  initial={{ height: 0 }}
                  animate={{ height: `${(a / maxA) * 100}%` }}
                  transition={{ delay: 0.5 + i * 0.09, type: 'spring', stiffness: 90, damping: 16 }}
                  style={{ minHeight: a > 0 ? 3 : 0 }}
                />
              </div>
              <TowerArt value={v} scale={maxV === minV ? 0.6 : (v - minV) / (maxV - minV)} fill={a / soldiers} owner={a > 0 ? 'gold' : 'none'} className="w-full" />
              <div className={`mt-1 font-display text-lg font-black tabular-nums @2xl:text-2xl ${a > 0 ? 'text-gold-200' : 'text-stone-500'}`}>{a}</div>
              <div className="text-[10px] font-semibold text-stone-400 @2xl:text-xs">{Math.round((100 * a) / soldiers)}%</div>
            </motion.div>
          );
        })}
      </div>
      <div className="relative mt-3 text-center text-xs text-stone-400">
        Soldiers placed on each tower (out of {soldiers}). Army: [{allocation.join(', ')}]
      </div>
    </div>
  );
}
