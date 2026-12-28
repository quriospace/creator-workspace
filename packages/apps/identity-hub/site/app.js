import { createSupabaseIdentityProvider } from "@creator-workspace/provider-supabase-identity";
import { createIdentityCapability } from "@creator-workspace/capability-identity";
import { createIdentitySessionFlow } from "./session-flow.js";
import publicConfig from "./config.js";

const provider = createSupabaseIdentityProvider({
  url: publicConfig.identityProvider.url,
  publishableKey: publicConfig.identityProvider.publishableKey
});
const identity = createIdentityCapability({ provider, anonymousLogin: true, accountUpgrade: true });
const params = new URLSearchParams(location.search);
const requestedMode = params.get("mode") || "login";
const returnTo = params.get("returnTo");
const action = params.get("action");
const title = document.querySelector("#identity-title");
const status = document.querySelector("#identity-status");
const message = document.querySelector("#message");
const captchaContainer = document.querySelector("#captcha");
const signOutButton = document.querySelector("#sign-out");
const accountPanel = document.querySelector("#account-panel");
const upgradePendingPanel = document.querySelector("#upgrade-pending");
const forms = {
  signup: document.querySelector("#signup-form"),
  login: document.querySelector("#login-form"),
  upgrade: document.querySelector("#upgrade-form"),
  upgradePassword: document.querySelector("#upgrade-password-form"),
  recovery: document.querySelector("#recovery-form"),
  reset: document.querySelector("#reset-form")
};
let captchaWidget;
let captchaToken = "";
let redirecting = false;
let sessionFlow;
let approvedReturnUrl = null;
let upgradePending = false;
let appReady = false;
let authBusy = false;
const goToAppLink = document.querySelector("#go-to-app");

function updateControls() {
  for (const button of document.querySelectorAll("button")) button.disabled = !appReady || authBusy;
  document.body.dataset.ready = String(appReady);
}

function setMessage(value, kind = "info") {
  message.textContent = value;
  message.dataset.kind = kind;
  message.setAttribute("role", kind === "error" ? "alert" : "status");
}

function showMode(mode) {
  for (const [name, form] of Object.entries(forms)) form.hidden = name !== mode;
  accountPanel.hidden = mode !== "account";
  upgradePendingPanel.hidden = mode !== "upgrade-pending";
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
}

function renderUser(user) {
  document.querySelector(".tabs").hidden = Boolean(user);
  if (!user) {
    captchaContainer.hidden = false;
    title.textContent = "Welcome";
    status.textContent = "No shared identity yet";
    signOutButton.hidden = true;
    accountPanel.hidden = true;
    upgradePendingPanel.hidden = true;
    return;
  }
  const pendingEmail = user.pendingEmail || (user.isAnonymous ? user.email : null);
  const awaitingConfirmation = user.isAnonymous && (upgradePending || pendingEmail);
  captchaContainer.hidden = true;
  title.textContent = awaitingConfirmation ? "Confirm your email" : user.isAnonymous ? "Guest identity" : "Your account";
  status.textContent = awaitingConfirmation
    ? "Email confirmation pending"
    : user.email || ("Guest · " + user.id.slice(0, 8));
  document.querySelector("#account-email").textContent = user.email || pendingEmail || "Anonymous guest";
  document.querySelector("#account-id").textContent = "Identity ID: " + user.id;
  document.querySelector("#pending-email").textContent = pendingEmail || user.email || "the email address you entered";
  signOutButton.hidden = false;
  showMode(awaitingConfirmation ? "upgrade-pending" : user.isAnonymous ? "upgrade" : "account");
}

function takeCaptcha() {
  if (!captchaToken) throw new Error("Complete the security check before continuing.");
  const token = captchaToken;
  captchaToken = "";
  if (window.turnstile && captchaWidget !== undefined) window.turnstile.reset(captchaWidget);
  return token;
}

async function publishSession(session) {
  if (!session?.accessToken) return;
  const response = await fetch("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accessToken: session.accessToken })
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "The shared session could not be established.");
  }
}

async function clearSharedSession() {
  const response = await fetch("/api/session", { method: "DELETE" });
  if (!response.ok) throw new Error("The shared session could not be cleared.");
}

async function validatedReturnUrl() {
  if (!returnTo) return null;
  const response = await fetch("/api/redirect?returnTo=" + encodeURIComponent(returnTo));
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The return application is not approved.");
  return result.url;
}

async function returnToApplication() {
  if (!approvedReturnUrl || redirecting) return;
  redirecting = true;
  location.replace(approvedReturnUrl);
}

function completeAuthentication(session) {
  return sessionFlow.completeAuthentication(session);
}

