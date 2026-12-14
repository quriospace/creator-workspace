import { buildProductionArtifact, deployProductionArtifact } from "../internal/deploy.mjs";

/** Build the selected project's Production deployment artifact. */
export function buildProduction() {
  return buildProductionArtifact();
}

/** Deploy a previously built artifact from a protected Production workflow. */
export function deployProduction() {
  return deployProductionArtifact();
}
