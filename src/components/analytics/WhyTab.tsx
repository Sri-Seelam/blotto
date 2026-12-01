import { useMemo, useState } from 'react';
import { bestResponse } from '../../lib/counter';
import { findCycle } from '../../lib/analytics';
import { countStrategies, playMatch } from '../../lib/scoring';
import { equalAllocation, proportionalAllocation } from '../../lib/strategies';
import { half } from '../../lib/format';
import { BattleAnimation } from '../BattleAnimation';
import { ArmyBars } from '../Tower';
import { Panel } from '../ui';
import { Insight, type RoundData } from './common';
import { RULE_INFO } from '../../lib/rules';

const isClassic = (s: number, v: number[], rule: string) => rule === 'standard' && s === 100 && v.length === 5 && v.every((x, i) => x === i + 1);

export function WhyTab({ data }: { data: RoundData }) {
  const { soldiers, values, entries, rule } = data;
  const T = values.length;
  const V = values.reduce((s, v) => s + v, 0);
  const sources = useMemo(
    () => [
      ...entries.map((e) => ({ key: e.player.id, label: `#${e.rank} ${e.player.nickname}`, allocation: e.allocation })),
      { key: 'eq', label: 'Equal split', allocation: equalAllocation(soldiers, T, values) },
      { key: 'prop', label: 'Proportional', allocation: proportionalAllocation(soldiers, values) },
    ],
    [entries, soldiers, T, values],
  );
  const [sourceKey, setSourceKey] = useState(sources[0]?.key ?? 'eq');
  const start = sources.find((s) => s.key === sourceKey)?.allocation ?? sources[0].allocation;

  // counter, counter of the counter, …
  const chain = useMemo(() => {
    const out: { allocation: number[]; vsPrev?: ReturnType<typeof playMatch>; beats?: boolean }[] = [{ allocation: start }];
    for (let k = 0; k < 4; k++) {
      const prev = out[out.length - 1].allocation;
      const br = bestResponse(prev, values, soldiers, rule);
      out.push({ allocation: br.allocation, vsPrev: playMatch(br.allocation, prev, values, rule), beats: br.beats });
      if (!br.beats) break;
    }
    return out;
  }, [start, values, soldiers, rule]);

  const cycle = useMemo(() => findCycle(entries.map((e) => ({ ...e })), values, rule), [entries, values, rule]);
  const paradox = useMemo(() => {
    // X beats Y head-to-head, but Y finished well above X
    let best: { x: (typeof entries)[number]; y: (typeof entries)[number]; gap: number } | null = null;
    for (const x of entries)
      for (const y of entries) {
        if (x === y || y.rank >= x.rank) continue;
        if (playMatch(x.allocation, y.allocation, values, rule).result !== 'A') continue;
        const gap = x.rank - y.rank;
        if (!best || gap > best.gap) best = { x, y, gap };
      }
    return best;
  }, [entries, values, rule]);

  const counter = chain[1];
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Why no army is best against everyone">
        <div className="grid gap-4 text-sm leading-relaxed text-stone-200 md:grid-cols-3">
          <div>
            <h4 className="mb-1 font-display font-bold text-gold-300">1. Every army has a weakness</h4>
            {rule === 'standard' ? (
              <>
                To beat an army you only need more of the {V} points than it gets. Pick towers worth more than {V / 2}, put one soldier more than the enemy on
                each, and abandon the rest. Finding the cheapest such set is a knapsack problem.
              </>
            ) : (
              <>
                This round’s rule ({RULE_INFO[rule].name}) adds marching soldiers, bonuses or penalties, so there is no simple formula. The computer searches for a
                counter-army instead, and it almost always finds one.
              </>
            )}
            {isClassic(soldiers, values, rule) && (
              <>
                {' '}
                In the classic game we checked all <b className="text-gold-300">{countStrategies(100, 5).toLocaleString()}</b> possible armies: <b>every one</b> can
                be beaten.
              </>
            )}
          </div>
          <div>
            <h4 className="mb-1 font-display font-bold text-gold-300">2. Winning isn’t transitive</h4>
            A can beat B and B can beat C while C beats A, like rock–paper–scissors. So “stronger than” is not a ranking, and how well an army does depends on
            who it meets: an army built to beat balanced players loses to snipers, and vice versa.
          </div>
          <div>
            <h4 className="mb-1 font-display font-bold text-gold-300">3. The answer is a mixture</h4>
            Since every fixed (pure) army can be beaten, the game has no pure-strategy equilibrium. Game theory’s answer is a <i>mixed</i> strategy: choose your
            army at random, with carefully chosen probabilities, so no opponent can exploit you. That is why no fixed allocation is universally optimal.
          </div>
        </div>
      </Panel>

      <Panel
        title="Counter-strategy builder"
        right={
          <select value={sourceKey} onChange={(e) => setSourceKey(e.target.value)} className="max-w-[180px] rounded-lg border border-gold-400/25 bg-ink-950 px-2 py-1 text-sm text-gold-200">
            {sources.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        }
      >
        {counter && counter.beats ? (
          <BattleAnimation
            red={{ name: 'Counter-army', allocation: counter.allocation }}
            blue={{ name: sources.find((s) => s.key === sourceKey)?.label.replace(/^#\d+ /, '') ?? 'Target', allocation: start }}
            values={values}
            soldiers={soldiers}
            rule={rule}
            compact
          />
        ) : (
          <Insight>No army can strictly beat this one under the current rules — the best possible result against it is a draw.</Insight>
        )}
        <div className="mt-4 flex flex-col gap-2">
          <div className="text-xs font-semibold tracking-[0.16em] text-stone-400 uppercase">Counter the counter…</div>
          <div className="flex flex-wrap items-stretch gap-2">
            {chain.map((c, k) => (
              <div key={k} className="flex items-center gap-2">
                {k > 0 && <span className="text-xl text-gold-400">→</span>}
                <div className="w-40 rounded-xl border border-white/5 bg-ink-950/60 p-2">
                  <div className="text-[11px] font-semibold text-stone-400">{k === 0 ? 'Start' : `Counter ${k}`}</div>
                  <ArmyBars allocation={c.allocation} values={values} soldiers={soldiers} height={26} color={k % 2 ? '#E0524F' : '#4C8DF6'} />
                  {c.vsPrev && (
                    <div className="text-center text-xs text-stone-300">
                      beats previous {half(c.vsPrev.a2)}–{half(c.vsPrev.b2)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-400">
            Each army is the {rule === 'standard' ? 'best possible' : 'best found'} reply to the one before it. The chain never settles on a single “best” army.
          </p>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="A rock–paper–scissors cycle in your class">
          {cycle ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((k) => {
                const a = cycle[k];
                const b = cycle[(k + 1) % 3];
                const m = playMatch(a.allocation, b.allocation, values, rule);
                return (
                  <div key={k} className="flex items-center gap-3 rounded-xl bg-ink-950/50 p-2 text-sm">
                    <span className="w-28 truncate font-semibold text-gold-200">{a.player.nickname}</span>
                    <span className="text-stone-400">beats</span>
                    <span className="w-28 truncate font-semibold text-stone-200">{b.player.nickname}</span>
                    <span className="ml-auto font-display font-bold text-gold-300">
                      {half(m.a2)}–{half(m.b2)}
                    </span>
                  </div>
                );
              })}
              <p className="text-xs text-stone-400">
                [{cycle[0].allocation.join(', ')}] → [{cycle[1].allocation.join(', ')}] → [{cycle[2].allocation.join(', ')}] → back to the start.
              </p>
            </div>
          ) : (
            <p className="text-sm text-stone-400">No three-way cycle among this round’s armies (more players make one very likely).</p>
          )}
        </Panel>
        <Panel title="Good against one, bad against another">
          {paradox ? (
            <p className="text-sm leading-relaxed text-stone-200">
              <b className="text-gold-300">{paradox.x.player.nickname}</b> beat <b className="text-gold-300">{paradox.y.player.nickname}</b> head-to-head{' '}
              {(() => {
                const m = playMatch(paradox.x.allocation, paradox.y.allocation, values, rule);
                return `${half(m.a2)}–${half(m.b2)}`;
              })()}
              , yet finished <b>#{paradox.x.rank}</b> while {paradox.y.player.nickname} finished <b>#{paradox.y.rank}</b>. What matters is how an army does
              against the whole field, and that depends on what everyone else plays.
            </p>
          ) : (
            <p className="text-sm text-stone-400">In this round every head-to-head result agreed with the final ranking — rare!</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
