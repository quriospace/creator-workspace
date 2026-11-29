import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const appId = import.meta.env.VITE_SUPABASE_APP_ID || "idea-garden";
export const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";
export const supabase = url && publishableKey
  ? createClient(url, publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;
export function getSupabase() {
  if (!supabase) throw new Error("Supabase is not configured for this project.");
  return supabase;
}
export const backendConfigured = Boolean(supabase);
