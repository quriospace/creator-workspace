import path from "node:path";
import { writeFile } from "node:fs/promises";

export function safeMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/postgres(?:ql)?:\\/\\/[^@\\s]+@/gi, "postgresql://[redacted]@")
    .replace(/(token|secret|password)=([^\\s&]+)/gi, "$1=[redacted]");
}

export function output(value, json = false) {
  process.stdout.write(JSON.stringify(value, null, json ? 0 : 2) + "\\n");
}

export function relative(root, directory) {
  return path.relative(root, directory) || ".";
}

export async function writeResult(file, result) {
  if (file) await writeFile(path.resolve(file), JSON.stringify(result, null, 2) + "\\n");
}
