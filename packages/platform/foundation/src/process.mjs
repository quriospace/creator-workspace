import { spawnSync } from "node:child_process";

/** Run an argv-based platform command with Windows command-shim support. */
export function runPlatformCommand(command, args = [], options = {}, runner = spawnSync, platform = process.platform) {
  return runner(command, args, { ...options, shell: platform === "win32" });
}
