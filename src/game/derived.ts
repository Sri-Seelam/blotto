import { competitionRanks } from '../lib/scoring';
import type { Player, Round, RoundResult, RoundReveal } from '../lib/types';
import type { RoomSnapshot } from './store';

export function currentRound(s: RoomSnapshot): Round | null {
  if (!s.room) return null;
  return s.rounds.find((r) => r.number === s.room!.currentRound) ?? null;
}

export function latestRevealedRound(s: RoomSnapshot): Round | null {
  const r = [...s.rounds].filter((x) => x.status === 'revealed').sort((a, b) => b.number - a.number);
  return r[0] ?? null;
}

export function activePlayers(players: Player[]): Player[] {
  return players.filter((p) => !p.kicked);
}

export function remainingMs(round: Round | null, offsetMs: number, now = Date.now()): number {
  if (!round) return 0;
  return Math.max(0, new Date(round.endsAt).getTime() - (now + offsetMs));
}

/** Seconds since the last heartbeat counts as "connected". */
export function isOnline(p: Player, offsetMs: number, now = Date.now()) {
  return now + offsetMs - new Date(p.lastSeen).getTime() < 90_000;
}

export interface Standing {
  player: Player;
  rank: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
}

const compareStanding = (a: Omit<Standing, 'rank'>, b: Omit<Standing, 'rank'>) =>
  b.points - a.points || b.wins - a.wins || a.losses - b.losses;

/** Cumulative leaderboard, optionally "as it was" before one round. */
export function standings(players: Player[], minus?: RoundReveal): Standing[] {
  const rows = activePlayers(players).map((p) => {
    const r = minus?.results.find((x) => x.playerId === p.id);
    return {
      player: p,
      points: p.totalPoints - (r?.points ?? 0),
      wins: p.totalWins - (r?.wins ?? 0),
      draws: p.totalDraws - (r?.draws ?? 0),
      losses: p.totalLosses - (r?.losses ?? 0),
    };
  });
  return competitionRanks(rows, (a, b) => compareStanding(a, b)).map(({ item, rank }) => ({ ...item, rank }));
}

export interface RoundStanding {
  result: RoundResult;
  player: Player | undefined;
  allocation: number[] | undefined;
  rank: number;
}

/** Ranking inside a single round: points, then tower points. */
export function roundStandings(reveal: RoundReveal, players: Player[]): RoundStanding[] {
  const rows = reveal.results.filter((r) => r.submitted);
  return competitionRanks(rows, (a, b) => b.points - a.points || b.towerPoints2 - a.towerPoints2 || b.wins - a.wins).map(
    ({ item, rank }) => ({
      result: item,
      rank,
      player: players.find((p) => p.id === item.playerId),
      allocation: reveal.submissions.find((s) => s.playerId === item.playerId)?.allocation,
    }),
  );
}

export function nameOf(players: Player[], id: string) {
  return players.find((p) => p.id === id)?.nickname ?? 'Unknown';
}
