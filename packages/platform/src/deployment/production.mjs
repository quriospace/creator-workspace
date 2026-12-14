import { buildProjectWorker, deployProjectProductionArtifact } from "../internal/deploy.mjs";

/** Build the immutable Production release selected by the project's portfolio pin. */
export function buildWorkerProduction() {
  return buildProjectWorker("production");
}

/** Deploy a previously built artifact from a protected Production workflow. */
export function deployProduction() {
  return deployProjectProductionArtifact();
}
