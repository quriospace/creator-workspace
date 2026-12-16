import path from "node:path";

export function runtimeRegistryArgs({ root, projectId, buildType, selection, paths }) {
  const catalogue = selection.catalog_project_ids;
  if (!Array.isArray(catalogue) || !catalogue.includes(projectId) || new Set(catalogue).size !== catalogue.length) {
    throw new Error("Prepared project catalogue must uniquely include the selected project.");
  }
  return [
    "--projects-dir", path.relative(root, paths.compiledProjects),
    "--capabilities-dir", path.relative(root, paths.compiledCapabilities),
    "--project-ids", projectId,
    "--catalog-project-ids", catalogue.join(","),
    "--catalog-projects-dir", path.relative(root, paths.sourceCatalogProjects),
    "--build-type", buildType,
    "--output", path.relative(root, paths.registry),
    "--standalone"
  ];
}
