-- =====================================================================
-- Colonel Blotto Arena — database schema, security policies and
-- server functions for Supabase (Postgres 15+).
--
-- Design principles
--   * Clients NEVER write tables directly. Every write goes through a
--     SECURITY DEFINER function below that validates the caller and input.
--   * Strategies stay secret: a player can read only their own submission
--     until the host reveals the round; the host can read them only after
--     the round has closed.
--   * Scoring is done here, in the database, in one transaction.
--   * Tower points are stored DOUBLED (integers) so half points for ties are
--     exact: a 5-point tower tie gives each side 5 "half points".
--
-- Requires: Authentication → Sign In / Providers → "Allow anonymous sign-ins".
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table if not exists public.rooms (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_id         uuid not null,
  status          text not null default 'lobby'
                  check (status in ('lobby', 'active', 'scored', 'revealed', 'closed')),
  current_round   int  not null default 0,
  -- settings for the NEXT round (each round keeps its own copy)
  soldiers        int  not null default 100,
  tower_values    int[] not null default '{1,2,3,4,5}',
  round_duration  int  not null default 90,
  max_players     int  not null default 60 check (max_players between 2 and 200),
  created_at      timestamptz not null default now(),
  closed_at       timestamptz
);

create table if not exists public.players (
  id             uuid primary key default gen_random_uuid(),
  room_id        uuid not null references public.rooms (id) on delete cascade,
  user_id        uuid not null,
  nickname       text not null check (char_length(nickname) between 1 and 20),
  kicked         boolean not null default false,
  total_points   int not null default 0,
  total_wins     int not null default 0,
  total_draws    int not null default 0,
  total_losses   int not null default 0,
  rounds_played  int not null default 0,
  joined_at      timestamptz not null default now(),
  last_seen      timestamptz not null default now(),
  unique (room_id, user_id)
);
create unique index if not exists players_room_nickname_idx on public.players (room_id, lower(nickname));

create table if not exists public.rounds (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references public.rooms (id) on delete cascade,
  number            int  not null,
  status            text not null default 'active' check (status in ('active', 'scored', 'revealed')),
  soldiers          int  not null,
  tower_values      int[] not null,
  duration_seconds  int  not null,
  started_at        timestamptz not null default now(),
  ends_at           timestamptz not null,
  resolved_at       timestamptz,
  revealed_at       timestamptz,
  submitted_count   int  not null default 0,
  participant_count int,
  unique (room_id, number)
);
create index if not exists rounds_room_idx on public.rounds (room_id, number);

-- Secret: the actual armies.
create table if not exists public.submissions (
  round_id      uuid not null references public.rounds (id) on delete cascade,
  player_id     uuid not null references public.players (id) on delete cascade,
  room_id       uuid not null references public.rooms (id) on delete cascade,
  allocation    int[] not null,
  submitted_at  timestamptz not null default now(),
  primary key (round_id, player_id)
);
create index if not exists submissions_room_idx on public.submissions (room_id);

-- Public: only the fact that someone has submitted (for "23/35 ready").
create table if not exists public.submission_flags (
  round_id      uuid not null references public.rounds (id) on delete cascade,
  player_id     uuid not null references public.players (id) on delete cascade,
  room_id       uuid not null references public.rooms (id) on delete cascade,
  submitted_at  timestamptz not null default now(),
  primary key (round_id, player_id)
);
create index if not exists submission_flags_room_idx on public.submission_flags (room_id);

-- Every pairing of the round-robin. Scores are doubled tower points.
create table if not exists public.matchups (
  round_id  uuid not null references public.rounds (id) on delete cascade,
  room_id   uuid not null references public.rooms (id) on delete cascade,
  player_a  uuid not null references public.players (id) on delete cascade,
  player_b  uuid not null references public.players (id) on delete cascade,
  score_a2  int  not null,
  score_b2  int  not null,
  result    text not null check (result in ('A', 'B', 'D')),
  primary key (round_id, player_a, player_b),
  check (player_a < player_b)
);
create index if not exists matchups_room_idx on public.matchups (room_id);

