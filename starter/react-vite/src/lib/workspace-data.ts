import { appId, getSupabase } from "./supabase";

export type WorkspaceRecord<T> = {
  id: string;
  app_id: string;
  owner_id: string;
  record_key: string;
  payload: T;
  created_at: string;
  updated_at: string;
};

export async function startAnonymousDemo(captchaToken: string) {
  if (!captchaToken) throw new Error("A CAPTCHA token is required for public demo sign-in.");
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
  if (!user?.is_anonymous) throw new Error("Only anonymous demo identities can self-enroll.");
  const { data, error } = await client.from("app_memberships").select("app_id")
    .eq("app_id", projectId).eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  if (data) return;
  const { error: insertError } = await client.from("app_memberships").insert({
    app_id: projectId, user_id: user.id, role: "member"
  });
  if (insertError) throw insertError;
}

export async function listWorkspaceRecords<T>(projectId = appId): Promise<WorkspaceRecord<T>[]> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Sign in before reading workspace records.");
  const { data, error } = await client.from("app_records").select("*")
    .eq("app_id", projectId).eq("owner_id", user.id).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as WorkspaceRecord<T>[];
}

export async function createWorkspaceRecord<T>(recordKey: string, payload: T, projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Sign in before creating workspace records.");
  const { error } = await client.from("app_records").insert({
    app_id: projectId, owner_id: user.id, record_key: recordKey,
    payload: JSON.parse(JSON.stringify(payload))
  });
  if (error) throw error;
}

export async function updateWorkspaceRecord<T>(recordId: string, payload: T, projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Sign in before updating workspace records.");
  const { error } = await client.from("app_records").update({
    payload: JSON.parse(JSON.stringify(payload)), updated_at: new Date().toISOString()
  }).eq("id", recordId).eq("app_id", projectId).eq("owner_id", user.id);
  if (error) throw error;
}

export async function deleteWorkspaceRecord(recordId: string, projectId = appId): Promise<void> {
  const client = getSupabase();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Sign in before deleting workspace records.");
  const { error } = await client.from("app_records").delete()
    .eq("id", recordId).eq("app_id", projectId).eq("owner_id", user.id);
  if (error) throw error;
}
