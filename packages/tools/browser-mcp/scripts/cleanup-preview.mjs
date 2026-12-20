import { deleteKvNamespace, deleteWorkerScript } from "./cloudflare-resources.mjs";
const token = required("CLOUDFLARE_API_TOKEN"), accountId = required("CLOUDFLARE_ACCOUNT_ID"), prNumber = Number(required("PR_NUMBER"));
if (!Number.isInteger(prNumber) || prNumber < 1) throw new Error("PR_NUMBER must be a positive integer.");
const workerName = "creator-workspace-browser-mcp-pr-" + prNumber;
await deleteWorkerScript({ token, accountId, name: workerName });
await deleteKvNamespace({ token, accountId, title: workerName + "-oauth" });
function required(name) { const value = process.env[name]; if (!value) throw new Error(name + " is required."); return value; }
