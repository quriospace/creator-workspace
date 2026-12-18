import { createClient } from "@supabase/supabase-js";

function normalizeUser(user) {
  if (!user || typeof user.id !== "string") return null;
  return Object.freeze({
    id: user.id,
    email: user.email || null,
    isAnonymous: user.is_anonymous === true,
    createdAt: user.created_at || null,
    displayName: user.user_metadata?.full_name || user.user_metadata?.name || null
  });
}

function normalizeSession(session) {
  if (!session || typeof session.access_token !== "string") return null;
  return Object.freeze({
    accessToken: session.access_token,
    expiresAt: session.expires_at || null,
    user: normalizeUser(session.user)
  });
}

function unwrap(result) {
  if (result.error) throw result.error;
  return result.data;
}

export function createSupabaseIdentityProvider({
  url,
  publishableKey,
  authOptions = {},
  clientFactory = createClient
} = {}) {
  if (typeof url !== "string" || !/^https:\/\//.test(url)) {
    throw new TypeError("A valid HTTPS identity provider URL is required.");
  }
  if (typeof publishableKey !== "string" || !publishableKey.trim()) {
    throw new TypeError("An identity provider publishable key is required.");
  }

  const client = clientFactory(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
      ...authOptions
    }
  });
  const auth = client.auth;

  async function getSession() {
    const { session } = unwrap(await auth.getSession());
    return normalizeSession(session);
  }

  async function getUser() {
    const { user } = unwrap(await auth.getUser());
    return normalizeUser(user);
  }

  function onAuthStateChange(listener) {
    if (typeof listener !== "function") throw new TypeError("An auth-state listener is required.");
    const { subscription } = unwrap(auth.onAuthStateChange((event, session) => {
      listener(event, normalizeSession(session));
    }));
    if (!subscription || typeof subscription.unsubscribe !== "function") {
      throw new Error("The identity provider did not return an auth-state subscription.");
    }
    return () => subscription.unsubscribe();
  }

  async function signInAnonymously({ captchaToken } = {}) {
    const data = unwrap(await auth.signInAnonymously({ options: { captchaToken } }));
    return Object.freeze({ user: normalizeUser(data.user), session: normalizeSession(data.session) });
  }

  async function signUp({ email, password, captchaToken, emailRedirectTo } = {}) {
    const data = unwrap(await auth.signUp({
      email,
      password,
      options: { captchaToken, ...(emailRedirectTo ? { emailRedirectTo } : {}) }
    }));
    return Object.freeze({ user: normalizeUser(data.user), session: normalizeSession(data.session) });
  }

  async function signInWithPassword({ email, password, captchaToken } = {}) {
    const data = unwrap(await auth.signInWithPassword({
      email,
      password,
      options: { captchaToken }
    }));
    return Object.freeze({ user: normalizeUser(data.user), session: normalizeSession(data.session) });
  }

  async function resetPasswordForEmail(email, { captchaToken, redirectTo } = {}) {
    return unwrap(await auth.resetPasswordForEmail(email, {
      captchaToken,
      ...(redirectTo ? { redirectTo } : {})
    }));
  }

  async function updatePassword(password, captchaToken) {
    const { user } = unwrap(await auth.updateUser({ password }, { captchaToken }));
    return normalizeUser(user);
  }

  async function upgradeAnonymousWithPassword({ email, password, captchaToken } = {}) {
    let data;
    try {
      data = unwrap(await auth.updateUser({ email, password }, { captchaToken }));
    } catch (error) {
      if (/new password should be different from the old password/i.test(String(error?.message || ""))) {
        throw new Error("Choose a new password different from the password already set on this account. Your guest identity has not been changed.");
      }
      throw error;
    }
    return normalizeUser(data.user);
  }

  async function signOut() {
    unwrap(await auth.signOut({ scope: "local" }));
  }

  return Object.freeze({
    getSession,
    getUser,
    onAuthStateChange,
    signInAnonymously,
    signUp,
    signInWithPassword,
    resetPasswordForEmail,
    updatePassword,
    upgradeAnonymousWithPassword,
    signOut
  });
}
