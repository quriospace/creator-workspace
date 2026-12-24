import path from "node:path";
import { discoverTools } from "@creator-workspace/platform-registry";
import { deployTool, cleanupTool } from "@creator-workspace/platform-orchestration";
import { appendOperationEvent } from "../operation-journal.mjs";
import { output, outputToolSummary, writeResult } from "../runtime.mjs";

export async function runToolsCommand({ parsed, workspaceRoot, environment, state, events, outputManager }) {
  if (parsed.mode === "list") {
    const tools = await discoverTools({ workspaceRoot });
    const rows = tools.map(record => ({ id: record.tool.id, name: record.tool.name, package: record.id, path: record.relative }));
    const result = { operation: "tools:list", status: "success", tools: rows };
    await writeResult(parsed.options["result-file"], result);
    output(rows, parsed.options.json);
    return result;
  }
  if (parsed.mode === "cleanup") {
    if (environment.CW_EXECUTION_PROFILE === "production") {
      throw new Error("Tool Preview cleanup cannot use the Production execution environment.");
    }
    const activePullRequest = environment.CW_PULL_REQUEST_NUMBER;
    if (activePullRequest && Number(activePullRequest) !== Number(parsed.options["pull-request"])) {
      throw new Error("A PR comment may clean up only its own Browser MCP Preview.");
    }
  }
  const operation = parsed.mode === "deploy" ? "tools:deploy" : "tools:cleanup";
  state.operation = parsed.mode === "deploy" ? "deploy" : "cleanup";
  const profile = parsed.options.profile || environment.CW_EXECUTION_PROFILE || "preview";
  state.profile = profile;
  state.sourceCommit = environment.SOURCE_COMMIT || null;
  const onEvent = async event => {
    const journalPath = path.join(workspaceRoot, ".creator-workspace", "tools", event.tool.tool.id, "operations.jsonl");
    state.applicationDirectory = event.tool.root;
    state.activeJournalPath = journalPath;
    state.activeOperationId = event.operationId;
    state.activeApplicationId = "tool-" + event.tool.tool.id;
    const status = event.phase === "completed" ? "success" : event.phase === "failed" ? "failure" : "started";
    await appendOperationEvent(journalPath, {
      operationId: event.operationId,
      operation,
      applicationId: "tool-" + event.tool.tool.id,
      profile: event.profile || null,
      sourceCommit: environment.SOURCE_COMMIT || null,
      status,
      ...(event.phase === "failed" ? { diagnostic: event.error?.message || String(event.error) } : {})
    });
    if (event.phase === "completed") {
      await outputManager?.writeOperationResult(event.operationId, event.result);
      state.activeOperationId = null;
    }
    if (event.phase === "failed") state.activeOperationId = null;
  };
  const result = parsed.mode === "deploy"
    ? await deployTool({
      workspaceRoot, selector: parsed.options.tool, profile,
      environment, events, onEvent
    })
    : await cleanupTool({
      workspaceRoot, selector: parsed.options.tool,
      pullRequestNumber: parsed.options["pull-request"], environment, events, onEvent
    });
  await writeResult(parsed.options["result-file"], result);
  outputToolSummary(result, parsed.options.json);
  return result;
}
