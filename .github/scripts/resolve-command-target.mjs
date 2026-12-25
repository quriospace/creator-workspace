import assert from "node:assert/strict";

export function normalizeCommand(value) {
  const command = String(value ?? "").trim();
  if (!command || /[\r\n]/.test(command)) {
    throw new Error("A single-line cw command is required.");
  }
  const normalized = command.startsWith("/cw ") ? "cw " + command.slice(4) : command;
  if (!/^cw\s+\S/.test(normalized)) {
    throw new Error("Command must begin with 'cw ' or '/cw ' and include a command.");
  }
  return normalized;
}

function repositoryName(value) {
  if (typeof value !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(value)) {
    throw new Error("The application PR head repository is unavailable or invalid.");
  }
  return value;
}

function revisionSha(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{40}$/i.test(value)) {
    throw new Error("The application revision must be a full 40-character commit SHA.");
  }
  return value;
}

export function resolveCommandTarget({ eventName, payload, context, commandInput, pullRequest }) {
  let commandValue = commandInput || payload?.inputs?.command || "";
  let repository;
  let sha;
  let prNumber = "";

  switch (eventName) {
    case "issue_comment": {
      if (!payload?.issue?.pull_request) {
        throw new Error("Unsupported issue_comment event: the comment is not attached to a pull request.");
      }
      const association = String(payload.comment?.author_association || "");
      if (!["OWNER", "MEMBER", "COLLABORATOR"].includes(association)) {
        throw new Error("Only repository owners, members and collaborators may run PR commands.");
      }
      if (!pullRequest?.head) throw new Error("Could not resolve the pull request head.");
      commandValue = payload.comment?.body || commandValue;
      repository = repositoryName(pullRequest.head.repo?.full_name);
      sha = revisionSha(pullRequest.head.sha);
      prNumber = String(pullRequest.number ?? payload.issue.number);
      break;
    }
    case "pull_request":
    case "pull_request_target": {
      const head = payload?.pull_request?.head;
      if (!head) throw new Error("Could not resolve the pull request head from the event payload.");
      repository = repositoryName(head.repo?.full_name);
      sha = revisionSha(head.sha);
      prNumber = String(payload.pull_request.number ?? payload.number ?? "");
      break;
    }
    case "workflow_dispatch": {
      repository = repositoryName(context?.repo?.owner + "/" + context?.repo?.repo);
      sha = revisionSha(context?.sha);
      break;
    }
    default:
      throw new Error("Unsupported workflow event '" + eventName + "'. Supported events are issue_comment, pull_request, pull_request_target and workflow_dispatch.");
  }

  assert.ok(repository && sha);
  return { commandText: normalizeCommand(commandValue), repository, sha, prNumber };
}
