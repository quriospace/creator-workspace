import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";

type KeySet = JWTVerifyGetKey;

export interface AccessEnvironment {
  REMOTE_BROWSER_ACCESS_TEAM_DOMAIN?: string;
  REMOTE_BROWSER_ACCESS_POLICY_AUD?: string;
  REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL?: string;
}

export type AccessCheck =
  | { ok: true; email: string }
  | {
      ok: false;
      reason: "not-configured" | "missing-token" | "invalid-token" | "email-not-allowed";
    };

const remoteKeySets = new Map<string, KeySet>();

function normalizeTeamDomain(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !url.hostname.endsWith(".cloudflareaccess.com") ||
      url.hostname === "cloudflareaccess.com" ||
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

function getRemoteKeySet(issuer: string): KeySet {
  let keySet = remoteKeySets.get(issuer);
  if (!keySet) {
    keySet = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
    remoteKeySets.set(issuer, keySet);
  }
  return keySet;
}

export async function verifyAccessToken(
  token: string | null,
  environment: AccessEnvironment,
  keySetOverride?: KeySet,
): Promise<AccessCheck> {
  const issuer = normalizeTeamDomain(environment.REMOTE_BROWSER_ACCESS_TEAM_DOMAIN);
  const audience = environment.REMOTE_BROWSER_ACCESS_POLICY_AUD?.trim();
  const allowedEmail = environment.REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL?.trim().toLowerCase();

  // The MCP service must remain closed until every identity check is configured.
  if (!issuer || !audience || !allowedEmail) {
    return { ok: false, reason: "not-configured" };
  }

  if (!token) {
    return { ok: false, reason: "missing-token" };
  }

  try {
    const keySet = keySetOverride ?? getRemoteKeySet(issuer);
    const { payload } = await jwtVerify(token, keySet, {
      issuer,
      audience,
      algorithms: ["RS256"],
    });

    const email = typeof payload.email === "string"
      ? payload.email.trim().toLowerCase()
      : "";

    if (!email || email !== allowedEmail) {
      return { ok: false, reason: "email-not-allowed" };
    }

    return { ok: true, email };
  } catch {
    // Do not expose token-validation details to unauthenticated callers.
    return { ok: false, reason: "invalid-token" };
  }
}
