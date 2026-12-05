import { appId, getSupabase } from "./supabase";
import { createWorkspaceDataCapability } from "@creator-workspace/supabase-data/client";

const data = createWorkspaceDataCapability(getSupabase, appId);

export const {
  startAnonymousDemo,
  joinEnabledDemoApp,
  listWorkspaceRecords,
  createWorkspaceRecord,
  updateWorkspaceRecord,
  deleteWorkspaceRecord
} = data;

export type { WorkspaceRecord } from "@creator-workspace/supabase-data/client";
