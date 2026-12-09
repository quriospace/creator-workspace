import { spawn } from "node:child_process";
import { buildChromeDevToolsCommand } from "./command.mjs";
const { command, args } = buildChromeDevToolsCommand();
const child = spawn(command, args, {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32",
});
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => { if (stopping) return; stopping = true; child.kill(signal); });
}
child.once("error", error => {
  process.stderr.write("Failed to start Chrome DevTools MCP: " + error.message + "\n");
  process.exitCode = 1;
});
child.once("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
