import assert from "node:assert/strict";
import test from "node:test";
import { parseAllowedDomains } from "./domain-policy.mjs";

test("parses and normalizes an exact comma-separated domain allowlist", () => {
  assert.deepEqual(parseAllowedDomains(" Staging.Example.com,app.example.test,staging.example.com "), [
    "staging.example.com",
    "app.example.test"
  ]);
});

test("fails closed when the domain allowlist is missing or empty", () => {
  for (const value of [undefined, "", " , "]) {
    assert.throws(() => parseAllowedDomains(value), /BROWSER_MCP_ALLOWED_DOMAINS/);
  }
});

test("rejects URLs, wildcards, ports, paths, IP addresses and single-label hosts", () => {
  for (const value of [
    "https://example.com",
    "*.example.com",
    "example.com:443",
    "example.com/path",
    "127.0.0.1",
    "localhost"
  ]) {
    assert.throws(() => parseAllowedDomains(value), /Invalid Browser MCP test domain/);
  }
});
