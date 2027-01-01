import { appendFile, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

function appendOutput(environment, values) {
  if (!environment.GITHUB_OUTPUT) return Promise.resolve();
  return appendFile(environment.GITHUB_OUTPUT, Object.entries(values)
    .map(([name, value]) => name + "=" + value + "\n").join(""));
}

export async function runCommand({
  commandType,
  command,
  cwd,
  cliPath,
  resultFile,
  environment = process.env,
  execute = spawnSync
}) {
  if (commandType === "cw") {
    if (typeof command !== "string" || !command.startsWith("cw ")) {
      throw new Error("CW commands must retain the complete 'cw ' prefix.");
    }
    if (!cliPath) throw new Error("The bootstrapped CW CLI path is required.");
    const commandEnvironment = {
      ...environment,
      CW_RESULT_FILE: environment.CW_RESULT_FILE || resultFile,
      CW_OUTPUT_DIR: environment.CW_OUTPUT_DIR || ".output"
    };
    const result = execute(process.execPath, [
      cliPath, "command", "run", "--text", command
    ], { cwd, env: commandEnvironment, stdio: "inherit" });
    if (result.error) throw result.error;
    return { success: result.status === 0, exitCode: result.status ?? null };
  }

  if (commandType !== "npm" || !/^[A-Za-z0-9][A-Za-z0-9:_-]*$/.test(command || "")) {
    throw new Error("The shared command runner accepts only a resolved CW command or one npm script name.");
  }
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  if (!manifest.scripts || !Object.hasOwn(manifest.scripts, command) ||
      typeof manifest.scripts[command] !== "string" || !manifest.scripts[command].trim()) {
    throw new Error("Root package.json does not declare npm command: " + command);
  }

  await rm(resultFile, { force: true });
  const startedAt = new Date().toISOString();
  const result = execute("npm", ["run", command], {
    cwd,
    env: { ...environment, CI: "true", CW_RESULT_FILE: resultFile },
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  const completedAt = new Date().toISOString();
  let data = null;
  try { data = JSON.parse(await readFile(resultFile, "utf8")); } catch {}
  const urls = new Set();
  function collectUrls(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 8) return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "url" && typeof child === "string") {
        try {
          const url = new URL(child);
          if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
        } catch {}
      } else if (child && typeof child === "object") collectUrls(child, depth + 1);
    }
  }
  collectUrls(data);
  const status = result.status === 0 && data?.status !== "failure" ? "success" : "failure";
  const summary = [
    "npm script completed with status " + status + ".",
    ...(Number.isInteger(data?.counts?.passed) ? [
      "Validation: " + data.counts.passed + " passed, " +
      (data.counts.failed || 0) + " failed, " + (data.counts.blocked || 0) +
      " blocked, " + (data.counts.skipped || 0) + " skipped."
    ] : []),
    ...[...urls].map(url => "Deployment URL: " + url)
  ];
  const report = {
    schemaVersion: 1,
    command: "npm run " + command,
    status,
    summary,
    data: data || null,
    exitCode: result.status ?? null,
    signal: result.signal || null,
    startedAt,
    completedAt,
    durationMs: Date.parse(completedAt) - Date.parse(startedAt)
  };
  await writeFile(resultFile, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
  await appendOutput(environment, {
    "prepare-outcome": "success",
    "execute-outcome": result.status === 0 ? "success" : "failure",
    "diagnostics-outcome": "skipped"
  });
  return { success: report.status === "success", ...report };
}

async function main() {
  const result = await runCommand({
    commandType: process.env.COMMAND_TYPE,
    command: process.env.COMMAND,
    cwd: process.env.WORKING_DIRECTORY,
    cliPath: process.env.CLI_PATH,
    resultFile: process.env.RESULT_FILE
  });
  if (!result.success) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write("[run-command] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
