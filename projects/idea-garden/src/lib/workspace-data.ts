import { appId, getSupabase } from "./supabase";
import { createWorkspaceDataCapability } from "@creator-workspace/supabase-data/client";

// Idea Garden opts into anonymous demo identities only; password/OAuth login stays disabled.
// The shared helper still requires a fresh Supabase CAPTCHA token for each anonymous sign-in.
const data = createWorkspaceDataCapability(getSupabase, appId, {
  login: false,
  anonymousLogin: true
});

export const {
  startAnonymousDemo,
  joinEnabledDemoApp,
  listWorkspaceRecords,
  createWorkspaceRecord,
  updateWorkspaceRecord,
  deleteWorkspaceRecord
} = data;

export type { WorkspaceRecord } from "@creator-workspace/supabase-data/client";