async function initialize() {
  if (!publicConfig.identityProvider?.url || !publicConfig.identityProvider?.publishableKey || !publicConfig.turnstileSiteKey) {
    setMessage("Identity is not configured. Contact the application administrator.", "error");
    return;
  }
  if (window.turnstile) {
    captchaWidget = window.turnstile.render(captchaContainer, {
      sitekey: publicConfig.turnstileSiteKey,
      action: "identity_auth",
      callback(token) {
        captchaToken = token;
        setMessage("Security check complete.");
      },
      "expired-callback"() {
        captchaToken = "";
        setMessage("Security check expired. Complete it again.");
      },
      "error-callback"(errorCode) {
        captchaToken = "";
        setMessage("Security check failed" +
          (errorCode ? " (Cloudflare error " + errorCode + ")" : "") +
          ". Check the Turnstile widget hostname and site key, then try again.", "error");
      }
    });
  } else {
    setMessage("The security check could not load. Refresh before starting an authentication action.", "error");
  }

  sessionFlow = createIdentitySessionFlow({
    publishSession,
    clearSharedSession,
    renderUser,
    returnToApplication,
    returnAfterAuthentication: action !== "logout" && !["account", "upgrade", "upgrade-pending", "upgrade-password"].includes(requestedMode),
    showRecovery: () => showMode("recovery"),
    onComplete: () => setMessage("Your identity is ready across Creator Workspace apps.", "success"),
    onError: error => setMessage(error instanceof Error ? error.message : "Unable to synchronize the shared identity.", "error")
  });

  if (returnTo) {
    try {
      approvedReturnUrl = await validatedReturnUrl();
      if (approvedReturnUrl) {
        goToAppLink.href = approvedReturnUrl;
        goToAppLink.hidden = false;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The return application is not approved.", "error");
    }
  }

  // Subscribe only after the return URL is validated. Supabase emits
  // INITIAL_SESSION for an already-authenticated browser; that session must
  // be published and the user returned to the requesting app as well.
  let resolveInitialAuthState;
  const initialAuthState = new Promise(resolve => { resolveInitialAuthState = resolve; });
  identity.onAuthStateChange((event, session) => {
    queueMicrotask(async () => {
      await sessionFlow.handleAuthStateChange(event, session);
      if (event === "INITIAL_SESSION") resolveInitialAuthState();
    });
  });
  await initialAuthState;

  const session = await identity.getSession();
  renderUser(session?.user || null);

  if (action === "logout") {
    await identity.signOut();
    await clearSharedSession();
    setMessage("You have signed out of Creator Workspace.", "success");
    await returnToApplication();
    appReady = true;
    updateControls();
    return;
  }

  if (requestedMode === "upgrade-password") {
    if (!session) {
      showMode("login");
      setMessage("Your email was confirmed, but this browser could not restore the guest session. Sign in with the confirmed email to continue.", "error");
    } else {
      // Supabase processes the PKCE confirmation callback and manages token
      // refresh internally. Read the resulting session and authoritative user;
      // never trigger a second refresh from the Hub application.
      const currentSession = await identity.getSession();
      const confirmedUser = await identity.getUser();
      if (currentSession?.user?.id !== session.user?.id || confirmedUser?.id !== session.user?.id) {
        throw new Error("The confirmed account did not match the guest identity in this browser.");
      }
      const confirmedSession = { ...currentSession, user: confirmedUser };
      await publishSession(confirmedSession);
      renderUser(confirmedUser);
      if (confirmedUser.isAnonymous) {
        upgradePending = true;
        showMode("upgrade-pending");
        setMessage("Your email confirmation is not complete yet. Open the latest confirmation email and follow its link.", "error");
      } else {
        showMode("upgradePassword");
        title.textContent = "Guest identity saved";
        status.textContent = "Your guest identity is now permanent.";
        setMessage("Your guest identity is now permanent. If you already set a password, skip this step; otherwise, choose one now.", "success");
      }
    }
  } else if (requestedMode === "upgrade-pending" && session?.user?.isAnonymous) {
    upgradePending = true;
    showMode("upgrade-pending");
    setMessage("Confirm the email address from the latest message to finish saving this guest identity.");
  } else if (requestedMode === "recovery") {
    showMode("recovery");
    setMessage("Choose a new password for your account.");
  } else if (requestedMode === "upgrade" && session?.user?.isAnonymous) {
    showMode(session.user.pendingEmail || session.user.email ? "upgrade-pending" : "upgrade");
  } else if (requestedMode === "account" && session) {
    showMode(session.user?.isAnonymous ? (session.user.pendingEmail ? "upgrade-pending" : "upgrade") : "account");
  } else if (session) {
    await completeAuthentication(session);
  } else {
    showMode(["anonymous", "signup", "login"].includes(requestedMode) ? requestedMode : "login");
  }
  const returnNote = document.querySelector("#return-note");
  returnNote.hidden = !approvedReturnUrl;
  returnNote.textContent = ["account", "upgrade", "upgrade-pending", "upgrade-password"].includes(requestedMode)
    ? "Your app is ready when you are. Use Go to app whenever you want to return."
    : "After authentication, you will return to the app that brought you here.";
  appReady = true;
  updateControls();
}

async function runAuth(operation, successMessage, { captcha = true } = {}) {
  authBusy = true;
  updateControls();
  setMessage("Working…");
  try {
    const result = await operation(captcha ? takeCaptcha() : null);
    if (result?.noComplete) {
      setMessage(result.message, "success");
      return;
    }
    const session = result === null ? null : result?.session || await identity.getSession();
    if (session) {
      await completeAuthentication(session);
      setMessage(successMessage, "success");
    } else setMessage(successMessage, "success");
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "The identity request failed.", "error");
  } finally {
    authBusy = false;
    updateControls();
  }
}

