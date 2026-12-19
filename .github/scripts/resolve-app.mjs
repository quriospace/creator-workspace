import path from "node:path";
import { appendFile, lstat, readFile } from "node:fs/promises";

const selector = process.env.APP_SELECTOR || "";
const pathMatch = /^packages\/apps\/([a-z0-9][a-z0-9-]*)$/.exec(selector);
const idMatch = /^([a-z0-9][a-z0-9-]*)$/.exec(selector);
const id = pathMatch?.[1] || idMatch?.[1];
if (!id) throw new Error("Application must be an application ID or packages/apps/<directory> path.");
const relative = path.posix.join("packages", "apps", id);
if (pathMatch && selector !== relative) throw new Error("Application package path is not canonical.");
for (const directory of ["packages", "packages/apps", relative]) {
  const stat = await lstat(directory);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Selected application path components must be real directories: " + directory);
}
const root = path.resolve(relative);
const packagePath = path.join(root, "package.json");
const packageStat = await lstat(packagePath);
if (packageStat.isSymbolicLink() || !packageStat.isFile()) throw new Error("Selected application package.json must be a regular file.");
const manifest = JSON.parse(await readFile(packagePath, "utf8"));
const contract = manifest.creatorWorkspace;
if (contract?.contractVersion !== 2 || contract.id !== id) throw new Error("Selected package does not implement the Creator Workspace application contract v2 for " + id + ".");
const runtimeProviders = contract.runtime?.providers || {};
if (!runtimeProviders || typeof runtimeProviders !== "object" || Array.isArray(runtimeProviders)) throw new Error("Selected application runtime providers must be an object.");
const declaredProviders = [
  ["deployment", contract.deployment?.provider],
  ["migration", contract.migrations?.provider],
  ...Object.entries(runtimeProviders).map(([id, declaration]) => ["runtime " + id, declaration?.provider])
];
for (const [label, provider] of declaredProviders) {
  if (provider && !manifest.dependencies?.[provider] && !manifest.devDependencies?.[provider]) throw new Error("Selected application does not declare its " + label + " provider dependency: " + provider + ".");
}
if (process.env.REQUIRE_MIGRATIONS === "true") {
  const migration = contract.migrations;
  if (!migration || typeof migration.provider !== "string" || typeof migration.schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(migration.schema) || typeof migration.directory !== "string") throw new Error("Selected application does not declare a valid migration provider, schema and directory.");
  const directory = path.resolve(root, migration.directory);
  const relativeDirectory = path.relative(root, directory);
  if (!relativeDirectory || relativeDirectory === ".." || relativeDirectory.startsWith(".." + path.sep) || path.isAbsolute(relativeDirectory)) throw new Error("Migration directory escapes the selected application package.");
  const migrationStat = await lstat(directory);
  if (migrationStat.isSymbolicLink() || !migrationStat.isDirectory()) throw new Error("Declared migration directory must be a real directory.");
}
const output = "app_path=" + relative + "\napp_id=" + id + "\n";
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, output);
else process.stdout.write(output);
