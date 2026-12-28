export async function ensureRefreshableSession(session, identity) {
  if (!session?.accessToken) return null;
  if (session.refreshToken) return session;

  // Auth callbacks can race the SDK's persisted-session update. Prefer the
  // canonical stored session; explicitly refresh once if it is not complete.
  let current = await identity.getSession();
  if (!current?.refreshToken) current = await identity.refreshSession();

  if (!current?.accessToken || !current.refreshToken) {
    throw new Error("The identity provider session has no refresh token. Sign out and sign in again to establish a renewable shared session.");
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
      // The identity provider can finish the email-confirmation callback after the
      // initial getSession() check. SIGNED_IN must run the same completion
      // path as a password login so the shared cookie is issued and the
      // original consumer app receives control again.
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
