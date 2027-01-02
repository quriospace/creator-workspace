import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

function deploymentUrls(result) {
  const candidates = [
    result?.deployment?.url,
    result?.data?.deployment?.url,
    ...(Array.isArray(result?.results)
      ? result.results
        .filter(item => item?.operation === "deploy")
        .map(item => item?.result?.data?.deployment?.url || item?.result?.deployment?.url)
      : [])
  ];
  const urls = new Set();
  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && !url.username && !url.password) urls.add(url.href);
    } catch {}
  }
  return [...urls];
}

export async function runNpmCommand({
  command,
  cwd,
  resultFile,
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
  if (!resultFile) throw new Error("A command result file is required.");

  const outputFile = path.resolve(cwd, resultFile);
  await mkdir(path.dirname(outputFile), { recursive: true, mode: 0o700 });
  await rm(outputFile, { force: true });
  const startedAt = new Date().toISOString();
  const result = execute("npm", ["run", command], {
    cwd,
    env: { ...environment, CI: "true", CW_RESULT_FILE: outputFile },
    stdio: "inherit",
    shell: false
  });
  const completedAt = new Date().toISOString();
  if (result.error) {
    process.stderr.write("[run-command] " + (result.error.message || String(result.error)) + "\n");
  }

  let data = null;
  let resultError = null;
  try {
    data = JSON.parse(await readFile(outputFile, "utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        !Object.hasOwn(data, "status") || !["success", "failure"].includes(data.status)) {
      throw new Error("Structured npm command result must be an object with status success or failure.");
    }
  } catch (error) {
    if (error?.code !== "ENOENT") resultError = error?.message || String(error);
  }
  const status = !result.error && result.status === 0 && !resultError &&
      (!data || data.status === "success")
    ? "success" : "failure";
  const urls = deploymentUrls(data);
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
    ...(resultError ? { resultError } : {}),
    exitCode: result.status ?? null,
    signal: result.signal || null,
    startedAt,
    completedAt,
    durationMs: Date.parse(completedAt) - Date.parse(startedAt)
  };
  await writeFile(outputFile, JSON.stringify(envelope, null, 2) + "\n", { mode: 0o600 });
  if (environment.GITHUB_OUTPUT) {
    await appendFile(environment.GITHUB_OUTPUT, [
      "prepare-outcome=success",
      "execute-outcome=" + (status === "success" ? "success" : "failure"),
      "diagnostics-outcome=not-applicable",
      ""
    ].join("\n"));
  }
  return { success: status === "success", ...envelope };
}
