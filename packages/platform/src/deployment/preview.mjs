import { buildSelectedProject, deletePreviewArtifact, deployPreviewArtifact } from "../internal/deploy.mjs";
export function buildProjectPreview(){return buildSelectedProject("preview");}
export function deployProjectPreview(){return deployPreviewArtifact();}
export function deleteProjectPreview(){return deletePreviewArtifact();}
