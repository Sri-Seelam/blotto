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
  /** average tower points won per battle (the score) */
  avg: number;
  /** total tower points, doubled (ties give halves) */
  tower2: number;
  battles: number;
  wins: number;
  draws: number;
  losses: number;
}

/** Average tower points per battle; 0 when no battles yet. */
export const avgPerBattle = (tower2: number, battles: number) => (battles > 0 ? tower2 / 2 / battles : 0);

export function formatAvg(x: number) {
  return x.toFixed(2);
}

const compareStanding = (a: Omit<Standing, 'rank'>, b: Omit<Standing, 'rank'>) =>
  b.avg - a.avg || b.battles - a.battles || b.wins - a.wins;

/**
 * Cumulative leaderboard over all REVEALED rounds: total tower points won
 * divided by battles fought. `excludeRoundId` gives the standings as they
 * were before that round (for the animated leaderboard).
 */
export function standings(
  s: { players: Player[]; rounds: Round[]; reveals: Record<string, RoundReveal> },
  excludeRoundId?: string,
): Standing[] {
  const tot = new Map<string, { tower2: number; battles: number; wins: number; draws: number; losses: number }>();
  for (const r of s.rounds) {
    if (r.status !== 'revealed' || r.id === excludeRoundId) continue;
    const rv = s.reveals[r.id];
    if (!rv) continue;
    for (const x of rv.results) {
      const t = tot.get(x.playerId) ?? { tower2: 0, battles: 0, wins: 0, draws: 0, losses: 0 };
      t.tower2 += x.towerPoints2;
      t.battles += x.matches;
      t.wins += x.wins;
      t.draws += x.draws;
      t.losses += x.losses;
      tot.set(x.playerId, t);
    }
  }
  const rows = activePlayers(s.players).map((p) => {
    const t = tot.get(p.id) ?? { tower2: 0, battles: 0, wins: 0, draws: 0, losses: 0 };
    return { player: p, ...t, avg: avgPerBattle(t.tower2, t.battles) };
  });
  return competitionRanks(rows, compareStanding).map(({ item, rank }) => ({ ...item, rank }));
}

export interface RoundStanding {
  result: RoundResult;
  player: Player | undefined;
  allocation: number[] | undefined;
  rank: number;
}

/** Ranking inside a single round: average tower points per battle. */
export function roundStandings(reveal: RoundReveal, players: Player[]): RoundStanding[] {
  const rows = reveal.results.filter((r) => r.submitted);
  return competitionRanks(rows, (a, b) => avgPerBattle(b.towerPoints2, b.matches) - avgPerBattle(a.towerPoints2, a.matches) || b.wins - a.wins).map(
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
