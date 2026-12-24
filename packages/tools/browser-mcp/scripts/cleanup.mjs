import { deleteKvNamespace, deleteWorkerScript } from "./cloudflare-resources.mjs";

if (process.env.CW_EXECUTION_PROFILE === "production") throw new Error("Browser MCP Preview cleanup cannot use Production credentials.");

const token = required("CLOUDFLARE_API_TOKEN");
const accountId = required("CLOUDFLARE_ACCOUNT_ID");
const prNumber = Number(required("CW_PULL_REQUEST_NUMBER"));
if (!Number.isSafeInteger(prNumber) || prNumber < 1) throw new Error("CW_PULL_REQUEST_NUMBER must be a positive integer.");
const workerName = "creator-workspace-browser-mcp-pr-" + prNumber;
const workerDeleted = await deleteWorkerScript({ token, accountId, name: workerName });
const namespaceDeleted = await deleteKvNamespace({ token, accountId, title: workerName + "-oauth" });
process.stdout.write("Browser MCP Preview cleanup for PR #" + prNumber + ": Worker " +
  (workerDeleted ? "deleted" : "already absent") + ", OAuth KV " +
  (namespaceDeleted ? "deleted" : "already absent") + ".\n");

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required.");
  return value;
}
