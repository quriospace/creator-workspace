import path from "node:path";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const appRoot = path.resolve(process.env.APP_PATH);
const trustedAppRoot = path.resolve(process.env.TRUSTED_APP_PATH);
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

function readManifest(directory, label) {
  const file = path.join(directory, "package.json");
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(label + " package.json must be a regular file.");
  return JSON.parse(readFileSync(file, "utf8"));
}

const manifest = readManifest(appRoot, "PR application");
const trustedManifest = readManifest(trustedAppRoot, "Trusted application");
const contract = manifest.creatorWorkspace;
const trustedContract = trustedManifest.creatorWorkspace;
if (contract?.contractVersion !== 2 || contract.id !== appId) throw new Error("PR application declaration does not match the authorized application ID.");
if (trustedContract?.contractVersion !== 2 || trustedContract.id !== appId) throw new Error("Trusted application declaration does not match the authorized application ID.");
if (contract.deployment?.provider !== trustedContract.deployment?.provider ||
    contract.artifact?.directory !== trustedContract.artifact?.directory ||
    contract.artifact?.entry !== trustedContract.artifact?.entry ||
    JSON.stringify(contract.deployment?.sourceDirectories || []) !== JSON.stringify(trustedContract.deployment?.sourceDirectories || [])) {
  throw new Error("PR application deployment contract differs from the trusted main-branch contract.");
}

assertRealTree(path.join(trustedAppRoot, trustedContract.artifact.directory));
for (const directory of trustedContract.deployment.sourceDirectories || []) assertRealTree(path.join(trustedAppRoot, directory));
const manifestPath = path.join(trustedAppRoot, ".creator-workspace-artifact.json");
if (!existsSync(manifestPath) || !lstatSync(manifestPath).isFile() || lstatSync(manifestPath).isSymbolicLink()) throw new Error("Build artifact manifest is missing or unsafe.");

const cli = path.join(root, "packages/platform/cli/bin/cw.mjs");
if (!existsSync(cli)) throw new Error("Trusted main revision does not contain the platform CLI; refusing deployment.");
const artifactDirectory = path.join(trustedAppRoot, trustedContract.artifact.directory);
const result = spawnSync(process.execPath, [
  cli, "deploy", "--app", appRoot, "--trusted-app", trustedAppRoot,
  "--profile", "preview", "--artifact", artifactDirectory, "--result-file", process.env.RESULT_FILE
], { cwd: root, env: process.env, encoding: "utf8", stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error("Preview deployment failed with exit code " + result.status + ".");
const deployment = JSON.parse(readFileSync(process.env.RESULT_FILE, "utf8")).data?.deployment;
if (!deployment?.url) throw new Error("Deployment provider did not return a Preview URL.");
if (!process.env.GITHUB_OUTPUT) throw new Error("GitHub Actions output file is not available.");
await appendFile(process.env.GITHUB_OUTPUT, "url=" + deployment.url + "\n", "utf8");
