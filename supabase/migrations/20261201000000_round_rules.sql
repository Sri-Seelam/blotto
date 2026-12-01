-- =====================================================================
-- Colonel Blotto Arena — upgrade 2: round rules.
--
--   * A tie now scores 0 for both players (every rule).
--   * New round types: 'standard', 'snowball' (Soldier Snowball),
--     'deadly' (Deadly Defeats), 'bundles' (Bonus Bundles).
--   * Default board: 10 towers worth 1..10.
--
-- Run this AFTER 20261125000000_blotto_arena.sql. Safe to run twice.
-- Scores are still stored doubled (score_a2 = 2 × points) for compatibility.
-- =====================================================================

alter table public.rooms    add column if not exists rule text not null default 'standard';
alter table public.rounds   add column if not exists rule text not null default 'standard';
alter table public.matchups add column if not exists towers text;  -- e.g. 'AABDB…': who held each tower

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rooms_rule_check') then
    alter table public.rooms add constraint rooms_rule_check check (rule in ('standard', 'snowball', 'deadly', 'bundles'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'rounds_rule_check') then
    alter table public.rounds add constraint rounds_rule_check check (rule in ('standard', 'snowball', 'deadly', 'bundles'));
  end if;
end $$;

alter table public.rooms alter column tower_values set default '{1,2,3,4,5,6,7,8,9,10}';

-- ---------------------------------------------------------------------
-- One battle under a rule. Returns each side's points (not doubled) and
-- who held each tower. Mirrors playMatch() in src/lib/scoring.ts.
-- ---------------------------------------------------------------------
create or replace function private.battle(a int[], b int[], v int[], p_rule text,
                                          out sa int, out sb int, out towers text)
language plpgsql immutable set search_path = '' as $$
declare
  n int := cardinality(v);
  ea int[] := a;
  eb int[] := b;
  i int;
  o text;
  bundle record;
  all_a boolean;
  all_b boolean;
  t int;
begin
  sa := 0;
  sb := 0;
  towers := '';
  for i in 1..n loop
    if ea[i] > eb[i] then
      sa := sa + v[i];
      towers := towers || 'A';
      if p_rule = 'snowball' and i < n then ea[i + 1] := ea[i + 1] + ea[i] / 2; end if;  -- int division rounds down
    elsif ea[i] < eb[i] then
      sb := sb + v[i];
      towers := towers || 'B';
      if p_rule = 'snowball' and i < n then eb[i + 1] := eb[i + 1] + eb[i] / 2; end if;
    else
      towers := towers || 'D';  -- tie: 0 for both, nothing moves
    end if;
  end loop;

  if p_rule = 'deadly' then
    for i in 1..n - 1 loop
      o := substr(towers, i, 2);
      if o = 'BB' then sa := sa - 5; end if;
      if o = 'AA' then sb := sb - 5; end if;
    end loop;
  end if;

  if p_rule = 'bundles' then
    for bundle in
      select * from (values (array[1, 2, 4, 8], 20), (array[2, 3, 5, 7], 25), (array[1, 2, 3, 5, 8], 35)) as x(ts, bonus)
    loop
      if (select max(x) from unnest(bundle.ts) x) > n then continue; end if;
      all_a := true;
      all_b := true;
      foreach t in array bundle.ts loop
        if substr(towers, t, 1) <> 'A' then all_a := false; end if;
        if substr(towers, t, 1) <> 'B' then all_b := false; end if;
      end loop;
      if all_a then sa := sa + bundle.bonus; end if;
      if all_b then sb := sb + bundle.bonus; end if;
    end loop;
  end if;
end $$;

create or replace function private.rule_error(p_rule text)
returns text language sql immutable set search_path = '' as $$
  select case when p_rule in ('standard', 'snowball', 'deadly', 'bundles') then null else 'invalid_rule' end;
$$;

-- ---------------------------------------------------------------------
-- Scoring, rewritten to use private.battle().
-- ---------------------------------------------------------------------
create or replace function private.resolve_round(p_round_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_round public.rounds;
  v_towers int;
  v_participants int;
begin
  select * into v_round from public.rounds where id = p_round_id for update;
  if not found or v_round.status <> 'active' then
    return false;
  end if;
  v_towers := cardinality(v_round.tower_values);

  insert into public.matchups (round_id, room_id, player_a, player_b, score_a2, score_b2, result, towers)
  select v_round.id, v_round.room_id, a.player_id, b.player_id, 2 * bt.sa, 2 * bt.sb,
         case when bt.sa > bt.sb then 'A' when bt.sa < bt.sb then 'B' else 'D' end, bt.towers
  from public.submissions a
  join public.players pa on pa.id = a.player_id and not pa.kicked
  join public.submissions b on b.round_id = a.round_id and a.player_id < b.player_id
  join public.players pb on pb.id = b.player_id and not pb.kicked
  cross join lateral private.battle(a.allocation, b.allocation, v_round.tower_values, v_round.rule) bt
  where a.round_id = v_round.id;

  with parts as (
    select s.player_id
    from public.submissions s
    join public.players p on p.id = s.player_id and not p.kicked
    where s.round_id = v_round.id
  ),
  m as (
    select player_a as pid, (result = 'A')::int as w, (result = 'D')::int as d, (result = 'B')::int as l, score_a2 as pts2
    from public.matchups where round_id = v_round.id
    union all
    select player_b, (result = 'B')::int, (result = 'D')::int, (result = 'A')::int, score_b2
    from public.matchups where round_id = v_round.id
  ),
  agg as (
    select pid, sum(w)::int as w, sum(d)::int as d, sum(l)::int as l, sum(pts2)::int as pts2, count(*)::int as n
    from m group by pid
  ),
  mt as (
    select mm.player_a as pid, g.i, substr(mm.towers, g.i, 1) as o, 'A' as me
    from public.matchups mm cross join generate_subscripts(v_round.tower_values, 1) as g(i)
    where mm.round_id = v_round.id
    union all
    select mm.player_b, g.i, substr(mm.towers, g.i, 1), 'B'
    from public.matchups mm cross join generate_subscripts(v_round.tower_values, 1) as g(i)
    where mm.round_id = v_round.id
  ),
  tw as (
    select pid, i, (count(*) filter (where o = me))::int as won, (count(*) filter (where o = 'D'))::int as tied
    from mt group by pid, i
  ),
  twa as (
    select pid, array_agg(won order by i) as won, array_agg(tied order by i) as tied from tw group by pid
  )
  insert into public.round_results
    (round_id, room_id, player_id, submitted, wins, draws, losses, matches, points,
     tower_points2, tower_wins, tower_ties)
  select v_round.id, v_round.room_id, p.id, (pa.player_id is not null),
         coalesce(agg.w, 0), coalesce(agg.d, 0), coalesce(agg.l, 0), coalesce(agg.n, 0),
         coalesce(3 * agg.w + agg.d, 0),
         coalesce(agg.pts2, 0),
         coalesce(twa.won, array_fill(0, array[v_towers])),
         coalesce(twa.tied, array_fill(0, array[v_towers]))
  from public.players p
  left join parts pa on pa.player_id = p.id
  left join agg on agg.pid = p.id
  left join twa on twa.pid = p.id
  where p.room_id = v_round.room_id and not p.kicked;

  select count(*) into v_participants
  from public.submissions s join public.players p on p.id = s.player_id and not p.kicked
  where s.round_id = v_round.id;

  update public.rounds
     set status = 'scored', resolved_at = now(), participant_count = v_participants
   where id = v_round.id;
  update public.rooms set status = 'scored'
   where id = v_round.room_id and status = 'active';
  return true;
end $$;

-- ---------------------------------------------------------------------
-- RPCs that now take a rule (old versions replaced).
-- ---------------------------------------------------------------------
drop function if exists public.create_room(int, int[], int);
drop function if exists public.update_settings(uuid, int, int[], int);
drop function if exists public.start_round(uuid, int, int[], int);

create or replace function public.create_room(
  p_soldiers int default 100,
  p_tower_values int[] default '{1,2,3,4,5,6,7,8,9,10}',
  p_duration int default 90,
  p_rule text default 'standard'
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_err text;
  v_room public.rooms;
  v_key text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  v_err := coalesce(private.settings_error(p_soldiers, p_tower_values, p_duration), private.rule_error(p_rule));
  if v_err is not null then raise exception '%', v_err; end if;
  if (select count(*) from public.rooms where host_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_rooms';
  end if;
  loop
    begin
      insert into public.rooms (code, host_id, soldiers, tower_values, round_duration, rule)
      values (private.gen_code(), v_uid, p_soldiers, p_tower_values, p_duration, p_rule)
      returning * into v_room;
      exit;
    exception when unique_violation then
    end;
  end loop;
  v_key := upper(encode(extensions.gen_random_bytes(5), 'hex'));
  insert into private.host_secrets (room_id, key_hash)
  values (v_room.id, extensions.crypt(v_key, extensions.gen_salt('bf', 6)));
  return json_build_object('room_id', v_room.id, 'code', v_room.code, 'recovery_key', v_key);
end $$;

create or replace function public.update_settings(p_room_id uuid, p_soldiers int, p_tower_values int[], p_duration int,
                                                  p_rule text default 'standard')
returns void language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms; v_err text;
begin
  v_room := private.lock_room_as_host(p_room_id);
  if v_room.status in ('active', 'closed') then raise exception 'cannot_change_now'; end if;
  v_err := coalesce(private.settings_error(p_soldiers, p_tower_values, p_duration), private.rule_error(p_rule));
  if v_err is not null then raise exception '%', v_err; end if;
  update public.rooms
     set soldiers = p_soldiers, tower_values = p_tower_values, round_duration = p_duration, rule = p_rule
   where id = p_room_id;
end $$;

create or replace function public.start_round(p_room_id uuid, p_soldiers int, p_tower_values int[], p_duration int,
                                              p_rule text default 'standard')
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms;
  v_err text;
  v_round public.rounds;
begin
  v_room := private.lock_room_as_host(p_room_id);
  if v_room.status not in ('lobby', 'revealed') then raise exception 'round_in_progress'; end if;
  v_err := coalesce(private.settings_error(p_soldiers, p_tower_values, p_duration), private.rule_error(p_rule));
  if v_err is not null then raise exception '%', v_err; end if;

  update public.rooms
     set soldiers = p_soldiers, tower_values = p_tower_values, round_duration = p_duration, rule = p_rule,
         current_round = current_round + 1, status = 'active'
   where id = p_room_id;

  insert into public.rounds (room_id, number, soldiers, tower_values, duration_seconds, started_at, ends_at, rule)
  values (p_room_id, v_room.current_round + 1, p_soldiers, p_tower_values, p_duration,
          now(), now() + make_interval(secs => p_duration), p_rule)
  returning * into v_round;

  return json_build_object('round_id', v_round.id, 'number', v_round.number, 'ends_at', v_round.ends_at);
end $$;

revoke all on function private.battle(int[], int[], int[], text), private.rule_error(text) from public, anon, authenticated;
revoke all on function
  public.create_room(int, int[], int, text),
  public.update_settings(uuid, int, int[], int, text),
  public.start_round(uuid, int, int[], int, text)
from public, anon;
grant execute on function
  public.create_room(int, int[], int, text),
  public.update_settings(uuid, int, int[], int, text),
  public.start_round(uuid, int, int[], int, text)
to authenticated;
