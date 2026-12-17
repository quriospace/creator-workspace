import { parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { logger, resolveWithin, inspectArtifact } from "./utilities.mjs";

function send(message) {
  parentPort?.postMessage(message);
  parentPort?.close();
}

try {
  if (!parentPort) throw new Error("Lifecycle worker has no parent port.");
  const hooks = await import(pathToFileURL(workerData.entryPath).href);
  const hook = hooks[workerData.stage];
  if (hook === undefined) {
    send({ ok: true, result: undefined });
  } else {
    if (typeof hook !== "function") throw new Error("Application lifecycle export " + workerData.stage + " must be a function.");
    const context = Object.freeze({
      ...workerData.context,
      results: Object.freeze(workerData.results),
      platform: Object.freeze({ logger, resolveWithin, inspectArtifact })
    });
    const result = await hook(context);
    send({ ok: true, result });
  }
} catch (error) {
  send({
    ok: false,
    error: {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    }
  });
}
