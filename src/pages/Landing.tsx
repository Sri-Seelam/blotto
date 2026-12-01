import { motion } from 'framer-motion';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { backendConfigured } from '../lib/supabase';
import { TowerArt } from '../components/Tower';
import { Button, Logo, Panel } from '../components/ui';

export function Landing() {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const cleanCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const canJoin = backendConfigured && cleanCode.length === 6 && name.trim().length > 0;
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <Logo />
        <Button variant="quiet" size="sm" onClick={() => nav('/demo')}>
          Demo mode
        </Button>
      </header>

      <section className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="font-display text-4xl leading-tight font-black sm:text-6xl">
            <span className="gold-text">100 soldiers.</span>
            <br />
            <span className="text-stone-100">10 towers.</span>
            <br />
            <span className="text-stone-300">Outthink your class.</span>
          </motion.h1>
          <p className="mt-4 max-w-xl text-lg text-stone-300">
            A live classroom battle based on the <b className="text-gold-300">Colonel Blotto game</b>: secretly split your army, then fight every classmate at
            once. There is no perfect strategy — only better guesses about everyone else.
          </p>
          <div className="mt-8 flex items-end gap-2 sm:gap-4" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((v, i) => (
              <motion.div key={v} className="w-14 sm:w-20" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 + i * 0.1 }}>
                <TowerArt value={v} scale={i / 4} owner={i % 2 ? 'blue' : 'red'} />
              </motion.div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Panel title="Join a game">
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (canJoin) nav(`/play/${cleanCode}`, { state: { nickname: name.trim() } });
              }}
            >
              <input
                aria-label="Room code"
                placeholder="ROOM CODE"
                autoCapitalize="characters"
                autoComplete="off"
                value={cleanCode}
                onChange={(e) => setCode(e.target.value)}
                className="rounded-xl border border-gold-400/30 bg-ink-950/80 px-4 py-3 text-center font-display text-3xl font-black tracking-[0.35em] text-gold-300 uppercase outline-none placeholder:text-stone-600 focus:border-gold-400"
              />
              <input
                aria-label="Nickname"
                placeholder="Your nickname"
                maxLength={20}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-white/10 bg-ink-950/80 px-4 py-3 text-lg text-stone-100 outline-none focus:border-gold-400"
              />
              <Button type="submit" variant="gold" size="lg" disabled={!canJoin}>
                Enter the arena
              </Button>
              {!backendConfigured && (
                <p className="text-xs text-stone-400">
                  Live games need the Supabase backend (see README). Until then, try <button type="button" className="text-gold-300 underline" onClick={() => nav('/demo')}>demo mode</button>.
                </p>
              )}
            </form>
          </Panel>
          <div className="grid grid-cols-2 gap-3">
            <Button size="lg" disabled={!backendConfigured} onClick={() => nav('/host')}>
              🏰 Host a game
            </Button>
            <Button size="lg" onClick={() => nav('/demo')}>
              ▶ Try the demo
            </Button>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          ['Deploy', 'Split all your soldiers among the towers. Bigger towers are worth more points.'],
          ['Battle everyone', 'Your army fights every classmate’s. More soldiers takes a tower; a tie splits its points.'],
          ['Climb the board', 'Your score is your average tower points per battle. Then the analytics show the mathematics.'],
        ].map(([t, d], i) => (
          <div key={t} className="panel p-4">
            <div className="font-display text-sm font-bold tracking-[0.2em] text-gold-400 uppercase">
              {i + 1}. {t}
            </div>
            <p className="mt-1 text-sm text-stone-300">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
