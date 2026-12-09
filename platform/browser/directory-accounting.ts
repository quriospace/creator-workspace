export type SessionProbeResult = "active" | "inactive" | "unknown";

/**
 * Reconcile the directory's capacity ledger without treating an unavailable
 * status endpoint as proof that a provider session has expired.
 */
export async function reconcileActiveSessions(
  sessionIds: readonly string[],
  probe: (sessionId: string) => Promise<SessionProbeResult>,
): Promise<string[]> {
  const retained: string[] = [];
  for (const sessionId of sessionIds) {
    let result: SessionProbeResult = "unknown";
    try {
      result = await probe(sessionId);
    } catch {
      result = "unknown";
    }
    if (result !== "inactive") retained.push(sessionId);
  }
  return retained;
}
