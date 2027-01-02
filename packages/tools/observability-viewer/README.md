# Observability viewer

Local, read-only developer UI for Creator Workspace output. The viewer presents both CLI run artifacts under `.output/runs/` and root runner summaries under `.output/workspace-runs/`, including links from workspace steps to their CLI runs.

## Usage

From the repository root:

```sh
cw inspect
cw inspect --output-dir .output
cw inspect --port 4173
```

The server binds only to `127.0.0.1`. It prints the local URL; open that URL in a browser. Press Ctrl+C to stop it. The server is read-only, exposes only known manifest/event/log/result files, rejects symbolic links and unsafe paths, and does not accept uploads or arbitrary filesystem paths. It does not enable CORS.

The package exposes `startObservabilityViewer()` for the platform CLI. Its HTTP API is independent of the presentation layer so the UI can be replaced without changing run discovery or file access. The current UI is a small self-contained page; an STML integration should be added only once the workspace has a concrete STML package and public integration contract.

The viewer depends on `@creator-workspace/platform-observability` for the run data contract. It does not own event persistence, diagnostics verification or artifact integrity rules.


The page does not poll automatically: use **Refresh** when you want to reload the run list and details. This avoids resetting expanded task/output sections while you inspect a run.
