import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Turnstile package keeps its ESM declaration aligned with its legacy types entry", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const [legacyTypes, esmTypes] = await Promise.all([
    readFile(path.join(root, "index.d.ts"), "utf8"),
    readFile(path.join(root, "src/index.d.mts"), "utf8")
  ]);

  assert.equal(manifest.types, "./index.d.ts");
  assert.equal(manifest.exports["."], "./src/index.mjs");
  assert.equal(esmTypes, legacyTypes);
});
