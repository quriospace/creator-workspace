function requireProvider(provider) {
  const methods = ["getSession","refreshSession","getUser","onAuthStateChange","signInAnonymously","signUp","signInWithPassword","resetPasswordForEmail","updatePassword","linkAnonymousEmail","signOut"];
  if (!provider || methods.some(method => typeof provider[method] !== "function")) throw new TypeError("Identity capability requires a provider implementing the identity auth contract.");
  return provider;
}
function requireCaptcha(token) {
  if (typeof token !== "string" || !token.trim()) throw new TypeError("Complete the security check before continuing.");
}
function requireEmail(email) {
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new TypeError("Enter a valid email address.");
}
function requireNewPassword(password) {
  if (typeof password !== "string" || password.length < 8) throw new TypeError("Choose a password with at least 8 characters.");
}

export function createIdentityCapability({ provider, anonymousLogin = false, accountUpgrade = false } = {}) {
  const auth = requireProvider(provider);
  async function getSession() { return auth.getSession(); }
  async function refreshSession() { return auth.refreshSession(); }
  async function getUser() { return auth.getUser(); }
  function onAuthStateChange(listener) {
    if (typeof listener !== "function") throw new TypeError("An auth-state listener is required.");
    return auth.onAuthStateChange(listener);
  }
  async function signInAnonymously(captchaToken) {
    if (!anonymousLogin) throw new Error("Guest access is disabled for this application.");
    requireCaptcha(captchaToken);
    const result = await auth.signInAnonymously({ captchaToken });
    if (!result.user?.isAnonymous || !result.session) throw new Error("The identity provider did not create a guest session.");
    return result;
  }
  async function signUp({ email, password, captchaToken, emailRedirectTo } = {}) {
    requireEmail(email); requireNewPassword(password); requireCaptcha(captchaToken);
    return auth.signUp({ email: email.trim().toLowerCase(), password, captchaToken, emailRedirectTo });
  }
  async function signInWithPassword({ email, password, captchaToken } = {}) {
    requireEmail(email);
    if (typeof password !== "string" || !password) throw new TypeError("Enter your password.");
    requireCaptcha(captchaToken);
    return auth.signInWithPassword({ email: email.trim().toLowerCase(), password, captchaToken });
  }
  async function resetPasswordForEmail(email, { captchaToken, redirectTo } = {}) {
    requireEmail(email); requireCaptcha(captchaToken);
    return auth.resetPasswordForEmail(email.trim().toLowerCase(), { captchaToken, redirectTo });
  }
  async function updatePassword(password) {
    requireNewPassword(password);
    return auth.updatePassword(password);
  }
  async function linkAnonymousEmail({ email, emailRedirectTo } = {}) {
    if (!accountUpgrade) throw new Error("Guest account conversion is not enabled for this application.");
    requireEmail(email);
    const user = await getUser();
    if (!user?.isAnonymous) throw new Error("Only a guest identity can be converted.");
    const linked = await auth.linkAnonymousEmail({ email: email.trim().toLowerCase(), emailRedirectTo });
    if (!linked || linked.id !== user.id) throw new Error("The identity provider did not preserve the guest user's identity while linking the email.");
    return linked;
  }
  async function signOut() { return auth.signOut(); }
  return Object.freeze({ getSession, refreshSession, getUser, onAuthStateChange, signInAnonymously, signUp, signInWithPassword, resetPasswordForEmail, updatePassword, linkAnonymousEmail, signOut });
}

export function createIdentityClient({ identityHubUrl, fetcher = fetch, sessionPath = "/api/identity/session" } = {}) {
  if (typeof identityHubUrl !== "string" || !/^https:\/\//.test(identityHubUrl)) throw new TypeError("A valid HTTPS identity hub URL is required.");
  const hub = new URL(identityHubUrl);
  async function getSession() {
    const response = await fetcher(sessionPath, { credentials: "same-origin" });
    if (response.status === 401) return { user: null, expired: true };
    if (!response.ok) throw new Error("Unable to retrieve the shared identity session.");
    return response.json();
  }
  function getAuthUrl({ mode = "login", returnTo } = {}) {
    if (!["anonymous", "signup", "login", "upgrade", "upgrade-pending", "upgrade-password", "account", "recovery"].includes(mode)) throw new TypeError("Unsupported identity flow.");
    const url = new URL("/", hub); url.searchParams.set("mode", mode); if (returnTo) url.searchParams.set("returnTo", returnTo);
    return url.href;
  }
  function getLogoutUrl(returnTo) {
    const url = new URL("/", hub); url.searchParams.set("action", "logout"); if (returnTo) url.searchParams.set("returnTo", returnTo);
    return url.href;
  }
  return Object.freeze({ getSession, getAuthUrl, getLogoutUrl });
}

export function createIdentitySessionHandler() {
  return async function handleIdentitySession(request, env) {
    if (request.method !== "GET") return Response.json({ error: "Method not allowed." }, { status: 405 });
    const cookieName = env.IDENTITY_COOKIE_NAME || "cw_identity";
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(cookieName)) return Response.json({ error: "The shared identity cookie name is invalid." }, { status: 503, headers: { "cache-control": "no-store" } });
    const cookieHeader = request.headers.get("cookie") || "";
    let encryptedToken = "";
    for (const part of cookieHeader.split(";")) {
      const separator = part.indexOf("=");
      if (separator >= 0 && part.slice(0, separator).trim() === cookieName) { encryptedToken = part.slice(separator + 1).trim(); break; }
    }
    const routeHeaders = { "cache-control": "no-store" };
    if (!encryptedToken) return Response.json({ user: null }, { headers: routeHeaders });
    if (typeof env.IDENTITY_HUB?.fetch !== "function") return Response.json({ error: "The shared identity service binding is not configured." }, { status: 503, headers: routeHeaders });
    const hubHost = String(env.IDENTITY_HUB_HOST || "");
    if (!/^[a-z0-9.-]{1,253}$/i.test(hubHost)) return Response.json({ error: "The shared identity service host is not configured." }, { status: 503, headers: routeHeaders });
    try {
      const hubRequest = new Request("https://" + hubHost + "/api/session", { headers: { cookie: cookieName + "=" + encryptedToken } });
      const response = await env.IDENTITY_HUB.fetch(hubRequest);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch {
      return Response.json({ error: "The shared identity service is unavailable." }, { status: 503, headers: routeHeaders });
    }
  };
}
