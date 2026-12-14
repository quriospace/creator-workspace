import { buildPreviewArtifact, deletePreviewArtifact, deployPreviewArtifact } from "../internal/deploy.mjs";

/** Build the selected project's Preview deployment artifact. */
export function buildPreview() {
  return buildPreviewArtifact();
}

/** Deploy a previously built and trusted-validated Preview artifact. */
export function deployPreview() {
  return deployPreviewArtifact();
}

/** Delete the selected project's PR-scoped Preview deployment. */
export function deletePreview() {
  return deletePreviewArtifact();
}
