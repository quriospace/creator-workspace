import path from "node:path";
import { appendFile, mkdir, lstat } from "node:fs/promises";
import { resolveWithin } from "@creator-workspace/platform-contracts";

export async function appendOperationEvent(file, event) {
  if (typeof file !== "string" || !file) throw new TypeError("Operation journal path is required.");
  if (!event || typeof event.operationId !== "string" || !event.operationId || typeof event.status !== "string") {
    throw new TypeError("Operation journal event is invalid.");
  }
  const absolute = path.resolve(file);
  const applicationRoot = path.dirname(path.dirname(absolute));
  const relative = path.relative(applicationRoot, absolute);
  let target = resolveWithin(applicationRoot, relative, "Operation journal");
  await mkdir(path.dirname(target), { recursive: true });
  target = resolveWithin(applicationRoot, relative, "Operation journal");
  try {
    const stat = await lstat(target);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Operation journal must be a regular file.");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  await appendFile(target, JSON.stringify({ timestamp: new Date().toISOString(), ...event }) + "\n", {
    encoding: "utf8",
    mode: 0o600
  });
}
