import { useEffect, useMemo, useState } from 'react';
import type { SimulationOutput } from '../../lib/simulation';
import type { Player, Round, RoundReveal } from '../../lib/types';
import { buildRoundData, Empty, Segmented } from './common';
import { RULE_INFO } from '../../lib/rules';
import { GameTheoryTab } from './GameTheoryTab';
import { MatchupMatrix, StrategyHeatmap } from './HeatmapTab';
import { OverviewTab } from './OverviewTab';
import { SimulationTab } from './SimulationTab';
import { StrategiesTab, TrendsPanel } from './StrategiesTab';
import { WhyTab } from './WhyTab';

type Tab = 'overview' | 'heatmap' | 'matrix' | 'styles' | 'trends' | 'sim' | 'nash' | 'why';

const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'heatmap', label: 'Heatmap' },
  { value: 'matrix', label: 'Matchups' },
  { value: 'styles', label: 'Strategy styles' },
  { value: 'trends', label: 'Across rounds' },
  { value: 'sim', label: 'Simulation' },
  { value: 'nash', label: 'Game theory' },
  { value: 'why', label: 'Why no perfect army?' },
];

export function AnalyticsDashboard({
  rounds,
  reveals,
  players,
  highlightId,
  initialTab = 'overview',
}: {
  rounds: Round[];
  reveals: Record<string, RoundReveal>;
  players: Player[];
  highlightId?: string | null;
  initialTab?: Tab;
}) {
  const available = useMemo(() => rounds.filter((r) => reveals[r.id] && r.status !== 'active').sort((a, b) => a.number - b.number), [rounds, reveals]);
  const [roundId, setRoundId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [sims, setSims] = useState<Record<string, SimulationOutput>>({});
  const latest = available[available.length - 1];
  useEffect(() => {
    if (!roundId || !available.some((r) => r.id === roundId)) setRoundId(latest?.id ?? null);
  }, [latest?.id, available, roundId]);

  const round = available.find((r) => r.id === roundId) ?? latest;
  const data = useMemo(() => (round ? buildRoundData(round, reveals[round.id], players) : null), [round, reveals, players]);
  const allData = useMemo(() => available.map((r) => buildRoundData(r, reveals[r.id], players)), [available, reveals, players]);

  if (!round || !data) return <Empty>Analytics appear after the first round is scored.</Empty>;
  if (data.entries.length === 0) return <Empty>No armies were submitted in round {round.number}.</Empty>;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-2xl border border-gold-400/15 bg-ink-900/70 p-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              onClick={() => setTab(t.value)}
              className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${tab === t.value ? 'btn-gold' : 'text-stone-300 hover:bg-white/5 hover:text-gold-200'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {available.length > 1 && tab !== 'trends' && (
          <Segmented options={available.map((r) => ({ value: r.id, label: `Round ${r.number}` }))} value={round.id} onChange={setRoundId} />
        )}
      </div>
      <div className="text-xs text-stone-400">
        Round {round.number} ({RULE_INFO[round.rule].name}): {round.soldiers} soldiers, towers worth [{round.towerValues.join(', ')}], {data.entries.length} armies.
      </div>
      {tab === 'overview' && <OverviewTab data={data} highlightId={highlightId} />}
      {tab === 'heatmap' && <StrategyHeatmap data={data} highlightId={highlightId} />}
      {tab === 'matrix' && <MatchupMatrix data={data} highlightId={highlightId} />}
      {tab === 'styles' && <StrategiesTab data={data} />}
      {tab === 'trends' && <TrendsPanel rounds={allData} />}
      {tab === 'sim' && <SimulationTab key={round.id} data={data} onResult={(s) => setSims((m) => ({ ...m, [round.id]: s }))} />}
      {tab === 'nash' && <GameTheoryTab key={round.id} data={data} sim={sims[round.id] ?? null} />}
      {tab === 'why' && <WhyTab key={round.id} data={data} />}
    </div>
  );
}
