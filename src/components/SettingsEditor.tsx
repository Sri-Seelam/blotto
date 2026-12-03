import { ROUND_PLAN, RULE_INFO, RULES } from '../lib/rules';
import { countStrategies } from '../lib/scoring';
import type { GameSettings } from '../lib/types';
import { Button } from './ui';

const DURATIONS = [30, 60, 90, 120, 180];

function NumberField({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          if (!Number.isNaN(n)) onChange(n);
        }}
        className="w-full rounded-lg border border-gold-400/25 bg-ink-950/70 px-3 py-2 font-display text-lg font-bold text-gold-200 outline-none focus:border-gold-400 disabled:opacity-50"
      />
    </label>
  );
}

export function settingsProblem(s: GameSettings): string | null {
  if (!Number.isInteger(s.soldiers) || s.soldiers < 10 || s.soldiers > 1000) return 'Soldiers must be between 10 and 1000.';
  if (s.towerValues.length < 2 || s.towerValues.length > 10) return 'Use between 2 and 10 towers.';
  if (s.towerValues.some((v) => !Number.isInteger(v) || v < 1 || v > 100)) return 'Tower values must be whole numbers from 1 to 100.';
  if (!Number.isInteger(s.durationSec) || s.durationSec < 15 || s.durationSec > 900) return 'Round length must be 15–900 seconds.';
  if (s.rule === 'bundles' && s.towerValues.length < 8) return 'Bonus Bundles needs at least 8 towers (the bundles use towers 1–8).';
  if (s.rule === 'multiply' && s.towerValues.reduce((p, v) => p * v, 1) > 10_000_000)
    return 'Multiplicative Mayhem: the tower values multiplied together must be at most 10,000,000 (1 × 2 × … × 10 is 3,628,800).';
  return null;
}

export function SettingsEditor({ value, onChange, disabled }: { value: GameSettings; onChange: (s: GameSettings) => void; disabled?: boolean }) {
  const T = value.towerValues.length;
  const setTowers = (n: number) => {
    const count = Math.max(2, Math.min(10, n));
    const vals = Array.from({ length: count }, (_, i) => value.towerValues[i] ?? i + 1);
    onChange({ ...value, towerValues: vals });
  };
  const problem = settingsProblem(value);
  const combos = problem ? null : countStrategies(value.soldiers, T);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-1.5 text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Round type</div>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">
          {RULES.map((r) => (
            <button
              key={r}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ ...value, rule: r })}
              className={`rounded-xl border px-3 py-2 text-left transition disabled:opacity-50 ${
                value.rule === r ? 'border-gold-400 bg-gold-400/15' : 'border-white/10 bg-ink-950/50 hover:border-gold-400/40'
              }`}
            >
              <div className={`text-sm font-bold ${value.rule === r ? 'text-gold-200' : 'text-stone-200'}`}>{RULE_INFO[r].name}</div>
              <div className="text-xs text-stone-400">{RULE_INFO[r].tagline}</div>
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-stone-400">
          Suggested plan: {ROUND_PLAN.map((r, i) => `R${i + 1} ${RULE_INFO[r].name}`).join(' → ')}. Every rule: a tied tower scores 0 for both.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <NumberField label="Soldiers" value={value.soldiers} min={10} max={1000} disabled={disabled} onChange={(n) => onChange({ ...value, soldiers: n })} />
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Towers</span>
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={disabled || T <= 2} onClick={() => setTowers(T - 1)} aria-label="Fewer towers">
              −
            </Button>
            <span className="w-8 text-center font-display text-xl font-bold text-gold-200">{T}</span>
            <Button size="sm" disabled={disabled || T >= 10} onClick={() => setTowers(T + 1)} aria-label="More towers">
              +
            </Button>
          </div>
        </div>
        <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
          <span className="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Round length</span>
          <select
            disabled={disabled}
            value={DURATIONS.includes(value.durationSec) ? value.durationSec : 'custom'}
            onChange={(e) => e.target.value !== 'custom' && onChange({ ...value, durationSec: Number(e.target.value) })}
            className="rounded-lg border border-gold-400/25 bg-ink-950/70 px-3 py-2.5 text-gold-200 outline-none"
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {d < 60 ? `${d} seconds` : `${d / 60} minute${d === 60 ? '' : 's'}`}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
          {!DURATIONS.includes(value.durationSec) && (
            <input
              type="number"
              min={15}
              max={900}
              value={value.durationSec}
              onChange={(e) => onChange({ ...value, durationSec: parseInt(e.target.value, 10) || 15 })}
              className="mt-1 rounded-lg border border-gold-400/25 bg-ink-950/70 px-3 py-1.5 text-gold-200"
            />
          )}
        </label>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Tower point values</span>
          <div className="flex gap-1">
            <Button size="sm" variant="quiet" disabled={disabled} onClick={() => onChange({ ...value, towerValues: value.towerValues.map((_, i) => i + 1) })}>
              1, 2, 3…
            </Button>
            <Button size="sm" variant="quiet" disabled={disabled} onClick={() => onChange({ ...value, towerValues: value.towerValues.map(() => 1) })}>
              All equal
            </Button>
            <Button
              size="sm"
              variant="quiet"
              disabled={disabled}
              onClick={() => onChange({ ...value, towerValues: value.towerValues.map(() => 1 + Math.floor(Math.random() * 9)) })}
            >
              Random
            </Button>
          </div>
        </div>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(T, 5)}, minmax(0, 1fr))` }}>
          {value.towerValues.map((v, i) => (
            <NumberField
              key={i}
              label={`Tower ${i + 1}`}
              value={v}
              min={1}
              max={100}
              disabled={disabled}
              onChange={(n) => onChange({ ...value, towerValues: value.towerValues.map((x, k) => (k === i ? n : x)) })}
            />
          ))}
        </div>
      </div>
      {problem ? (
        <p className="rounded-lg bg-redarmy-700/25 px-3 py-2 text-sm text-redarmy-300">{problem}</p>
      ) : (
        <p className="text-xs text-stone-400">
          With these rules there are <span className="font-semibold text-gold-300">{combos!.toLocaleString()}</span> different possible armies
          (compositions of {value.soldiers} into {T} parts: C({value.soldiers + T - 1}, {T - 1})).
        </p>
      )}
    </div>
  );
}
