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
const forms = {
  signup: document.querySelector("#signup-form"),
  login: document.querySelector("#login-form"),
  upgrade: document.querySelector("#upgrade-form"),
  recovery: document.querySelector("#recovery-form"),
  reset: document.querySelector("#reset-form")
};
let captchaWidget;
let captchaToken = "";
let redirecting = false;
let sessionFlow;
let approvedReturnUrl = null;
const goToAppLink = document.querySelector("#go-to-app");

function showMode(mode) {
  for (const [name, form] of Object.entries(forms)) form.hidden = name !== mode;
  accountPanel.hidden = mode !== "account";
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
}

function renderUser(user) {
  document.querySelector(".tabs").hidden = Boolean(user);
  captchaContainer.hidden = Boolean(user && !user.isAnonymous);
  if (!user) {
    title.textContent = "Welcome";
    status.textContent = "No shared identity yet";
    signOutButton.hidden = true;
    accountPanel.hidden = true;
    return;
  }
  title.textContent = user.isAnonymous ? "Guest identity" : "Your account";
  status.textContent = user.email || ("Guest · " + user.id.slice(0, 8));
  document.querySelector("#account-email").textContent = user.email || "Anonymous guest";
  document.querySelector("#account-id").textContent = "Identity ID: " + user.id;
  signOutButton.hidden = false;
  showMode(user.isAnonymous ? "upgrade" : "account");
}

function takeCaptcha() {
  if (!captchaToken) throw new Error("Complete the security check first.");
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
    message.textContent = "Identity is not configured. Contact the application administrator.";
    return;
  }
  if (window.turnstile) {
    captchaWidget = window.turnstile.render(captchaContainer, {
      sitekey: publicConfig.turnstileSiteKey,
      action: "identity_auth",
      callback(token) {
        captchaToken = token;
        message.textContent = "Security check complete.";
      },
      "expired-callback"() {
        captchaToken = "";
        message.textContent = "Security check expired. Complete it again.";
      },
      "error-callback"(errorCode) {
        captchaToken = "";
        message.textContent = "Security check failed" +
          (errorCode ? " (Cloudflare error " + errorCode + ")" : "") +
          ". Check the Turnstile widget hostname and site key, then try again.";
      }
    });
  } else {
    message.textContent = "The security check could not load. You can still view or sign out of your identity; refresh before starting an authentication action.";
  }

  sessionFlow = createIdentitySessionFlow({
    publishSession,
    clearSharedSession,
    renderUser,
    returnToApplication,
    returnAfterAuthentication: !["account", "upgrade"].includes(requestedMode),
    showRecovery: () => showMode("recovery"),
    onComplete: () => {
      message.textContent = "Your identity is ready across Creator Workspace apps.";
    },
    onError: error => {
      message.textContent = error instanceof Error ? error.message : "Unable to synchronize the shared identity.";
    }
  });

  identity.onAuthStateChange((event, session) => {
    queueMicrotask(() => sessionFlow.handleAuthStateChange(event, session));
  });

  if (returnTo) {
    try {
      approvedReturnUrl = await validatedReturnUrl();
      if (approvedReturnUrl) {
        goToAppLink.href = approvedReturnUrl;
        goToAppLink.hidden = false;
      }
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : "The return application is not approved.";
    }
  }

  const session = await identity.getSession();
  renderUser(session?.user || null);

  if (action === "logout") {
    await identity.signOut();
    await clearSharedSession();
    message.textContent = "You have signed out of Creator Workspace.";
    await returnToApplication();
    return;
  }

  if (requestedMode === "recovery") {
    showMode("recovery");
    message.textContent = "Choose a new password for your account.";
  } else if (requestedMode === "upgrade" && session?.user?.isAnonymous) {
    showMode("upgrade");
  } else if (requestedMode === "account" && session) {
    showMode(session.user?.isAnonymous ? "upgrade" : "account");
  } else if (session) {
    await completeAuthentication(session);
  } else {
    showMode(["anonymous", "signup", "login"].includes(requestedMode) ? requestedMode : "login");
  }
  const returnNote = document.querySelector("#return-note");
  returnNote.hidden = !approvedReturnUrl;
  returnNote.textContent = ["account", "upgrade"].includes(requestedMode)
    ? "Your app is ready when you are. Use Go to app whenever you want to return."
    : "After authentication, you will return to the app that brought you here.";
}

async function runAuth(operation, successMessage) {
  message.textContent = "Working…";
  try {
    const result = await operation(takeCaptcha());
    const session = result?.session || await identity.getSession();
    if (session) await completeAuthentication(session);
    else message.textContent = successMessage;
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : "The identity request failed.";
  }
}

document.querySelectorAll("[data-mode]").forEach(button => {
  button.addEventListener("click", () => {
    showMode(button.dataset.mode);
    message.textContent = "Complete the security check before continuing.";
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
  runAuth(async token => {
    await identity.upgradeAnonymousWithPassword({
      email: document.querySelector("#upgrade-email").value,
      password: document.querySelector("#upgrade-password").value,
      captchaToken: token
    });
    return { session: await identity.getSession() };
  }, "Check your email to confirm the address linked to your guest identity.");
});

document.querySelector("#forgot-password").addEventListener("click", () => showMode("reset"));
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
  }, "If the account exists, a password reset link has been sent.");
});

document.querySelector("#recovery-form").addEventListener("submit", event => {
  event.preventDefault();
  runAuth(async token => {
    await identity.updatePassword(document.querySelector("#new-password").value, token);
    return { session: await identity.getSession() };
  }, "Your password has been updated.");
});

signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  try {
    await identity.signOut();
    await clearSharedSession();
    renderUser(null);
    showMode("login");
    message.textContent = "You have signed out of all Creator Workspace apps in this browser.";
  } catch (error) {
    message.textContent = error instanceof Error ? error.message : "Unable to sign out.";
  } finally {
    signOutButton.disabled = false;
  }
});

document.querySelector("[data-mode='anonymous']").addEventListener("click", () => {
  runAuth(token => identity.signInAnonymously(token), "Guest identity created.");
});

initialize().catch(error => {
  message.textContent = error instanceof Error ? error.message : "Unable to initialize identity.";
});