document.querySelectorAll("[data-mode]").forEach(button => {
  button.addEventListener("click", () => {
    showMode(button.dataset.mode);
    setMessage("Complete the security check before continuing.");
  });
});

document.querySelector("#signup-form").addEventListener("submit", event => {
  event.preventDefault();
  const callback = new URL("/", location.origin);
  callback.searchParams.set("mode", "login");
  if (returnTo) callback.searchParams.set("returnTo", returnTo);
  runAuth(token => identity.signUp({
    email: document.querySelector("#signup-email").value,
    password: document.querySelector("#signup-password").value,
    captchaToken: token,
    emailRedirectTo: callback.href
  }), "Check your email to confirm your new account. Return here after confirmation to continue.");
});

document.querySelector("#login-form").addEventListener("submit", event => {
  event.preventDefault();
  runAuth(token => identity.signInWithPassword({
    email: document.querySelector("#login-email").value,
    password: document.querySelector("#login-password").value,
    captchaToken: token
  }), "Login completed. Your session is being restored.");
});

document.querySelector("#upgrade-form").addEventListener("submit", event => {
  event.preventDefault();
  const callback = new URL("/", location.origin);
  callback.searchParams.set("mode", "upgrade-password");
  if (returnTo) callback.searchParams.set("returnTo", returnTo);
  runAuth(async token => {
    upgradePending = true;
    try {
      await identity.linkAnonymousEmail({
        email: document.querySelector("#upgrade-email").value,
        captchaToken: token,
        emailRedirectTo: callback.href
      });
      const currentUrl = new URL(location.href);
      currentUrl.searchParams.set("mode", "upgrade-pending");
      history.replaceState(null, "", currentUrl);
      await publishSession(await identity.getSession());
      return null;
    } catch (error) {
      upgradePending = false;
      throw error;
    }
  }, "Email linked. Continue with the next step shown here.", { captcha: false });
});

document.querySelector("#upgrade-password-form").addEventListener("submit", event => {
  event.preventDefault();
  runAuth(async token => {
    await identity.updatePassword(document.querySelector("#upgrade-new-password").value, token);
    return { session: await identity.getSession() };
  }, "Your password has been saved.", { captcha: false });
});

document.querySelector("#skip-password-setup").addEventListener("click", () => {
  showMode("account");
  title.textContent = "Your account";
  status.textContent = "Your guest identity is now permanent.";
  setMessage("You can sign in with the password you already set. If you do not remember it, use Forgot password from the login screen.", "success");
});

document.querySelector("#forgot-password").addEventListener("click", () => {
  showMode("reset");
  setMessage("Enter the email address on your account.");
});
document.querySelector("#reset-form").addEventListener("submit", event => {
  event.preventDefault();
  const callback = new URL("/", location.origin);
  callback.searchParams.set("mode", "recovery");
  if (returnTo) callback.searchParams.set("returnTo", returnTo);
  runAuth(async token => {
    await identity.resetPasswordForEmail(document.querySelector("#reset-email").value, {
      captchaToken: token,
      redirectTo: callback.href
    });
    return null;
  }, "If the account exists, a password reset link has been sent. Check your inbox and spam folder.");
});

document.querySelector("#recovery-form").addEventListener("submit", event => {
  event.preventDefault();
  runAuth(async token => {
    await identity.updatePassword(document.querySelector("#new-password").value, token);
    return { session: await identity.getSession() };
  }, "Your password has been updated.", { captcha: false });
});

signOutButton.addEventListener("click", async () => {
  authBusy = true;
  updateControls();
  try {
    await identity.signOut();
    await clearSharedSession();
    renderUser(null);
    showMode("login");
    setMessage("You have signed out of all Creator Workspace apps in this browser.", "success");
  } catch (error) {
    setMessage(error instanceof Error ? error.message : "Unable to sign out.", "error");
  } finally {
    authBusy = false;
    updateControls();
  }
});

document.querySelector("[data-mode='anonymous']").addEventListener("click", () => {
  runAuth(token => identity.signInAnonymously(token), "Guest identity created.");
});

initialize().catch(error => {
  setMessage(error instanceof Error ? error.message : "Unable to initialize identity.", "error");
  appReady = false;
  updateControls();
});

updateControls();
