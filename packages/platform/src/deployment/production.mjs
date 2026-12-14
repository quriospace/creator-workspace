import { deployProductionArtifact } from "../internal/deploy.mjs";
import { buildWorkerArtifact } from "../internal/build.mjs";
export function buildProduction(config) { return buildWorkerArtifact({ ...config, buildType: "production" }); }
export function deployProduction(config) { return deployProductionArtifact(config); }
