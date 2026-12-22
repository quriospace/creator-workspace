import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "packages/platform/cli/bin/cw.mjs");

export const DEFAULT_COMMANDS = Object.freeze([
  "cw validate repository",
  "cw validate packages",
  "cw workflow deploy --app idea-garden",
  "cw workflow deploy --app identity-hub"
]);

function run(label, command, args, { cwd, environment }) {
  process.stdout.write("\n== " + label + " ==\n");
  const result = spawnSync(command, args, {
    cwd,
    env: environment,
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  if (result.signal) throw new Error(label + " was terminated by " + result.signal + ".");
  if (result.status !== 0) throw new Error(label + " failed with exit code " + result.status + ".");
}

function runCli(mode, commandText, resultFile, environment) {
  const args = ["command", mode, "--text", commandText];
  const childEnvironment = { ...environment };
  if (mode === "execute") childEnvironment.CW_RESULT_FILE = resultFile;
  run("cw command " + mode + ": " + commandText, process.execPath, [CLI, ...args], {
    cwd: ROOT,
    environment: childEnvironment
  });
}

function resolveSourceCommit(environment) {
  if (environment.SOURCE_COMMIT) return environment.SOURCE_COMMIT;
  const result = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  if (result.error) throw result.error;
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error("Could not resolve the current Git revision for Preview deployment verification.");
  }
  return result.stdout.trim();
}

export function runE2E({ skipInstall = false, environment = process.env } = {}) {
  if (environment.CW_EXECUTION_PROFILE === "production") {
    throw new Error("The cw E2E suite is Preview-only and refuses a Production execution profile.");
  }

  const e2eEnvironment = {
    ...environment,
    CW_EXECUTION_PROFILE: "preview",
    SOURCE_COMMIT: resolveSourceCommit(environment)
  };
  const resultDirectory = mkdtempSync(path.join(tmpdir(), "creator-workspace-cw-e2e-"));
  const results = [];

  try {
    if (!skipInstall) {
      run("Install the declared workspace dependency graph", process.platform === "win32" ? "npm.cmd" : "npm", [
        "ci", "--ignore-scripts", "--no-audit", "--no-fund"
      ], { cwd: ROOT, environment: e2eEnvironment });
    }

    for (const [index, commandText] of DEFAULT_COMMANDS.entries()) {
      const resultFile = path.join(resultDirectory, "command-" + (index + 1) + ".json");
      try {
        runCli("prepare", commandText, resultFile, e2eEnvironment);
        runCli("execute", commandText, resultFile, e2eEnvironment);
        let result;
        try {
          result = JSON.parse(readFileSync(resultFile, "utf8"));
        } catch (error) {
          throw new Error("The command did not produce a readable structured result: " + error.message);
        }
        if (result?.status === "failure") {
          throw new Error("The CLI returned a failure result for " + commandText + ".");
        }
        results.push({ command: commandText, status: "success" });
      } catch (error) {
        results.push({ command: commandText, status: "failure", error: error.message });
        break;
      }
    }
  } finally {
    rmSync(resultDirectory, { recursive: true, force: true });
  }

  process.stdout.write("\n== cw E2E summary ==\n");
  for (const result of results) {
    process.stdout.write((result.status === "success" ? "PASS " : "FAIL ") + result.command + "\n");
    if (result.error) process.stdout.write("     " + result.error + "\n");
  }
  const failed = results.find(result => result.status !== "success");
  if (failed) process.exitCode = 1;
  else process.stdout.write("All " + results.length + " cw E2E commands passed.\n");
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const unknown = args.filter(argument => argument !== "--skip-install");
  if (unknown.length) {
    process.stderr.write("Unsupported option: " + unknown[0] + "\n");
    process.exitCode = 2;
  } else {
    try {
      runE2E({ skipInstall: args.includes("--skip-install") });
    } catch (error) {
      process.stderr.write("[cw-e2e] " + error.message + "\n");
      process.exitCode = 1;
    }
  }
}
