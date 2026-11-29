-- Run in a development database with the workspace event trigger installed.
begin;
create table public._rls_event_trigger_test (id bigint);
do $$
begin
  if not coalesce(
    (select relrowsecurity from pg_class where oid = 'public._rls_event_trigger_test'::regclass),
    false
  ) then
    raise exception 'RLS auto-enable event trigger did not enable row-level security';
  end if;
end
$$;
rollback;
