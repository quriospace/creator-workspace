export type BearerCheck = boolean | "not-configured";

/**
 * Verify a standard Authorization: Bearer header.
 * Hash both values before comparison so the comparison itself does not reveal
 * how many leading token bytes matched.
 */
export async function verifyBearerToken(
  authorization: string | null,
  configuredToken: string | undefined,
): Promise<BearerCheck> {
  if (!configuredToken) return "not-configured";

  const match = authorization?.match(/^Bearer ([^\s]+)$/i);
  if (!match) return false;

  const encoder = new TextEncoder();
  const [expected, supplied] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(configuredToken)),
    crypto.subtle.digest("SHA-256", encoder.encode(match[1])),
  ]);

  const expectedBytes = new Uint8Array(expected);
  const suppliedBytes = new Uint8Array(supplied);
  let difference = 0;
  for (let index = 0; index < expectedBytes.length; index += 1) {
    difference |= expectedBytes[index] ^ suppliedBytes[index];
  }
  return difference === 0;
}