-- Per-player summary of a round.
create table if not exists public.round_results (
  round_id       uuid not null references public.rounds (id) on delete cascade,
  room_id        uuid not null references public.rooms (id) on delete cascade,
  player_id      uuid not null references public.players (id) on delete cascade,
  submitted      boolean not null,
  wins           int not null default 0,
  draws          int not null default 0,
  losses         int not null default 0,
  matches        int not null default 0,
  points         int not null default 0,      -- leaderboard points: 3 per win, 1 per draw
  tower_points2  int not null default 0,      -- sum of doubled tower points over all matchups
  tower_wins     int[] not null default '{}', -- per tower: opponents beaten outright on that tower
  tower_ties     int[] not null default '{}', -- per tower: opponents tied on that tower
  primary key (round_id, player_id)
);
create index if not exists round_results_room_idx on public.round_results (room_id);

-- Private secrets (schema "private" is not exposed through the API).
create table if not exists private.player_secrets (
  player_id        uuid primary key references public.players (id) on delete cascade,
  pin_hash         text not null,
  failed_attempts  int not null default 0,
  locked_until     timestamptz
);

create table if not exists private.host_secrets (
  room_id          uuid primary key references public.rooms (id) on delete cascade,
  key_hash         text not null,
  failed_attempts  int not null default 0,
  locked_until     timestamptz
);

alter table public.rooms            enable row level security;
alter table public.players          enable row level security;
alter table public.rounds           enable row level security;
alter table public.submissions      enable row level security;
alter table public.submission_flags enable row level security;
alter table public.matchups         enable row level security;
alter table public.round_results    enable row level security;
alter table private.player_secrets  enable row level security;
alter table private.host_secrets    enable row level security;

-- ---------------------------------------------------------------------
-- Helper functions (private)
-- ---------------------------------------------------------------------

create or replace function private.is_host(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rooms r where r.id = p_room and r.host_id = auth.uid());
$$;

create or replace function private.is_member(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.players p
    where p.room_id = p_room and p.user_id = auth.uid() and not p.kicked
  );
$$;

create or replace function private.round_status(p_round uuid)
returns text language sql stable security definer set search_path = '' as $$
  select r.status from public.rounds r where r.id = p_round;
$$;

create or replace function private.gen_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no I, O, 0, 1
  bytes bytea;
  c text;
  i int;
