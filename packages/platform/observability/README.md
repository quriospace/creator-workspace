# Platform observability

Optional run lifecycle, event persistence and output artifact management for Creator Workspace platform commands.

The package consumes the existing platform event contract. Producers continue publishing events through the caller-owned event bus and do not acquire filesystem, CI or presentation dependencies.

## Usage

```js
import { createPlatformObservability } from "@creator-workspace/platform-observability";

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
```

The default filesystem store writes under `.output/runs/<run-id>/`. A custom store can be supplied with a single `writeFile(relativePath, content, { append })` method, allowing remote or in-memory storage without changing producers.

## Run contents

- `manifest.json`: command metadata, status, duration, operations, artifacts and persistence diagnostics.
- `events.jsonl`: complete ordered event stream.
- `command/events.jsonl`, `command/stdout.log`, `command/stderr.log`, `command/result.json`.
- `operations/<operation-id>/`: per-operation event stream, stdout/stderr and structured result. Package/check path segments use a short readable slug and hash to keep filenames manageable.
- `checks/<check-id>/`: package-validation check events and output.
- `artifacts/`: files explicitly written through `run.writeArtifact()`.

Storage errors are isolated from event producers and collected in the run manager. They do not disappear: `finalize()` returns `false`, records a failure status and the storage-error inventory in the manifest when possible, and the CLI exits unsuccessfully when required capture is incomplete. Explicit artifact writes return `false` when persistence fails. Persisted event, result and captured output payloads are redacted for sensitive field names, common credential formats and sensitive values supplied through the execution environment. Explicit artifacts are stored verbatim and must be reviewed before sharing.

The package does not change the existing operation journal, CLI rendering or operation result contract.
