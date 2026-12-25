export async function resolveCommand({ github, context, core, env = process.env }) {
  const repository = { owner: context.repo.owner, repo: context.repo.repo };
  let sha = context.sha;
  let pullRequestNumber = "";
  let command = String(env.COMMAND || "").trim();

  if (env.EVENT_NAME === "issue_comment") {
    if (!["OWNER", "MEMBER", "COLLABORATOR"].includes(env.ASSOCIATION)) {
      throw new Error("Only repository owners, members and collaborators may run PR commands.");
    }

    const pullRequest = (
      await github.rest.pulls.get({
        ...repository,
        pull_number: Number(env.PR_NUMBER),
      })
    ).data;

    if (pullRequest.head.repo?.full_name !== context.repo.owner + "/" + context.repo.repo) {
      throw new Error("PR commands are limited to pull requests whose head branch is in this repository.");
    }

    sha = pullRequest.head.sha;
    pullRequestNumber = String(pullRequest.number);
  }

  if (command.startsWith("/cw ")) command = "cw " + command.slice(4);
  if (!command.startsWith("cw ")) throw new Error("Commands must start with cw.");

  core.setOutput("sha", sha);
  core.setOutput("command", command);
  core.setOutput("pr_number", pullRequestNumber);
  core.setOutput("repo_name", context.repo.repo);
}
