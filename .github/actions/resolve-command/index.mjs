import { appendFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolveCwCommand } from "./commands/cw.mjs";
import { resolveNpmScriptCommand } from "./commands/npm-script.mjs";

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
const requestedCommand = String(process.env.COMMAND || "").trim();

if (process.env.EVENT_NAME === "issue_comment") {
  if (!["OWNER", "MEMBER", "COLLABORATOR"].includes(process.env.ASSOCIATION)) {
    throw new Error("Only repository owners, members and collaborators may run PR commands.");
  }
  const pullRequest = await getPullRequest(owner, repository, Number(required("PR_NUMBER")));
  if (pullRequest.head.repo?.full_name !== owner + "/" + repository) {
    throw new Error("PR commands are limited to pull requests whose head branch is in this repository.");
  }
  sha = pullRequest.head.sha;
}

let resolved;
if (requestedCommand.startsWith("cw ")) {
  resolved = resolveCwCommand(requestedCommand);
} else if (requestedCommand.startsWith("npm run ")) {
  resolved = resolveNpmScriptCommand(requestedCommand);
} else {
  throw new Error("Commands must start with cw or npm run.");
}

const delimiter = "CW_COMMAND_" + randomUUID();
await appendFile(
  required("GITHUB_OUTPUT"),
  "sha=" + sha +
    "\nrepository-name=" + repository +
    "\ncommand-type=" + resolved.commandType +
    "\ncommand<<" + delimiter + "\n" + resolved.command + "\n" + delimiter + "\n"
);
