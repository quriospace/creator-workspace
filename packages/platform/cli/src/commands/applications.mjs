import { appendFile } from "node:fs/promises";
import { discoverApplications, resolveApplication } from "@creator-workspace/platform-registry";
import { output, relative } from "../runtime.mjs";

export async function runApplicationsCommand({ parsed, workspaceRoot }) {
  if (parsed.mode === "list") {
    const applications = await discoverApplications({ workspaceRoot });
    const rows = applications.map(app => ({
      id: app.application.id,
      name: app.application.name,
      version: app.application.version,
      path: relative(workspaceRoot, app.root),
      workspace: app.workspacePath
    }));
    output(rows, parsed.options.json);
    if (!rows.length) process.exitCode = 1;
    return rows;
  }

  const app = await resolveApplication({ workspaceRoot, selector: parsed.options.app });
  if (parsed.options["require-migrations"] && !app.contract.migrations) {
    throw new Error("Selected application does not declare database migrations.");
  }
  const resolved = {
    id: app.application.id,
    name: app.application.name,
    version: app.application.version,
    path: relative(workspaceRoot, app.root),
    workspace: app.workspacePath
  };
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, "app_id=" + resolved.id + "\napp_path=" + resolved.path + "\n");
  }
  output(resolved, parsed.options.json);
  return resolved;
}
