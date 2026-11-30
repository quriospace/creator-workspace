#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";

const fail = message => {
  console.error("Backend validation failed: " + message);
  process.exit(1);
};

const preferences = JSON.parse(readFileSync("creator/preferences.json", "utf8")).preferences ?? {};
if (preferences.backend?.supabase !== true) {
  console.log("Supabase capability disabled: backend migrations and tests are not required.");
  process.exit(0);
}

const migrationPath = "supabase/migrations/20261129150622_workspace_backend_v1.sql";
const demoMigrationPath = "supabase/migrations/20261129161621_workspace_demo_access_v1.sql";
const optimizedPolicyPath = "supabase/migrations/20261129161824_optimize_demo_membership_policy.sql";
const testPath = "supabase/tests/rls_schema.test.sql";
const eventTestPath = "supabase/tests/rls_event_trigger_smoke.sql";
const isolationTestPath = "supabase/tests/rls_isolation_manual.sql";
const readmePath = "governance/BACKEND_STANDARD.md";
for (const file of [migrationPath, demoMigrationPath, optimizedPolicyPath, testPath, eventTestPath, isolationTestPath, readmePath]) {
  if (!existsSync(file)) fail("Missing " + file);
}

const sql = readFileSync(migrationPath, "utf8").toLowerCase();
const expectedTables = ["workspace_apps", "profiles", "workspace_admins", "app_memberships", "app_records"];
for (const table of expectedTables) {
  if (!sql.includes("create table if not exists public." + table)) fail("Missing table " + table);
  if (!sql.includes("alter table public." + table + " enable row level security")) fail("RLS is not explicitly enabled for " + table);
}
if (!sql.includes("owner_id = (select auth.uid())")) fail("App records must be scoped to auth.uid().");
if (!sql.includes("m.app_id = app_records.app_id")) fail("App records must be scoped to app_id membership.");
if (!sql.includes("with check (") || !sql.includes("for update")) fail("Update policies must include WITH CHECK.");
if (/encrypted_password|password_hash|service_role_key|service_role\s*[:=]/i.test(sql)) fail("Credentials or privileged keys must never be stored in this migration.");

const demoSql = readFileSync(demoMigrationPath, "utf8").toLowerCase();
const optimizedSql = readFileSync(optimizedPolicyPath, "utf8").toLowerCase();
if (!demoSql.includes("demo_enabled boolean not null default false")) fail("Demo access must be opt-in by default.");
if (!demoSql.includes("is_anonymous")) fail("Demo membership must require an anonymous identity.");
if (!demoSql.includes("revoke execute on function public.rls_auto_enable()")) fail("RLS helper execution must be restricted.");
if (!demoSql.includes("app_memberships_user_id_idx")) fail("Membership lookup index is missing.");
if (!optimizedSql.includes("((select auth.jwt()) ->> 'is_anonymous')")) fail("Demo policy must cache the JWT lookup.");

const tests = readFileSync(testPath, "utf8").toLowerCase();
if (!tests.includes("select plan(10)") || !tests.includes("select * from finish()")) fail("pgTAP schema test is incomplete.");
const eventTest = readFileSync(eventTestPath, "utf8").toLowerCase();
if (!eventTest.includes("rls event trigger did not enable row security")) fail("Event-trigger regression test is missing.");
const isolationTest = readFileSync(isolationTestPath, "utf8").toLowerCase();
if (!isolationTest.includes("visitor b cannot update visitor a record") || !isolationTest.includes("disabled demo app unexpectedly allowed self-enrollment")) fail("Two-user and demo opt-in regression test is missing.");
console.log("Backend contract valid: workspace schema, RLS, opt-in anonymous demo policy, ACL hardening and regression checks present.");
