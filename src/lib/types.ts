import type { Rule } from './rules';

export type RoomStatus = 'lobby' | 'active' | 'scored' | 'revealed' | 'closed';
export type RoundStatus = 'active' | 'scored' | 'revealed';
export type Outcome = 'A' | 'B' | 'D';

export interface GameSettings {
  soldiers: number;
  towerValues: number[];
  durationSec: number;
  rule: Rule;
}

export interface Room {
  id: string;
  code: string;
  hostId: string;
  status: RoomStatus;
  currentRound: number;
  settings: GameSettings;
  maxPlayers: number;
  createdAt: string;
  closedAt: string | null;
}

export interface Player {
  id: string;
  roomId: string;
  nickname: string;
  kicked: boolean;
  totalPoints: number;
  totalWins: number;
  totalDraws: number;
  totalLosses: number;
  roundsPlayed: number;
  joinedAt: string;
  lastSeen: string;
}

export interface Round {
  id: string;
  roomId: string;
  number: number;
  status: RoundStatus;
  soldiers: number;
  towerValues: number[];
  durationSec: number;
  rule: Rule;
  startedAt: string;
  endsAt: string;
  resolvedAt: string | null;
  revealedAt: string | null;
  submittedCount: number;
  participantCount: number | null;
}

export interface Submission {
  roundId: string;
  playerId: string;
  allocation: number[];
  submittedAt: string;
}

/** One pairing of the round-robin. Scores are DOUBLED tower points (ties give half). */
export interface Matchup {
  roundId: string;
  playerA: string;
  playerB: string;
  scoreA2: number;
  scoreB2: number;
  result: Outcome;
}

export interface RoundResult {
  roundId: string;
  playerId: string;
  submitted: boolean;
  wins: number;
  draws: number;
  losses: number;
  matches: number;
  /** leaderboard points: 3 per win, 1 per draw */
  points: number;
  /** sum of doubled tower points over all matchups */
  towerPoints2: number;
  /** per tower: number of opponents beaten outright on that tower */
  towerWins: number[];
  /** per tower: number of opponents tied on that tower */
  towerTies: number[];
}

export interface RoundReveal {
  roundId: string;
  submissions: Submission[];
  results: RoundResult[];
  matchups: Matchup[];
}
