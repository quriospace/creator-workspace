import { appId, supabase } from "./supabase";
export type IdeaStatus = "new" | "in_progress" | "done";
export type Idea = { title: string; description: string; status: IdeaStatus };
export type IdeaRecord = { id: string; record_key: string; payload: Idea; created_at: string; updated_at: string };
function db() {
  if (!supabase) throw new Error("Supabase is not configured for this preview.");
  return supabase;
}
export async function joinEnabledDemoApp(): Promise<void> {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user?.is_anonymous) throw new Error("Idea Garden requires a temporary demo identity.");
  const { data, error } = await client.from("app_memberships").select("app_id")
    .eq("app_id", appId).eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  if (data) return;
  const { error: joinError } = await client.from("app_memberships").insert({ app_id: appId, user_id: user.id, role: "member" });
  if (joinError) throw joinError;
}
export async function listIdeas(): Promise<IdeaRecord[]> {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Start a demo session first.");
  const { data, error } = await client.from("app_records").select("id,record_key,payload,created_at,updated_at")
    .eq("app_id", appId).eq("owner_id", user.id).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as IdeaRecord[];
}
export async function createIdea(idea: Idea): Promise<void> {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Start a demo session first.");
  const { error } = await client.from("app_records").insert({
    app_id: appId, owner_id: user.id, record_key: crypto.randomUUID(),
    payload: JSON.parse(JSON.stringify(idea))
  });
  if (error) throw error;
}
export async function updateIdea(id: string, idea: Idea): Promise<void> {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Start a demo session first.");
  const { error } = await client.from("app_records").update({
    payload: JSON.parse(JSON.stringify(idea)), updated_at: new Date().toISOString()
  }).eq("id", id).eq("app_id", appId).eq("owner_id", user.id);
  if (error) throw error;
}
export async function deleteIdea(id: string): Promise<void> {
  const client = db();
  const { data: { user }, error: userError } = await client.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Start a demo session first.");
  const { error } = await client.from("app_records").delete()
    .eq("id", id).eq("app_id", appId).eq("owner_id", user.id);
  if (error) throw error;
}
