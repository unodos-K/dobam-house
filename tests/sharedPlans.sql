-- Run on a test database with the migrations installed. All writes roll back.
begin;
set local role anon;
do $$
declare a uuid:='00000000-0000-0000-0000-000000000000'; b uuid:=gen_random_uuid(); rows jsonb:='[{"category":"생활비","subCategory":"테스트","amount":1}]'; rev integer;
begin
  if exists(select from public.annual_budget_plans) then raise exception 'unexpected direct access'; end if;
  begin
    perform public.save_annual_plan(b,2027,0,rows);
    raise exception 'unrelated ledger accepted';
  exception when insufficient_privilege then null; end;
  rev:=public.save_annual_plan(a,2027,0,rows);
  if rev <> 1 or public.read_annual_plan(a,2027)#>'{plan,items}' is distinct from rows or public.read_annual_plan(a,2027)#>>'{plan,revision}' is distinct from '1' then raise exception 'read failed'; end if;
  if public.read_annual_plan(b,2027)->>'linked' is distinct from 'false' or exists(select from public.annual_budget_plans) then raise exception 'scope failed'; end if;
  if public.read_annual_plan(a,2028)->>'plan' is not null then raise exception 'year filtering failed'; end if;
  if public.save_annual_plan(a,2027,1,rows)<>2 then raise exception 'update failed'; end if;
  begin
    perform public.save_annual_plan(a,2027,1,rows);
    raise exception 'conflict check failed';
  exception when others then if sqlerrm <> 'PLAN_CONFLICT' then raise; end if; end;
  begin
    perform public.save_annual_plan(a,2027,0,rows);
    raise exception 'duplicate check failed';
  exception when others then if sqlerrm <> 'PLAN_CONFLICT' then raise; end if; end;
  begin
    perform public.save_annual_plan(a,2026,0,rows);
    raise exception 'year check failed';
  exception when others then if sqlerrm <> 'INVALID_PLAN' then raise; end if; end;
  begin
    perform public.save_annual_plan(a,2027,2,rows||rows);
    raise exception 'validation failed';
  exception when others then if sqlerrm <> 'INVALID_PLAN' then raise; end if; end;
end $$;
select true as tests_passed;
rollback;
