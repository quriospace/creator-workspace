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

`cleanCommandArtifacts(workspaceRoot)` removes the generated `.output/` command-output directory without touching application source or build directories. The default filesystem store writes under `.output/runs/<run-id>/`. Read-only registry `list`/`resolve` commands and `cw validate plan` do not create runs unless `--output-dir` or `CW_OUTPUT_DIR` explicitly enables capture. A custom store can be supplied with a single `writeFile(relativePath, content, { append })` method, allowing remote or in-memory storage without changing producers.

The run-level `result.json` is the single authoritative structured result. For validation it contains the aggregate result and per-check outcomes; task metadata does not copy those full result objects. Child CLI processes attach to their parent run using its run ID and path. Attached managers append events and task output but never finalize the run. The owning manager reconciles the event stream, reconstructs task ancestry, writes task metadata, and then writes the one terminal event and final manifest.

## Diagnostics verification

`verifyDiagnostics(directory)` validates the regular directory tree, every run manifest and run result, task metadata and referenced task output files, storage-error inventory, event JSONL syntax and event count. It rejects symbolic links, broken task ancestry and unsupported filesystem entries. It returns a deterministic SHA-256 digest, file inventory, file count and run count.

`assertDiagnosticsMatch(actual, expected)` compares the digest and inventory counts for post-download artifact verification. These functions are provider- and CI-neutral. The GitHub Actions adapter remains in `.github/scripts/verify-diagnostics.mjs`; it handles command-line arguments, report files and `GITHUB_OUTPUT`.

## Run contents

- `manifest.json`: run metadata, status, duration, task tree, artifact inventory and persistence diagnostics.
- `result.json`: one authoritative run-level structured result.
- `events.jsonl`: complete ordered event stream and task lifecycle timeline.
- `tasks/<task-id>/task.json`: task status, parent, timing, diagnostic and output references.
- `tasks/<task-id>/stdout.log` and `stderr.log`: output owned by that task only.
- `artifacts/`: files explicitly written through `run.writeArtifact()`.

Storage errors are isolated from event producers and collected in the run manager. They do not disappear: `finalize()` returns `false`, records a failure status and the storage-error inventory in the manifest when possible, and the CLI exits unsuccessfully when required capture is incomplete. Explicit artifact writes return `false` when persistence fails. Persisted event, result and captured output payloads are redacted for sensitive field names, common credential formats and sensitive values supplied through the execution environment. Explicit artifacts are stored verbatim and must be reviewed before sharing.

Terminal event persistence is part of finalization: if either event-stream write fails while publishing `command.completed`, the run emits `command.failed` instead and repairs both streams where possible. The final manifest records the persistence error and failure status. `verifyDiagnostics()` also checks that the single terminal event agrees with the manifest status, so a stale or contradictory final record cannot pass artifact verification.

Operation lifecycle events are projected into the same task inventory for compatibility; there is no parallel operations collection or operations directory. The package does not change the application operation journal.

## Local inspector

The public `createObservabilityReader()` API reads both schema-v1 command-layout runs and schema-v2 task-first runs without mutating output. The separate `@creator-workspace/tool-observability-viewer` package provides a read-only loopback HTTP UI over that API. The viewer owns presentation; observability owns file discovery, path safety and run-layout interpretation.
