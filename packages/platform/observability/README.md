# Platform observability

Optional run lifecycle, event persistence, output artifact management, generated command-output cleanup and diagnostics integrity verification for Creator Workspace platform commands.

The package consumes the existing platform event contract. Producers continue publishing events through the caller-owned event bus and do not acquire filesystem, CI or presentation dependencies.

## Usage

```js
import {
  createPlatformObservability,
  verifyDiagnostics,
  assertDiagnosticsMatch
} from "@creator-workspace/platform-observability";

const run = await createPlatformObservability({
  workspaceRoot: process.cwd(),
  outputDirectory: ".output",
  command: "workflow deploy",
  metadata: { applicationId: "idea-garden" },
  environment: process.env
});

try {
  // Pass run.events to the existing command or operation.
  const result = await executeCommand({ events: run.events });
  await run.finalize({ status: "success", result });
} catch (error) {
  await run.finalize({ status: "failure", error });
  throw error;
} finally {
  await run.close();
}

// Used by local consumers and CI adapters to validate captured run files.
const inventory = await verifyDiagnostics(".output");
assertDiagnosticsMatch(inventory, expectedPreUploadInventory);
```

`cleanCommandArtifacts(workspaceRoot)` removes the generated `.output/` command-output directory without touching application source or build directories. The default filesystem store writes under `.output/runs/<run-id>/`. A custom store can be supplied with a single `writeFile(relativePath, content, { append })` method, allowing remote or in-memory storage without changing producers.

The command result passed to `finalize({ result })` is persisted as `command/result.json` in the same run as the event stream, logs and manifest. For validation commands this is the platform-validation result, including discovered/selected targets, planned/executed checks and per-check outcomes. The GitHub command report is generated from the result envelope written by the CLI; it is a presentation-only summary, not a second validation execution. The full `.output/` tree remains on the execution runner.
CLI commands capture observability output in `.output` by default. Child CLI processes attach to their parent run using its run ID and path. Attached managers append events and command results but never finalize the run. The owning manager reconciles the complete event stream, reconstructs task ancestry and operation status, then writes the one terminal event and final manifest.

## Diagnostics verification

`verifyDiagnostics(directory)` validates the regular directory tree, every run manifest, required command logs, storage-error inventory, event JSONL syntax and event count. It rejects symbolic links and unsupported filesystem entries. It returns a deterministic SHA-256 digest, file inventory, file count and run count.

`assertDiagnosticsMatch(actual, expected)` compares the digest and inventory counts for post-download artifact verification. These functions are provider- and CI-neutral. The GitHub Actions adapter remains in `.github/scripts/verify-diagnostics.mjs`; it handles command-line arguments, report files and `GITHUB_OUTPUT`.

## Run contents

- `manifest.json`: command metadata, status, duration, reconstructed task and operation summaries, artifacts and persistence diagnostics.
- `events.jsonl`: complete ordered event stream.
- `command/stdout.log`, `command/stderr.log`, `command/result.json`.
- One shared event stream; task and operation IDs are metadata, not directory names.
- `artifacts/`: files explicitly written through `run.writeArtifact()`.

Storage errors are isolated from event producers and collected in the run manager. They do not disappear: `finalize()` returns `false`, records a failure status and the storage-error inventory in the manifest when possible, and the CLI exits unsuccessfully when required capture is incomplete. Explicit artifact writes return `false` when persistence fails. Persisted event, result and captured output payloads are redacted for sensitive field names, common credential formats and sensitive values supplied through the execution environment. Explicit artifacts are stored verbatim and must be reviewed before sharing.

Terminal event persistence is part of finalization: if either event-stream write fails while publishing `command.completed`, the run emits `command.failed` instead and repairs both streams where possible. The final manifest records the persistence error and failure status. `verifyDiagnostics()` also checks that the single terminal event agrees with the manifest status, so a stale or contradictory final record cannot pass artifact verification.

The package does not change the existing operation journal, CLI rendering or operation result contract.
