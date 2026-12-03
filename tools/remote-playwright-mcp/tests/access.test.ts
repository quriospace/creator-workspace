import assert from "node:assert/strict";
import test from "node:test";

import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
} from "jose";

import { verifyAccessToken, type AccessEnvironment } from "../src/access";

const teamDomain = "https://workspace.cloudflareaccess.com";
const audience = "test-application-audience";
const environment: AccessEnvironment = {
  REMOTE_BROWSER_ACCESS_TEAM_DOMAIN: teamDomain,
  REMOTE_BROWSER_ACCESS_POLICY_AUD: audience,
  REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL: "owner@example.com",
};

const { publicKey, privateKey } = await generateKeyPair("RS256");
const publicJwk = {
  ...(await exportJWK(publicKey)),
  kid: "test-signing-key",
  alg: "RS256",
  use: "sig",
};
const localKeySet = createLocalJWKSet({ keys: [publicJwk] });

async function issueToken(options: {
  email?: string;
  issuer?: string;
  tokenAudience?: string;
  signingKey?: typeof privateKey;
} = {}): Promise<string> {
  return new SignJWT({ email: options.email ?? "owner@example.com" })
    .setProtectedHeader({ alg: "RS256", kid: "test-signing-key" })
    .setIssuer(options.issuer ?? teamDomain)
    .setAudience(options.tokenAudience ?? audience)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(options.signingKey ?? privateKey);
}

test("accepts a correctly signed token for the configured user and audience", async () => {
  const result = await verifyAccessToken(await issueToken(), environment, localKeySet);
  assert.deepEqual(result, { ok: true, email: "owner@example.com" });
});

test("rejects a missing token", async () => {
  const result = await verifyAccessToken(null, environment, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "missing-token" });
});

test("fails closed when any required identity setting is missing", async () => {
  const result = await verifyAccessToken(await issueToken(), {
    ...environment,
    REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL: "",
  }, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "not-configured" });
});

test("rejects an invalid or untrusted team domain", async () => {
  const result = await verifyAccessToken(await issueToken(), {
    ...environment,
    REMOTE_BROWSER_ACCESS_TEAM_DOMAIN: "https://attacker.example",
  }, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "not-configured" });
});

test("rejects a token issued for a different application audience", async () => {
  const result = await verifyAccessToken(await issueToken({
    tokenAudience: "another-application",
  }), environment, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects a token from a different issuer", async () => {
  const result = await verifyAccessToken(await issueToken({
    issuer: "https://another.cloudflareaccess.com",
  }), environment, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});

test("rejects a valid token for a different signed-in user", async () => {
  const result = await verifyAccessToken(await issueToken({
    email: "someone-else@example.com",
  }), environment, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "email-not-allowed" });
});

test("rejects a token with no user email claim", async () => {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: "test-signing-key" })
    .setIssuer(teamDomain)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);

  const result = await verifyAccessToken(token, environment, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "email-not-allowed" });
});

test("rejects a token with a tampered signature", async () => {
  const token = await issueToken();
  const [header, payload, signature] = token.split(".");
  const replacement = signature[0] === "A" ? "B" : "A";
  const tampered = `${header}.${payload}.${replacement}${signature.slice(1)}`;
  const result = await verifyAccessToken(tampered, environment, localKeySet);
  assert.deepEqual(result, { ok: false, reason: "invalid-token" });
});
