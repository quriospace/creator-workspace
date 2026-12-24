import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createPlatformEventBus } from "@creator-workspace/platform-contracts";
import { deployTool, cleanupTool } from "../src/index.mjs";

async function workspace() {
  const root = await mkdtemp(path.join(tmpdir(), "cw-tool-runner-"));
  const directory = path.join(root, "packages/tools/browser-mcp");
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "package.json"), JSON.stringify({
    name: "@creator-workspace/tool-browser-mcp",
    version: "1.0.0",
    scripts: { setup: "true", test: "true", build: "true", deploy: "true", verify: "true", cleanup: "true" },
    creatorWorkspaceTool: {
      contractVersion: 1, id: "browser-mcp", name: "Browser MCP", setupScript: "setup",
      deployment: { profiles: ["preview", "production"], prepareScripts: ["test", "build"], deployScript: "deploy", verifyScript: "verify", environment: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"] },
      cleanup: { script: "cleanup", environment: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"] }
    },
    creatorWorkspaceValidation: { groups: { must: ["test", "build"] } }
  }));
  return { root, directory };
}

test("tool deployment runs declared setup, prepare, deploy and verify scripts with isolated environments", async () => {
  const { root } = await workspace();
  const calls = [], received = [];
  const events = createPlatformEventBus();
  events.subscribe(event => received.push(event));
  try {
    const result = await deployTool({
      workspaceRoot: root, selector: "browser-mcp", profile: "preview",
      environment: { PATH: "/bin", HOME: "/tmp", CLOUDFLARE_API_TOKEN: "secret", CLOUDFLARE_ACCOUNT_ID: "account", CW_PULL_REQUEST_NUMBER: "42", IDENTITY_COOKIE_SECRET: "must-not-leak" },
      runner: (command, args, options) => {
        const script = args.at(-1);
        calls.push({ command, script, env: options.env });
        return { status: 0, stdout: script === "deploy" ? "MCP_ENDPOINT=https://browser-mcp-pr-42.example.workers.dev\n" : "", stderr: "" };
      },
      events
    });
    assert.deepEqual(calls.map(call => call.script), ["setup", "test", "build", "deploy", "verify"]);
    assert.equal(calls[1].env.CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(calls[3].env.CLOUDFLARE_API_TOKEN, "secret");
    assert.equal(calls[3].env.IDENTITY_COOKIE_SECRET, undefined);
    assert.equal(calls[4].env.MCP_ENDPOINT, "https://browser-mcp-pr-42.example.workers.dev");
    assert.equal(result.deployment.target, "pull-request-preview");
    assert.equal(result.deployment.pullRequestNumber, "42");
    assert.ok(received.some(event => event.type === "operation.completed"));
  } finally { events.close(); await rm(root, { recursive: true, force: true }); }
});

test("tool deployment supports Production and reports the selected resource target", async () => {
  const { root } = await workspace();
  try {
    const result = await deployTool({
      workspaceRoot: root, selector: "browser-mcp", profile: "production",
      environment: { PATH: "/bin", CW_EXECUTION_PROFILE: "production" },
      runner: (command, args) => ({ status: 0, stdout: args.at(-1) === "deploy" ? "MCP_ENDPOINT=https://browser-mcp-production.example.workers.dev\\n" : "", stderr: "" })
    });
    assert.equal(result.deployment.target, "production");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("tool cleanup runs only the declared cleanup script for a positive PR number", async () => {
  const { root } = await workspace();
  const calls = [];
  try {
    const result = await cleanupTool({
      workspaceRoot: root, selector: "browser-mcp", pullRequestNumber: 17,
      environment: { PATH: "/bin", CLOUDFLARE_API_TOKEN: "secret", IDENTITY_COOKIE_SECRET: "hidden" },
      runner: (command, args, options) => { calls.push({ script: args.at(-1), env: options.env }); return { status: 0, stdout: "cleaned", stderr: "" }; }
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].script, "cleanup");
    assert.equal(calls[0].env.CW_PULL_REQUEST_NUMBER, "17");
    assert.equal(calls[0].env.IDENTITY_COOKIE_SECRET, undefined);
    assert.equal(result.pullRequestNumber, 17);
    await assert.rejects(cleanupTool({ workspaceRoot: root, selector: "browser-mcp", pullRequestNumber: 0 }), /positive --pull-request/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
