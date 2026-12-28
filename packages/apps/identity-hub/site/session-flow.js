const MAX_SESSION_TOKEN_LENGTH = 16_384;

function isUsableSession(session) {
  return typeof session?.accessToken === "string" && session.accessToken.length >= 20 &&
    session.accessToken.length <= MAX_SESSION_TOKEN_LENGTH &&
    typeof session.refreshToken === "string" && session.refreshToken.length >= 20 &&
    session.refreshToken.length <= MAX_SESSION_TOKEN_LENGTH;
}

/**
 * Resolve a complete pair for cookie publication without initiating a refresh.
 * Supabase owns browser token refresh (autoRefreshToken). Calling refreshSession
 * here races that rotating-token lifecycle when multiple auth events arrive.
 */
export async function ensurePublishableSession(session, identity) {
  if (!session?.accessToken) return null;
  if (isUsableSession(session)) return session;

  const persisted = await identity.getSession();
  if (isUsableSession(persisted)) {
    if (session.user?.id && persisted.user?.id && session.user.id !== persisted.user.id) {
      throw new Error("The identity session changed while it was being synchronized. Please retry.");
    }
    return persisted;
  }

  throw new Error(
    "The identity provider could not supply a complete access and refresh token pair. " +
    "The current provider session is incomplete; no additional refresh was attempted. " +
    "Please retry sign-in. If the problem continues, contact the administrator."
  );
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
