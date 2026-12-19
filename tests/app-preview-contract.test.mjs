import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { validateAppPreview } from "../scripts/validate-app-preview.mjs";

const root = path.resolve("packages/apps");

test("accepts the trusted isolated Preview configs for both application packages", async () => {
  assert.deepEqual(await validateAppPreview(path.join(root, "identity-hub")), {
    application: "identity-hub", worker: "identity-hub-preview"
  });
  assert.deepEqual(await validateAppPreview(path.join(root, "idea-garden")), {
    application: "idea-garden", worker: "idea-garden-preview"
  });
});

test("rejects a Preview config that targets a Production Worker", async () => {
  const source = path.join(root, "idea-garden");
  const parent = await mkdtemp(path.join(os.tmpdir(), "app-preview-policy-"));
  const temporary = path.join(parent, "idea-garden");
  try {
    await mkdir(temporary);
    const manifest = await readFile(path.join(source, "package.json"), "utf8");
    const config = JSON.parse(await readFile(path.join(source, "wrangler.preview.jsonc"), "utf8"));
    config.name = "idea-garden";
    await writeFile(path.join(temporary, "package.json"), manifest);
    await writeFile(path.join(temporary, "wrangler.preview.jsonc"), JSON.stringify(config));
    await assert.rejects(() => validateAppPreview(temporary), /isolated trusted Preview configuration/);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("rejects a PR manifest that attempts to expose an extra runtime secret", async () => {
  const source = path.join(root, "identity-hub");
  const parent = await mkdtemp(path.join(os.tmpdir(), "app-preview-policy-"));
  const temporary = path.join(parent, "identity-hub");
  try {
    await mkdir(temporary);
    const manifest = JSON.parse(await readFile(path.join(source, "package.json"), "utf8"));
    manifest.creatorWorkspace.deployment.config.runtimeBindings.secrets.push("CLOUDFLARE_API_TOKEN");
    const config = await readFile(path.join(source, "wrangler.preview.jsonc"), "utf8");
    await writeFile(path.join(temporary, "package.json"), JSON.stringify(manifest));
    await writeFile(path.join(temporary, "wrangler.preview.jsonc"), config);
    await assert.rejects(() => validateAppPreview(temporary), /runtime secrets differ/);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("rejects an application manifest that points outside the tested Preview artifact", async () => {
  const source = path.join(root, "idea-garden");
  const parent = await mkdtemp(path.join(os.tmpdir(), "app-preview-policy-"));
  const temporary = path.join(parent, "idea-garden");
  try {
    await mkdir(temporary);
    const manifest = JSON.parse(await readFile(path.join(source, "package.json"), "utf8"));
    manifest.creatorWorkspace.artifact.directory = ".";
    const config = await readFile(path.join(source, "wrangler.preview.jsonc"), "utf8");
    await writeFile(path.join(temporary, "package.json"), JSON.stringify(manifest));
    await writeFile(path.join(temporary, "wrangler.preview.jsonc"), config);
    await assert.rejects(() => validateAppPreview(temporary), /tested dist\/index\.html artifact/);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
