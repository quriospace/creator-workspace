import { appendFile, readFile } from "node:fs/promises";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required.");
  return value;
}

async function githubRequest(path, options = {}) {
  const response = await fetch(required("GITHUB_API_URL") + path, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + required("GITHUB_TOKEN"),
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error("GitHub API request failed: HTTP " + response.status + " " + detail);
  }
  return response.status === 204 ? null : response.json();
}

const [owner, repository] = required("GITHUB_REPOSITORY").split("/");
if (!owner || !repository) throw new Error("GITHUB_REPOSITORY must be owner/repository.");

let report;
try {
  if (!process.env.REPORT_FILE) {
    const missing = new Error("REPORT_FILE is not available.");
    missing.code = "ENOENT";
    throw missing;
  }
  report = JSON.parse(await readFile(process.env.REPORT_FILE, "utf8"));
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
  const command = process.env.COMMAND || "requested command";
  report = {
    title: "Command",
    success: false,
    lines: [
      "Command: " + command,
      "Execution stopped before a command report could be created.",
      "Workflow run: " + (process.env.GITHUB_SERVER_URL || "https://github.com") + "/" +
        required("GITHUB_REPOSITORY") + "/actions/runs/" + required("GITHUB_RUN_ID")
    ]
  };
}

const lines = [...report.lines];
if (process.env.PR_NUMBER && process.env.SHA) {
  const pullRequest = await githubRequest(
    "/repos/" + owner + "/" + repository + "/pulls/" + Number(process.env.PR_NUMBER)
  );
  lines.push("PR HEAD changed during execution: " + (pullRequest.head.sha !== process.env.SHA ? "yes" : "no"));
}

const heading = (report.title || "command") + " " + (report.success ? "succeeded" : "failed");
const markdown = ["## " + heading, "", ...lines.map(line => "- " + line), ""].join("\n");
await appendFile(required("GITHUB_STEP_SUMMARY"), markdown);

if (process.env.PR_NUMBER) {
  await githubRequest("/repos/" + owner + "/" + repository + "/issues/" + Number(process.env.PR_NUMBER) + "/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body: ["### " + heading, "", ...lines.map(line => "- " + line)].join("\n") })
  });
}

if (!report.success) {
  process.stderr.write("The requested command did not complete successfully.\n");
  process.exitCode = 1;
}
