-- =====================================================================
-- Colonel Blotto Arena — upgrade 4: Multiplicative Mayhem round type.
--   Score = the values of the towers you win multiplied together
--   (0 if you win none). A tie scores 0 and is not a win.
-- Run this AFTER the first three files. Safe to run twice.
-- =====================================================================

alter table public.rooms  drop constraint if exists rooms_rule_check;
alter table public.rooms  add constraint rooms_rule_check
  check (rule in ('standard', 'snowball', 'deadly', 'bundles', 'multiply'));
alter table public.rounds drop constraint if exists rounds_rule_check;
alter table public.rounds add constraint rounds_rule_check
  check (rule in ('standard', 'snowball', 'deadly', 'bundles', 'multiply'));

create or replace function private.rule_error(p_rule text)
returns text language sql immutable set search_path = '' as $$
  select case when p_rule in ('standard', 'snowball', 'deadly', 'bundles', 'multiply') then null else 'invalid_rule' end;
$$;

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
  pa bigint := 1;
  pb bigint := 1;
  any_a boolean := false;
  any_b boolean := false;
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

  -- Multiplicative Mayhem: multiply the values of the towers won (0 if none).
  -- Capped at 10,000,000 so totals stay within integer limits.
  if p_rule = 'multiply' then
    for i in 1..n loop
      o := substr(towers, i, 1);
      if o = 'A' then any_a := true; pa := least(10000000, pa * v[i]); end if;
      if o = 'B' then any_b := true; pb := least(10000000, pb * v[i]); end if;
    end loop;
    sa := case when any_a then pa::int else 0 end;
    sb := case when any_b then pb::int else 0 end;
  end if;
end $$;


revoke all on function private.battle(int[], int[], int[], text), private.rule_error(text) from public, anon, authenticated;
