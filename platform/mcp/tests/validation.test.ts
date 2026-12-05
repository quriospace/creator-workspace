import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_ACTIVE_SESSIONS,
  isHttpUrl,
  isValidSessionId,
  parsePageIndex,
  requireNonEmptyString,
} from "../src/validation";

test("accepts UUID session identifiers and rejects arbitrary names", () => {
  assert.equal(isValidSessionId("f47ac10b-58cc-4372-a567-0e02b2c3d479"), true);
  assert.equal(isValidSessionId("default"), false);
  assert.equal(isValidSessionId("../other-session"), false);
});

test("only accepts HTTP and HTTPS navigation URLs", () => {
  assert.equal(isHttpUrl("https://example.com/path"), true);
  assert.equal(isHttpUrl("http://localhost:8787"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);
  assert.equal(isHttpUrl("file:///etc/passwd"), false);
  assert.equal(isHttpUrl("not a url"), false);
});

test("caps active browser sessions conservatively", () => {
  assert.equal(MAX_ACTIVE_SESSIONS, 3);
});

test("bounds optional page indexes", () => {
  assert.equal(parsePageIndex(undefined, 2), 2);
  assert.equal(parsePageIndex(0), 0);
  assert.equal(parsePageIndex(50), 50);
  assert.throws(() => parsePageIndex(-1), /between 0 and 50/);
  assert.throws(() => parsePageIndex("1"), /between 0 and 50/);
  assert.throws(() => parsePageIndex(51), /between 0 and 50/);
});

test("bounds selector and text inputs", () => {
  assert.equal(requireNonEmptyString("#submit", "selector", 100), "#submit");
  assert.throws(() => requireNonEmptyString("", "selector", 100), /non-empty/);
  assert.throws(() => requireNonEmptyString("x".repeat(101), "selector", 100), /at most 100/);
});
