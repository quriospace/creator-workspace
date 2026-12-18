function requireAuth(client) {
  if (!client?.auth || typeof client.auth.getSession !== "function") {
    throw new TypeError("Identity capability requires a Supabase client.");
  }
  return client.auth;
}

export function createIdentityCapability({
  client,
  anonymousLogin = false,
  accountUpgrade = false
} = {}) {
  const auth = requireAuth(client);

  async function getSession() {
    const { data, error } = await auth.getSession();
    if (error) throw error;
    return data.session;
  }

  async function getUser() {
    const { data, error } = await auth.getUser();
    if (error) throw error;
    return data.user;
  }

  function onAuthStateChange(listener) {
    if (typeof listener !== "function") throw new TypeError("An auth-state listener is required.");
    const { data, error } = auth.onAuthStateChange(listener);
    if (error) throw error;
    const subscription = data?.subscription;
    if (!subscription || typeof subscription.unsubscribe !== "function") {
      throw new Error("Supabase did not return an auth-state subscription.");
    }
    return () => subscription.unsubscribe();
  }

  async function signInAnonymously(captchaToken) {
    if (!anonymousLogin) throw new Error("Anonymous identity is disabled for this application.");
    if (typeof captchaToken !== "string" || !captchaToken.trim()) {
      throw new Error("A fresh CAPTCHA token is required for anonymous sign-in.");
    }
    const { data, error } = await auth.signInAnonymously({ options: { captchaToken } });
    if (error) throw error;
    if (!data.user?.is_anonymous || !data.session) {
      throw new Error("Supabase did not create an anonymous session.");
    }
    return data;
  }

  async function upgradeAnonymousWithPassword({ email, password } = {}) {
    if (!accountUpgrade) throw new Error("Anonymous account upgrades are not enabled for this application.");
    if (typeof email !== "string" || !email.trim() ||
        typeof password !== "string" || password.length < 8) {
      throw new TypeError("A valid email and password of at least 8 characters are required.");
    }
    const user = await getUser();
    if (!user?.is_anonymous) throw new Error("Only an anonymous identity can be upgraded.");
    const { data, error } = await auth.updateUser({ email: email.trim(), password });
    if (error) throw error;
    if (!data.user || data.user.id !== user.id) {
      throw new Error("Supabase did not preserve the anonymous user's identity during upgrade.");
    }
    return data.user;
  }

  async function signOut() {
    const { error } = await auth.signOut();
    if (error) throw error;
  }

  return Object.freeze({
    getSession,
    getUser,
    onAuthStateChange,
    signInAnonymously,
    upgradeAnonymousWithPassword,
    signOut
  });
}
