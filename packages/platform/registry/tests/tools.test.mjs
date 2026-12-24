import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { mkdtemp, mkdir, rm, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { discoverTools, resolveTool } from "../src/index.mjs";

const manifest = (id = "browser-mcp") => ({
  name: "@creator-workspace/tool-" + id,
  version: "1.0.0",
  scripts: { "setup:dependencies": "node -e \"process.exit(0)\"", test: "node -e \"process.exit(0)\"", build: "node -e \"process.exit(0)\"", deploy: "node -e \"process.exit(0)\"", verify: "node -e \"process.exit(0)\"", cleanup: "node -e \"process.exit(0)\"" },
  creatorWorkspaceTool: {
    contractVersion: 1, id, name: "Browser MCP", setupScript: "setup:dependencies",
    deployment: { profiles: ["preview"], prepareScripts: ["test", "build"], deployScript: "deploy", verifyScript: "verify", environment: ["CLOUDFLARE_API_TOKEN"] },
    cleanup: { script: "cleanup", environment: ["CLOUDFLARE_API_TOKEN"] }
  },
  creatorWorkspaceValidation: { groups: { must: ["test", "build"] } }
});

async function createTool(root, folder, value) {
  const directory = path.join(root, "packages/tools", folder);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "package.json"), JSON.stringify(value));
  return directory;
}

test("discovers and resolves explicitly registered tools independently of applications", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "cw-tools-registry-"));
  try {
    await createTool(root, "browser-mcp", manifest());
    await mkdir(path.join(root, "packages/tools/ordinary-helper"), { recursive: true });
    await writeFile(path.join(root, "packages/tools/ordinary-helper/package.json"), JSON.stringify({ name: "ordinary-helper" }));
    const tools = await discoverTools({ workspaceRoot: root });
    assert.equal(tools.length, 1);
    assert.equal(tools[0].tool.id, "browser-mcp");
    assert.equal(tools[0].contract.deployment.prepareScripts.join(","), "test,build");
    assert.equal((await resolveTool({ workspaceRoot: root, selector: "@creator-workspace/tool-browser-mcp" })).tool.id, "browser-mcp");
    await assert.rejects(resolveTool({ workspaceRoot: root, selector: "missing" }), /No Creator Workspace tool matches/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rejects duplicate tool IDs, undeclared scripts and symlinked tool packages", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "cw-tools-registry-safe-"));
  const outside = await mkdtemp(path.join(tmpdir(), "cw-tools-outside-"));
  try {
    await createTool(root, "one", manifest("duplicate"));
    await createTool(root, "two", manifest("duplicate"));
    await assert.rejects(discoverTools({ workspaceRoot: root }), /Duplicate tool ID/);
    await rm(path.join(root, "packages/tools/two"), { recursive: true, force: true });
    const invalid = manifest();
    invalid.creatorWorkspaceTool.deployment.deployScript = "missing";
    await createTool(root, "invalid", invalid);
    await assert.rejects(discoverTools({ workspaceRoot: root }), /deployScript must name an existing/);
    await rm(path.join(root, "packages/tools/invalid"), { recursive: true, force: true });
    await createTool(outside, "linked", manifest("linked"));
    await symlink(path.join(outside, "packages/tools/linked"), path.join(root, "packages/tools/linked"));
    await assert.rejects(discoverTools({ workspaceRoot: root }), /symbolic links/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
