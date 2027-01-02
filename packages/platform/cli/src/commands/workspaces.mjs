import { discoverWorkspaces, resolveWorkspace } from "@creator-workspace/platform-registry";
import { prepareWorkspaces } from "@creator-workspace/platform-workspaces";
import { output, relative } from "../runtime.mjs";

export async function runWorkspacesCommand({ parsed, workspaceRoot = process.cwd(), environment = process.env } = {}) {
  if (parsed.mode === "prepare") {
    return prepareWorkspaces({
      workspaceRoot,
      boundary: environment.CW_WORKSPACES_BOUNDARY,
      platformRoot: environment.CW_PLATFORM_ROOT
    });
  }
  if (parsed.mode === "list") {
    const workspaces = await discoverWorkspaces({ workspaceRoot });
    const rows = workspaces.map(workspace => ({
      id: workspace.id,
      name: workspace.name,
      path: relative(workspaceRoot, workspace.root)
    }));
    output(rows, parsed.options.json);
    if (!rows.length) process.exitCode = 1;
    return rows;
  }
  const workspace = await resolveWorkspace({ workspaceRoot, selector: parsed.options.workspace });
  const resolved = {
    id: workspace.id,
    name: workspace.name,
    path: relative(workspaceRoot, workspace.root)
  };
  output(resolved, parsed.options.json);
  return resolved;
}
