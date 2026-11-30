-- Opt-in anonymous demo access and hardening for the workspace backend.
-- Anonymous Auth itself remains disabled until CAPTCHA and Auth settings are reviewed.

alter table public.workspace_apps
  add column if not exists demo_enabled boolean not null default false;

grant insert on public.app_memberships to authenticated;

drop policy if exists "anonymous users can join enabled demo apps" on public.app_memberships;
create policy "anonymous users can join enabled demo apps"
  on public.app_memberships for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'member'
    and (select auth.jwt() ->> 'is_anonymous') = 'true'
    and exists (
      select 1 from public.workspace_apps app
      where app.id = app_memberships.app_id
        and app.is_enabled = true
        and app.demo_enabled = true
    )
  );

create index if not exists app_memberships_user_id_idx
  on public.app_memberships (user_id);

-- Keep the event trigger/function intact. Remove direct Data API execution.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from PUBLIC, anon, authenticated, service_role';
  end if;
end
$$;
