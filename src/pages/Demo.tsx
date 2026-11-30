import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DemoEngine } from '../game/demoEngine';
import { HostView } from '../views/HostView';
import { PlayerView } from '../views/PlayerView';
import { Button, Logo, Panel } from '../components/ui';

type Layout = 'split' | 'host' | 'player';

export function Demo() {
  const nav = useNavigate();
  const [bots, setBots] = useState(29);
  const [name, setName] = useState('You');
  const [engine, setEngine] = useState<DemoEngine | null>(null);
  const [layout, setLayout] = useState<Layout>(() => (window.innerWidth >= 1280 ? 'split' : 'host'));
  useEffect(() => () => engine?.dispose(), [engine]);

  if (!engine) {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col gap-6 p-4 sm:p-8">
        <header className="flex items-center justify-between">
          <Logo />
          <Button variant="quiet" size="sm" onClick={() => nav('/')}>
            Home
          </Button>
        </header>
        <Panel title="Demo mode">
          <p className="mb-4 text-sm text-stone-300">
            Rehearse the whole lesson on one screen. Simulated classmates join, think, and submit armies with different styles (some forget to submit, so you
            can see the zero-points rule). Everything runs in this browser only — it is not shared with other devices.
          </p>
          <label className="mb-1 block text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Simulated players: {bots}</label>
          <input type="range" className="rail mb-4 w-full" min={5} max={45} value={bots} style={{ ['--fill' as string]: `${((bots - 5) / 40) * 100}%` }} onChange={(e) => setBots(+e.target.value)} />
          <label className="mb-1 block text-[11px] font-semibold tracking-[0.16em] text-stone-400 uppercase">Your nickname</label>
          <input
            value={name}
            maxLength={20}
            onChange={(e) => setName(e.target.value)}
            className="mb-5 w-full rounded-xl border border-white/10 bg-ink-950/80 px-4 py-3 text-stone-100 outline-none focus:border-gold-400"
          />
          <Button variant="gold" size="lg" className="w-full" onClick={() => setEngine(new DemoEngine({ bots, humanName: name.trim() || 'You' }))}>
            ▶ Start demo
          </Button>
        </Panel>
      </div>
    );
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1">
      <select value={layout} onChange={(e) => setLayout(e.target.value as Layout)} className="rounded-lg border border-gold-400/25 bg-ink-950 px-2 py-1.5 text-sm text-gold-200" aria-label="Demo layout">
        <option value="split">Projector + phone</option>
        <option value="host">Projector only</option>
        <option value="player">Phone only</option>
      </select>
      <Button size="sm" onClick={() => engine.addBots(10)}>
        +10 bots
      </Button>
      <Button size="sm" onClick={() => engine.hurryBots()}>
        Bots submit now
      </Button>
      <Button
        size="sm"
        variant="quiet"
        onClick={() => {
          engine.dispose();
          setEngine(null);
        }}
      >
        Restart
      </Button>
    </div>
  );

  const banner = (
    <div className="rounded-xl border border-bluearmy-500/30 bg-bluearmy-500/10 px-4 py-2 text-sm text-bluearmy-300">
      Demo mode: simulated players in this browser only. For a real class, host a live game (needs the Supabase backend).
    </div>
  );

  if (layout === 'player')
    return (
      <div>
        <div className="mx-auto flex max-w-6xl justify-end p-3">{toolbar}</div>
        <PlayerView store={engine.playerStore} />
      </div>
    );
  if (layout === 'host') return <HostView store={engine.hostStore} toolbar={toolbar} banner={banner} />;
  return (
    <div className="flex flex-col gap-3 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1">
        <HostView store={engine.hostStore} toolbar={toolbar} banner={banner} />
      </div>
      <div className="mx-auto w-full max-w-[430px] shrink-0 p-3 xl:sticky xl:top-3">
        <div className="mb-2 text-center text-[11px] font-semibold tracking-[0.25em] text-stone-400 uppercase">Your phone</div>
        <div className="h-[860px] max-h-[calc(100vh-60px)] overflow-y-auto rounded-[2.4rem] border-[10px] border-black bg-ink-950 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
          <PlayerView store={engine.playerStore} />
        </div>
      </div>
    </div>
  );
}
