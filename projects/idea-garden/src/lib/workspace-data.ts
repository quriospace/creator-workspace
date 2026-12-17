import { appId, getSupabase } from "./supabase";
import type { Session } from "@supabase/supabase-js";

export type WorkspaceRecord<T> = {
  id: string;
  app_id: string;
  owner_id: string;
  record_key: string;
  payload: T;
  created_at: string;
  updated_at: string;
};

function requireUserId(userId: string | undefined): string {
  if (!userId) throw new Error("Sign in before accessing garden records.");
  return userId;
}

export async function startAnonymousDemo(captchaToken: string): Promise<Session | null> {
  if (!captchaToken) throw new Error("A CAPTCHA token is required.");
  const { data, error } = await getSupabase().auth.signInAnonymously({
    options: { captchaToken }
  });
  if (error) throw error;
  return data.session;
}

export async function joinEnabledDemoApp(projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user || !(user as unknown as { is_anonymous?: boolean }).is_anonymous) {
    throw new Error("Only anonymous demo identities can self-enroll.");
  }

  const { data, error } = await client
    .from("app_memberships")
    .select("app_id")
    .eq("app_id", projectId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (data) return;

  const { error: insertError } = await client.from("app_memberships").insert({
    app_id: projectId,
    user_id: user.id,
    role: "member"
  });
  if (insertError) throw insertError;
}

export async function listWorkspaceRecords<T>(projectId = appId): Promise<WorkspaceRecord<T>[]> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  const ownerId = requireUserId(user?.id);
  const { data, error } = await client
    .from("app_records")
    .select("*")
    .eq("app_id", projectId)
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as WorkspaceRecord<T>[];
}

export async function createWorkspaceRecord<T>(recordKey: string, payload: T, projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  const ownerId = requireUserId(user?.id);
  const { error } = await client.from("app_records").insert({
    app_id: projectId,
    owner_id: ownerId,
    record_key: recordKey,
    payload: JSON.parse(JSON.stringify(payload))
  });
  if (error) throw error;
}

export async function updateWorkspaceRecord<T>(recordId: string, payload: T, projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  const ownerId = requireUserId(user?.id);
  const { error } = await client.from("app_records")
    .update({ payload: JSON.parse(JSON.stringify(payload)), updated_at: new Date().toISOString() })
    .eq("id", recordId)
    .eq("app_id", projectId)
    .eq("owner_id", ownerId);
  if (error) throw error;
}

export async function deleteWorkspaceRecord(recordId: string, projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  const ownerId = requireUserId(user?.id);
  const { error } = await client.from("app_records")
    .delete()
    .eq("id", recordId)
    .eq("app_id", projectId)
    .eq("owner_id", ownerId);
  if (error) throw error;
}
