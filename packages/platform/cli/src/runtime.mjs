import path from "node:path";
import { writeFile } from "node:fs/promises";

export function safeMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, "postgresql://[redacted]@")
    .replace(/(token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}

export function output(value, json = false) {
  process.stdout.write(JSON.stringify(value, null, json ? 0 : 2) + "\n");
}

export function relative(root, directory) {
  return path.relative(root, directory) || ".";
}

export async function writeResult(file, result) {
  if (file) await writeFile(path.resolve(file), JSON.stringify(result, null, 2) + "\n");
}

/** Render platform events at the CLI boundary; platform packages never own presentation. */
export function renderPlatformEvent(event, json = false) {
  if (json) { process.stdout.write(JSON.stringify({ event }) + "\n"); return; }
  if (event.type.endsWith(".output") && typeof event.data.chunk === "string") {
    (event.data.stream === "stderr" ? process.stderr : process.stdout).write(event.data.chunk);
    return;
  }
  const details = event.data.packageId || event.data.applicationId || event.data.operation || event.data.workflow || "";
  process.stdout.write("[cw] " + event.type + (details ? " " + details : "") + "\n");
}
