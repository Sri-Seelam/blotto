import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isRule } from './rules';
import type { Matchup, Player, Room, Round, RoundResult, Submission } from './types';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** null when the app runs without a backend (demo mode still works). */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: 'blotto-arena-auth' },
        realtime: { params: { eventsPerSecond: 30 } },
      })
    : null;

export const backendConfigured = !!supabase;

/**
 * Every device gets an anonymous Supabase session, stored by the Supabase
 * client in the browser. It is the player's identity for reconnecting.
 */
export async function ensureSession(): Promise<string> {
  if (!supabase) throw new Error('Backend not configured');
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) return data.session.user.id;
  const { data: signed, error } = await supabase.auth.signInAnonymously();
  if (error || !signed.user) throw new Error(error?.message?.includes('rate') ? 'Too many sign-ins from this network. Ask the host to raise the anonymous sign-in rate limit.' : 'not_authenticated');
  return signed.user.id;
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error('Backend not configured');
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// ----- row mappers (snake_case → camelCase) -----
/* eslint-disable @typescript-eslint/no-explicit-any */
export const mapRoom = (r: any): Room => ({
  id: r.id,
  code: r.code,
  hostId: r.host_id,
  status: r.status,
  currentRound: r.current_round,
  settings: { soldiers: r.soldiers, towerValues: r.tower_values, durationSec: r.round_duration, rule: isRule(r.rule) ? r.rule : 'standard' },
  maxPlayers: r.max_players,
  createdAt: r.created_at,
  closedAt: r.closed_at,
});

export const mapPlayer = (p: any): Player => ({
  id: p.id,
  roomId: p.room_id,
  nickname: p.nickname,
  kicked: p.kicked,
  totalPoints: p.total_points,
  totalWins: p.total_wins,
  totalDraws: p.total_draws,
  totalLosses: p.total_losses,
  roundsPlayed: p.rounds_played,
  joinedAt: p.joined_at,
  lastSeen: p.last_seen,
});

export const mapRound = (r: any): Round => ({
  id: r.id,
  roomId: r.room_id,
  number: r.number,
  status: r.status,
  soldiers: r.soldiers,
  towerValues: r.tower_values,
  durationSec: r.duration_seconds,
  rule: isRule(r.rule) ? r.rule : 'standard',
  startedAt: r.started_at,
  endsAt: r.ends_at,
  resolvedAt: r.resolved_at,
  revealedAt: r.revealed_at,
  submittedCount: r.submitted_count,
  participantCount: r.participant_count,
});

export const mapSubmission = (s: any): Submission => ({
  roundId: s.round_id,
  playerId: s.player_id,
  allocation: s.allocation,
  submittedAt: s.submitted_at,
});

export const mapMatchup = (m: any): Matchup => ({
  roundId: m.round_id,
  playerA: m.player_a,
  playerB: m.player_b,
  scoreA2: m.score_a2,
  scoreB2: m.score_b2,
  result: m.result,
});

export const mapResult = (r: any): RoundResult => ({
  roundId: r.round_id,
  playerId: r.player_id,
  submitted: r.submitted,
  wins: r.wins,
  draws: r.draws,
  losses: r.losses,
  matches: r.matches,
  points: r.points,
  towerPoints2: r.tower_points2,
  towerWins: r.tower_wins,
  towerTies: r.tower_ties,
});

// ----- small local conveniences (NOT game state: just "remember me" hints) -----
export function rememberPlayer(code: string, info: { nickname: string; pin?: string | null }) {
  try {
    const prev = recallPlayer(code);
    localStorage.setItem(`blotto:player:${code}`, JSON.stringify({ ...prev, ...info, pin: info.pin ?? prev?.pin ?? null }));
  } catch {
    /* storage unavailable */
  }
}
export function recallPlayer(code: string): { nickname: string; pin: string | null } | null {
  try {
    return JSON.parse(localStorage.getItem(`blotto:player:${code}`) || 'null');
  } catch {
    return null;
  }
}
export function rememberHost(roomId: string, info: { code: string; recoveryKey: string }) {
  try {
    localStorage.setItem(`blotto:host:${roomId}`, JSON.stringify(info));
  } catch {
    /* ignore */
  }
}
export function recallHost(roomId: string): { code: string; recoveryKey: string } | null {
  try {
    return JSON.parse(localStorage.getItem(`blotto:host:${roomId}`) || 'null');
  } catch {
    return null;
  }
}
