import { spawnSync } from "node:child_process";

const safeEnvironment = Object.fromEntries(
  ["PATH", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "CI", "GITHUB_ACTIONS"]
    .filter(name => process.env[name] !== undefined)
    .map(name => [name, process.env[name]])
);
safeEnvironment.NODE_ENV = "test";

function run(command, args, env) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    shell: process.platform === "win32"
  });
  if (result.error) {
    process.stderr.write(result.error.message + "\n");
    process.exitCode = 1;
    return false;
  }
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    return false;
  }
  return true;
}

if (run("npm", ["test"], safeEnvironment)) {
  run("cw", ["validate", "packages", "--all-packages", "--env-file", ".env.preview", "--output-dir", ".output"], process.env);
}
