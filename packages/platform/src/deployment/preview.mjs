import { buildProjectWorker, deleteProjectPreviewArtifact, deployProjectPreviewArtifact } from "../internal/deploy.mjs";

export function buildProjectWorkerPreview() {
  return buildProjectWorker("preview");
}

export function deployProjectPreview() {
  return deployProjectPreviewArtifact();
}

export function deleteProjectPreview() {
  return deleteProjectPreviewArtifact();
}
