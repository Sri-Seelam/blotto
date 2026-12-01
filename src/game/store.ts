import { useSyncExternalStore } from 'react';
import type { GameSettings, Player, Room, Round, RoundReveal } from '../lib/types';

export type Connection = 'connecting' | 'live' | 'offline';

/** Everything a screen needs, from either the Supabase backend or the demo engine. */
export interface RoomSnapshot {
  loading: boolean;
  error: string | null;
  room: Room | null;
  players: Player[];
  rounds: Round[];
  /** roundId → ids of players who have submitted (host view only) */
  flags: Record<string, string[]>;
  /** roundId → full results; players get these only after the reveal */
  reveals: Record<string, RoundReveal>;
  /** roundId → my own army (player view) */
  mySubmissions: Record<string, number[]>;
  me: Player | null;
  connection: Connection;
  /** server clock minus local clock, in ms */
  clockOffsetMs: number;
}

export interface HostActions {
  startRound(settings: GameSettings): Promise<void>;
  updateSettings(settings: GameSettings): Promise<void>;
  endRound(): Promise<void>;
  reveal(): Promise<void>;
  nextRound(): Promise<void>;
  closeRoom(): Promise<void>;
  kick(playerId: string): Promise<void>;
}

export interface PlayerActions {
  /** lock in (final) */
  submit(roundId: string, allocation: number[]): Promise<void>;
  /** save a secret draft; it counts automatically if time runs out */
  saveDraft(roundId: string, allocation: number[]): Promise<void>;
}

export interface GameStore {
  getSnapshot(): RoomSnapshot;
  subscribe(listener: () => void): () => void;
  host?: HostActions;
  player?: PlayerActions;
  /** label shown in the UI, e.g. "Live" or "Demo" */
  mode: 'live' | 'demo';
  dispose(): void;
}

export const emptySnapshot = (): RoomSnapshot => ({
  loading: true,
  error: null,
  room: null,
  players: [],
  rounds: [],
  flags: {},
  reveals: {},
  mySubmissions: {},
  me: null,
  connection: 'connecting',
  clockOffsetMs: 0,
});

/** Minimal observable used by both store implementations. */
export class Observable {
  private listeners = new Set<() => void>();
  protected snap: RoomSnapshot = emptySnapshot();
  getSnapshot = () => this.snap;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  protected set(patch: Partial<RoomSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }
}

export function useSnapshot(store: GameStore): RoomSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
