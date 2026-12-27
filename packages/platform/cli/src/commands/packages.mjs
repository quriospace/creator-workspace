import { discoverPackages, resolvePackage } from "@creator-workspace/platform-registry";
import { output, relative } from "../runtime.mjs";

export async function runPackagesCommand({ parsed, workspaceRoot }) {
  if (parsed.mode === "list") {
    const packages = await discoverPackages({ workspaceRoot });
    const rows = packages
      .filter(record => record.entityType === "package")
      .map(record => ({
        id: record.id,
        name: record.manifest.name,
        version: record.manifest.version,
        path: relative(workspaceRoot, record.dir)
      }));
    output(rows, parsed.options.json);
    if (!rows.length) process.exitCode = 1;
    return rows;
  }
  const record = await resolvePackage({ workspaceRoot, selector: parsed.options.package });
  const resolved = {
    id: record.id,
    name: record.manifest.name,
    version: record.manifest.version,
    path: relative(workspaceRoot, record.dir)
  };
  output(resolved, parsed.options.json);
  return resolved;
}
