import { deployPreviewArtifact, deletePreviewArtifact } from "../internal/deploy.mjs";
import { buildWorkerArtifact } from "../internal/build.mjs";
export function buildPreview(config) { return buildWorkerArtifact({ ...config, buildType: "preview" }); }
export function deployPreview(config) { return deployPreviewArtifact(config); }
export function deletePreview(config) { return deletePreviewArtifact(config); }
