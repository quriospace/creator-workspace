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

  async function completeLogout(signOut, onSignedOut = () => {}) {
    await signOut();
    await clearSharedSession();
    onSignedOut();
    await returnToApplication();
  }

  async function handleAuthStateChange(event, session) {
    try {
      if (event === "SIGNED_IN" && session) {
        await completeAuthentication(session);
        return;
      }
      if (event === "INITIAL_SESSION" && session && returnAfterAuthentication) {
        await completeAuthentication(session);
        return;
      }

      // Supabase owns persistence and refresh-token rotation. Publish each
      // current access token, including TOKEN_REFRESHED, without refreshing here.
      if (session) await publishSession(session);
      else await clearSharedSession();

      renderUser(session?.user || null);
      if (event === "PASSWORD_RECOVERY") showRecovery();
    } catch (error) {
      onError(error);
    }
  }

  return Object.freeze({ completeAuthentication, completeLogout, handleAuthStateChange });
}
