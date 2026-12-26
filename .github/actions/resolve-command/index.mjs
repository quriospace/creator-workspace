import { appendFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required.");
  return value;
}

async function getPullRequest(owner, repository, number) {
  const response = await fetch(
    required("GITHUB_API_URL") + "/repos/" + owner + "/" + repository + "/pulls/" + number,
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + required("GITHUB_TOKEN"),
        "X-GitHub-Api-Version": "2022-11-28"
      }
    }
  );
  if (!response.ok) throw new Error("Could not resolve pull request: HTTP " + response.status);
  return response.json();
}

const [owner, repository] = required("GITHUB_REPOSITORY").split("/");
if (!owner || !repository) throw new Error("GITHUB_REPOSITORY must be owner/repository.");

let sha = required("GITHUB_SHA");
let pullRequestNumber = "";
let command = String(process.env.COMMAND || "").trim();

if (process.env.EVENT_NAME === "issue_comment") {
  if (!["OWNER", "MEMBER", "COLLABORATOR"].includes(process.env.ASSOCIATION)) {
    throw new Error("Only repository owners, members and collaborators may run PR commands.");
  }

  const pullRequest = await getPullRequest(owner, repository, Number(required("PR_NUMBER")));
  if (pullRequest.head.repo?.full_name !== owner + "/" + repository) {
    throw new Error("PR commands are limited to pull requests whose head branch is in this repository.");
  }

  sha = pullRequest.head.sha;
  pullRequestNumber = String(pullRequest.number);
}

if (command.startsWith("cw ")) {
  // Keep the complete cw command for the platform CLI.
} else if (command.startsWith("npm run ")) {
  command = command.slice("npm run ".length).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]*$/.test(command)) {
    throw new Error("Use exactly: npm run <declared-script-name>.");
  }
} else {
  throw new Error("Commands must start with cw or npm run.");
}

const delimiter = "CW_COMMAND_" + randomUUID();
await appendFile(
  required("GITHUB_OUTPUT"),
  "sha=" + sha +
    "\npr-number=" + pullRequestNumber +
    "\nrepository-name=" + repository +
    "\ncommand<<" + delimiter + "\n" + command + "\n" + delimiter + "\n"
);
