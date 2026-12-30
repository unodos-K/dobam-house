-- This deployment serves one shared ledger. Limit unauthenticated writes
-- to that ledger and the years actually offered in the app.
begin;
create policy single_ledger_only on public.annual_budget_plans as restrictive
  for all to anon, authenticated
  using (household_hash = encode(sha256(uuid_send('00000000-0000-0000-0000-000000000000'::uuid)), 'hex'))
  with check (
    household_hash = encode(sha256(uuid_send('00000000-0000-0000-0000-000000000000'::uuid)), 'hex')
    and budget_year <= extract(year from now() at time zone 'Asia/Seoul') + 1
  );
commit;
