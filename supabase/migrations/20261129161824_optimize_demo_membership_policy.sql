-- Cache the JWT function result once per statement for the demo enrollment policy.
drop policy if exists "anonymous users can join enabled demo apps" on public.app_memberships;
create policy "anonymous users can join enabled demo apps"
  on public.app_memberships for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and role = 'member'
    and ((select auth.jwt()) ->> 'is_anonymous') = 'true'
    and exists (
      select 1 from public.workspace_apps app
      where app.id = app_memberships.app_id
        and app.is_enabled = true
        and app.demo_enabled = true
    )
  );
