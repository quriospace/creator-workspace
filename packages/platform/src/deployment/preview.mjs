import { buildProjectWorker, deleteProjectPreviewArtifact, deployProjectPreviewArtifact } from "../internal/deploy.mjs";

/** Build the selected project's Preview Worker and pinned capability closure. */
export function buildWorkerPreview() {
  return buildProjectWorker("preview");
}

/** Deploy a previously built and trusted-validated Preview artifact. */
export function deployPreview() {
  return deployProjectPreviewArtifact();
}

/** Delete the selected project's PR-scoped Preview deployment. */
export function deletePreview() {
  return deleteProjectPreviewArtifact();
}
