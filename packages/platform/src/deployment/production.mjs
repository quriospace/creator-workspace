import { buildSelectedProject, deployProductionArtifact } from "../internal/deploy.mjs";

/** Build exactly the immutable Production release selected by the current project's portfolio pin. */
export function buildProjectProduction() {
  return buildSelectedProject("production");
}

/** Deploy a previously built artifact from a protected Production workflow. */
export function deployProjectProduction() {
  return deployProductionArtifact();
}
