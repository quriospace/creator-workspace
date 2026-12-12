import { appId, getSupabase } from "./supabase";
import project from "../../project.json";
import { createWorkspaceDataCapability } from "@creator-workspace/supabase-data/client";

const data = createWorkspaceDataCapability(getSupabase, appId, {
  login: project.features?.login === true,
  anonymousLogin: project.features?.anonymous_login === true
});

export const {
  signInWithPassword,
  signUpWithPassword,
  signInWithOAuth,
  signOut,
  startAnonymousDemo,
  joinEnabledDemoApp,
  listWorkspaceRecords,
  createWorkspaceRecord,
  updateWorkspaceRecord,
  deleteWorkspaceRecord
} = data;

export type { WorkspaceRecord } from "@creator-workspace/supabase-data/client";
