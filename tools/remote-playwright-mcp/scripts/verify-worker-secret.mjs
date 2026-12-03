import { readFile } from "node:fs/promises";

const secretsPath = process.argv[2];
if (!secretsPath) {
  throw new Error("Pass the Wrangler secret-list JSON file path.");
}

const secrets = JSON.parse(await readFile(secretsPath, "utf8"));
if (
  !Array.isArray(secrets) ||
  !secrets.some((secret) => secret?.name === "REMOTE_BROWSER_BEARER_TOKEN")
) {
  throw new Error(
    "Worker deployment completed, but REMOTE_BROWSER_BEARER_TOKEN was not confirmed in the Worker secret list.",
  );
}

console.log("Confirmed REMOTE_BROWSER_BEARER_TOKEN is installed (value not displayed).");
