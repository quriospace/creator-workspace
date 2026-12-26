import { appendFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

export async function runDeclaredNpmScript({ script, cwd, sha = "" }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]*$/.test(script || "")) throw new Error("A single npm script name is required.");
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  if (!manifest.scripts || !Object.hasOwn(manifest.scripts, script) ||
      typeof manifest.scripts[script] !== "string" || !manifest.scripts[script].trim()) {
    throw new Error("Root package.json does not declare npm script: " + script);
  }
  const env = { ...process.env, CI: "true" };
  const install = spawnSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd, env, stdio: "inherit" });
  if (install.error) throw install.error;
  if (install.status !== 0) return { success: false, title: "npm script", lines: ["Script: npm run " + script, "Revision: " + sha, "Dependency installation: failure", "Script result: skipped"] };
  const result = spawnSync("npm", ["run", script], { cwd, env, stdio: "inherit" });
  if (result.error) throw result.error;
  return { success: result.status === 0, title: "npm script", lines: ["Script: npm run " + script, "Revision: " + sha, "Dependency installation: success", "Script result: " + (result.status === 0 ? "success" : "failure")] };
}
async function main() {
  const report = await runDeclaredNpmScript({ script: process.env.SCRIPT_NAME, cwd: process.env.WORKING_DIRECTORY, sha: process.env.SHA });
  await writeFile(process.env.REPORT_FILE, JSON.stringify(report, null, 2) + "\n");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, "success=" + String(report.success) + "\n");
  if (!report.success) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => {
  process.stderr.write("[npm-script] " + (error?.message || String(error)) + "\n");
  process.exitCode = 1;
});
