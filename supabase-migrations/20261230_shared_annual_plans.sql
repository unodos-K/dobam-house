-- Keep the 2026 ledger and all existing Sheets triggers unchanged.
begin;

create table public.annual_budget_plans (
  household_hash text not null,
  budget_year integer not null check (budget_year between 2027 and 9999),
  revision integer not null default 1 check (revision > 0),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 200),
  primary key (household_hash, budget_year)
);

alter table public.annual_budget_plans enable row level security;
revoke all on public.annual_budget_plans from public, anon, authenticated;
grant select, insert, update (revision, items) on public.annual_budget_plans to anon, authenticated;

-- The connection code stays out of URLs and table rows. Only the RPCs below
-- set this transaction-local value. A direct REST table request has no scope.
create policy household_plan_access on public.annual_budget_plans
  for all to anon, authenticated
  using (household_hash = nullif(current_setting('dobam.plan_scope', true), ''))
  with check (household_hash = nullif(current_setting('dobam.plan_scope', true), ''));

create function public.read_annual_plan(p_code uuid, p_year integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare scope_id text;
begin
  if p_code is null then raise exception 'INVALID_CODE'; end if;
  scope_id := encode(sha256(uuid_send(p_code)), 'hex');
  perform set_config('dobam.plan_scope', scope_id, true);
  return jsonb_build_object(
    'linked', exists(select 1 from public.annual_budget_plans where household_hash = scope_id),
    'plan', (select jsonb_build_object('year', budget_year, 'revision', revision, 'items', items)
             from public.annual_budget_plans where household_hash = scope_id and budget_year = p_year)
  );
end;
$$;

create function public.save_annual_plan(p_code uuid, p_year integer, p_revision integer, p_items jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  next_revision integer;
  scope_id text;
begin
  if p_code is null or p_year is null or p_year < 2027 or p_revision is null or p_revision < 0
    or p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 200
  then raise exception 'INVALID_PLAN'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) as a(item)
    where jsonb_typeof(item) <> 'object'
       or item - 'category' - 'subCategory' - 'amount' <> '{}'::jsonb
       or coalesce(item->>'category', '') not in ('교통비','공과금','생활비','곳간','남편 용돈','아내 용돈','예비비','주거비')
       or jsonb_typeof(item->'subCategory') is distinct from 'string'
       or length(item->>'subCategory') not between 1 and 80
       or item->>'subCategory' ~ '[[:cntrl:]​﻿]|^[[:space:] 　]|[[:space:] 　]$'
       or jsonb_typeof(item->'amount') is distinct from 'number'
       or item->>'amount' !~ '^[0-9]{1,10}$'
       or (item->>'amount')::numeric > 2147483647
  ) or exists (
    select 1 from jsonb_array_elements(p_items) as a(item)
    group by item->>'category', item->>'subCategory' having count(*) > 1
  ) then raise exception 'INVALID_PLAN'; end if;

  scope_id := encode(sha256(uuid_send(p_code)), 'hex');
  perform set_config('dobam.plan_scope', scope_id, true);
  if p_revision = 0 then
    insert into public.annual_budget_plans(household_hash, budget_year, items)
      values (scope_id, p_year, p_items) on conflict do nothing returning revision into next_revision;
  else
    update public.annual_budget_plans set items = p_items, revision = revision + 1
      where household_hash = scope_id and budget_year = p_year and revision = p_revision
      returning revision into next_revision;
  end if;
  if next_revision is null then raise exception 'PLAN_CONFLICT'; end if;
  return next_revision;
end;
$$;

revoke all on function public.read_annual_plan(uuid,integer) from public;
revoke all on function public.save_annual_plan(uuid,integer,integer,jsonb) from public;
grant execute on function public.read_annual_plan(uuid,integer) to anon, authenticated;
grant execute on function public.save_annual_plan(uuid,integer,integer,jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
