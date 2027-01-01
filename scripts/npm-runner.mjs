import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function collectHttpsUrls(value, urls = new Set(), depth = 0) {
  if (!value || typeof value !== "object" || depth > 8) return urls;
  for (const [key, child] of Object.entries(value)) {
    if (key === "url" && typeof child === "string") {
      try {
        const url = new URL(child);
        if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
      } catch {}
    } else if (child && typeof child === "object") collectHttpsUrls(child, urls, depth + 1);
  }
  return urls;
}

export async function runNpmCommand({
  command,
  cwd = ROOT,
  resultFile = path.join(cwd, ".output", "command-result.json"),
  args = [],
  environment = process.env,
  execute = spawnSync
}) {
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]*$/.test(command || "")) {
    throw new Error("A single declared npm command name is required.");
  }
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  if (typeof manifest.scripts?.[command] !== "string" || !manifest.scripts[command].trim()) {
    throw new Error("Root package.json does not declare npm command: " + command);
  }
  if (!Array.isArray(args) || args.some(argument => typeof argument !== "string")) {
    throw new Error("npm command arguments must be strings.");
  }

  await mkdir(path.dirname(resultFile), { recursive: true, mode: 0o700 });
  await rm(resultFile, { force: true });
  const startedAt = new Date().toISOString();
  const result = execute(process.platform === "win32" ? "npm.cmd" : "npm",
    ["run", command, ...(args.length ? ["--", ...args] : [])], {
      cwd,
      env: { ...environment, CI: "true", CW_RESULT_FILE: resultFile },
      stdio: "inherit",
      shell: false
    });
  const completedAt = new Date().toISOString();
  if (result.error) {
    process.stderr.write("[npm-runner] " + (result.error.message || String(result.error)) + "\n");
  }
  let data = null;
  try { data = JSON.parse(await readFile(resultFile, "utf8")); } catch {}
  const status = !result.error && result.status === 0 && data?.status !== "failure"
    ? "success" : "failure";
  const urls = [...collectHttpsUrls(data)];
  const summary = [
    "npm run " + command + " completed with status " + status + ".",
    ...(Number.isInteger(data?.counts?.passed) ? [
      "Validation: " + data.counts.passed + " passed, " +
      (data.counts.failed || 0) + " failed, " + (data.counts.blocked || 0) +
      " blocked, " + (data.counts.skipped || 0) + " skipped."
    ] : []),
    ...urls.map(url => "Deployment URL: " + url)
  ];
  const envelope = {
    schemaVersion: 1,
    command: "npm run " + command,
    status,
    summary,
    data,
    exitCode: result.status ?? null,
    signal: result.signal || null,
    startedAt,
    completedAt,
    durationMs: Date.parse(completedAt) - Date.parse(startedAt)
  };
  await writeFile(resultFile, JSON.stringify(envelope, null, 2) + "\n", { mode: 0o600 });
  return envelope;
}

async function main(argv = process.argv.slice(2)) {
  if (argv[0] !== "npm" || argv[1] !== "run" || !argv[2]) {
    throw new Error("Usage: node scripts/npm-runner.mjs npm run <declared-command> [-- <command arguments>]");
  }
  const separator = argv.indexOf("--", 3);
  const command = argv[2];
  const args = separator === -1 ? argv.slice(3) : argv.slice(separator + 1);
  const resultFile = process.env.CW_COMMAND_RESULT_FILE ||
    path.join(ROOT, ".output", "command-results", command + "-" + Date.now() + ".json");
  const result = await runNpmCommand({ command, cwd: ROOT, resultFile, args });
  process.stdout.write("Command result: " + result.status + "\n");
  process.stdout.write("Result file: " + path.relative(ROOT, resultFile) + "\n");
  if (result.summary.length > 1) process.stdout.write(result.summary.slice(1).join("\n") + "\n");
  if (result.status !== "success") process.exitCode = result.exitCode || 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write("[npm-runner] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
