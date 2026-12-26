import { prepareWorkspaces } from "@creator-workspace/platform-workspaces";

export async function runWorkspacePreparation({ workspaceRoot = process.cwd() } = {}) {
  return prepareWorkspaces({
    workspaceRoot,
    boundary: process.env.CW_WORKSPACES_BOUNDARY,
    platformRoot: process.env.CW_PLATFORM_ROOT
  });
}
