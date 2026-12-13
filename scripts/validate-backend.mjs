#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";

const fail = message => {
  console.error("Backend validation failed: " + message);
  process.exit(1);
};

if (!existsSync("supabase")) {
  console.log("Supabase directory not present; backend validation skipped.");
  process.exit(0);
}

const files = {
  migration: "supabase/migrations/20261129150622_workspace_backend_v1.sql",
  demo: "supabase/migrations/20261129161621_workspace_demo_access_v1.sql",
  optimized: "supabase/migrations/20261129161824_optimize_demo_membership_policy.sql",
  event: "supabase/tests/rls_event_trigger_smoke.sql",
  isolation: "supabase/tests/rls_isolation_manual.sql",
  standard: "governance/BACKEND_STANDARD.md"
};
for (const file of Object.values(files)) if (!existsSync(file)) fail("Missing " + file);

const sql = readFileSync(files.migration, "utf8").toLowerCase();
for (const table of ["workspace_apps", "profiles", "workspace_admins", "app_memberships", "app_records"]) {
  if (!sql.includes("create table if not exists public." + table)) fail("Missing table " + table);
  if (!sql.includes("alter table public." + table + " enable row level security")) fail("RLS is not explicitly enabled for " + table);
}
if (!sql.includes("owner_id = (select auth.uid())")) fail("App records must be scoped to auth.uid().");
if (!sql.includes("m.app_id = app_records.app_id")) fail("App records must be scoped to app_id membership.");
if (!sql.includes("with check (") || !sql.includes("for update")) fail("Update policies must include WITH CHECK.");
if (/encrypted_password|password_hash|service_role_key|service_role\s*[:=]/i.test(sql)) fail("Credentials or privileged keys must never be stored in this migration.");

const demo = readFileSync(files.demo, "utf8").toLowerCase();
const optimized = readFileSync(files.optimized, "utf8").toLowerCase();
if (!demo.includes("demo_enabled boolean not null default false")) fail("Demo access must be opt-in by default.");
if (!demo.includes("is_anonymous")) fail("Demo membership must require an anonymous identity.");
if (!demo.includes("revoke execute on function public.rls_auto_enable()")) fail("RLS helper execution must be restricted.");
if (!demo.includes("app_memberships_user_id_idx")) fail("Membership lookup index is missing.");
if (!optimized.includes("((select auth.jwt()) ->> 'is_anonymous')")) fail("Demo policy must cache the JWT lookup.");

if (!readFileSync(files.event, "utf8").toLowerCase().includes("rls event trigger did not enable row security")) fail("Event-trigger regression test is missing.");
const isolation = readFileSync(files.isolation, "utf8").toLowerCase();
if (!isolation.includes("visitor b cannot update visitor a record") || !isolation.includes("disabled demo app unexpectedly allowed self-enrollment")) fail("Two-user and demo opt-in regression test is missing.");
const helper=readFileSync("capabilities/supabase-data/client/index.ts","utf8");
for(const marker of ["createWorkspaceDataCapability",'from("app_records")','eq("app_id",projectId)','eq("owner_id",user.id)','from("app_memberships")']) if(!helper.includes(marker)) fail("Shared Supabase capability is missing: "+marker);
if(helper.includes("createClient")||helper.includes("@supabase/supabase-js")) fail("The reusable data capability must receive a project-owned client.");
const adapter=readFileSync("projects/idea-garden/src/lib/workspace-data.ts","utf8");
if(!adapter.includes("createWorkspaceDataCapability")||!adapter.includes("getSupabase")) fail("Idea Garden must bind the shared capability to its own client configuration.");
const project=JSON.parse(readFileSync("projects/idea-garden/project.json","utf8"));
if(project.features?.turnstile!==true||project.features?.login!==false||project.features?.anonymous_login!==true) fail("Idea Garden must enable Turnstile and anonymous login while keeping password/OAuth login disabled.");
if(!adapter.includes("login: false")||!adapter.includes("anonymousLogin: true")) fail("Idea Garden's Supabase Data adapter must match its explicit project auth features.");
const starter=JSON.parse(readFileSync("starter/react-vite/package.json","utf8"));
if(starter.dependencies?.["@supabase/supabase-js"]) fail("The default starter must not install the optional Supabase SDK.");
console.log("Backend contract valid: original SQL/RLS checks plus shared optional data capability and Idea Garden anonymous-demo opt-in.");
