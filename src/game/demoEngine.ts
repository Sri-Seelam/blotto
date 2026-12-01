/**
 * DEMO MODE ONLY. An in-browser stand-in for the Supabase backend with
 * simulated players, so the interface can be tried before connecting a
 * database. It follows exactly the same rules as the SQL functions
 * (validation, auto-resolve, timer, reveal, kicks) and uses the same
 * scoring engine. Nothing here is shared between devices.
 */
import { scoreRound, validateAllocation } from '../lib/scoring';
import { isRule } from '../lib/rules';
import { botAllocation, BOT_STYLES, seededRng, type BotStyle, type Rng } from '../lib/strategies';
import type { GameSettings, Player, Room, Round, RoundReveal, Submission } from '../lib/types';
import { Observable, type GameStore, type HostActions, type PlayerActions, type RoomSnapshot } from './store';

const NAMES = [
  'Sir Lancelot', 'Duchess Ada', 'Iron Owl', 'Grey Warden', 'Lady Morgana', 'Captain Vex', 'Red Baron', 'Archer Kai',
  'Stormborn', 'Count Euler', 'Baroness Noether', 'Lord Gauss', 'Knight Fermat', 'Squire Pascal', 'Ranger Riemann',
  'Marshal Nash', 'Queen Hypatia', 'Sir Galois', 'Admiral Hopper', 'Duke Bernoulli', 'Sentinel', 'Shadowfax',
  'The Tactician', 'Wolfsbane', 'Lady Lovelace', 'Earl Cantor', 'Banner Bear', 'Sage Fibonacci', 'Night Owl',
  'Iron Maiden', 'Sir Turing', 'Lady Germain', 'Viscount Venn', 'Sir Hilbert', 'Phoenix', 'Bastion', 'Lady Kovalevskaya',
  'General Blotto', 'Rook', 'Bishop', 'Ironclad', 'Falconer', 'Ser Laplace', 'Countess Cauchy', 'Thorn', 'Valkyrie',
  'Sir Leibniz', 'Lady Agnesi', 'Warden Wiles', 'Captain Conway', 'Lord Kelvin', 'Saint Bayes', 'The Oracle',
  'Sir Erdős', 'Dame Mirzakhani', 'Old Ramanujan', 'Lady Somerville', 'Sir Brahmagupta', 'Commander Pólya', 'Lord Lagrange',
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (t: number) => new Date(t).toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Math.random().toString(36).slice(2)}-${Date.now()}`);

class DemoView extends Observable implements GameStore {
  mode = 'demo' as const;
  host?: HostActions;
  player?: PlayerActions;
  push(s: RoomSnapshot) {
    this.set(s);
  }
  dispose() {}
}

export class DemoEngine {
  readonly hostStore = new DemoView();
  readonly playerStore = new DemoView();
  readonly humanId: string;
  private room: Room;
  private players: Player[] = [];
  private rounds: Round[] = [];
  private subs = new Map<string, Map<string, Submission>>();
  private drafts = new Map<string, Map<string, number[]>>();
  private reveals = new Map<string, RoundReveal>();
  private styles = new Map<string, BotStyle>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private interval: ReturnType<typeof setInterval>;
  private rng: Rng;
  private nameIndex = 0;

  constructor(opts: { bots: number; humanName: string; seed?: number }) {
    this.rng = seededRng(opts.seed ?? Date.now() % 100000);
    const now = Date.now();
    this.room = {
      id: uid(),
      code: Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(this.rng() * 32)]).join(''),
      hostId: 'demo-host',
      status: 'lobby',
      currentRound: 0,
      settings: { soldiers: 100, towerValues: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], durationSec: 60, rule: 'standard' },
      maxPlayers: 60,
      createdAt: iso(now),
      closedAt: null,
    };
    this.humanId = this.addPlayer(opts.humanName || 'You', null);
    this.addBots(opts.bots);

    this.hostStore.host = {
      startRound: async (s) => (await sleep(60), this.startRound(s)),
      updateSettings: async (s) => (await sleep(40), this.updateSettings(s)),
      endRound: async () => (await sleep(60), this.resolveActive()),
      reveal: async () => (await sleep(60), this.reveal()),
      nextRound: async () => (await sleep(40), this.nextRound()),
      closeRoom: async () => (await sleep(60), this.closeRoom()),
      kick: async (id) => (await sleep(40), this.kick(id)),
    };
    this.playerStore.player = {
      submit: async (roundId, allocation) => {
        await sleep(150);
        this.submit(this.humanId, roundId, allocation);
      },
      saveDraft: async (roundId, allocation) => {
        const round = this.rounds.find((r) => r.id === roundId);
        if (!round || round.status !== 'active' || validateAllocation(allocation, round.towerValues.length, round.soldiers)) return;
        if (!this.drafts.has(roundId)) this.drafts.set(roundId, new Map());
        this.drafts.get(roundId)!.set(this.humanId, [...allocation]);
      },
    };
    this.interval = setInterval(() => this.tick(), 250);
    this.emit();
  }

  dispose() {
    clearInterval(this.interval);
    this.timers.forEach(clearTimeout);
  }

  private later(ms: number, fn: () => void) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  private addPlayer(name: string, style: BotStyle | null): string {
    const id = uid();
    const now = Date.now();
    this.players.push({
      id,
      roomId: this.room.id,
      nickname: name,
      kicked: false,
      totalPoints: 0,
      totalWins: 0,
      totalDraws: 0,
      totalLosses: 0,
      roundsPlayed: 0,
      joinedAt: iso(now),
      // "skipper" bots behave like a student whose phone went to sleep
      lastSeen: iso(style === 'skipper' ? now - 10 * 60_000 : now),
    });
    if (style) this.styles.set(id, style);
    return id;
  }

  /** Bots trickle in like students typing the code. */
  addBots(n: number) {
    let delay = 300;
    for (let k = 0; k < n; k++) {
      delay += 120 + this.rng() * 380;
      this.later(delay, () => {
        if (this.room.status === 'closed' || this.players.length >= this.room.maxPlayers) return;
        const base = NAMES[this.nameIndex % NAMES.length];
        const suffix = this.nameIndex >= NAMES.length ? ` ${Math.floor(this.nameIndex / NAMES.length) + 1}` : '';
        this.nameIndex++;
        // ~1 in 12 bots never submits, to show the "no submission = 0 points" rule
        const style = this.rng() < 0.085 ? 'skipper' : BOT_STYLES.filter((s) => s !== 'skipper')[Math.floor(this.rng() * 7)];
        this.addPlayer(base + suffix, style);
        this.emit();
      });
    }
  }

  /** Make every waiting bot submit right away (handy for rehearsing). */
  hurryBots() {
    const round = this.activeRound();
    if (!round) return;
    for (const p of this.players) {
      const style = this.styles.get(p.id);
      if (!style || style === 'skipper' || p.kicked) continue;
      if (!this.subs.get(round.id)?.has(p.id)) this.submit(p.id, round.id, botAllocation(style, round.soldiers, round.towerValues, this.rng));
    }
  }

  private activeRound(): Round | undefined {
    return this.rounds.find((r) => r.status === 'active');
  }

  private tick() {
    const now = Date.now();
    let changed = false;
    for (const p of this.players) {
      const style = this.styles.get(p.id);
      if (style && style !== 'skipper' && now - new Date(p.lastSeen).getTime() > 20_000) {
        p.lastSeen = iso(now);
        changed = true;
      }
    }
    const human = this.players.find((p) => p.id === this.humanId);
    if (human && now - new Date(human.lastSeen).getTime() > 20_000) {
      human.lastSeen = iso(now);
      changed = true;
    }
    const r = this.activeRound();
    if (r && now >= new Date(r.endsAt).getTime() + 2000) {
      this.resolve(r);
      return;
    }
    if (changed) this.emit();
  }

  private settingsError(s: GameSettings): string | null {
    if (!Number.isInteger(s.soldiers) || s.soldiers < 10 || s.soldiers > 1000) return 'invalid_soldiers';
    if (!Number.isInteger(s.durationSec) || s.durationSec < 15 || s.durationSec > 900) return 'invalid_duration';
    if (s.towerValues.length < 2 || s.towerValues.length > 10) return 'invalid_tower_count';
    if (s.towerValues.some((v) => !Number.isInteger(v) || v < 1 || v > 100)) return 'invalid_tower_value';
    if (!isRule(s.rule)) return 'invalid_rule';
    return null;
  }

  private updateSettings(s: GameSettings) {
    if (this.room.status === 'active' || this.room.status === 'closed') throw new Error('cannot_change_now');
    const err = this.settingsError(s);
    if (err) throw new Error(err);
    this.room = { ...this.room, settings: { ...s, towerValues: [...s.towerValues] } };
    this.emit();
  }

  private startRound(s: GameSettings) {
    if (this.room.status !== 'lobby' && this.room.status !== 'revealed') throw new Error('round_in_progress');
    const err = this.settingsError(s);
    if (err) throw new Error(err);
    const now = Date.now();
    const round: Round = {
      id: uid(),
      roomId: this.room.id,
      number: this.room.currentRound + 1,
      status: 'active',
      soldiers: s.soldiers,
      towerValues: [...s.towerValues],
      durationSec: s.durationSec,
      rule: s.rule,
      startedAt: iso(now),
      endsAt: iso(now + s.durationSec * 1000),
      resolvedAt: null,
      revealedAt: null,
      submittedCount: 0,
      participantCount: null,
    };
    this.rounds.push(round);
    this.subs.set(round.id, new Map());
    this.room = { ...this.room, status: 'active', currentRound: round.number, settings: { ...s, towerValues: [...s.towerValues] } };
    // schedule bot submissions
    const window = Math.min(s.durationSec * 1000 * 0.7, 22_000);
    for (const p of this.players) {
      const style = this.styles.get(p.id);
      if (!style || style === 'skipper' || p.kicked) continue;
      this.later(1500 + this.rng() * window, () => {
        if (round.status !== 'active' || p.kicked) return;
        if (!this.subs.get(round.id)!.has(p.id)) this.submit(p.id, round.id, botAllocation(style, round.soldiers, round.towerValues, this.rng));
      });
    }
    this.emit();
  }

  private submit(playerId: string, roundId: string, allocation: number[]) {
    const round = this.rounds.find((r) => r.id === roundId);
    if (!round) throw new Error('round_not_found');
    const player = this.players.find((p) => p.id === playerId);
    if (!player) throw new Error('not_in_room');
    if (player.kicked) throw new Error('kicked');
    if (round.status !== 'active' || Date.now() > new Date(round.endsAt).getTime() + 2000) throw new Error('round_closed');
    const err = validateAllocation(allocation, round.towerValues.length, round.soldiers);
    if (err) throw new Error(err);
    const map = this.subs.get(round.id)!;
    if (map.has(playerId)) throw new Error('already_submitted');
    map.set(playerId, { roundId, playerId, allocation: [...allocation], submittedAt: iso(Date.now()) });
    round.submittedCount = map.size;
    player.lastSeen = iso(Date.now());
    if (this.allSubmitted(round)) this.resolve(round);
    else this.emit();
  }

  /** Same rule as private.all_submitted(): active = not kicked and seen recently, or already submitted. */
  private allSubmitted(round: Round) {
    const map = this.subs.get(round.id)!;
    const now = Date.now();
    const active = this.players.filter((p) => !p.kicked && (now - new Date(p.lastSeen).getTime() < 90_000 || map.has(p.id)));
    const done = [...map.keys()].filter((id) => !this.players.find((p) => p.id === id)?.kicked).length;
    return active.length > 0 && done >= active.length;
  }

  private resolveActive() {
    const r = this.activeRound();
    if (r) this.resolve(r);
  }

  private resolve(round: Round) {
    if (round.status !== 'active') return;
    const map = this.subs.get(round.id)!;
    // a draft with at least one soldier counts when time runs out (same as the server)
    for (const [pid, alloc] of this.drafts.get(round.id) ?? []) {
      if (!map.has(pid) && alloc.some((x) => x > 0)) map.set(pid, { roundId: round.id, playerId: pid, allocation: alloc, submittedAt: iso(Date.now()) });
    }
    const live = this.players.filter((p) => !p.kicked);
    const entries = live.map((p) => ({ playerId: p.id, allocation: map.get(p.id)?.allocation ?? null }));
    const { results, matchups } = scoreRound(round.id, entries, round.towerValues, round.rule);
    this.reveals.set(round.id, {
      roundId: round.id,
      submissions: [...map.values()].filter((s) => live.some((p) => p.id === s.playerId)),
      results,
      matchups,
    });
    round.status = 'scored';
    round.resolvedAt = iso(Date.now());
    round.participantCount = entries.filter((e) => e.allocation).length;
    if (this.room.status === 'active') this.room = { ...this.room, status: 'scored' };
    this.emit();
  }

  private applyReveal(round: Round) {
    if (round.status !== 'scored') return;
    round.status = 'revealed';
    round.revealedAt = iso(Date.now());
    const rv = this.reveals.get(round.id)!;
    for (const r of rv.results) {
      const p = this.players.find((x) => x.id === r.playerId);
      if (!p) continue;
      p.totalPoints += r.points;
      p.totalWins += r.wins;
      p.totalDraws += r.draws;
      p.totalLosses += r.losses;
      if (r.submitted) p.roundsPlayed++;
    }
  }

  private reveal() {
    if (this.room.status !== 'scored') throw new Error('nothing_to_reveal');
    const r = [...this.rounds].reverse().find((x) => x.status === 'scored');
    if (r) this.applyReveal(r);
    this.room = { ...this.room, status: 'revealed' };
    this.emit();
  }

  private nextRound() {
    if (this.room.status !== 'revealed') throw new Error('reveal_first');
    this.room = { ...this.room, status: 'lobby' };
    this.emit();
  }

  private closeRoom() {
    this.rounds.filter((r) => r.status === 'active').forEach((r) => this.resolve(r));
    this.rounds.filter((r) => r.status === 'scored').forEach((r) => this.applyReveal(r));
    this.room = { ...this.room, status: 'closed', closedAt: iso(Date.now()) };
    this.emit();
  }

  private kick(playerId: string) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p) throw new Error('player_not_found');
    p.kicked = true;
    const r = this.activeRound();
    if (r) {
      const map = this.subs.get(r.id)!;
      map.delete(playerId);
      r.submittedCount = map.size;
      if (this.allSubmitted(r)) return this.resolve(r);
    }
    this.emit();
  }

  private emit() {
    const players = this.players.map((p) => ({ ...p }));
    const rounds = this.rounds.map((r) => ({ ...r, towerValues: [...r.towerValues] }));
    const room = { ...this.room };
    const flags: Record<string, string[]> = {};
    for (const [rid, map] of this.subs) flags[rid] = [...map.keys()];
    const hostReveals: RoomSnapshot['reveals'] = {};
    const playerReveals: RoomSnapshot['reveals'] = {};
    for (const r of this.rounds) {
      const rv = this.reveals.get(r.id);
      if (!rv) continue;
      hostReveals[r.id] = rv;
      if (r.status === 'revealed') playerReveals[r.id] = rv;
    }
    const mine: Record<string, number[]> = {};
    for (const [rid, map] of this.subs) {
      const s = map.get(this.humanId);
      if (s) mine[rid] = s.allocation;
    }
    const base = { loading: false, error: null, room, players, rounds, connection: 'live' as const, clockOffsetMs: 0 };
    this.hostStore.push({ ...base, flags, reveals: hostReveals, mySubmissions: {}, me: null });
    this.playerStore.push({
      ...base,
      flags: {},
      reveals: playerReveals,
      mySubmissions: mine,
      me: players.find((p) => p.id === this.humanId) ?? null,
    });
  }
}
