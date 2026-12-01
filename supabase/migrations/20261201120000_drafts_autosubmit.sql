-- =====================================================================
-- Colonel Blotto Arena — upgrade 3: partial armies and auto-submit.
--
--   * An army may use FEWER soldiers than the round allows (never more).
--     Unplaced soldiers simply don't fight.
--   * Phones save a secret DRAFT while the student edits (save_draft).
--     When the round ends, any draft with at least one soldier counts as
--     that student's army, even if they never pressed "Deploy".
--   * The round still ends early only when every active player has LOCKED in.
--
-- Run this AFTER the first two files. Safe to run twice.
-- =====================================================================

alter table public.submissions add column if not exists locked boolean not null default true;

create or replace function private.allocation_error(p_alloc int[], p_towers int, p_soldiers int)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v int;
  total bigint := 0;
begin
  if p_alloc is null then return 'missing_allocation'; end if;
  if array_ndims(p_alloc) is distinct from 1 or array_lower(p_alloc, 1) <> 1 then
    return 'malformed_allocation';
  end if;
  if cardinality(p_alloc) <> p_towers then return 'wrong_tower_count'; end if;
  foreach v in array p_alloc loop
    if v is null then return 'missing_value'; end if;
    if v < 0 then return 'negative_value'; end if;
    total := total + v;
  end loop;
  if total > p_soldiers then return 'too_many_soldiers'; end if;
  return null;
end $$;

-- Only LOCKED armies count toward "everyone has submitted".
create or replace function private.all_submitted(p_round_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_room uuid;
  v_active int;
  v_done int;
begin
  select room_id into v_room from public.rounds where id = p_round_id;
  select count(*) into v_active
  from public.players p
  where p.room_id = v_room and not p.kicked
    and (p.last_seen > now() - interval '90 seconds'
         or exists (select 1 from public.submissions s where s.round_id = p_round_id and s.player_id = p.id and s.locked));
  select count(*) into v_done
  from public.submissions s join public.players p on p.id = s.player_id and not p.kicked
  where s.round_id = p_round_id and s.locked;
  return v_active > 0 and v_done >= v_active;
end $$;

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

  -- Drafts: an unlocked army counts as submitted if it placed at least one
  -- soldier (the auto-submit when time runs out). Empty drafts are discarded.
  delete from public.submissions s
   where s.round_id = v_round.id and not s.locked
     and not exists (select 1 from unnest(s.allocation) x where x > 0);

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


-- PLAYER: save (or overwrite) a secret draft while editing.
create or replace function public.save_draft(p_round_id uuid, p_allocation int[])
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_round public.rounds;
  v_player public.players;
  v_err text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_round from public.rounds where id = p_round_id for share;
  if not found then raise exception 'round_not_found'; end if;
  select * into v_player from public.players where room_id = v_round.room_id and user_id = v_uid;
  if not found then raise exception 'not_in_room'; end if;
  if v_player.kicked then raise exception 'kicked'; end if;
  if v_round.status <> 'active' or now() > v_round.ends_at + interval '2 seconds' then
    return json_build_object('ok', false, 'error', 'round_closed');
  end if;
  v_err := private.allocation_error(p_allocation, cardinality(v_round.tower_values), v_round.soldiers);
  if v_err is not null then raise exception '%', v_err; end if;
  insert into public.submissions (round_id, player_id, room_id, allocation, locked)
  values (v_round.id, v_player.id, v_round.room_id, p_allocation, false)
  on conflict (round_id, player_id) do update
     set allocation = excluded.allocation, submitted_at = now()
   where public.submissions.locked = false;
  update public.players set last_seen = now() where id = v_player.id;
  return json_build_object('ok', true);
end $$;

-- PLAYER: lock in an army (any number of soldiers up to the limit). Final.
create or replace function public.submit_strategy(p_round_id uuid, p_allocation int[])
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_round public.rounds;
  v_player public.players;
  v_err text;
  v_resolved boolean := false;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_round from public.rounds where id = p_round_id for update;
  if not found then raise exception 'round_not_found'; end if;
  select * into v_player from public.players where room_id = v_round.room_id and user_id = v_uid;
  if not found then raise exception 'not_in_room'; end if;
  if v_player.kicked then raise exception 'kicked'; end if;
  if v_round.status <> 'active' or now() > v_round.ends_at + interval '2 seconds' then
    raise exception 'round_closed';
  end if;
  v_err := private.allocation_error(p_allocation, cardinality(v_round.tower_values), v_round.soldiers);
  if v_err is not null then raise exception '%', v_err; end if;
  if exists (select 1 from public.submissions where round_id = v_round.id and player_id = v_player.id and locked) then
    raise exception 'already_submitted';
  end if;

  insert into public.submissions (round_id, player_id, room_id, allocation, locked)
  values (v_round.id, v_player.id, v_round.room_id, p_allocation, true)
  on conflict (round_id, player_id) do update
     set allocation = excluded.allocation, submitted_at = now(), locked = true;
  insert into public.submission_flags (round_id, player_id, room_id)
  values (v_round.id, v_player.id, v_round.room_id)
  on conflict do nothing;
  update public.rounds set submitted_count = submitted_count + 1 where id = v_round.id;
  update public.players set last_seen = now() where id = v_player.id;

  if private.all_submitted(v_round.id) then
    v_resolved := private.resolve_round(v_round.id);
  end if;
  return json_build_object('ok', true, 'resolved', v_resolved);
end $$;

revoke all on function public.save_draft(uuid, int[]) from public, anon;
grant execute on function public.save_draft(uuid, int[]) to authenticated;

-- HOST: remove a player; only a LOCKED army was counted in submitted_count.
create or replace function public.kick_player(p_player_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_player public.players;
  v_round public.rounds;
  v_was_locked boolean;
  v_resolved boolean := false;
begin
  select * into v_player from public.players where id = p_player_id;
  if not found then raise exception 'player_not_found'; end if;
  perform private.lock_room_as_host(v_player.room_id);
  update public.players set kicked = true where id = p_player_id;
  select * into v_round from public.rounds
   where room_id = v_player.room_id and status = 'active' order by number desc limit 1 for update;
  if found then
    delete from public.submission_flags where round_id = v_round.id and player_id = p_player_id;
    delete from public.submissions where round_id = v_round.id and player_id = p_player_id
    returning locked into v_was_locked;
    if coalesce(v_was_locked, false) then
      update public.rounds set submitted_count = greatest(submitted_count - 1, 0) where id = v_round.id;
    end if;
    if private.all_submitted(v_round.id) then
      v_resolved := private.resolve_round(v_round.id);
    end if;
  end if;
  return json_build_object('ok', true, 'resolved', v_resolved);
end $$;
