-- Manual development-only RLS regression test.
-- Uses synthetic identities and rolls back all rows at the end.
begin;

insert into auth.users (id, aud, role, email, created_at, updated_at, is_anonymous)
values
 ('00000000-0000-4000-8000-000000000011','authenticated','authenticated','demo-test-a@example.invalid',now(),now(),true),
 ('00000000-0000-4000-8000-000000000012','authenticated','authenticated','demo-test-b@example.invalid',now(),now(),true)
on conflict (id) do nothing;

insert into public.workspace_apps (id, name, description, is_enabled, demo_enabled)
values ('rls-test-disabled-app','RLS test disabled demo app','Synthetic test only',true,false)
on conflict (id) do update set is_enabled=true, demo_enabled=false;

create temporary table _rls_demo_results (check_name text, passed boolean);
grant insert on _rls_demo_results to authenticated;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated","is_anonymous":true}',true);

insert into public.app_memberships(app_id,user_id,role)
values ('idea-garden','00000000-0000-4000-8000-000000000011','member');

insert into public.app_records(id,app_id,owner_id,record_key,payload)
values ('00000000-0000-4000-8000-000000000101','idea-garden','00000000-0000-4000-8000-000000000011','test-a','{"title":"A private idea"}');

insert into _rls_demo_results
select 'Visitor A can read own record', count(*)=1
from public.app_records where app_id='idea-garden';

select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000012","role":"authenticated","is_anonymous":true}',true);

insert into public.app_memberships(app_id,user_id,role)
values ('idea-garden','00000000-0000-4000-8000-000000000012','member');

insert into public.app_records(id,app_id,owner_id,record_key,payload)
values ('00000000-0000-4000-8000-000000000102','idea-garden','00000000-0000-4000-8000-000000000012','test-b','{"title":"B private idea"}');

insert into _rls_demo_results
select 'Visitor B sees only own record', count(*)=1
from public.app_records where app_id='idea-garden';

with changed as (
  update public.app_records set payload='{"title":"tampered"}'
  where id='00000000-0000-4000-8000-000000000101'
  returning 1
)
insert into _rls_demo_results
select 'Visitor B cannot update visitor A record', count(*)=0 from changed;

do $$
begin
  begin
    insert into public.app_memberships(app_id,user_id,role)
    values ('rls-test-disabled-app','00000000-0000-4000-8000-000000000012','member');
    raise exception 'Disabled demo app unexpectedly allowed self-enrollment';
  exception when insufficient_privilege then
    null;
  end;
end
$$;

reset role;
do $$
begin
  if exists (select 1 from _rls_demo_results where not passed) then
    raise exception 'One or more RLS isolation checks failed';
  end if;
end
$$;

select * from _rls_demo_results order by check_name;
rollback;
