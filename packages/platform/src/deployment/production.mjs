import { buildProjectWorker, deployProjectProductionArtifact } from "../internal/deploy.mjs";

/** Build exactly the immutable Production release selected by the current project's portfolio pin. */
export function buildProjectWorkerProduction() {
  return buildProjectWorker("production");
}

/** Deploy a previously built artifact from a protected Production workflow. */
export function deployProjectProduction() {
  return deployProjectProductionArtifact();
}
