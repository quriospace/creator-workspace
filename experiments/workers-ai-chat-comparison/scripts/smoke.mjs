import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const baseUrl = process.env.AI_CHAT_COMPARISON_URL?.replace(/\/$/, "");
if (!baseUrl) {
  throw new Error("Set AI_CHAT_COMPARISON_URL to the isolated comparison Worker URL.");
}

const cases = [
  "newton",
  "fractions",
  "followup",
  "photosynthesis",
  "newton-force-pair",
  "photosynthesis-accuracy",
  "long-context"
];
const startedAt = new Date();
const runResults = [];
const failures = [];

for (const [index, caseId] of cases.entries()) {
  try {
    const response = await fetch(baseUrl + "/compare", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ caseId })
    });
    const body = await response.json();

    runResults.push({
      caseId,
      httpStatus: response.status,
      ok: response.ok && body.results?.every(result => result.ok) === true,
      response: body
    });

    if (!response.ok) {
      failures.push(`${caseId}: HTTP ${response.status}`);
    }

    const failed = body.results?.filter(result => !result.ok) ?? [];
    for (const result of failed) {
      failures.push(`${caseId}/${result.strategy}: ${result.error ?? "strategy failed"}`);
    }

    console.log(`[${index + 1}/${cases.length}] ${caseId}: ${response.ok && failed.length === 0 ? "completed" : "completed with errors"}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed";
    failures.push(`${caseId}: ${message}`);
    runResults.push({ caseId, ok: false, error: message });
    console.log(`[${index + 1}/${cases.length}] ${caseId}: request failed`);
  }
}

const finishedAt = new Date();
const outputPath = path.resolve(
  process.env.AI_CHAT_COMPARISON_OUTPUT ||
  path.join("test-results", "ai-chat-comparison", `comparison-${startedAt.toISOString().replace(/[:.]/g, "-")}.json`)
);
const report = {
  schemaVersion: 1,
  startedAt: startedAt.toISOString(),
  finishedAt: finishedAt.toISOString(),
  durationMs: finishedAt.getTime() - startedAt.getTime(),
  endpoint: baseUrl,
  cases,
  strategies: ["direct-prompt", "native-chat-messages", "ai-sdk-messages"],
  expectedModelCalls: cases.length * 3,
  completedCases: runResults.filter(result => result.ok).length,
  failedCases: runResults.filter(result => !result.ok).length,
  failures,
  results: runResults
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n", "utf8");

console.log("");
console.log(`Results saved to: ${outputPath}`);
console.log(`Cases completed: ${report.completedCases}/${cases.length}`);
console.log(`Model calls expected: ${report.expectedModelCalls}`);
console.log(`Failures: ${failures.length}`);

if (failures.length) {
  console.error("Failures:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
}
