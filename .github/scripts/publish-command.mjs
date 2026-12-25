import { readFile } from "node:fs/promises";

export async function publishCommand({ github, context, core, env = process.env }) {
  let report;
  try {
    report = JSON.parse(await readFile(env.REPORT_FILE, "utf8"));
  } catch (error) {
    core.setFailed("Could not read command report: " + error.message);
    return;
  }

  const lines = [...report.lines];
  if (env.PR_NUMBER) {
    const pullRequest = (
      await github.rest.pulls.get({
        owner: context.repo.owner,
        repo: context.repo.repo,
        pull_number: Number(env.PR_NUMBER),
      })
    ).data;
    lines.push("PR HEAD changed during execution: " + (pullRequest.head.sha !== env.SHA ? "yes" : "no"));
  }

  const heading = "cw command " + (report.success ? "succeeded" : "failed");
  await core.summary.addHeading(heading).addCodeBlock(lines.join("\n")).write();

  if (env.PR_NUMBER) {
    await github.rest.issues.createComment({
      owner: context.repo.owner,
      repo: context.repo.repo,
      issue_number: Number(env.PR_NUMBER),
      body: ["### " + heading, "", ...lines.map((line) => "- " + line)].join("\n"),
    });
  }

  if (!report.success) core.setFailed("The platform CLI command did not complete successfully.");
}
