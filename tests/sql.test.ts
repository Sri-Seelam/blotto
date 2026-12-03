/**
 * Runs the real Supabase migration inside PGlite (Postgres compiled to WASM)
 * with small shims for Supabase's auth schema and roles, then plays full
 * rounds as different users to verify scoring, validation and secrecy.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { scoreRound } from '../src/lib/scoring';
import { botAllocation, BOT_STYLES, randomAllocation, seededRng } from '../src/lib/strategies';
import { playMatch } from '../src/lib/scoring';

let db: PGlite;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOST = uuid(1);
const HOST2 = uuid(2);
const OUTSIDER = uuid(3);
const P = Array.from({ length: 12 }, (_, i) => uuid(100 + i));
const arr = (a: number[]) => `{${a.join(',')}}`;

async function as<T = any>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role authenticated');
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
    const r = await tx.query<T>(sql, params);
    return r.rows;
  });
}
async function rpc<T = any>(uid: string | null, fn: string, args: unknown[] = []): Promise<T> {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ');
  const rows = await as<{ r: T }>(uid, `select public.${fn}(${ph}) as r`, args);
  return rows[0].r;
}
async function fails(p: Promise<unknown>, message: RegExp) {
  await expect(p).rejects.toThrow(message);
}
const su = async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

let roomId = '';
let code = '';
let recoveryKey = '';
const pins: string[] = [];
const playerIds: string[] = [];

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    create schema extensions;
    grant usage on schema extensions to anon, authenticated;
    create publication supabase_realtime;
  `);
  await db.exec(readFileSync('supabase/migrations/20261125000000_blotto_arena.sql', 'utf8'));
  const upgrade = readFileSync('supabase/migrations/20261201000000_round_rules.sql', 'utf8');
  await db.exec(upgrade);
  await db.exec(upgrade); // the upgrade must be safe to run twice
  const drafts = readFileSync('supabase/migrations/20261201120000_drafts_autosubmit.sql', 'utf8');
  await db.exec(drafts);
  await db.exec(drafts);
  const mult = readFileSync('supabase/migrations/20261203000000_multiplicative.sql', 'utf8');
  await db.exec(mult);
  await db.exec(mult);
}, 60_000);

async function compareWithEngine(roundId: string, values: number[]) {
  const [{ rule }] = await su<any>(`select rule from rounds where id = $1`, [roundId]);
  const results = await su<any>(`select * from round_results where round_id = $1`, [roundId]);
  const subs = await su<any>(`select player_id, allocation from submissions s join players p on p.id = s.player_id where round_id = $1 and not p.kicked`, [roundId]);
  const matchups = await su<any>(`select * from matchups where round_id = $1`, [roundId]);
  const entries = results.map((r: any) => ({
    playerId: r.player_id,
    allocation: subs.find((s: any) => s.player_id === r.player_id)?.allocation ?? null,
  }));
  const engine = scoreRound(roundId, entries, values, rule);
  expect(matchups.length).toBe(engine.matchups.length);
  for (const m of engine.matchups) {
    const db_m = matchups.find((x: any) => x.player_a === m.playerA && x.player_b === m.playerB);
    expect(db_m, 'matchup exists').toBeTruthy();
    expect([db_m.score_a2, db_m.score_b2, db_m.result]).toEqual([m.scoreA2, m.scoreB2, m.result]);
  }
  for (const e of engine.results) {
    const r = results.find((x: any) => x.player_id === e.playerId);
    expect({
      submitted: r.submitted, wins: r.wins, draws: r.draws, losses: r.losses, matches: r.matches,
      points: r.points, towerPoints2: r.tower_points2, towerWins: r.tower_wins, towerTies: r.tower_ties,
    }).toEqual({
      submitted: e.submitted, wins: e.wins, draws: e.draws, losses: e.losses, matches: e.matches,
      points: e.points, towerPoints2: e.towerPoints2, towerWins: e.towerWins, towerTies: e.towerTies,
    });
  }
  return { results, engine };
}

describe('Supabase migration', () => {
  it('host creates a room with a 6-character code', async () => {
    await fails(rpc(null, 'create_room', [100, arr([1, 2, 3, 4, 5]), 60]), /not_authenticated/);
    const r = await rpc(HOST, 'create_room', [100, arr([1, 2, 3, 4, 5]), 60]);
    expect(r.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    roomId = r.room_id;
    code = r.code;
    recoveryKey = r.recovery_key;
    expect((await as(HOST, 'select * from rooms')).length).toBe(1);
    expect((await as(OUTSIDER, 'select * from rooms')).length).toBe(0);
  });

  it('players join with a nickname; duplicates and bad codes are refused', async () => {
    for (let i = 0; i < 12; i++) {
      const r = await rpc(P[i], 'join_room', [code.toLowerCase(), `  Player   ${i + 1} `]);
      expect(r.nickname).toBe(`Player ${i + 1}`);
      expect(r.pin).toMatch(/^\d{4}$/);
      pins.push(r.pin);
      playerIds.push(r.player_id);
    }
    const again = await rpc(P[0], 'join_room', [code, 'Whatever']);
    expect(again.reconnected).toBe(true);
    expect(again.player_id).toBe(playerIds[0]);
    await fails(rpc(OUTSIDER, 'join_room', [code, 'player 1']), /nickname_taken/);
    await fails(rpc(OUTSIDER, 'join_room', ['ZZZZZZ', 'Bob']), /room_not_found/);
    await fails(rpc(OUTSIDER, 'join_room', [code, '   ']), /invalid_nickname/);
    expect((await as(P[3], 'select * from players')).length).toBe(12);
    expect((await as(OUTSIDER, 'select * from players')).length).toBe(0);
  });

  it('only the host controls the game', async () => {
    await fails(rpc(P[0], 'start_round', [roomId, 100, arr([1, 2, 3, 4, 5]), 60]), /not_host/);
    await fails(rpc(HOST, 'start_round', [roomId, 100, arr([0, 2, 3]), 60]), /invalid_tower_value/);
    await fails(rpc(HOST, 'start_round', [roomId, 100, arr(Array(11).fill(1)), 60]), /invalid_tower_count/);
    await fails(rpc(HOST, 'start_round', [roomId, 5, arr([1, 2, 3]), 60]), /invalid_soldiers/);
    const r = await rpc(HOST, 'start_round', [roomId, 100, arr([1, 2, 3, 4, 5]), 60]);
    expect(r.number).toBe(1);
    await fails(rpc(HOST, 'start_round', [roomId, 100, arr([1, 2, 3, 4, 5]), 60]), /round_in_progress/);
  });

  it('validates every submission on the server', async () => {
    const [round] = await as<any>(P[0], 'select * from rounds');
    const id = round.id;
    await fails(rpc(P[0], 'submit_strategy', [id, arr([20, 20, 20, 20, 21])]), /too_many_soldiers/);
    await fails(rpc(P[0], 'submit_strategy', [id, arr([-1, 21, 20, 20, 40])]), /negative_value/);
    await fails(rpc(P[0], 'submit_strategy', [id, arr([25, 25, 25, 25])]), /wrong_tower_count/);
    await fails(rpc(P[0], 'submit_strategy', [id, '{{50,50},{0,0}}']), /malformed_allocation/);
    await fails(rpc(P[0], 'submit_strategy', [id, '{20,20,20,20,NULL}']), /missing_value/);
    await fails(rpc(OUTSIDER, 'submit_strategy', [id, arr([20, 20, 20, 20, 20])]), /not_in_room/);

    const rng = seededRng(42);
    for (let i = 0; i < 10; i++) {
      const a = botAllocation(BOT_STYLES[i % BOT_STYLES.length], 100, [1, 2, 3, 4, 5], rng);
      const r = await rpc(P[i], 'submit_strategy', [id, arr(a)]);
      expect(r.resolved).toBe(false); // players 11 and 12 are still active
    }
    await fails(rpc(P[0], 'submit_strategy', [id, arr([20, 20, 20, 20, 20])]), /already_submitted/);
    const [after] = await as<any>(P[5], 'select submitted_count from rounds');
    expect(after.submitted_count).toBe(10);
  });

  it('keeps armies secret while the round runs', async () => {
    const mine = await as<any>(P[0], 'select * from submissions');
    expect(mine.length).toBe(1);
    expect(mine[0].player_id).toBe(playerIds[0]);
    expect((await as(HOST, 'select * from submissions')).length).toBe(0);
    expect((await as(P[0], 'select * from submission_flags')).length).toBe(10); // who, not what
    await fails(as(P[0], `insert into submissions (round_id, player_id, room_id, allocation) select id, $1, room_id, '{100,0,0,0,0}' from rounds`, [playerIds[11]]), /permission denied/);
    await fails(as(P[0], `update players set total_points = 999`), /permission denied/);
    await fails(as(P[0], `update rounds set ends_at = now() + interval '1 hour'`), /permission denied/);
    await fails(as(P[0], `select * from private.player_secrets`), /permission denied/);
    await fails(as(P[0], `select private.resolve_round(id) from rounds`), /permission denied/);
  });

  it('resolves at the deadline and scores exactly like the TypeScript engine', async () => {
    const t = await rpc(P[1], 'tick_round', [roomId]);
    expect(t.resolved).toBe(false); // timer still running
    await su(`update rounds set ends_at = now() - interval '5 seconds' where room_id = $1`, [roomId]);
    const [round] = await su<any>(`select id from rounds where room_id = $1 and number = 1`, [roomId]);
    await fails(rpc(P[10], 'submit_strategy', [round.id, arr([20, 20, 20, 20, 20])]), /round_closed/);
    const t2 = await rpc(P[1], 'tick_round', [roomId]);
    expect(t2.resolved).toBe(true);
    expect((await rpc(HOST, 'tick_round', [roomId])).resolved).toBe(false); // idempotent

    const { results } = await compareWithEngine(round.id, [1, 2, 3, 4, 5]);
    expect(results.length).toBe(12);
    const missing = results.filter((r: any) => !r.submitted);
    expect(missing.length).toBe(2);
    missing.forEach((r: any) => expect(r.points).toBe(0));
  });

  it('host sees results first; players only after the reveal', async () => {
    expect((await as(P[0], 'select * from round_results')).length).toBe(0);
    expect((await as(P[0], 'select * from matchups')).length).toBe(0);
    expect((await as(P[0], 'select * from submissions')).length).toBe(1);
    expect((await as(HOST, 'select * from round_results')).length).toBe(12);
    expect((await as(HOST, 'select * from submissions')).length).toBe(10);
    const [beforeReveal] = await as<any>(P[0], 'select total_points from players where id = $1', [playerIds[0]]);
    expect(beforeReveal.total_points).toBe(0);

    await fails(rpc(P[0], 'reveal_round', [roomId]), /not_host/);
    await rpc(HOST, 'reveal_round', [roomId]);
    expect((await as(P[0], 'select * from submissions')).length).toBe(10);
    expect((await as(P[0], 'select * from round_results')).length).toBe(12);
    expect((await as(P[0], 'select * from matchups')).length).toBe(45);
    expect((await as(OUTSIDER, 'select * from submissions')).length).toBe(0);

    const players = await su<any>(`select p.id, p.total_points, rr.points from players p join round_results rr on rr.player_id = p.id`);
    players.forEach((p: any) => expect(p.total_points).toBe(p.points));
    await fails(rpc(HOST, 'reveal_round', [roomId]), /nothing_to_reveal/);
  });

  it('auto-resolves when every active player has submitted; kicked players are excluded', async () => {
    await rpc(HOST, 'next_round', [roomId]);
    await rpc(HOST, 'start_round', [roomId, 50, arr([2, 3, 7]), 120]);
    const [round] = await su<any>(`select * from rounds where room_id = $1 and number = 2`, [roomId]);
    await su(`update players set last_seen = now()`);
    expect((await rpc(P[11], 'submit_strategy', [round.id, arr([10, 10, 30])])).resolved).toBe(false);
    await fails(rpc(P[0], 'kick_player', [playerIds[11]]), /not_host/);
    await rpc(HOST, 'kick_player', [playerIds[11]]);
    const [r2] = await su<any>(`select submitted_count from rounds where id = $1`, [round.id]);
    expect(r2.submitted_count).toBe(0);
    expect((await as(P[11], 'select * from rooms')).length).toBe(0);
    expect((await rpc(P[11], 'my_player', [code])).kicked).toBe(true);
    await fails(rpc(P[11], 'join_room', [code, 'Sneaky']), /kicked/);

    await fails(rpc(P[0], 'submit_strategy', [round.id, arr([20, 20, 20, 20, 20])]), /wrong_tower_count/);
    const rng = seededRng(7);
    let resolved = false;
    for (let i = 0; i < 11; i++) {
      const a = randomAllocation(50, 3, rng);
      const r = await rpc(P[i], 'submit_strategy', [round.id, arr(a)]);
      resolved = r.resolved;
      expect(resolved).toBe(i === 10);
    }
    const { results } = await compareWithEngine(round.id, [2, 3, 7]);
    expect(results.length).toBe(11);
  });

  it('scores tie-heavy games exactly (half points)', async () => {
    await rpc(HOST, 'reveal_round', [roomId]);
    await rpc(HOST, 'start_round', [roomId, 12, arr([1, 1, 2]), 60]); // allowed straight from "revealed"
    const [round] = await su<any>(`select * from rounds where room_id = $1 and number = 3`, [roomId]);
    await su(`update players set last_seen = now()`);
    const rng = seededRng(99);
    for (let i = 0; i < 9; i++) await rpc(P[i], 'submit_strategy', [round.id, arr(randomAllocation(12, 3, rng))]);
    await rpc(HOST, 'end_round', [roomId]);
    const { results } = await compareWithEngine(round.id, [1, 1, 2]);
    expect(results.some((r: any) => r.draws > 0)).toBe(true);
  });

  it('scores every round rule exactly like the TypeScript engine (10 towers)', async () => {
    const V10 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    await rpc(HOST, 'reveal_round', [roomId]);
    await fails(rpc(HOST, 'start_round', [roomId, 100, arr(V10), 60, 'chaos']), /invalid_rule/);
    const rng = seededRng(2026);
    let n = 3;
    for (const rule of ['standard', 'snowball', 'deadly', 'bundles', 'multiply']) {
      await rpc(HOST, 'reveal_round', [roomId]).catch(() => {});
      await rpc(HOST, 'start_round', [roomId, 100, arr(V10), 60, rule]);
      n++;
      const [round] = await su<any>(`select * from rounds where room_id = $1 and number = $2`, [roomId, n]);
      expect(round.rule).toBe(rule);
      await su(`update players set last_seen = now()`);
      for (let i = 0; i < 10; i++) {
        // mix of random armies and a few identical ones to force ties
        const a = i < 2 ? [10, 10, 10, 10, 10, 10, 10, 10, 10, 10] : randomAllocation(100, 10, rng);
        await rpc(P[i], 'submit_strategy', [round.id, arr(a)]);
      }
      await rpc(HOST, 'end_round', [roomId]);
      await compareWithEngine(round.id, V10);
      // per-tower outcome strings match too
      const ms = await su<any>(`select m.towers, sa.allocation a, sb.allocation b from matchups m
        join submissions sa on sa.round_id = m.round_id and sa.player_id = m.player_a
        join submissions sb on sb.round_id = m.round_id and sb.player_id = m.player_b where m.round_id = $1`, [round.id]);
      for (const m of ms) expect(m.towers).toBe(playMatch(m.a, m.b, V10, rule as any).towers.join(''));
      // identical armies tie on every tower: 0 points each
      const [same] = await su<any>(`select score_a2, score_b2 from matchups m
        join submissions sa on sa.round_id = m.round_id and sa.player_id = m.player_a
        join submissions sb on sb.round_id = m.round_id and sb.player_id = m.player_b
        where m.round_id = $1 and sa.allocation = sb.allocation`, [round.id]);
      expect([same.score_a2, same.score_b2]).toEqual([0, 0]);
    }
    // the Deadly Defeats example from the rules: lose towers 2, 3, 4, 7, 8 → −15
    const [ex] = await su<any>(`select * from private.battle('{10,0,0,0,10,10,0,0,10,10}', '{0,5,5,5,0,0,5,5,0,0}', '{1,2,3,4,5,6,7,8,9,10}', 'deadly')`);
    expect([ex.sa, ex.sb, ex.towers]).toEqual([31 - 15, 24 - 10, 'ABBBAABBAA']);
    // Multiplicative Mayhem example from the rules: win towers 2, 5 and 10 → 100
    const [mx] = await su<any>(`select * from private.battle('{0,9,0,0,9,0,0,0,0,9}', '{1,0,1,1,0,1,1,1,1,0}', '{1,2,3,4,5,6,7,8,9,10}', 'multiply')`);
    expect([mx.sa, mx.sb]).toEqual([2 * 5 * 10, 1 * 3 * 4 * 6 * 7 * 8 * 9]);
  });

  it('partial armies, secret drafts, and auto-submit at the deadline', async () => {
    const V10 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    await rpc(HOST, 'reveal_round', [roomId]);
    await rpc(HOST, 'start_round', [roomId, 100, arr(V10), 60, 'standard']);
    const [round] = await su<any>(`select * from rounds where room_id = $1 and status = 'active'`, [roomId]);
    await su(`update players set last_seen = now()`);
    const half = [5, 5, 5, 5, 5, 5, 5, 5, 5, 5]; // 50 of 100 soldiers

    expect(await rpc(P[0], 'save_draft', [round.id, arr(half)])).toMatchObject({ ok: true });
    expect(await rpc(P[0], 'save_draft', [round.id, arr([10, 0, 0, 0, 0, 0, 0, 0, 0, 30])])).toMatchObject({ ok: true }); // overwrite
    await fails(rpc(P[0], 'save_draft', [round.id, arr([60, 60, 0, 0, 0, 0, 0, 0, 0, 0])]), /too_many_soldiers/);
    await rpc(P[1], 'save_draft', [round.id, arr(new Array(10).fill(0))]); // empty draft
    await rpc(P[2], 'save_draft', [round.id, arr(half)]);
    await rpc(P[2], 'submit_strategy', [round.id, arr([0, 0, 0, 0, 0, 0, 0, 0, 50, 50])]); // lock replaces draft
    expect((await rpc(P[3], 'submit_strategy', [round.id, arr(half)])).resolved).toBe(false); // partial lock-in

    // drafts are secret and don't count as "deployed"
    expect((await as(HOST, 'select * from submissions where round_id = $1', [round.id])).length).toBe(0);
    expect((await as<any>(P[0], 'select locked from submissions where round_id = $1', [round.id]))[0].locked).toBe(false);
    expect((await as(P[5], 'select * from submission_flags where round_id = $1', [round.id])).length).toBe(2);
    expect((await su<any>(`select submitted_count from rounds where id = $1`, [round.id]))[0].submitted_count).toBe(2);
    expect(await rpc(P[2], 'save_draft', [round.id, arr(half)])).toMatchObject({ ok: true }); // ignored after lock

    // time runs out
    await su(`update rounds set ends_at = now() - interval '5 seconds' where id = $1`, [round.id]);
    expect(await rpc(P[0], 'save_draft', [round.id, arr(half)])).toMatchObject({ ok: false, error: 'round_closed' });
    expect((await rpc(P[4], 'tick_round', [roomId])).resolved).toBe(true);
    const res = await su<any>(`select r.player_id, r.submitted, s.allocation from round_results r
      left join submissions s on s.round_id = r.round_id and s.player_id = r.player_id where r.round_id = $1`, [round.id]);
    const of = (i: number) => res.find((r: any) => r.player_id === playerIds[i]);
    expect(of(0)).toMatchObject({ submitted: true, allocation: [10, 0, 0, 0, 0, 0, 0, 0, 0, 30] }); // auto-submitted draft
    expect(of(1)).toMatchObject({ submitted: false, allocation: null }); // empty draft discarded
    expect(of(2)).toMatchObject({ submitted: true, allocation: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50] });
    expect(of(3)).toMatchObject({ submitted: true, allocation: half });
    await compareWithEngine(round.id, V10);
  });

  it('PIN rejoin moves a player (and their score) to a new device; brute force is locked out', async () => {
    const NEW1 = uuid(900);
    for (let k = 0; k < 5; k++) {
      const bad = await rpc(NEW1, 'rejoin_room', [code, 'Player 1', pins[0] === '0000' ? '1111' : '0000']);
      expect(bad).toMatchObject({ ok: false, error: 'wrong_pin' });
    }
    expect(await rpc(NEW1, 'rejoin_room', [code, 'Player 1', pins[0]])).toMatchObject({ ok: false, error: 'too_many_attempts' });

    const NEW2 = uuid(901);
    const ok = await rpc(NEW2, 'rejoin_room', [code, 'player 2', pins[1]]);
    expect(ok).toMatchObject({ ok: true, player_id: playerIds[1] });
    expect(await rpc(P[1], 'my_player', [code])).toBeNull();
    expect((await rpc(NEW2, 'my_player', [code])).player_id).toBe(playerIds[1]);
  });

  it('host can recover the room on another device and close it', async () => {
    expect(await rpc(HOST2, 'reclaim_host', [code, 'WRONGKEY'])).toMatchObject({ ok: false, error: 'wrong_key' });
    expect(await rpc(HOST2, 'reclaim_host', [code, recoveryKey.toLowerCase()])).toMatchObject({ ok: true });
    await fails(rpc(HOST, 'reveal_round', [roomId]), /not_host/);
    await rpc(HOST2, 'close_room', [roomId]);
    const [room] = await su<any>(`select status from rooms where id = $1`, [roomId]);
    expect(room.status).toBe('closed');
    const rounds = await su<any>(`select status from rounds where room_id = $1 order by number`, [roomId]);
    expect(rounds.every((r: any) => r.status === 'revealed')).toBe(true);
    await fails(rpc(OUTSIDER, 'join_room', [code, 'Late']), /room_not_found/);
  });
});
