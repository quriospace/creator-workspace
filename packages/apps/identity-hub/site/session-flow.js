const MAX_SESSION_TOKEN_LENGTH = 16_384;

function isUsableSession(session) {
  return typeof session?.accessToken === "string" && session.accessToken.length >= 20 && session.accessToken.length <= MAX_SESSION_TOKEN_LENGTH &&
    typeof session.refreshToken === "string" && session.refreshToken.length >= 20 && session.refreshToken.length <= MAX_SESSION_TOKEN_LENGTH;
}

function describeTokenPair(session) {
  const length = value => typeof value === "string" ? String(value.length) : "missing";
  return `access=${length(session?.accessToken)}, refresh=${length(session?.refreshToken)}`;
}

export async function ensureRefreshableSession(session, identity) {
  if (!session?.accessToken) return null;
  if (isUsableSession(session)) return session;

  // Auth callbacks may contain a partial or malformed token pair. Never send
  // that pair to the Worker: resolve the canonical persisted pair, then force
  // a refresh if either token still fails the Worker contract.
  const callbackPair = describeTokenPair(session);
  const persisted = await identity.getSession();
  let current = persisted;
  let refreshed = null;
  if (!isUsableSession(current)) {
    refreshed = await identity.refreshSession();
    current = refreshed;
  }

  if (!isUsableSession(current)) {
    throw new Error(
      "The identity provider could not supply valid access and refresh tokens. " +
      "Token lengths (callback: " + callbackPair +
      "; persisted: " + describeTokenPair(persisted) +
      "; refreshed: " + describeTokenPair(refreshed) +
      "). No token values were logged. Sign out and sign in again to establish a renewable shared session."
    );
  }
  if (session.user?.id && current.user?.id && session.user.id !== current.user.id) {
    throw new Error("The identity session changed while it was being synchronized. Please retry.");
  }
  return current;
}

export function createIdentitySessionFlow({
  publishSession,
  clearSharedSession,
  renderUser,
  returnToApplication,
  returnAfterAuthentication = true,
  showRecovery = () => {},
  onComplete = () => {},
  onError = () => {}
}) {
  let completion = null;

  async function completeAuthentication(session) {
    if (!session?.accessToken) return;
    if (completion) return completion;

    completion = (async () => {
      await publishSession(session);
      renderUser(session.user || null);
      onComplete();
      if (returnAfterAuthentication) await returnToApplication();
    })();

    try {
      await completion;
    } finally {
      completion = null;
    }
  }

  async function handleAuthStateChange(event, session) {
    try {
      if (event === "SIGNED_IN" && session) {
        await completeAuthentication(session);
        return;
      }

      if (session) await publishSession(session);
      else await clearSharedSession();

      renderUser(session?.user || null);
      if (event === "PASSWORD_RECOVERY") showRecovery();
    } catch (error) {
      onError(error);
    }
  }

  return Object.freeze({ completeAuthentication, handleAuthStateChange });
}
