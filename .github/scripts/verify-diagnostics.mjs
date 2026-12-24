import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertDiagnosticsMatch, verifyDiagnostics } from "@creator-workspace/platform-observability";

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!["--directory", "--report", "--compare"].includes(key)) throw new Error("Unknown option: " + key);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error(key + " requires a value.");
    options[key.slice(2)] = value;
  }
  if (!options.directory) throw new Error("--directory is required.");
  return options;
}

/** GitHub Actions adapter; verification and integrity rules live in observability. */
export async function runVerification(options) {
  const current = await verifyDiagnostics(options.directory);
  if (options.compare) {
    const expected = JSON.parse(await readFile(options.compare, "utf8"));
    assertDiagnosticsMatch(current, expected);
  }
  if (options.report) {
    await mkdir(path.dirname(path.resolve(options.report)), { recursive: true });
    await writeFile(options.report, JSON.stringify(current, null, 2) + "\n");
  }
  if (process.env.GITHUB_OUTPUT) {
    await writeFile(process.env.GITHUB_OUTPUT, [
      "digest=" + current.digest,
      "file_count=" + current.fileCount,
      "run_count=" + current.runCount
    ].join("\n") + "\n", { flag: "a" });
  }
  return current;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runVerification(parseArgs(process.argv.slice(2)));
    process.stdout.write("Verified " + result.runCount + " run(s), " + result.fileCount + " file(s), SHA-256 " + result.digest + "\n");
  } catch (error) {
    process.stderr.write("[cw] " + (error?.message || String(error)) + "\n");
    process.exitCode = 1;
  }
}
