const MAX_SESSION_TOKEN_LENGTH = 16_384;
let recoveryPromise = null;
let recoveryIdentity = null;

function isUsableSession(session) {
  return typeof session?.accessToken === "string" && session.accessToken.length >= 20 &&
    session.accessToken.length <= MAX_SESSION_TOKEN_LENGTH &&
    typeof session.refreshToken === "string" && session.refreshToken.length >= 20 &&
    session.refreshToken.length <= MAX_SESSION_TOKEN_LENGTH;
}

/**
 * Resolve a complete pair for cookie publication. Supabase serializes auth
 * operations internally; this additional single-flight guard ensures concurrent
 * auth events share one recovery attempt and a failed attempt is not retried by
 * every subsequent event in the same page lifecycle.
 */
export async function ensurePublishableSession(session, identity) {
  if (!session?.accessToken) return null;
  if (isUsableSession(session)) {
    recoveryPromise = null;
    recoveryIdentity = null;
    return session;
  }

  if (recoveryIdentity !== identity) {
    recoveryIdentity = identity;
    recoveryPromise = null;
  }
  if (!recoveryPromise) {
    recoveryPromise = (async () => {
      const persisted = await identity.getSession();
      if (isUsableSession(persisted)) return persisted;

      const refreshed = await identity.refreshSession();
      if (isUsableSession(refreshed)) return refreshed;

      throw new Error(
        "The identity provider could not supply a complete access and refresh token pair. " +
        "A single recovery attempt was made, but the provider still returned an incomplete session. " +
        "Sign out and sign in again to establish a new session."
      );
    })();
  }

  const recovered = await recoveryPromise;
  if (session.user?.id && recovered.user?.id && session.user.id !== recovered.user.id) {
    throw new Error("The identity session changed while it was being synchronized. Please retry.");
  }
  return recovered;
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
      if (event === "SIGNED_OUT") { recoveryPromise = null; recoveryIdentity = null; }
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
