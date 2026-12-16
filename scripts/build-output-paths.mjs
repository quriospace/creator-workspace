import path from "node:path";
import { fileURLToPath } from "node:url";
export const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const outputRoot = path.join(workspaceRoot, "_output");
export const outputPaths = Object.freeze({
  source: path.join(outputRoot, "source"),
  sourceProjects: path.join(outputRoot, "source", "projects"),
  sourceCatalogProjects: path.join(outputRoot, "source", "catalogue-projects"),
  sourceCapabilities: path.join(outputRoot, "source", "capabilities"),
  sourcePortfolio: path.join(outputRoot, "source", "portfolio"),
  compiled: path.join(outputRoot, "compiled"),
  compiledProjects: path.join(outputRoot, "compiled", "projects"),
  compiledCapabilities: path.join(outputRoot, "compiled", "capabilities"),
  site: path.join(outputRoot, "site"),
  deployment: path.join(outputRoot, "deployment"),
  registry: path.join(outputRoot, "source", "generated", "project-runtime-registry.ts"),
  siteRegistry: path.join(outputRoot, "source", "generated", "runtime-registry.ts")
});
export function projectOutputPaths(projectId) {
  return { source: path.join(outputPaths.sourceProjects, projectId), compiled: path.join(outputPaths.compiledProjects, projectId), deployment: path.join(outputPaths.deployment, projectId) };
}
