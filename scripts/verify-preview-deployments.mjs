import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadEnvironment } from "../packages/platform/cli/src/environment.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "packages/platform/cli/bin/cw.mjs");
const APPLICATIONS = ["idea-garden", "identity-hub"];

function resolveSourceCommit(environment) {
  if (environment.SOURCE_COMMIT) return environment.SOURCE_COMMIT;

  const result = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8"
  });

  if (result.error) throw result.error;
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error("Could not resolve the source revision for Preview verification.");
  }

  return result.stdout.trim();
}

function displayCommand(command, args) {
  const executable = command === process.execPath ? "node" : path.basename(command);
  const displayedArgs = args.map(argument => {
    if (argument === CLI) return path.relative(ROOT, argument);
    return /\s/.test(argument) ? JSON.stringify(argument) : argument;
  });

  return [executable, ...displayedArgs].join(" ");
}

function runStep({ label, command, args, environment, results, total, verify }) {
  const number = results.length + 1;
  process.stdout.write("\n[" + number + "/" + total + "] " + label + "\n");
  process.stdout.write("$ " + displayCommand(command, args) + "\n");

  try {
    const result = spawnSync(command, args, {
      cwd: ROOT,
      env: environment,
      stdio: "inherit"
    });

    if (result.error) throw result.error;
    if (result.signal) throw new Error("Process was terminated by " + result.signal + ".");
    if (result.status !== 0) throw new Error("Process exited with status " + result.status + ".");
    if (verify) verify();

    results.push({ label, status: "passed" });
    process.stdout.write("[" + number + "/" + total + "] PASS: " + label + "\n");
  } catch (error) {
    results.push({ label, status: "failed", error: error.message });
    process.stderr.write("[" + number + "/" + total + "] FAIL: " + label + "\n");
    throw new Error(label + ": " + error.message, { cause: error });
  }
}

function deploymentCommand(application, envFile) {
  return "cw workflow deploy --app " + application + " --env-file " + JSON.stringify(envFile);
}

function summarize(results) {
  process.stdout.write("\n========== Preview verification summary ==========\n");

  for (const [index, result] of results.entries()) {
    const status = result.status === "passed" ? "PASS" : "FAIL";
    process.stdout.write((index + 1) + ". " + status + " — " + result.label + "\n");
    if (result.error) process.stdout.write("   " + result.error + "\n");
  }

  process.stdout.write("===================================================\n");
}

export async function verifyPreviewDeployments({
  skipInstall = false,
  envFile = ".env",
  environment = process.env
} = {}) {
  const selectedEnvFile = path.resolve(ROOT, envFile);
  if (!existsSync(selectedEnvFile)) {
    throw new Error("Environment file does not exist: " + selectedEnvFile);
  }

  const configuredEnvironment = await loadEnvironment({
    envFile: selectedEnvFile,
    cwd: ROOT,
    baseEnvironment: environment
  });

  if (configuredEnvironment.CW_EXECUTION_PROFILE === "production") {
    throw new Error("Preview verification refuses a Production execution profile.");
  }

  const sourceCommit = resolveSourceCommit(configuredEnvironment);
  const executionEnvironment = {
    ...environment,
    CW_EXECUTION_PROFILE: "preview",
    SOURCE_COMMIT: sourceCommit
  };
  const commandEnvironment = {
    ...configuredEnvironment,
    CW_EXECUTION_PROFILE: "preview",
    SOURCE_COMMIT: sourceCommit
  };
  const resultDirectory = mkdtempSync(path.join(tmpdir(), "cw-preview-"));
  const results = [];
  const total = (skipInstall ? 0 : 1) + 2 + (APPLICATIONS.length * 2);
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  let failure;

  try {
    if (!skipInstall) {
      runStep({
        label: "Install locked workspace dependencies",
        command: npm,
        args: ["ci", "--ignore-scripts", "--no-audit", "--no-fund"],
        environment: executionEnvironment,
        results,
        total
      });
    }

    runStep({
      label: "Run repository tests",
      command: npm,
      args: ["run", "test:repository"],
      environment: executionEnvironment,
      results,
      total
    });

    runStep({
      label: "Validate workspace packages",
      command: process.execPath,
      args: [CLI, "validate", "packages"],
      environment: executionEnvironment,
      results,
      total
    });

    for (const application of APPLICATIONS) {
      const resultFile = path.join(resultDirectory, application + ".json");
      const commandText = deploymentCommand(application, selectedEnvFile);
      const appBaseUrlName = application === "idea-garden"
        ? "IDEA_GARDEN_APP_BASE_URL"
        : "IDENTITY_HUB_APP_BASE_URL";
      const appBaseUrl = commandEnvironment[appBaseUrlName] || commandEnvironment.APP_BASE_URL;

      runStep({
        label: "Prepare " + application + " Preview deployment",
        command: process.execPath,
        args: [CLI, "command", "prepare", "--text", commandText],
        environment: commandEnvironment,
        results,
        total,
        verify() {
          if (!appBaseUrl) {
            throw new Error("Set " + appBaseUrlName + " in " + envFile + " to the deployed Preview URL.");
          }
        }
      });

      runStep({
        label: "Execute " + application + " Preview deployment and live verification",
        command: process.execPath,
        args: [CLI, "command", "execute", "--text", commandText],
        environment: {
          ...commandEnvironment,
          APP_BASE_URL: appBaseUrl,
          CW_RESULT_FILE: resultFile
        },
        results,
        total,
        verify() {
          let result;

          try {
            result = JSON.parse(readFileSync(resultFile, "utf8"));
          } catch (error) {
            throw new Error("The CLI did not write a readable structured result: " + error.message);
          }

          if (result?.status !== "success") {
            throw new Error("The CLI did not report a successful deployment workflow.");
          }
        }
      });
    }
  } catch (error) {
    failure = error;
  } finally {
    rmSync(resultDirectory, { recursive: true, force: true });
  }

  summarize(results);

  if (failure) throw failure;
  process.stdout.write("All Preview deployment checks passed for both applications.\n");
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  let skipInstall = false;
  let envFile = ".env";
  let invalidOption = null;

  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--skip-install") {
      skipInstall = true;
    } else if (args[index] === "--env-file" && args[index + 1]) {
      envFile = args[index + 1];
      index += 1;
    } else {
      invalidOption = args[index];
      break;
    }
  }

  if (invalidOption) {
    process.stderr.write("Unsupported or incomplete option: " + invalidOption + "\n");
    process.exitCode = 2;
  } else {
    try {
      await verifyPreviewDeployments({ skipInstall, envFile });
    } catch (error) {
      process.stderr.write("[preview-verify] " + error.message + "\n");
      process.exitCode = 1;
    }
  }
}
