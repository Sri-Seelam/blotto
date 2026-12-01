import { RULE_INFO, type Rule } from '../lib/rules';

/** The round's rule, in words students can read before they deploy. */
export function RuleCard({ rule, roundNo, compact = false, showWatch = false }: { rule: Rule; roundNo?: number; compact?: boolean; showWatch?: boolean }) {
  const info = RULE_INFO[rule];
  return (
    <div className="rounded-xl border border-gold-400/25 bg-ink-950/60 px-4 py-3 text-left">
      <div className="flex flex-wrap items-baseline gap-x-2">
        {roundNo !== undefined && <span className="text-[11px] font-semibold tracking-[0.2em] text-stone-400 uppercase">Round {roundNo}</span>}
        <span className="font-display text-lg font-bold text-gold-300">{info.name}</span>
        {compact && <span className="text-sm text-stone-300">{info.tagline}</span>}
      </div>
      {!compact && <p className="mt-1 text-sm leading-relaxed text-stone-200">{info.text}</p>}
      {showWatch && <p className="mt-2 text-xs text-gold-200/80">Watch for: {info.watch}</p>}
    </div>
  );
}
