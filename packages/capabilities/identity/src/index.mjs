function requireAuth(client) {
  if (!client?.auth || typeof client.auth.getSession !== "function") {
    throw new TypeError("Identity capability requires a Supabase client.");
  }
  return client.auth;
}

function requireCaptcha(token) {
  if (typeof token !== "string" || !token.trim()) {
    throw new TypeError("A fresh CAPTCHA token is required for this identity operation.");
  }
}

function requireEmail(email) {
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new TypeError("A valid email address is required.");
  }
}

function requireNewPassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    throw new TypeError("A password of at least 8 characters is required.");
  }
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
    requireCaptcha(captchaToken);
    const { data, error } = await auth.signInAnonymously({ options: { captchaToken } });
    if (error) throw error;
    if (!data.user?.is_anonymous || !data.session) {
      throw new Error("Supabase did not create an anonymous session.");
    }
    return data;
  }

  async function signUp({ email, password, captchaToken, emailRedirectTo } = {}) {
    requireEmail(email);
    requireNewPassword(password);
    requireCaptcha(captchaToken);
    const { data, error } = await auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { captchaToken, ...(emailRedirectTo ? { emailRedirectTo } : {}) }
    });
    if (error) throw error;
    return data;
  }

  async function signInWithPassword({ email, password, captchaToken } = {}) {
    requireEmail(email);
    if (typeof password !== "string" || !password) throw new TypeError("A password is required.");
    requireCaptcha(captchaToken);
    const { data, error } = await auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
      options: { captchaToken }
    });
    if (error) throw error;
    return data;
  }

  async function resetPasswordForEmail(email, { captchaToken, redirectTo } = {}) {
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      throw new TypeError("A valid email address is required.");
    }
    requireCaptcha(captchaToken);
    const { data, error } = await auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      captchaToken,
      ...(redirectTo ? { redirectTo } : {})
    });
    if (error) throw error;
    return data;
  }

  async function updatePassword(password, captchaToken) {
    if (typeof password !== "string" || password.length < 8) {
      throw new TypeError("A password of at least 8 characters is required.");
    }
    requireCaptcha(captchaToken);
    const { data, error } = await auth.updateUser({ password }, { captchaToken });
    if (error) throw error;
    return data.user;
  }

  async function upgradeAnonymousWithPassword({ email, password, captchaToken } = {}) {
    if (!accountUpgrade) throw new Error("Anonymous account upgrades are not enabled for this application.");
    requireEmail(email);
    requireNewPassword(password);
    requireCaptcha(captchaToken);
    const user = await getUser();
    if (!user?.is_anonymous) throw new Error("Only an anonymous identity can be upgraded.");
    const { data, error } = await auth.updateUser(
      { email: email.trim().toLowerCase(), password },
      { captchaToken }
    );
    if (error) throw error;
    if (!data.user || data.user.id !== user.id) {
      throw new Error("Supabase did not preserve the anonymous user's identity during upgrade.");
    }
    return data.user;
  }

  async function signOut() {
    const { error } = await auth.signOut({ scope: "local" });
    if (error) throw error;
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

export function createIdentityClient({
  identityHubUrl,
  fetcher = fetch,
  sessionPath = "/api/identity/session"
} = {}) {
  if (typeof identityHubUrl !== "string" || !/^https:\/\//.test(identityHubUrl)) {
    throw new TypeError("A valid HTTPS identity hub URL is required.");
  }
  const hub = new URL(identityHubUrl);

  async function getSession() {
    const response = await fetcher(sessionPath, { credentials: "same-origin" });
    if (response.status === 401) return { user: null, expired: true };
    if (!response.ok) throw new Error("Unable to retrieve the shared identity session.");
    return response.json();
  }

  function getAuthUrl({ mode = "login", returnTo } = {}) {
    if (!["anonymous", "signup", "login", "upgrade", "account", "recovery"].includes(mode)) {
      throw new TypeError("Unsupported identity flow.");
    }
    const url = new URL("/", hub);
    url.searchParams.set("mode", mode);
    if (returnTo) url.searchParams.set("returnTo", returnTo);
    return url.href;
  }

  function getLogoutUrl(returnTo) {
    const url = new URL("/", hub);
    url.searchParams.set("action", "logout");
    if (returnTo) url.searchParams.set("returnTo", returnTo);
    return url.href;
  }

  return Object.freeze({ getSession, getAuthUrl, getLogoutUrl });
}


export function createIdentitySessionHandler() {
  return async function handleIdentitySession(request, env) {
    if (request.method !== "GET") {
      return Response.json({ error: "Method not allowed." }, { status: 405 });
    }
    const cookieHeader = request.headers.get("cookie") || "";
    let encryptedToken = "";
    for (const part of cookieHeader.split(";")) {
      const separator = part.indexOf("=");
      if (separator >= 0 && part.slice(0, separator).trim() === "cw_identity") {
        encryptedToken = part.slice(separator + 1).trim();
        break;
      }
    }
    const routeHeaders = { "cache-control": "no-store", "x-cw-identity-route": "idea-garden" };
    if (!encryptedToken) {
      return Response.json({ user: null }, { headers: routeHeaders });
    }
    if (typeof env.IDENTITY_HUB?.fetch !== "function") {
      return Response.json(
        { error: "The shared identity service binding is not configured." },
        { status: 503, headers: { ...routeHeaders, "x-cw-identity-error": "hub-service-binding-missing" } }
      );
    }
    try {
      const hubRequest = new Request("https://identity-hub.quriospace.workers.dev/api/session", {
        headers: { cookie: "cw_identity=" + encryptedToken }
      });
      const response = await env.IDENTITY_HUB.fetch(hubRequest);
      const headers = new Headers(response.headers);
      headers.set("x-cw-identity-route", "idea-garden");
      headers.set("x-cw-identity-upstream-status", String(response.status));
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    } catch {
      return Response.json(
        { error: "The shared identity service is unavailable." },
        { status: 503, headers: { ...routeHeaders, "x-cw-identity-error": "hub-fetch-failed" } }
      );
    }
  };
}
