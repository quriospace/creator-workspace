function requireProvider(provider) {
  const methods = [
    "getSession",
    "getUser",
    "onAuthStateChange",
    "signInAnonymously",
    "signUp",
    "signInWithPassword",
    "resetPasswordForEmail",
    "updatePassword",
    "upgradeAnonymousWithPassword",
    "signOut"
  ];
  if (!provider || methods.some(method => typeof provider[method] !== "function")) {
    throw new TypeError("Identity capability requires a provider implementing the identity auth contract.");
  }
  return provider;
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
  provider,
  anonymousLogin = false,
  accountUpgrade = false
} = {}) {
  const auth = requireProvider(provider);

  async function getSession() {
    return auth.getSession();
  }

  async function getUser() {
    return auth.getUser();
  }

  function onAuthStateChange(listener) {
    if (typeof listener !== "function") throw new TypeError("An auth-state listener is required.");
    return auth.onAuthStateChange(listener);
  }

  async function signInAnonymously(captchaToken) {
    if (!anonymousLogin) throw new Error("Anonymous identity is disabled for this application.");
    requireCaptcha(captchaToken);
    const result = await auth.signInAnonymously({ captchaToken });
    if (!result.user?.isAnonymous || !result.session) {
      throw new Error("The identity provider did not create an anonymous session.");
    }
    return result;
  }

  async function signUp({ email, password, captchaToken, emailRedirectTo } = {}) {
    requireEmail(email);
    requireNewPassword(password);
    requireCaptcha(captchaToken);
    return auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      captchaToken,
      emailRedirectTo
    });
  }

  async function signInWithPassword({ email, password, captchaToken } = {}) {
    requireEmail(email);
    if (typeof password !== "string" || !password) throw new TypeError("A password is required.");
    requireCaptcha(captchaToken);
    return auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
      captchaToken
    });
  }

  async function resetPasswordForEmail(email, { captchaToken, redirectTo } = {}) {
    requireEmail(email);
    requireCaptcha(captchaToken);
    return auth.resetPasswordForEmail(email.trim().toLowerCase(), { captchaToken, redirectTo });
  }

  async function updatePassword(password, captchaToken) {
    requireNewPassword(password);
    requireCaptcha(captchaToken);
    return auth.updatePassword(password, captchaToken);
  }

  async function upgradeAnonymousWithPassword({ email, password, captchaToken } = {}) {
    if (!accountUpgrade) throw new Error("Anonymous account upgrades are not enabled for this application.");
    requireEmail(email);
    requireNewPassword(password);
    requireCaptcha(captchaToken);
    const user = await getUser();
    if (!user?.isAnonymous) throw new Error("Only an anonymous identity can be upgraded.");
    const upgraded = await auth.upgradeAnonymousWithPassword({
      email: email.trim().toLowerCase(),
      password,
      captchaToken
    });
    if (!upgraded || upgraded.id !== user.id) {
      throw new Error("The identity provider did not preserve the anonymous user's identity during upgrade.");
    }
    return upgraded;
  }

  async function signOut() {
    return auth.signOut();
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
    const routeHeaders = { "cache-control": "no-store" };
    if (!encryptedToken) return Response.json({ user: null }, { headers: routeHeaders });
    if (typeof env.IDENTITY_HUB?.fetch !== "function") {
      return Response.json(
        { error: "The shared identity service binding is not configured." },
        { status: 503, headers: routeHeaders }
      );
    }
    const hubHost = String(env.IDENTITY_HUB_HOST || "");
    if (!/^[a-z0-9.-]{1,253}$/i.test(hubHost)) {
      return Response.json(
        { error: "The shared identity service host is not configured." },
        { status: 503, headers: routeHeaders }
      );
    }
    try {
      const hubRequest = new Request("https://" + hubHost + "/api/session", {
        headers: { cookie: "cw_identity=" + encryptedToken }
      });
      const response = await env.IDENTITY_HUB.fetch(hubRequest);
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers
      });
    } catch {
      return Response.json(
        { error: "The shared identity service is unavailable." },
        { status: 503, headers: routeHeaders }
      );
    }
  };
}
