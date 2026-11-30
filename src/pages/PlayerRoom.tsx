import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { errorText } from '../lib/format';
import { backendConfigured, ensureSession, recallPlayer, rememberPlayer, rpc } from '../lib/supabase';
import { SupabaseRoomStore } from '../game/supabaseStore';
import { PlayerView } from '../views/PlayerView';
import { Button, Logo, Panel } from '../components/ui';

interface Membership {
  player_id: string;
  room_id: string;
  code: string;
  nickname: string;
  kicked?: boolean;
  pin?: string | null;
}

export function PlayerRoom() {
  const { code: rawCode = '' } = useParams();
  const code = rawCode.toUpperCase();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { nickname?: string } };
  const [phase, setPhase] = useState<'checking' | 'join' | 'playing' | 'kicked' | 'error'>('checking');
  const [error, setError] = useState<string | null>(null);
  const [store, setStore] = useState<SupabaseRoomStore | null>(null);
  const [busy, setBusy] = useState(false);
  const autoJoined = useRef(false);

  const enter = useCallback(
    (m: Membership) => {
      rememberPlayer(m.code, { nickname: m.nickname, pin: m.pin ?? undefined });
      const st = new SupabaseRoomStore(m.room_id, 'player', m.player_id);
      setStore(st);
      setPhase('playing');
      void st.start();
    },
    [setStore],
  );

  const join = useCallback(
    async (nickname: string) => {
      setBusy(true);
      setError(null);
      try {
        await ensureSession();
        const m = await rpc<Membership>('join_room', { p_code: code, p_nickname: nickname });
        enter(m);
      } catch (e) {
        setError(errorText(e instanceof Error ? e.message : String(e)));
        setPhase('join');
      } finally {
        setBusy(false);
      }
    },
    [code, enter],
  );

  const rejoin = async (nickname: string, pin: string) => {
    setBusy(true);
    setError(null);
    try {
      await ensureSession();
      const r = await rpc<{ ok: boolean; error?: string } & Membership>('rejoin_room', { p_code: code, p_nickname: nickname, p_pin: pin });
      if (!r.ok) throw new Error(r.error);
      enter({ ...r, pin });
    } catch (e) {
      setError(errorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!backendConfigured) {
      setPhase('error');
      setError('This site is not connected to a game server yet. Ask your teacher, or try demo mode.');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await ensureSession();
        const m = await rpc<Membership | null>('my_player', { p_code: code });
        if (cancelled) return;
        if (m && m.kicked) return setPhase('kicked');
        if (m) return enter(m);
        const wanted = loc.state?.nickname;
        if (wanted && !autoJoined.current) {
          autoJoined.current = true;
          return void join(wanted);
        }
        setPhase('join');
      } catch (e) {
        if (!cancelled) {
          setError(errorText(e instanceof Error ? e.message : String(e)));
          setPhase('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => store?.dispose(), [store]);

  if (phase === 'playing' && store) return <PlayerView store={store} pin={recallPlayer(code)?.pin} />;

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-4">
      <header className="flex items-center justify-between">
        <Logo />
        <Button variant="quiet" size="sm" onClick={() => nav('/')}>
          Home
        </Button>
      </header>
      {phase === 'checking' && <p className="py-20 text-center font-display text-gold-300">Finding room {code}…</p>}
      {phase === 'kicked' && <Panel>The host removed you from room {code}.</Panel>}
      {phase === 'error' && (
        <Panel>
          <p className="text-stone-200">{error}</p>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => location.reload()}>Try again</Button>
            <Button onClick={() => nav('/demo')}>Demo mode</Button>
          </div>
        </Panel>
      )}
      {phase === 'join' && <JoinForm code={code} busy={busy} error={error} onJoin={join} onRejoin={rejoin} />}
    </div>
  );
}

function JoinForm({
  code,
  busy,
  error,
  onJoin,
  onRejoin,
}: {
  code: string;
  busy: boolean;
  error: string | null;
  onJoin: (n: string) => void;
  onRejoin: (n: string, pin: string) => void;
}) {
  const remembered = recallPlayer(code);
  const [name, setName] = useState(remembered?.nickname ?? '');
  const [pin, setPin] = useState(remembered?.pin ?? '');
  const [mode, setMode] = useState<'new' | 'rejoin'>('new');
  return (
    <Panel title={`Room ${code}`}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === 'new') onJoin(name.trim());
          else onRejoin(name.trim(), pin.trim());
        }}
      >
        <input
          aria-label="Nickname"
          placeholder="Your nickname"
          maxLength={20}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-xl border border-white/10 bg-ink-950/80 px-4 py-3 text-lg text-stone-100 outline-none focus:border-gold-400"
        />
        {mode === 'rejoin' && (
          <input
            aria-label="4-digit PIN"
            placeholder="4-digit PIN"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            className="rounded-xl border border-white/10 bg-ink-950/80 px-4 py-3 text-center font-display text-2xl tracking-[0.5em] text-gold-200 outline-none focus:border-gold-400"
          />
        )}
        {error && <p className="rounded-lg bg-redarmy-700/25 px-3 py-2 text-sm text-redarmy-300">{error}</p>}
        <Button type="submit" variant="gold" size="lg" disabled={busy || !name.trim() || (mode === 'rejoin' && pin.length !== 4)}>
          {busy ? 'Joining…' : mode === 'new' ? 'Join the battle' : 'Rejoin with PIN'}
        </Button>
        <button type="button" className="text-sm text-stone-400 underline" onClick={() => setMode(mode === 'new' ? 'rejoin' : 'new')}>
          {mode === 'new' ? 'Already playing on another device? Rejoin with your PIN' : 'New player? Join with a nickname'}
        </button>
      </form>
    </Panel>
  );
}
