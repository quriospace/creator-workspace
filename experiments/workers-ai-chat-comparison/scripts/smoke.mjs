const baseUrl = process.env.AI_CHAT_COMPARISON_URL?.replace(/\/$/, "");
if (!baseUrl) {
  throw new Error("Set AI_CHAT_COMPARISON_URL to the isolated comparison Worker URL.");
}

const cases = ["newton", "fractions", "followup", "photosynthesis", "newton-force-pair", "photosynthesis-accuracy", "long-context"];
const failures = [];

for (const caseId of cases) {
  try {
    const response = await fetch(baseUrl + "/compare", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ caseId })
    });
    const body = await response.json();
    console.log(JSON.stringify(body, null, 2));

    if (!response.ok) {
      failures.push(`${caseId}: HTTP ${response.status}`);
      continue;
    }

    const failed = body.results?.filter(result => !result.ok) ?? [];
    for (const result of failed) {
      failures.push(`${caseId}/${result.strategy}: ${result.error ?? "strategy failed"}`);
    }
  } catch (error) {
    failures.push(`${caseId}: ${error instanceof Error ? error.message : "request failed"}`);
  }
}

if (failures.length) {
  console.error("Comparison failures:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`All ${cases.length} cases completed successfully.`);
}
