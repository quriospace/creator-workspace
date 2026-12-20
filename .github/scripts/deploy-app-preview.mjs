import path from "node:path";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const appRoot = path.resolve(process.env.APP_PATH);
const appId = process.env.APP_ID;
if (appRoot === trustedAppRoot) throw new Error("Preview deployment must keep PR source and trusted application directories separate.");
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
const manifest = JSON.parse(readFileSync(path.join(appRoot, "package.json"), "utf8"));
const contract = manifest.creatorWorkspace;
if (contract?.contractVersion !== 2 || contract.id !== appId) throw new Error("PR application declaration does not match the authorized application ID.");
assertRealTree(path.join(appRoot, contract.artifact.directory));
for (const directory of contract.deployment.sourceDirectories || []) assertRealTree(path.join(appRoot, directory));
const manifestPath = path.join(appRoot, ".creator-workspace-artifact.json");
if (!existsSync(manifestPath) || !lstatSync(manifestPath).isFile() || lstatSync(manifestPath).isSymbolicLink()) throw new Error("Build artifact manifest is missing or unsafe.");
const cli = path.join(root, "packages/platform/cli/bin/cw.mjs");
if (!existsSync(cli)) throw new Error("PR merge revision does not contain the platform CLI; refusing deployment.");
const result = spawnSync(process.execPath, [cli, "deploy", "--app", appRoot, "--profile", "preview", "--artifact", path.join(appRoot, contract.artifact.directory), "--result-file", process.env.RESULT_FILE], { cwd: root, env: process.env, encoding: "utf8", stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error("Preview deployment failed with exit code " + result.status + ".");
const deployment = JSON.parse(readFileSync(process.env.RESULT_FILE, "utf8")).data?.deployment;
if (!deployment?.url) throw new Error("Deployment provider did not return a Preview URL.");
if (!process.env.GITHUB_OUTPUT) throw new Error("GitHub Actions output file is not available.");
await appendFile(process.env.GITHUB_OUTPUT, "url=" + deployment.url + "\n", "utf8");
