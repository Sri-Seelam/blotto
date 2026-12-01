import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { errorText } from '../lib/format';
import { backendConfigured, ensureSession, recallHost, rememberHost, rpc } from '../lib/supabase';
import type { GameSettings } from '../lib/types';
import { SupabaseRoomStore } from '../game/supabaseStore';
import { useSnapshot } from '../game/store';
import { HostView } from '../views/HostView';
import { SettingsEditor, settingsProblem } from '../components/SettingsEditor';
import { Button, Logo, Panel } from '../components/ui';

export function HostCreate() {
  const nav = useNavigate();
  const [settings, setSettings] = useState<GameSettings>({ soldiers: 100, towerValues: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], durationSec: 90, rule: 'standard' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      await ensureSession();
      const r = await rpc<{ room_id: string; code: string; recovery_key: string }>('create_room', {
        p_soldiers: settings.soldiers,
        p_tower_values: settings.towerValues,
        p_duration: settings.durationSec,
        p_rule: settings.rule,
      });
      rememberHost(r.room_id, { code: r.code, recoveryKey: r.recovery_key });
      nav(`/host/${r.room_id}`);
    } catch (e) {
      setError(errorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <Logo />
        <Button variant="quiet" size="sm" onClick={() => nav('/')}>
          Home
        </Button>
      </header>
      {!backendConfigured ? (
        <Panel>
          <p className="text-stone-200">Hosting live games needs the Supabase backend. Follow the README to add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</p>
          <Button className="mt-3" onClick={() => nav('/demo')}>
            Open demo mode instead
          </Button>
        </Panel>
      ) : (
        <>
          <Panel title="Create a game room">
            <SettingsEditor value={settings} onChange={setSettings} disabled={busy} />
          </Panel>
          {error && <p className="rounded-lg bg-redarmy-700/25 px-3 py-2 text-sm text-redarmy-300">{error}</p>}
          <Button variant="gold" size="xl" onClick={create} disabled={busy || !!settingsProblem(settings)}>
            {busy ? 'Raising the banners…' : '🏰 Create room'}
          </Button>
          <p className="text-xs text-stone-400">You can change soldiers, towers, values and round length before every round.</p>
        </>
      )}
    </div>
  );
}

export function HostRoom() {
  const { roomId = '' } = useParams();
  const nav = useNavigate();
  const [store, setStore] = useState<SupabaseRoomStore | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!backendConfigured) return setFailure('Backend not configured.');
    let st: SupabaseRoomStore | null = null;
    let cancelled = false;
    ensureSession()
      .then(() => {
        if (cancelled) return;
        st = new SupabaseRoomStore(roomId, 'host');
        setStore(st);
        return st.start();
      })
      .catch((e) => setFailure(errorText(e instanceof Error ? e.message : String(e))));
    return () => {
      cancelled = true;
      st?.dispose();
    };
  }, [roomId, attempt]);

  if (failure)
    return (
      <div className="mx-auto max-w-md p-6">
        <Panel>{failure}</Panel>
      </div>
    );
  if (!store) return <p className="p-10 text-center font-display text-gold-300">Opening the war room…</p>;
  return <HostGate store={store} roomId={roomId} onReclaimed={() => setAttempt((a) => a + 1)} onHome={() => nav('/')} />;
}

function HostGate({ store, roomId, onReclaimed, onHome }: { store: SupabaseRoomStore; roomId: string; onReclaimed: () => void; onHome: () => void }) {
  const s = useSnapshot(store);
  const saved = recallHost(roomId);
  const [showKey, setShowKey] = useState(true);
  if (!s.loading && !s.room) return <Reclaim defaultCode={saved?.code ?? ''} onDone={onReclaimed} onHome={onHome} />;
  const banner =
    saved && showKey ? (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gold-400/30 bg-gold-400/10 px-4 py-2 text-sm text-stone-200">
        <span>
          Host recovery key: <b className="font-display tracking-widest text-gold-300">{saved.recoveryKey}</b> — keep it private. With the room code it lets you
          control this room from another device.
        </span>
        <Button size="sm" variant="quiet" onClick={() => setShowKey(false)}>
          Hide
        </Button>
      </div>
    ) : null;
  return <HostView store={store} banner={banner} />;
}

function Reclaim({ defaultCode, onDone, onHome }: { defaultCode: string; onDone: () => void; onHome: () => void }) {
  const [code, setCode] = useState(defaultCode);
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-6">
      <Logo />
      <Panel title="Take control of a room">
        <p className="mb-3 text-sm text-stone-300">This device is not the host of this room. Enter the room code and the host recovery key shown when the room was created.</p>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await ensureSession();
              const r = await rpc<{ ok: boolean; error?: string; room_id: string; code: string }>('reclaim_host', { p_code: code, p_key: key });
              if (!r.ok) throw new Error(r.error);
              rememberHost(r.room_id, { code: r.code, recoveryKey: key.toUpperCase() });
              onDone();
            } catch (err) {
              setError(errorText(err instanceof Error ? err.message : String(err)));
            } finally {
              setBusy(false);
            }
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" className="rounded-xl border border-white/10 bg-ink-950 px-4 py-3 font-display text-xl tracking-[0.3em] text-gold-300" />
          <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="Recovery key" className="rounded-xl border border-white/10 bg-ink-950 px-4 py-3 text-stone-100" />
          {error && <p className="text-sm text-redarmy-300">{error}</p>}
          <Button type="submit" variant="gold" disabled={busy || code.length !== 6 || key.length < 6}>
            Become host
          </Button>
          <Button type="button" variant="quiet" onClick={onHome}>
            Back home
          </Button>
        </form>
      </Panel>
    </div>
  );
}
