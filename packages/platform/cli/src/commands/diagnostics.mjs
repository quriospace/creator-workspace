import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { verifyDiagnostics } from "@creator-workspace/platform-observability";

export async function runDiagnosticsCommand({ options }) {
  if (!options.directory) throw new Error("Diagnostics verification requires --directory.");
  const result = await verifyDiagnostics(options.directory, {
    allowActiveRunId: options["allow-active-run"]
  });
  if (options.report) {
    await mkdir(path.dirname(path.resolve(options.report)), { recursive: true });
    await writeFile(options.report, JSON.stringify(result, null, 2) + "\n");
  }
  process.stdout.write(
    "Verified " + result.runCount + " run(s), " + result.fileCount +
    " file(s), SHA-256 " + result.digest + "\n"
  );
  return result;
}
