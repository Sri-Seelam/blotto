/**
 * Live multiplayer store backed by Supabase: initial fetch + Realtime
 * postgres_changes + periodic resync (covers dropped sockets on phones).
 * Every write is an RPC to a server function; nothing is trusted client-side.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { mapMatchup, mapPlayer, mapResult, mapRoom, mapRound, mapSubmission, rpc, supabase } from '../lib/supabase';
import type { GameSettings, Player, Round, RoundReveal } from '../lib/types';
import { Observable, type GameStore, type HostActions, type PlayerActions } from './store';

/* eslint-disable @typescript-eslint/no-explicit-any */

const PAGE = 1000; // PostgREST's default row limit per request

async function fetchAll(table: string, column: string, value: string): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!.from(table).select('*').eq(column, value).range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export class SupabaseRoomStore extends Observable implements GameStore {
  mode = 'live' as const;
  host?: HostActions;
  player?: PlayerActions;
  private channel: RealtimeChannel | null = null;
  private intervals: ReturnType<typeof setInterval>[] = [];
  private loadingReveals = new Set<string>();
  private lastTick = 0;
  private tickJitter = Math.random() * 2500;
  private disposed = false;
  private readonly roomId: string;
  private readonly role: 'host' | 'player';
  private readonly playerId: string | null;

  constructor(roomId: string, role: 'host' | 'player', playerId: string | null = null) {
    super();
    this.roomId = roomId;
    this.role = role;
    this.playerId = playerId;
    const call = async (fn: string, args: Record<string, unknown>) => {
      await rpc(fn, args);
      await this.refreshCore();
    };
    if (role === 'host') {
      const settingsArgs = (s: GameSettings) => ({
        p_room_id: roomId,
        p_soldiers: s.soldiers,
        p_tower_values: s.towerValues,
        p_duration: s.durationSec,
        p_rule: s.rule,
      });
      this.host = {
        startRound: (s) => call('start_round', settingsArgs(s)),
        updateSettings: (s) => call('update_settings', settingsArgs(s)),
        endRound: () => call('end_round', { p_room_id: roomId }),
        reveal: () => call('reveal_round', { p_room_id: roomId }),
        nextRound: () => call('next_round', { p_room_id: roomId }),
        closeRoom: () => call('close_room', { p_room_id: roomId }),
        kick: async (id) => {
          await call('kick_player', { p_player_id: id });
          await this.refreshFlags();
        },
      };
    } else {
      this.player = {
        submit: async (roundId, allocation) => {
          await rpc('submit_strategy', { p_round_id: roundId, p_allocation: allocation });
          this.set({ mySubmissions: { ...this.snap.mySubmissions, [roundId]: [...allocation] } });
          await this.refreshCore();
        },
        saveDraft: async (roundId, allocation) => {
          try {
            await rpc('save_draft', { p_round_id: roundId, p_allocation: allocation });
          } catch {
            /* drafts are best-effort; the next edit retries */
          }
        },
      };
    }
  }

  async start() {
    try {
      await this.syncClock();
      await this.refreshAll();
      this.subscribeRealtime();
      this.intervals.push(setInterval(() => void this.refreshCore().catch(() => {}), 15_000));
      this.intervals.push(setInterval(() => void this.maybeTick(), 1000));
      if (this.role === 'player') {
        void this.heartbeat();
        this.intervals.push(setInterval(() => void this.heartbeat(), 25_000));
      }
      document.addEventListener('visibilitychange', this.onWake);
      window.addEventListener('online', this.onWake);
    } catch (e) {
      this.set({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  dispose() {
    this.disposed = true;
    this.intervals.forEach(clearInterval);
    document.removeEventListener('visibilitychange', this.onWake);
    window.removeEventListener('online', this.onWake);
    if (this.channel) void supabase!.removeChannel(this.channel);
  }

  private onWake = () => {
    if (document.visibilityState === 'visible') {
      void this.syncClock().catch(() => {});
      void this.refreshAll().catch(() => {});
      if (this.role === 'player') void this.heartbeat();
    }
  };

  private async syncClock() {
    const t0 = Date.now();
    const server = await rpc<string>('server_now');
    const t1 = Date.now();
    this.set({ clockOffsetMs: new Date(server).getTime() - (t0 + t1) / 2 });
  }

  private async heartbeat() {
    if (!this.playerId) return;
    try {
      await rpc('heartbeat', { p_player_id: this.playerId });
    } catch {
      /* next one will retry */
    }
  }

  /** Resolve the round once the server deadline (+2 s grace) has passed. */
  private async maybeTick() {
    const room = this.snap.room;
    if (!room || room.status !== 'active') return;
    const round = this.snap.rounds.find((r) => r.number === room.currentRound && r.status === 'active');
    if (!round) return;
    const now = Date.now();
    const overdue = now + this.snap.clockOffsetMs - new Date(round.endsAt).getTime();
    const wait = this.role === 'host' ? 2200 : 2600 + this.tickJitter;
    const gap = this.role === 'host' ? 2000 : 6000;
    if (overdue < wait || now - this.lastTick < gap) return;
    this.lastTick = now;
    try {
      await rpc('tick_round', { p_room_id: this.roomId });
      await this.refreshCore();
    } catch {
      /* retried next second */
    }
  }

  private async refreshAll() {
    const sb = supabase!;
    const [room, players, rounds] = await Promise.all([
      sb.from('rooms').select('*').eq('id', this.roomId).maybeSingle(),
      fetchAll('players', 'room_id', this.roomId),
      sb.from('rounds').select('*').eq('room_id', this.roomId).order('number'),
    ]);
    if (room.error) throw new Error(room.error.message);
    if (!room.data) {
      // Not a member/host any more (e.g. kicked), or the room does not exist.
      const me = players.find((p: any) => p.id === this.playerId);
      this.set({ loading: false, me: me ? mapPlayer(me) : this.snap.me, error: me?.kicked ? 'kicked' : 'room_unavailable' });
      return;
    }
    const mapped = players.map(mapPlayer);
    this.set({
      loading: false,
      error: null,
      room: mapRoom(room.data),
      players: mapped,
      rounds: (rounds.data ?? []).map(mapRound),
      me: this.playerId ? mapped.find((p) => p.id === this.playerId) ?? null : null,
    });
    if (this.role === 'host') await this.refreshFlags();
    else await this.refreshMine();
    await this.loadReveals();
  }

  /** Cheap periodic resync of the things that drive the screens. */
  private async refreshCore() {
    if (this.disposed) return;
    const sb = supabase!;
    const [room, rounds] = await Promise.all([
      sb.from('rooms').select('*').eq('id', this.roomId).maybeSingle(),
      sb.from('rounds').select('*').eq('room_id', this.roomId).order('number'),
    ]);
    if (!room.data) return this.refreshAll();
    const prevStatus = this.snap.room?.status;
    this.set({ room: mapRoom(room.data), rounds: (rounds.data ?? []).map(mapRound), error: null });
    if (this.role === 'host' || prevStatus !== room.data.status) await this.refreshPlayers();
    if (this.role === 'host') await this.refreshFlags();
    await this.loadReveals();
  }

  private async refreshPlayers() {
    const players = (await fetchAll('players', 'room_id', this.roomId)).map(mapPlayer);
    this.set({ players, me: this.playerId ? players.find((p) => p.id === this.playerId) ?? this.snap.me : null });
  }

  private async refreshFlags() {
    const rows = await fetchAll('submission_flags', 'room_id', this.roomId);
    const flags: Record<string, string[]> = {};
    for (const r of rows) (flags[r.round_id] ??= []).push(r.player_id);
    this.set({ flags });
  }

  private async refreshMine() {
    if (!this.playerId) return;
    const rows = await fetchAll('submissions', 'player_id', this.playerId);
    const mine: Record<string, number[]> = {};
    for (const r of rows) if (r.locked !== false) mine[r.round_id] = r.allocation; // drafts are not "deployed"
    this.set({ mySubmissions: { ...this.snap.mySubmissions, ...mine } });
  }

  private visible(r: Round) {
    return this.role === 'host' ? r.status === 'scored' || r.status === 'revealed' : r.status === 'revealed';
  }

  /** Fetch armies, results and matchups for rounds this user may now see. */
  private async loadReveals() {
    const todo = this.snap.rounds.filter((r) => this.visible(r) && !this.snap.reveals[r.id] && !this.loadingReveals.has(r.id));
    await Promise.all(
      todo.map(async (r) => {
        this.loadingReveals.add(r.id);
        try {
          const [subs, results, matchups] = await Promise.all([
            fetchAll('submissions', 'round_id', r.id),
            fetchAll('round_results', 'round_id', r.id),
            fetchAll('matchups', 'round_id', r.id),
          ]);
          // An empty result list means RLS hid it (not revealed yet): try again later.
          if (results.length === 0) return;
          const reveal: RoundReveal = {
            roundId: r.id,
            submissions: subs.map(mapSubmission),
            results: results.map(mapResult),
            matchups: matchups.map(mapMatchup),
          };
          this.set({ reveals: { ...this.snap.reveals, [r.id]: reveal } });
        } finally {
          this.loadingReveals.delete(r.id);
        }
      }),
    );
  }

  private upsertRound(round: Round) {
    const rounds = [...this.snap.rounds.filter((r) => r.id !== round.id), round].sort((a, b) => a.number - b.number);
    this.set({ rounds });
  }

  private upsertPlayer(p: Player) {
    if (this.role === 'host') {
      const players = [...this.snap.players.filter((x) => x.id !== p.id), p];
      this.set({ players });
    } else {
      const players = this.snap.players.some((x) => x.id === p.id)
        ? this.snap.players.map((x) => (x.id === p.id ? p : x))
        : [...this.snap.players, p];
      this.set({ players, me: p.id === this.playerId ? p : this.snap.me, error: p.id === this.playerId && p.kicked ? 'kicked' : this.snap.error });
    }
  }

  private subscribeRealtime() {
    const sb = supabase!;
    const ch = sb.channel(`blotto-${this.roomId}-${this.role}-${Math.random().toString(36).slice(2, 8)}`);
    const pg = 'postgres_changes' as any;
    ch.on(pg, { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${this.roomId}` }, (payload: any) => {
      if (!payload.new?.id) return;
      const prev = this.snap.room?.status;
      this.set({ room: mapRoom(payload.new) });
      if (prev !== payload.new.status) void this.refreshCore().catch(() => {});
    });
    ch.on(pg, { event: '*', schema: 'public', table: 'rounds', filter: `room_id=eq.${this.roomId}` }, (payload: any) => {
      if (!payload.new?.id) return;
      this.upsertRound(mapRound(payload.new));
      void this.loadReveals().catch(() => {});
    });
    ch.on(
      pg,
      {
        event: '*',
        schema: 'public',
        table: 'players',
        filter: this.role === 'host' ? `room_id=eq.${this.roomId}` : `id=eq.${this.playerId}`,
      },
      (payload: any) => {
        if (payload.new?.id) this.upsertPlayer(mapPlayer(payload.new));
      },
    );
    if (this.role === 'host') {
      ch.on(pg, { event: 'INSERT', schema: 'public', table: 'submission_flags', filter: `room_id=eq.${this.roomId}` }, (payload: any) => {
        const f = payload.new;
        if (!f?.round_id) return;
        const list = this.snap.flags[f.round_id] ?? [];
        if (!list.includes(f.player_id)) this.set({ flags: { ...this.snap.flags, [f.round_id]: [...list, f.player_id] } });
      });
    }
    ch.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        this.set({ connection: 'live' });
        void this.refreshAll().catch(() => {}); // catch anything missed while (re)connecting
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.set({ connection: 'offline' });
      }
    });
    this.channel = ch;
  }
}
