import { spawnSync } from "node:child_process";

/** Run a platform command directly without shell interpolation. */
export function runPlatformCommand(command, args = [], options = {}, runner = spawnSync) {
  return runner(command, args, { ...options, shell: false });
}
