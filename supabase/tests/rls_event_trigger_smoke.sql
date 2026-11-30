-- Run in the development SQL editor after the workspace RLS event trigger is installed.
-- The temporary table is rolled back after verifying automatic RLS enablement.
begin;
create table public._rls_event_trigger_test (id bigint);
do $$
declare rls_enabled boolean;
begin
  select relrowsecurity into rls_enabled from pg_class
  where oid = 'public._rls_event_trigger_test'::regclass;
  if rls_enabled is distinct from true then
    raise exception 'RLS event trigger did not enable row security';
  end if;
end
$$;
rollback;
