import { CartesianGrid } from 'recharts';
import { roundStandings } from '../../game/derived';
import type { Rule } from '../../lib/rules';
import type { Matchup, Player, Round, RoundResult, RoundReveal } from '../../lib/types';

export const AXIS = { stroke: '#3D4B6C', tick: { fill: '#8E97AA', fontSize: 12 } } as const;
export const TOOLTIP = {
  contentStyle: { background: '#0B1120', border: '1px solid rgba(233,191,85,0.35)', borderRadius: 12, color: '#D6DAE3', fontSize: 13 },
  labelStyle: { color: '#F5D27A', fontWeight: 600 },
  itemStyle: { color: '#D6DAE3' },
  cursor: { fill: 'rgba(255,255,255,0.04)' },
} as const;
export const Grid = () => <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />;

export const SERIES = ['#E9BF55', '#4C8DF6', '#E0524F', '#34D399', '#A78BFA', '#FB923C', '#2DD4BF', '#F472B6', '#A3E635', '#38BDF8'];

export interface RoundEntry {
  player: Player;
  allocation: number[];
  result: RoundResult;
  rank: number;
}

export interface RoundData {
  round: Round;
  values: number[];
  soldiers: number;
  rule: Rule;
  entries: RoundEntry[]; // submitters, best first
  results: RoundResult[];
  matchups: Matchup[];
  reveal: RoundReveal;
}

export function buildRoundData(round: Round, reveal: RoundReveal, players: Player[]): RoundData {
  const entries = roundStandings(reveal, players)
    .filter((s) => s.player && s.allocation)
    .map((s) => ({ player: s.player!, allocation: s.allocation!, result: s.result, rank: s.rank }));
  return {
    round,
    values: round.towerValues,
    soldiers: round.soldiers,
    rule: round.rule,
    entries,
    results: reveal.results,
    matchups: reveal.matchups,
    reveal,
  };
}

export function Insight({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-gold-400/20 bg-gold-400/[0.06] px-4 py-3 text-sm leading-relaxed text-stone-200">
      <span className="mr-2 font-display font-bold text-gold-300">Insight</span>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center text-sm text-stone-400">{children}</div>;
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/10 bg-ink-950/60 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            o.value === value ? 'bg-gold-400 text-ink-950' : 'text-stone-300 hover:bg-white/5'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
