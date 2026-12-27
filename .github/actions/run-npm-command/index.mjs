import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

export async function runDeclaredNpmCommand({ command, cwd, sha = "" }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]*$/.test(command || "")) throw new Error("A single npm command name is required.");
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  if (!manifest.scripts || !Object.hasOwn(manifest.scripts, command) ||
      typeof manifest.scripts[command] !== "string" || !manifest.scripts[command].trim()) {
    throw new Error("Root package.json does not declare npm command: " + command);
  }
  const env = { ...process.env, CI: "true" };
  let installArgs = ["install", "--ignore-scripts", "--no-audit", "--no-fund"];
  try {
    await access(path.join(cwd, "package-lock.json"));
    installArgs = ["ci", "--ignore-scripts", "--no-audit", "--no-fund"];
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const install = spawnSync("npm", installArgs, { cwd, env, stdio: "inherit" });
  if (install.error) throw install.error;
  if (install.status !== 0) return { success: false, title: "npm command", lines: ["Command: npm run " + command, "Revision: " + sha, "Dependency installation: failure", "Command result: skipped"] };
  const result = spawnSync("npm", ["run", command], { cwd, env, stdio: "inherit" });
  if (result.error) throw result.error;
  return { success: result.status === 0, title: "npm command", lines: ["Command: npm run " + command, "Revision: " + sha, "Dependency installation: success", "Command result: " + (result.status === 0 ? "success" : "failure")] };
}
async function main() {
  const report = await runDeclaredNpmCommand({ command: process.env.NPM_COMMAND, cwd: process.env.WORKING_DIRECTORY, sha: process.env.SHA });
  await writeFile(process.env.REPORT_FILE, JSON.stringify(report, null, 2) + "\n");
  if (!report.success) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {
  process.stderr.write("[npm-command] " + (error?.message || String(error)) + "\n");
  process.exitCode = 1;
});
