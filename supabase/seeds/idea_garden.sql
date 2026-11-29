-- Run as a trusted Supabase project administrator after the demo-access migration.
insert into public.workspace_apps (id, name, description, is_enabled, demo_enabled)
values ('idea-garden', 'Idea Garden', 'A private idea board demonstrating per-visitor demo identity and RLS.', true, true)
on conflict (id) do update
set name = excluded.name, description = excluded.description,
    is_enabled = excluded.is_enabled, demo_enabled = excluded.demo_enabled;
