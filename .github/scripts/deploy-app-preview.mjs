import path from "node:path";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const appRoot = path.resolve(process.env.APP_PATH);
const sourceRoot = path.resolve(process.env.SOURCE_APP_PATH);
const appId = process.env.APP_ID;
function assertRealTree(directory) {
  const stat = lstatSync(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Staged deployment directory must be a real directory: " + directory);
  for (const name of readdirSync(directory)) {
    if ([".git", "node_modules", ".wrangler", ".dev.vars", ".env"].includes(name) || name.startsWith(".env.")) throw new Error("Staged deployment content contains a prohibited path: " + name);
    const target = path.join(directory, name), item = lstatSync(target);
    if (item.isSymbolicLink()) throw new Error("Staged deployment content must not contain symlinks: " + target);
    if (item.isDirectory()) assertRealTree(target);
    else if (!item.isFile()) throw new Error("Staged deployment content contains an unsupported entry: " + target);
  }
}
const trusted = JSON.parse(readFileSync(path.join(appRoot, "package.json"), "utf8"));
const source = JSON.parse(readFileSync(path.join(sourceRoot, "package.json"), "utf8"));
if (trusted.creatorWorkspace?.contractVersion !== 2 || trusted.creatorWorkspace.id !== appId || source.creatorWorkspace?.contractVersion !== 2 || source.creatorWorkspace.id !== appId) throw new Error("Trusted and source application declarations do not match the authorized application ID.");
assertRealTree(path.join(appRoot, trusted.creatorWorkspace.artifact.directory));
for (const directory of trusted.creatorWorkspace.deployment.sourceDirectories || []) assertRealTree(path.join(appRoot, directory));
const manifestPath = path.join(appRoot, ".creator-workspace-artifact.json");
if (!existsSync(manifestPath) || !lstatSync(manifestPath).isFile() || lstatSync(manifestPath).isSymbolicLink()) throw new Error("Build artifact manifest is missing or unsafe.");
const trustedCli = path.join(root, "packages/platform/cli/bin/cw.mjs");
if (!existsSync(trustedCli)) throw new Error("Trusted base revision does not contain the platform CLI; refusing unverified deployment.");
const result = spawnSync(process.execPath, [trustedCli, "deploy", "--app", sourceRoot, "--trusted-app", appRoot, "--profile", "preview", "--artifact", path.join(appRoot, trusted.creatorWorkspace.artifact.directory), "--result-file", process.env.RESULT_FILE], { cwd: root, env: process.env, encoding: "utf8", stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error("Trusted platform deployment failed with exit code " + result.status + ".");
const deployment = JSON.parse(readFileSync(process.env.RESULT_FILE, "utf8")).data?.deployment;
if (!deployment?.url) throw new Error("Trusted deployment provider did not return a Preview URL.");
if (!process.env.GITHUB_OUTPUT) throw new Error("GitHub Actions output file is not available.");
await appendFile(process.env.GITHUB_OUTPUT, "url=" + deployment.url + "\n", "utf8");
