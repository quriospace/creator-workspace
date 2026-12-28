import { spawnSync } from "node:child_process";

/**
 * Resolve provenance from the selected application's owning repository.
 * CI-provided revisions are authoritative. A local checkout is inspected at the app root.
 * Missing Git metadata is non-fatal: SOURCE_COMMIT is observability metadata, not a deploy prerequisite.
 */
export function resolveSourceCommit({ applicationRoot, environment = process.env, execute = spawnSync } = {}) {
  if (typeof environment.SOURCE_COMMIT === "string" && environment.SOURCE_COMMIT) return environment.SOURCE_COMMIT;
  if (typeof environment.GITHUB_SHA === "string" && environment.GITHUB_SHA) return environment.GITHUB_SHA;
  if (typeof applicationRoot !== "string" || !applicationRoot) return null;
  const result = execute("git", ["rev-parse", "HEAD"], { cwd: applicationRoot, encoding: "utf8" });
  if (result.error || result.status !== 0 || !result.stdout?.trim()) return null;
  return result.stdout.trim();
}