begin
  loop
    bytes := extensions.gen_random_bytes(6);
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, 1 + (get_byte(bytes, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.rooms where code = c);
  end loop;
  return c;
end $$;

-- Returns an error code, or NULL when the allocation is valid.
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
  if total <> p_soldiers then return 'wrong_total'; end if;
  return null;
end $$;

create or replace function private.settings_error(p_soldiers int, p_values int[], p_duration int)
returns text language plpgsql immutable set search_path = '' as $$
declare v int;
begin
  if p_soldiers is null or p_soldiers < 10 or p_soldiers > 1000 then return 'invalid_soldiers'; end if;
  if p_duration is null or p_duration < 15 or p_duration > 900 then return 'invalid_duration'; end if;
  if p_values is null or array_ndims(p_values) is distinct from 1 or array_lower(p_values, 1) <> 1
     or cardinality(p_values) < 2 or cardinality(p_values) > 10 then
    return 'invalid_tower_count';
  end if;
  foreach v in array p_values loop
    if v is null or v < 1 or v > 100 then return 'invalid_tower_value'; end if;
  end loop;
  return null;
end $$;

create or replace function private.lock_room_as_host(p_room_id uuid)
returns public.rooms language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'room_not_found'; end if;
  if v_room.host_id is distinct from auth.uid() then raise exception 'not_host'; end if;
  return v_room;
end $$;

-- ---------------------------------------------------------------------
-- Scoring: full round-robin among valid submissions.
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
    return false;  -- already resolved (idempotent)
  end if;
  v_towers := cardinality(v_round.tower_values);

  -- 1. Every unordered pair of participants plays one matchup.
  insert into public.matchups (round_id, room_id, player_a, player_b, score_a2, score_b2, result)
  select v_round.id, v_round.room_id, a.player_id, b.player_id, sc.sa, sc.sb,
         case when sc.sa > sc.sb then 'A' when sc.sa < sc.sb then 'B' else 'D' end
  from public.submissions a
  join public.players pa on pa.id = a.player_id and not pa.kicked
  join public.submissions b on b.round_id = a.round_id and a.player_id < b.player_id
  join public.players pb on pb.id = b.player_id and not pb.kicked
  cross join lateral (
    select
      coalesce(sum(case when a.allocation[g.i] > b.allocation[g.i] then 2 * v_round.tower_values[g.i]
                        when a.allocation[g.i] = b.allocation[g.i] then v_round.tower_values[g.i]
                        else 0 end), 0)::int as sa,
      coalesce(sum(case when a.allocation[g.i] < b.allocation[g.i] then 2 * v_round.tower_values[g.i]
                        when a.allocation[g.i] = b.allocation[g.i] then v_round.tower_values[g.i]
                        else 0 end), 0)::int as sb
    from generate_subscripts(v_round.tower_values, 1) as g(i)
  ) sc
  where a.round_id = v_round.id;

  -- 2. Per-player summary (non-submitters get a row with zero points).
  with parts as (
    select s.player_id, s.allocation
    from public.submissions s
    join public.players p on p.id = s.player_id and not p.kicked
    where s.round_id = v_round.id
  ),
  m as (
    select player_a as pid,
           (result = 'A')::int as w, (result = 'D')::int as d, (result = 'B')::int as l, score_a2 as pts2
    from public.matchups where round_id = v_round.id
    union all
    select player_b,
           (result = 'B')::int, (result = 'D')::int, (result = 'A')::int, score_b2
    from public.matchups where round_id = v_round.id
  ),
  agg as (
    select pid, sum(w)::int as w, sum(d)::int as d, sum(l)::int as l,
           sum(pts2)::int as pts2, count(*)::int as n
    from m group by pid
  ),
  tw as (
    select a.player_id as pid, g.i,
           (count(*) filter (where a.allocation[g.i] > b.allocation[g.i]))::int as won,
           (count(*) filter (where a.allocation[g.i] = b.allocation[g.i]))::int as tied
    from parts a
    join parts b on a.player_id <> b.player_id
    cross join generate_subscripts(v_round.tower_values, 1) as g(i)
    group by a.player_id, g.i
  ),
  twa as (
    select pid, array_agg(won order by i) as won, array_agg(tied order by i) as tied
    from tw group by pid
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

-- True when every active player has submitted. "Active" = not kicked and
-- seen in the last 90 seconds (heartbeat), or already submitted.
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
         or exists (select 1 from public.submissions s where s.round_id = p_round_id and s.player_id = p.id));
  select count(*) into v_done
  from public.submissions s join public.players p on p.id = s.player_id and not p.kicked
  where s.round_id = p_round_id;
  return v_active > 0 and v_done >= v_active;
end $$;

create or replace function private.apply_reveal(p_round_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.rounds set status = 'revealed', revealed_at = now()
   where id = p_round_id and status = 'scored';
  if not found then return; end if;
  update public.players p
     set total_points  = p.total_points + rr.points,
         total_wins    = p.total_wins + rr.wins,
         total_draws   = p.total_draws + rr.draws,
         total_losses  = p.total_losses + rr.losses,
         rounds_played = p.rounds_played + (case when rr.submitted then 1 else 0 end)
    from public.round_results rr
   where rr.round_id = p_round_id and rr.player_id = p.id;
end $$;

-- Safety net for pg_cron: resolves rounds whose timer ran out even if every
-- browser has gone away.
create or replace function private.resolve_overdue_rounds()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.rounds where status = 'active' and now() > ends_at + interval '5 seconds' loop
    if private.resolve_round(r.id) then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Public API (called with supabase.rpc)
-- ---------------------------------------------------------------------

create or replace function public.server_now()
returns timestamptz language sql stable as $$ select now(); $$;

-- HOST: create a room. Returns the room id, the 6-character code and a
-- one-time host recovery key.
create or replace function public.create_room(
  p_soldiers int default 100,
  p_tower_values int[] default '{1,2,3,4,5}',
  p_duration int default 90
) returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_err text;
  v_room public.rooms;
  v_key text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  v_err := private.settings_error(p_soldiers, p_tower_values, p_duration);
  if v_err is not null then raise exception '%', v_err; end if;
  if (select count(*) from public.rooms where host_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_rooms';
  end if;

  loop
    begin
      insert into public.rooms (code, host_id, soldiers, tower_values, round_duration)
      values (private.gen_code(), v_uid, p_soldiers, p_tower_values, p_duration)
      returning * into v_room;
      exit;
    exception when unique_violation then
      -- extremely unlikely code collision: try again
    end;
  end loop;

  v_key := upper(encode(extensions.gen_random_bytes(5), 'hex'));
  insert into private.host_secrets (room_id, key_hash)
  values (v_room.id, extensions.crypt(v_key, extensions.gen_salt('bf', 6)));

  return json_build_object('room_id', v_room.id, 'code', v_room.code, 'recovery_key', v_key);
end $$;

-- HOST: take over hosting on a new device with the recovery key.
create or replace function public.reclaim_host(p_code text, p_key text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_secret private.host_secrets;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_room from public.rooms where code = upper(trim(p_code)) for update;
  if not found or v_room.status = 'closed' then
    return json_build_object('ok', false, 'error', 'room_not_found');
  end if;
  select * into v_secret from private.host_secrets where room_id = v_room.id for update;
  if v_secret.locked_until is not null and v_secret.locked_until > now() then
    return json_build_object('ok', false, 'error', 'too_many_attempts');
  end if;
  if extensions.crypt(upper(trim(coalesce(p_key, ''))), v_secret.key_hash) <> v_secret.key_hash then
    update private.host_secrets
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' end
     where room_id = v_room.id;
    return json_build_object('ok', false, 'error', 'wrong_key');
  end if;
  update private.host_secrets set failed_attempts = 0, locked_until = null where room_id = v_room.id;
  update public.rooms set host_id = v_uid where id = v_room.id;
  return json_build_object('ok', true, 'room_id', v_room.id, 'code', v_room.code);
end $$;

-- PLAYER: join with a room code and a nickname (no account needed: the
-- browser holds an anonymous Supabase session). Rejoining from the same
-- browser simply returns the existing player.
create or replace function public.join_room(p_code text, p_nickname text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_player public.players;
  v_nick text;
  v_pin text;
  v_count int;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_room from public.rooms where code = upper(trim(coalesce(p_code, ''))) for update;
  if not found or v_room.status = 'closed' then raise exception 'room_not_found'; end if;

  select * into v_player from public.players where room_id = v_room.id and user_id = v_uid;
  if found then
    if v_player.kicked then raise exception 'kicked'; end if;
    update public.players set last_seen = now() where id = v_player.id;
    return json_build_object('player_id', v_player.id, 'room_id', v_room.id, 'code', v_room.code,
                             'nickname', v_player.nickname, 'pin', null, 'reconnected', true);
  end if;

  v_nick := regexp_replace(trim(coalesce(p_nickname, '')), '\s+', ' ', 'g');
  if char_length(v_nick) < 1 or char_length(v_nick) > 20 or v_nick ~ '[[:cntrl:]]' then
    raise exception 'invalid_nickname';
  end if;
  select count(*) into v_count from public.players where room_id = v_room.id and not kicked;
  if v_count >= v_room.max_players then raise exception 'room_full'; end if;
  if exists (select 1 from public.players where room_id = v_room.id and lower(nickname) = lower(v_nick)) then
    raise exception 'nickname_taken';
  end if;

  insert into public.players (room_id, user_id, nickname)
  values (v_room.id, v_uid, v_nick) returning * into v_player;

  v_pin := lpad((((get_byte(extensions.gen_random_bytes(2), 0) * 256
                   + get_byte(extensions.gen_random_bytes(2), 1)) % 10000))::text, 4, '0');
  insert into private.player_secrets (player_id, pin_hash)
  values (v_player.id, extensions.crypt(v_pin, extensions.gen_salt('bf', 6)));

  return json_build_object('player_id', v_player.id, 'room_id', v_room.id, 'code', v_room.code,
                           'nickname', v_player.nickname, 'pin', v_pin, 'reconnected', false);
end $$;

-- PLAYER: move an existing player (and their score) to a new device using
-- the 4-digit PIN shown when they first joined. 5 wrong PINs lock for 10 min.
create or replace function public.rejoin_room(p_code text, p_nickname text, p_pin text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_player public.players;
  v_other public.players;
  v_secret private.player_secrets;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_room from public.rooms where code = upper(trim(coalesce(p_code, '')));
  if not found or v_room.status = 'closed' then
    return json_build_object('ok', false, 'error', 'room_not_found');
  end if;
  select * into v_player from public.players
   where room_id = v_room.id
     and lower(nickname) = lower(regexp_replace(trim(coalesce(p_nickname, '')), '\s+', ' ', 'g'))
   for update;
  if not found then return json_build_object('ok', false, 'error', 'player_not_found'); end if;
  if v_player.kicked then return json_build_object('ok', false, 'error', 'kicked'); end if;
  if v_player.user_id = v_uid then
    return json_build_object('ok', true, 'player_id', v_player.id, 'room_id', v_room.id, 'code', v_room.code,
                             'nickname', v_player.nickname);
  end if;

  select * into v_secret from private.player_secrets where player_id = v_player.id for update;
  if v_secret.locked_until is not null and v_secret.locked_until > now() then
    return json_build_object('ok', false, 'error', 'too_many_attempts');
  end if;
  if extensions.crypt(trim(coalesce(p_pin, '')), v_secret.pin_hash) <> v_secret.pin_hash then
    update private.player_secrets
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '10 minutes' end
     where player_id = v_player.id;
    return json_build_object('ok', false, 'error', 'wrong_pin');
  end if;

  -- This browser may already hold a different (accidental) player in the room.
  select * into v_other from public.players where room_id = v_room.id and user_id = v_uid;
  if found then
    if exists (select 1 from public.submissions where player_id = v_other.id) then
      return json_build_object('ok', false, 'error', 'already_joined_as_other');
    end if;
    delete from public.players where id = v_other.id;
  end if;

  update private.player_secrets set failed_attempts = 0, locked_until = null where player_id = v_player.id;
  update public.players set user_id = v_uid, last_seen = now() where id = v_player.id;
  return json_build_object('ok', true, 'player_id', v_player.id, 'room_id', v_room.id, 'code', v_room.code,
                           'nickname', v_player.nickname);
end $$;

-- PLAYER: who am I in this room? (null if not joined)
create or replace function public.my_player(p_code text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('player_id', p.id, 'room_id', r.id, 'code', r.code, 'nickname', p.nickname,
                           'kicked', p.kicked, 'room_status', r.status)
  from public.players p join public.rooms r on r.id = p.room_id
  where r.code = upper(trim(coalesce(p_code, ''))) and p.user_id = auth.uid();
$$;

-- PLAYER: keep-alive, used to decide who is still "active".
create or replace function public.heartbeat(p_player_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.players set last_seen = now()
   where id = p_player_id and user_id = auth.uid() and not kicked;
$$;

-- PLAYER: submit an army. Validated here; final once accepted.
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

  -- 2-second grace for network latency; tick_round waits for the same grace.
  if v_round.status <> 'active' or now() > v_round.ends_at + interval '2 seconds' then
    raise exception 'round_closed';
  end if;

  v_err := private.allocation_error(p_allocation, cardinality(v_round.tower_values), v_round.soldiers);
  if v_err is not null then raise exception '%', v_err; end if;

  if exists (select 1 from public.submissions where round_id = v_round.id and player_id = v_player.id) then
    raise exception 'already_submitted';
  end if;

  insert into public.submissions (round_id, player_id, room_id, allocation)
  values (v_round.id, v_player.id, v_round.room_id, p_allocation);
  insert into public.submission_flags (round_id, player_id, room_id)
  values (v_round.id, v_player.id, v_round.room_id);
  update public.rounds set submitted_count = submitted_count + 1 where id = v_round.id;
  update public.players set last_seen = now() where id = v_player.id;

  if private.all_submitted(v_round.id) then
    v_resolved := private.resolve_round(v_round.id);
  end if;
  return json_build_object('ok', true, 'resolved', v_resolved);
end $$;

-- ANY MEMBER OR HOST: resolve the round if its timer (plus grace) has run
-- out or everyone active has submitted. Safe to call repeatedly.
create or replace function public.tick_round(p_room_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_round public.rounds;
  v_resolved boolean := false;
begin
  if not (private.is_host(p_room_id) or private.is_member(p_room_id)) then
    raise exception 'forbidden';
  end if;
  select * into v_round from public.rounds
   where room_id = p_room_id and status = 'active' order by number desc limit 1;
  if not found then return json_build_object('resolved', false, 'active', false); end if;
  if now() >= v_round.ends_at + interval '2 seconds' or private.all_submitted(v_round.id) then
    v_resolved := private.resolve_round(v_round.id);
  end if;
  return json_build_object('resolved', v_resolved, 'active', not v_resolved, 'ends_at', v_round.ends_at);
end $$;

-- HOST: change the settings shown for the next round.
create or replace function public.update_settings(p_room_id uuid, p_soldiers int, p_tower_values int[], p_duration int)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms; v_err text;
begin
  v_room := private.lock_room_as_host(p_room_id);
  if v_room.status in ('active', 'closed') then raise exception 'cannot_change_now'; end if;
  v_err := private.settings_error(p_soldiers, p_tower_values, p_duration);
  if v_err is not null then raise exception '%', v_err; end if;
  update public.rooms set soldiers = p_soldiers, tower_values = p_tower_values, round_duration = p_duration
   where id = p_room_id;
end $$;

-- HOST: start a round with the given settings.
create or replace function public.start_round(p_room_id uuid, p_soldiers int, p_tower_values int[], p_duration int)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms;
  v_err text;
  v_round public.rounds;
begin
  v_room := private.lock_room_as_host(p_room_id);
  if v_room.status not in ('lobby', 'revealed') then raise exception 'round_in_progress'; end if;
  v_err := private.settings_error(p_soldiers, p_tower_values, p_duration);
  if v_err is not null then raise exception '%', v_err; end if;

  update public.rooms
     set soldiers = p_soldiers, tower_values = p_tower_values, round_duration = p_duration,
         current_round = current_round + 1, status = 'active'
   where id = p_room_id;

  insert into public.rounds (room_id, number, soldiers, tower_values, duration_seconds, started_at, ends_at)
  values (p_room_id, v_room.current_round + 1, p_soldiers, p_tower_values, p_duration,
          now(), now() + make_interval(secs => p_duration))
  returning * into v_round;

  return json_build_object('round_id', v_round.id, 'number', v_round.number, 'ends_at', v_round.ends_at);
end $$;

-- HOST: stop the round now and score it.
create or replace function public.end_round(p_room_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_round public.rounds; v_resolved boolean := false;
begin
  perform private.lock_room_as_host(p_room_id);
  select * into v_round from public.rounds
   where room_id = p_room_id and status = 'active' order by number desc limit 1;
  if found then v_resolved := private.resolve_round(v_round.id); end if;
  return json_build_object('resolved', v_resolved);
end $$;

-- HOST: show the results of the scored round to everyone.
create or replace function public.reveal_round(p_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms; v_round public.rounds;
begin
  v_room := private.lock_room_as_host(p_room_id);
  if v_room.status <> 'scored' then raise exception 'nothing_to_reveal'; end if;
  select * into v_round from public.rounds
   where room_id = p_room_id and status = 'scored' order by number desc limit 1;
  if found then perform private.apply_reveal(v_round.id); end if;
  update public.rooms set status = 'revealed' where id = p_room_id;
end $$;

-- HOST: leave the results screen and return to the lobby for the next round.
create or replace function public.next_round(p_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms;
begin
  v_room := private.lock_room_as_host(p_room_id);
  if v_room.status <> 'revealed' then raise exception 'reveal_first'; end if;
  update public.rooms set status = 'lobby' where id = p_room_id;
end $$;

-- HOST: close the room (finishes and reveals any open round first).
create or replace function public.close_room(p_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room public.rooms; r record;
begin
  v_room := private.lock_room_as_host(p_room_id);
  for r in select id from public.rounds where room_id = p_room_id and status = 'active' loop
    perform private.resolve_round(r.id);
  end loop;
  for r in select id from public.rounds where room_id = p_room_id and status = 'scored' loop
    perform private.apply_reveal(r.id);
  end loop;
  update public.rooms set status = 'closed', closed_at = now() where id = p_room_id;
end $$;

-- HOST: remove a disruptive player. Their unscored submission is discarded.
create or replace function public.kick_player(p_player_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_player public.players;
  v_round public.rounds;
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
    delete from public.submissions where round_id = v_round.id and player_id = p_player_id;
    if found then
      update public.rounds set submitted_count = greatest(submitted_count - 1, 0) where id = v_round.id;
    end if;
    if private.all_submitted(v_round.id) then
      v_resolved := private.resolve_round(v_round.id);
    end if;
  end if;
  return json_build_object('ok', true, 'resolved', v_resolved);
end $$;

-- ---------------------------------------------------------------------
-- Row level security: read-only access, secrets protected.
-- ---------------------------------------------------------------------

drop policy if exists rooms_read on public.rooms;
create policy rooms_read on public.rooms for select to authenticated
  using (private.is_host(id) or private.is_member(id));

drop policy if exists players_read on public.players;
create policy players_read on public.players for select to authenticated
  using (user_id = (select auth.uid()) or private.is_host(room_id) or private.is_member(room_id));

drop policy if exists rounds_read on public.rounds;
create policy rounds_read on public.rounds for select to authenticated
  using (private.is_host(room_id) or private.is_member(room_id));

drop policy if exists flags_read on public.submission_flags;
create policy flags_read on public.submission_flags for select to authenticated
  using (private.is_host(room_id) or private.is_member(room_id));

-- Own army: always. Everyone else's: only after the host reveals the round.
-- Host: only after the round is scored (never while it is running).
drop policy if exists submissions_read on public.submissions;
create policy submissions_read on public.submissions for select to authenticated
  using (
    player_id in (select p.id from public.players p where p.user_id = (select auth.uid()))
    or (private.is_member(room_id) and private.round_status(round_id) = 'revealed')
    or (private.is_host(room_id) and private.round_status(round_id) in ('scored', 'revealed'))
  );

drop policy if exists matchups_read on public.matchups;
create policy matchups_read on public.matchups for select to authenticated
  using (
    (private.is_member(room_id) and private.round_status(round_id) = 'revealed')
    or (private.is_host(room_id) and private.round_status(round_id) in ('scored', 'revealed'))
  );

drop policy if exists results_read on public.round_results;
create policy results_read on public.round_results for select to authenticated
  using (
    (private.is_member(room_id) and private.round_status(round_id) = 'revealed')
    or (private.is_host(room_id) and private.round_status(round_id) in ('scored', 'revealed'))
  );

-- ---------------------------------------------------------------------
-- Privileges: no direct writes from the API, ever.
-- ---------------------------------------------------------------------

revoke all on public.rooms, public.players, public.rounds, public.submission_flags,
              public.submissions, public.matchups, public.round_results from anon, authenticated;
grant select on public.rooms, public.players, public.rounds, public.submission_flags,
                public.submissions, public.matchups, public.round_results to authenticated;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
-- RLS policies call these three; they reveal nothing beyond what the policies allow.
grant execute on function private.is_host(uuid), private.is_member(uuid), private.round_status(uuid) to authenticated;

revoke all on function
  public.server_now(), public.create_room(int, int[], int), public.reclaim_host(text, text),
  public.join_room(text, text), public.rejoin_room(text, text, text), public.my_player(text),
  public.heartbeat(uuid), public.submit_strategy(uuid, int[]), public.tick_round(uuid),
  public.update_settings(uuid, int, int[], int), public.start_round(uuid, int, int[], int),
  public.end_round(uuid), public.reveal_round(uuid), public.next_round(uuid),
  public.close_room(uuid), public.kick_player(uuid)
from public, anon;

grant execute on function
  public.server_now(), public.create_room(int, int[], int), public.reclaim_host(text, text),
  public.join_room(text, text), public.rejoin_room(text, text, text), public.my_player(text),
  public.heartbeat(uuid), public.submit_strategy(uuid, int[]), public.tick_round(uuid),
  public.update_settings(uuid, int, int[], int), public.start_round(uuid, int, int[], int),
  public.end_round(uuid), public.reveal_round(uuid), public.next_round(uuid),
  public.close_room(uuid), public.kick_player(uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- Realtime: stream changes of the non-secret tables (RLS still applies).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['rooms', 'players', 'rounds', 'submission_flags'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- OPTIONAL safety net. If you enable the pg_cron extension
-- (Database → Extensions → pg_cron), run this once so rounds are scored
-- even if every browser is closed when the timer runs out:
--
--   select cron.schedule('blotto-resolve-overdue', '* * * * *',
--                        $$select private.resolve_overdue_rounds()$$);
-- ---------------------------------------------------------------------
