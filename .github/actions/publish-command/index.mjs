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

const report = JSON.parse(await readFile(required("REPORT_FILE"), "utf8"));
const [owner, repository] = required("GITHUB_REPOSITORY").split("/");
if (!owner || !repository) throw new Error("GITHUB_REPOSITORY must be owner/repository.");

const lines = [...report.lines];
if (process.env.PR_NUMBER) {
  const pullRequest = await githubRequest(
    "/repos/" + owner + "/" + repository + "/pulls/" + Number(process.env.PR_NUMBER)
  );
  lines.push("PR HEAD changed during execution: " + (pullRequest.head.sha !== process.env.SHA ? "yes" : "no"));
}

const heading = (report.title || "cw command") + " " + (report.success ? "succeeded" : "failed");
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
  process.stderr.write("The platform CLI command did not complete successfully.\n");
  process.exitCode = 1;
}
