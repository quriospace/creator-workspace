import { spawnSync } from "node:child_process";

const result = spawnSync("cw", [
  "workflow", "deploy",
  "--app", "identity-hub",
  "--profile", "preview",
  "--env-file", ".env.preview",
  "--output-dir", ".output"
], {
  cwd: process.cwd(),
  env: process.env,
  stdio: "inherit",
  shell: process.platform === "win32"
});

if (result.error) {
  process.stderr.write(result.error.message + "\n");
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
